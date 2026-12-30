#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

// Windows installer/PE metadata uses a numeric core. The app's identity must
// retain its prerelease suffix so future stable 2.0.0 is offered, not "current".
const DISPLAY_VERSION: &str = concat!(env!("CARGO_PKG_VERSION"), "-beta.4");
mod connection_input;
mod connection_vault;
mod connections;
mod discover;
mod discovery_model;
mod font_cache;
mod font_model;
mod fonts;
mod notifications;
mod presentation;
mod recovery;
mod reopen_plan;
mod scan;
mod updates;

use nullora_svc::api::{self, Request};
use nullora_win::autostart;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::io::Read;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;
use tauri::image::Image;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIcon, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, State, WebviewWindowBuilder, WindowEvent};

const TRAY_POLL: Duration = Duration::from_secs(2);
const TRAY_LABELS_EN: [&str; 6] = [
    "Open Nullora",
    "Check VPN",
    "Pause for 15 minutes",
    "Resume protection",
    "Emergency release…",
    "Exit (keep protection on)",
];
const TRAY_LABELS_RU: [&str; 6] = [
    "Открыть Nullora",
    "Проверить VPN",
    "Пауза 15 минут",
    "Снять паузу",
    "Аварийное отключение…",
    "Выйти (защита остаётся)",
];
static TRAY_RUSSIAN: AtomicBool = AtomicBool::new(false);

struct TrayMenu([MenuItem<tauri::Wry>; 6]);

macro_rules! face {
    ($name:literal) => {
        include_bytes!(concat!(
            "../../../assets/brand/tray/dark-taskbar/png/nullora-tray-",
            $name,
            "-32.png"
        ))
    };
}

fn face_png(face: &str) -> &'static [u8] {
    match face {
        "ok" => face!("ok"),
        "checking" => face!("checking"),
        "down" => face!("down"),
        "paused" => face!("paused"),
        "lockdown" => face!("lockdown"),
        "breach" => face!("breach"),
        "off" => face!("off"),
        _ => face!("warn"),
    }
}

fn state_words(state: &str) -> &'static str {
    let (en, ru) = match state {
        "OK" => ("Protection is on", "Защита включена"),
        "DOWN" => ("VPN connection lost", "Соединение с VPN потеряно"),
        "OFF" => ("VPN is off", "VPN выключен"),
        "PAUSED" => ("Paused", "Пауза"),
        "PORTAL" => ("Wi-Fi sign-in", "Вход в Wi-Fi"),
        "CHECKING" => ("Checking rules", "Проверка правил"),
        "SETUP" => ("Setup needed", "Нужна настройка"),
        "STALE" => ("Tunnel changed", "Туннель сменился"),
        "BREACH" => ("Restoring rules", "Правила восстанавливаются"),
        "LOCKDOWN" => ("Quarantine", "Карантин"),
        _ => ("Service unavailable", "Нет связи со службой"),
    };
    if TRAY_RUSSIAN.load(Ordering::Relaxed) {
        ru
    } else {
        en
    }
}

#[tauri::command]
fn set_tray_language(language: String, menu: State<'_, TrayMenu>) -> Result<(), String> {
    let russian = language == "ru";
    let labels = if russian {
        TRAY_LABELS_RU
    } else {
        TRAY_LABELS_EN
    };
    for (item, label) in menu.inner().0.iter().zip(labels) {
        item.set_text(label).map_err(|error| error.to_string())?;
    }
    TRAY_RUSSIAN.store(russian, Ordering::Relaxed);
    Ok(())
}

#[tauri::command]
async fn svc(req: Value) -> Result<Value, String> {
    let req: Request = serde_json::from_value(req).map_err(|e| format!("bad request: {e}"))?;
    tauri::async_runtime::spawn_blocking(move || api::call(&req))
        .await
        .map_err(|e| e.to_string())?
        .map(|(pipe, data)| json!({ "pipe": pipe, "data": data }))
}

#[tauri::command]
async fn scan_system() -> Value {
    tauri::async_runtime::spawn_blocking(scan::scan)
        .await
        .unwrap_or_else(|_| json!({ "error": "scan failed" }))
}

#[tauri::command]
async fn quick_vpn_check() -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(scan::active_tunnels)
        .await
        .map_err(|error| error.to_string())?
        .map_err(|error| error.to_string())
}

#[tauri::command]
async fn discover(query: String) -> Value {
    tauri::async_runtime::spawn_blocking(move || discover::find(&query))
        .await
        .unwrap_or_else(|_| discover::search_failed())
}

#[tauri::command]
async fn running_apps() -> Vec<Value> {
    tauri::async_runtime::spawn_blocking(discover::running)
        .await
        .unwrap_or_else(|_| vec![json!({"hidden":0,"incomplete":true})])
}

#[tauri::command]
async fn check_app_path(path: String) -> Value {
    tauri::async_runtime::spawn_blocking(move || discover::inspect(&path))
        .await
        .unwrap_or_else(|_| discover::check_unknown())
}

#[tauri::command]
async fn check_app_paths(paths: Vec<String>) -> Value {
    tauri::async_runtime::spawn_blocking(move || discover::inspect_many(&paths))
        .await
        .unwrap_or_else(|_| json!({"status":"error","results":[]}))
}

// Renderer IPC and native WM_CLOSE/WM_COPYDATA are different message streams.
// A previously visible renderer may deliver Quit after the user hid AND opened
// the same HWND again. The original view ticket is checked at the actual action
// on the UI thread; neither current visibility nor worker-receipt time alone
// can authorize an earlier gesture. This is UI-only; tray Quit stays independent.
async fn window_depart(
    window: tauri::WebviewWindow,
    ticket: String,
    quit: bool,
) -> Result<(), String> {
    if window.label() != "main" {
        return Err("window:stale".into());
    }
    let (result, mut reply) = tauri::async_runtime::channel(1);
    let w = window.clone();
    window
        .run_on_main_thread(move || {
            let gate = w.state::<presentation::FirstPresentation>();
            if !gate.accepts(&ticket)
                || !w.is_visible().unwrap_or(false)
                || w.is_minimized().unwrap_or(true)
                || !gate.accepts(&ticket)
            {
                let _ = result.try_send(Err("window:stale".into()));
                return;
            }
            if quit {
                let _ = result.try_send(Ok(()));
                w.app_handle().exit(0);
            } else {
                let next = gate.dismiss();
                let hidden = w.hide().map_err(|_| "window:hide".to_string());
                if hidden.is_ok() {
                    w.emit(
                        "window-dismissed",
                        json!({"kind":"caption-hide","ticket":next}),
                    )
                    .ok();
                } else {
                    w.emit("window-presented", json!({"kind":"focus","ticket":next}))
                        .ok();
                }
                let _ = result.try_send(hidden);
            }
        })
        .map_err(|_| "window:closed".to_string())?;
    reply
        .recv()
        .await
        .unwrap_or_else(|| Err("window:closed".into()))
}

#[tauri::command]
async fn exit_app(window: tauri::WebviewWindow, ticket: String) -> Result<(), String> {
    window_depart(window, ticket, true).await
}

#[tauri::command]
async fn window_hide(window: tauri::WebviewWindow, ticket: String) -> Result<(), String> {
    window_depart(window, ticket, false).await
}

#[tauri::command]
fn run_at_login() -> bool {
    autostart::enabled()
}

#[tauri::command]
fn set_run_at_login(enabled: bool) -> Result<bool, String> {
    let result = if enabled {
        std::env::current_exe().and_then(|path| autostart::enable(&path))
    } else {
        autostart::disable()
    };
    result.map(|_| enabled).map_err(|error| error.to_string())
}

#[tauri::command]
async fn build_info() -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let exe = std::env::current_exe()?;
        let mut file = std::fs::File::open(&exe)?;
        let mut sha = Sha256::new();
        let mut block = [0; 32 * 1024];
        loop {
            let size = file.read(&mut block)?;
            if size == 0 {
                break;
            }
            sha.update(&block[..size]);
        }
        let signature = |path: &std::path::Path| {
            use nullora_win::sysinfo::Signature;
            match nullora_win::sysinfo::signature(path) {
                Signature::Valid => "valid",
                Signature::Unsigned => "unsigned",
                Signature::Invalid => "invalid",
            }
        };
        let svc = exe.with_file_name("nullora-svc.exe");
        Ok::<Value, std::io::Error>(json!({
            "version": DISPLAY_VERSION,
            "license": env!("CARGO_PKG_LICENSE"),
            "date": option_env!("NULLORA_BUILD_DATE"),
            "commit": option_env!("NULLORA_BUILD_COMMIT"),
            "sourceModified": option_env!("NULLORA_BUILD_DIRTY") == Some("true"),
            "sha256": sha.finalize().iter().map(|byte| format!("{byte:02x}")).collect::<String>(),
            "signature": signature(&exe),
            "serviceSignature": svc.is_file().then(|| signature(&svc)),
        }))
    })
    .await
    .map_err(|e| e.to_string())?
    .map_err(|e| e.to_string())
}

fn present_window(w: &tauri::WebviewWindow) {
    w.show().ok();
    w.unminimize().ok();
    w.set_focus().ok();
}

fn show_main(app: &AppHandle) {
    // Tray and second-instance callbacks may arrive on different threads.
    // Order visibility, gate mutation and decoration events with OS CloseRequested.
    let handle = app.clone();
    app.run_on_main_thread(move || {
        if let Some(w) = handle.get_webview_window("main") {
            let gate = handle.state::<presentation::FirstPresentation>();
            let first = gate.take();
            let restored = !w.is_visible().unwrap_or(true) || w.is_minimized().unwrap_or(false);
            let ticket = gate.open();
            present_window(&w);
            let kind = if first {
                "cold"
            } else if restored {
                "restore"
            } else {
                "focus"
            };
            // A later explicit Open while visible cancels older departure but
            // doesn't replay the entry animation.
            w.emit("window-presented", json!({"kind":kind,"ticket":ticket}))
                .ok();
        } else {
            // single-instance's WM_COPYDATA can reenter the UI thread while
            // WebView creation is still pumping messages. Honor explicit Open
            // as soon as the new window is registered.
            handle
                .state::<presentation::FirstPresentation>()
                .request_open();
        }
    })
    .ok();
}

/// The original HTML mark is laid out; no service or preference is consulted
/// by this command. An autostart-hidden or manually dismissed window stays hidden.
#[tauri::command]
fn window_shell_ready(window: tauri::WebviewWindow) -> Result<String, String> {
    if window.label() != "main" {
        return Err("window:stale".into());
    }
    // Order the gate transition and the actual show with OS close/restore.
    // If dispatching fails while shutting down, do not show from a worker.
    let w = window.clone();
    window
        .run_on_main_thread(move || {
            let gate = w.state::<presentation::FirstPresentation>();
            if gate.take() {
                let ticket = gate.ticket();
                present_window(&w);
                w.emit("window-presented", json!({"kind":"cold","ticket":ticket}))
                    .ok();
            }
        })
        .map_err(|_| "window:closed".to_string())?;
    // Also repair a missed event after a reload, delayed bridge registration
    // or explicit Open that occurred before the original page was ready.
    Ok(window.state::<presentation::FirstPresentation>().ticket())
}

fn send(req: Request) {
    std::thread::spawn(move || {
        if let Err(e) = api::call(&req) {
            eprintln!("tray command failed: {e}");
        }
    });
}

fn watch_tray(tray: TrayIcon) {
    std::thread::spawn(move || {
        let mut shown = String::new();
        let mut notify = notifications::watch(tray.app_handle());
        loop {
            let reply = api::call(&Request::Status);
            notify(&reply, TRAY_RUSSIAN.load(Ordering::Relaxed));
            let (face, tip) = match reply {
                Ok((pipe, s)) => {
                    let state = s["state"].as_str().unwrap_or("NOCTRL").to_string();
                    let dry = if pipe == api::DRY_PIPE {
                        " (dry-run)"
                    } else {
                        ""
                    };
                    (
                        s["face"].as_str().unwrap_or("warn").to_string(),
                        format!("Nullora — {}{dry}", state_words(&state)),
                    )
                }
                Err(_) => (
                    "warn".into(),
                    format!("Nullora — {}", state_words("NOCTRL")),
                ),
            };
            let key = format!("{face}|{tip}");
            if key != shown {
                if let Ok(img) = Image::from_bytes(face_png(&face)) {
                    tray.set_icon(Some(img)).ok();
                }
                tray.set_tooltip(Some(&tip)).ok();
                shown = key;
            }
            std::thread::sleep(TRAY_POLL);
        }
    });
}

fn build_tray(app: &AppHandle) -> tauri::Result<TrayIcon> {
    let [open, check, pause, resume, recovery, quit] = TRAY_LABELS_EN;
    let open = MenuItem::with_id(app, "open", open, true, None::<&str>)?;
    let check = MenuItem::with_id(app, "check", check, true, None::<&str>)?;
    let pause = MenuItem::with_id(app, "pause", pause, true, None::<&str>)?;
    let resume = MenuItem::with_id(app, "resume", resume, true, None::<&str>)?;
    let recovery = MenuItem::with_id(app, "recovery", recovery, true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", quit, true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(
        app,
        &[&open, &check, &pause, &resume, &recovery, &sep, &quit],
    )?;
    app.manage(TrayMenu([open, check, pause, resume, recovery, quit]));
    TrayIconBuilder::with_id("main")
        .icon(Image::from_bytes(face_png("warn"))?)
        .tooltip("Nullora")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => show_main(app),
            "check" => send(Request::Check),
            "pause" => send(Request::Pause { minutes: Some(15) }),
            "resume" => send(Request::Resume),
            "recovery" => {
                show_main(app);
                app.emit_to("main", "tray-problem", "recovery").ok();
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main(tray.app_handle());
            }
        })
        .build(app)
}

fn main() {
    notifications::set_app_identity();
    let start_hidden = std::env::args_os()
        .skip(1)
        .any(|arg| arg == autostart::HIDDEN_ARG);
    tauri::Builder::default()
        .manage(presentation::FirstPresentation::new(start_hidden))
        .plugin(tauri_plugin_single_instance::init(|app, args, _| {
            if !args.iter().skip(1).any(|arg| arg == autostart::HIDDEN_ARG) {
                show_main(app);
            }
        }))
        .invoke_handler(tauri::generate_handler![
            svc,
            connections::connection_profile_preflight,
            connections::connection_catalog,
            connections::connection_import_preview,
            connections::connection_import_commit,
            connections::connection_import_cancel,
            connections::connection_remove_profile,
            connections::connection_rename_profile,
            recovery::emergency_release,
            recovery::reopen_outage_apps,
            set_tray_language,
            notifications::set_tray_notifications,
            scan_system,
            quick_vpn_check,
            discover,
            running_apps,
            check_app_path,
            check_app_paths,
            exit_app,
            window_hide,
            window_shell_ready,
            run_at_login,
            set_run_at_login,
            build_info,
            fonts::font_cache_status,
            fonts::download_font,
            fonts::font_bytes,
            updates::check_for_updates,
            updates::open_update_release
        ])
        .setup(move |app| {
            let tray = build_tray(app.handle())?;
            watch_tray(tray);
            let window = app
                .config()
                .app
                .windows
                .iter()
                .find(|window| window.label == "main")
                .ok_or_else(|| std::io::Error::other("Missing main window configuration"))?;
            WebviewWindowBuilder::from_config(app.handle(), window)?.build()?;
            if app
                .state::<presentation::FirstPresentation>()
                .take_open_request()
            {
                show_main(app.handle());
            }
            if !start_hidden {
                // A failed/slow WebView must not leave the window permanently hidden.
                // Serialize visibility work on the UI thread; a tray/second-instance
                // open or an OS close can consume this one-shot gate first.
                let handle = app.handle().clone();
                std::thread::spawn(move || {
                    std::thread::sleep(Duration::from_millis(1400));
                    let app = handle.clone();
                    handle
                        .run_on_main_thread(move || {
                            if let Some(w) = app.get_webview_window("main") {
                                let gate = app.state::<presentation::FirstPresentation>();
                                if gate.take() {
                                    let ticket = gate.ticket();
                                    present_window(&w);
                                    w.emit(
                                        "window-presented",
                                        json!({"kind":"cold","ticket":ticket}),
                                    )
                                    .ok();
                                }
                            }
                        })
                        .ok();
                });
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() != "main" {
                return;
            }
            let gate = window.state::<presentation::FirstPresentation>();
            match event {
                WindowEvent::CloseRequested { api, .. } => {
                    api.prevent_close();
                    let ticket = gate.dismiss();
                    window
                        .emit(
                            "window-dismissed",
                            json!({"kind":"os-hide","ticket":ticket}),
                        )
                        .ok();
                    window.hide().ok();
                }
                WindowEvent::Resized(size) => {
                    // Tao dispatches WM_SIZE even for native minimizing. Keep
                    // its zero-size observation so a rapid restore cannot eat
                    // an earlier minimize in the platform event queue.
                    if size.width == 0 || size.height == 0 {
                        if let Some(ticket) = gate.observe_minimized(true) {
                            window
                                .emit(
                                    "window-dismissed",
                                    json!({"kind":"minimize","ticket":ticket}),
                                )
                                .ok();
                        }
                    }
                    if let Ok(minimized) = window.is_minimized() {
                        if let Some(ticket) = gate.observe_minimized(minimized) {
                            if minimized {
                                window
                                    .emit(
                                        "window-dismissed",
                                        json!({"kind":"minimize","ticket":ticket}),
                                    )
                                    .ok();
                            } else if window.is_visible().unwrap_or(false) {
                                window
                                    .emit(
                                        "window-presented",
                                        json!({"kind":"restore","ticket":ticket}),
                                    )
                                    .ok();
                            }
                        }
                    }
                }
                WindowEvent::Focused(true) => {
                    if let Ok(minimized) = window.is_minimized() {
                        if let Some(ticket) = gate.observe_minimized(minimized) {
                            if !minimized && window.is_visible().unwrap_or(false) {
                                window
                                    .emit(
                                        "window-presented",
                                        json!({"kind":"restore","ticket":ticket}),
                                    )
                                    .ok();
                            }
                        }
                    }
                }
                _ => {}
            }
        })
        .run(tauri::generate_context!())
        .expect("Nullora window failed to start");
}
