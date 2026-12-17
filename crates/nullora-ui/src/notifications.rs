use nullora_svc::api::{ACCESS_DENIED, DRY_PIPE};
use nullora_win::shell::APP_USER_MODEL_ID;
use serde_json::Value;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};
use windows::core::{IInspectable, HSTRING};
use windows::Data::Xml::Dom::XmlDocument;
use windows::Foundation::TypedEventHandler;
use windows::Win32::System::WinRT::{RoInitialize, RO_INIT_MULTITHREADED};
use windows::Win32::UI::Shell::SetCurrentProcessExplicitAppUserModelID;
use windows::UI::Notifications::{ToastNotification, ToastNotificationManager};

static ENABLED: AtomicBool = AtomicBool::new(true);

#[tauri::command]
pub fn set_tray_notifications(enabled: bool) {
    ENABLED.store(enabled, Ordering::Relaxed);
}

pub fn set_app_identity() {
    unsafe { SetCurrentProcessExplicitAppUserModelID(&HSTRING::from(APP_USER_MODEL_ID)) }.ok();
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Problem {
    Connection,
    AppsClosed,
    AppsCanReopen,
    Rules,
    Quarantine,
    Service,
    Access,
}

impl Problem {
    fn notice(self, russian: bool) -> (&'static str, &'static str) {
        match (self, russian) {
            (Self::Connection, true) => ("Проверьте подключение VPN", "check"),
            (Self::Connection, false) => ("Check your VPN connection", "check"),
            (Self::AppsClosed, true) => (
                "Nullora закрыла программы из пузырей, пока VPN отключён",
                "home",
            ),
            (Self::AppsClosed, false) => (
                "Nullora closed apps in bubbles while the VPN is down",
                "home",
            ),
            (Self::AppsCanReopen, true) => (
                "VPN снова работает. Закрытые программы можно открыть в Nullora",
                "outage",
            ),
            (Self::AppsCanReopen, false) => (
                "The VPN is back. Open Nullora to reopen closed apps",
                "outage",
            ),
            (Self::Rules, true) => ("Не удалось подтвердить сетевые ограничения", "safety"),
            (Self::Rules, false) => ("Network restrictions could not be confirmed", "safety"),
            (Self::Quarantine, true) => (
                "Действует карантин. Откройте Nullora, чтобы проверить защиту",
                "home",
            ),
            (Self::Quarantine, false) => (
                "Quarantine is on. Open Nullora to review protection",
                "home",
            ),
            (Self::Service, true) => ("Нет связи со службой Nullora", "check"),
            (Self::Service, false) => ("Nullora cannot reach its service", "check"),
            (Self::Access, true) => ("Проверьте доступ к управлению Nullora", "safety"),
            (Self::Access, false) => ("Check access to Nullora’s controls", "safety"),
        }
    }

    fn from_status(status: &Value) -> Option<Self> {
        let apps = status["outageApps"].as_array();
        match status["state"].as_str()? {
            "LOCKDOWN" => Some(Self::Quarantine),
            "SETUP" | "PAUSED" | "PORTAL" => None,
            state
                if !status["lastFailure"].is_null()
                    || status["canary"]["leaked"].as_bool() == Some(true)
                    || state == "BREACH" =>
            {
                Some(Self::Rules)
            }
            "DOWN" | "OFF" if status["rules"]["set"].as_str() != Some("off") => Some(
                if status["lastOutageClosureAgoS"]
                    .as_u64()
                    .is_some_and(|age| age < 20)
                {
                    Self::AppsClosed
                } else {
                    Self::Connection
                },
            ),
            "OK" if apps.is_some_and(|apps| apps.iter().any(|app| app["canReopen"] == true)) => {
                Some(Self::AppsCanReopen)
            }
            _ => None,
        }
    }
}

struct ActiveToast {
    notification: ToastNotification,
    activation: i64,
}

impl Drop for ActiveToast {
    fn drop(&mut self) {
        self.notification.RemoveActivated(self.activation).ok();
    }
}

fn show(app: &AppHandle, problem: Problem, russian: bool) -> windows::core::Result<ActiveToast> {
    let (message, page) = problem.notice(russian);
    let template = XmlDocument::new()?;
    template.LoadXml(&HSTRING::from(format!(
        "<toast><visual><binding template=\"ToastGeneric\"><text>Nullora</text><text>{message}</text></binding></visual></toast>"
    )))?;
    let notification = ToastNotification::CreateToastNotification(&template)?;
    notification.SetTag(&HSTRING::from("protection"))?;
    let handle = app.clone();
    let handler = TypedEventHandler::<ToastNotification, IInspectable>::new(move |_, _| {
        let window_handle = handle.clone();
        handle
            .run_on_main_thread(move || {
                super::show_main(&window_handle);
                window_handle.emit_to("main", "tray-problem", page).ok();
            })
            .ok();
        Ok(())
    });
    let activation = notification.Activated(&handler)?;
    let toast = ActiveToast {
        notification,
        activation,
    };
    ToastNotificationManager::CreateToastNotifierWithId(&HSTRING::from(APP_USER_MODEL_ID))?
        .Show(&toast.notification)?;
    Ok(toast)
}

pub fn watch(app: &AppHandle) -> impl FnMut(&Result<(&'static str, Value), String>, bool) {
    let initialized = unsafe { RoInitialize(RO_INIT_MULTITHREADED) }.is_ok();
    let app = app.clone();
    let mut previous = None;
    let mut alerted = None;
    let mut connected = false;
    let mut active_toast = None;
    let mut last_app_warning: Option<Instant> = None;
    move |status, russian| {
        let problem = match status {
            Ok((pipe, value)) if *pipe != DRY_PIPE => {
                connected = true;
                Problem::from_status(value)
            }
            Err(error) if error == ACCESS_DENIED => Some(Problem::Access),
            Err(_) if connected => Some(Problem::Service),
            _ => None,
        };
        if problem.is_none() {
            alerted = None;
        }
        let confirmed = problem.is_some() && previous == problem;
        previous = problem;
        let already_reported = alerted == problem
            || alerted == Some(Problem::AppsClosed) && problem == Some(Problem::Connection);
        if !initialized || !confirmed || already_reported || !ENABLED.load(Ordering::Relaxed) {
            return;
        }
        let hidden = app.get_webview_window("main").is_some_and(|window| {
            !window.is_visible().unwrap_or(true) || window.is_minimized().unwrap_or(false)
        });
        let closed_apps = problem == Some(Problem::AppsClosed);
        let too_soon = closed_apps
            && last_app_warning.is_some_and(|at| at.elapsed() < Duration::from_secs(60));
        if (hidden || closed_apps) && !too_soon {
            alerted = problem;
            drop(active_toast.take());
            active_toast = show(&app, problem.unwrap(), russian).ok();
            if closed_apps && active_toast.is_some() {
                last_app_warning = Some(Instant::now());
            }
        }
    }
}
