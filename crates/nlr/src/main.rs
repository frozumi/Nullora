use nullora_policy::Policy;
use std::process::ExitCode;

const NOTICE: &str = "\
Nullora Copyright (C) 2026 Nullora contributors

This program comes with ABSOLUTELY NO WARRANTY. This is free software, and you are welcome to
redistribute it under the terms of the GNU General Public License, version 3 or (at your option)
any later version. See the LICENSE file or <https://www.gnu.org/licenses/gpl-3.0.html>.

Программа поставляется БЕЗ КАКИХ-ЛИБО ГАРАНТИЙ. Это свободная программа: её можно распространять
и изменять на условиях GNU GPL версии 3 или любой более поздней версии.

Nullora не связана с Anthropic, Happ или Microsoft. Условия: DISCLAIMER.md, данные: PRIVACY.md.";

const USAGE: &str = "\
nlr — Nullora из командной строки

  nlr status                    состояние защиты (через службу)
  nlr check                     одна ручная проверка VPN (состояние не меняется)
  nlr pause [минуты]            пауза защиты (без числа — до перезагрузки)
  nlr resume                    снять паузу
  nlr protect-now               включить защиту сразу (после паузы без VPN)
  nlr lockdown | unlock         карантин Claude / снять карантин
  nlr setup-done                завершить первую настройку: поставить правила
  nlr release --confirm         «Снять правила» через службу
  nlr log [N]                   последние записи журнала службы (по умолчанию 20)
  nlr policy default            политика по умолчанию (JSON)
  nlr policy check <файл>       проверить файл политики
  nlr policy show               политика, с которой работает служба
  nlr emergency-release --confirm   закрыть программы из пузырей и снять ограничения (права администратора)
  nlr panic-release --confirm       снять ограничения вручную (права администратора)
  nlr license                   лицензия и правовая информация

Nullora Copyright (C) 2026 Nullora contributors. Без каких-либо гарантий; свободная программа по GPL-3.0-or-later.";

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let words: Vec<&str> = args.iter().map(String::as_str).collect();
    #[cfg(windows)]
    if matches!(words.as_slice(), ["emergency-release", ..]) {
        return match emergency_release(&words) {
            Ok(()) => ExitCode::SUCCESS,
            Err(error) => {
                eprintln!("{error}");
                let code = match error.as_str() {
                    nullora_svc::recovery::APPS_RUNNING => nullora_svc::recovery::APPS_RUNNING_EXIT,
                    nullora_svc::recovery::POLICY_UNAVAILABLE => {
                        nullora_svc::recovery::POLICY_UNAVAILABLE_EXIT
                    }
                    _ => 1,
                };
                ExitCode::from(code)
            }
        };
    }
    match run(&words) {
        Ok(()) => ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("ошибка: {e}");
            ExitCode::FAILURE
        }
    }
}

fn run(words: &[&str]) -> Result<(), String> {
    match words {
        [] | ["--help"] | ["-h"] => {
            println!("{USAGE}");
            Ok(())
        }
        ["license"] | ["--version"] | ["-V"] => {
            println!("nlr {}\n\n{NOTICE}", env!("CARGO_PKG_VERSION"));
            Ok(())
        }
        ["policy", "default"] => {
            println!("{}", Policy::default().to_json());
            Ok(())
        }
        ["policy", "check", file] => policy_check(file),
        ["panic-release", "--confirm"] => panic_release(true),
        ["panic-release", ..] => {
            Err("это снимет всю защиту Nullora. Повторите ровно с --confirm".into())
        }
        ["release", "--confirm"] => service_command(words),
        ["release", ..] => Err("это снимет защиту. Повторите ровно с --confirm".into()),
        _ => service_command(words),
    }
}

fn policy_check(file: &str) -> Result<(), String> {
    let bytes = std::fs::read(file).map_err(|e| format!("{file}: {e}"))?;
    let policy = Policy::from_json(&bytes).map_err(|e| e.to_string())?;
    policy.validate().map_err(|errors| {
        errors
            .iter()
            .map(|e| format!("  • {e}"))
            .collect::<Vec<_>>()
            .join("\n")
    })?;
    println!("политика в порядке");
    Ok(())
}

fn describe(s: &serde_json::Value) -> String {
    let get = |k: &str| s.get(k).cloned().unwrap_or_default();
    let state = get("state").as_str().unwrap_or("?").to_string();
    let words = match state.as_str() {
        "OK" if s["dryRun"].as_bool() == Some(true) => "состояние модели, не действующая защита",
        "OK" if s.pointer("/rules/verified").and_then(|v| v.as_bool()) != Some(true) => {
            "режим включён, правила не подтверждены"
        }
        "OK" if s
            .pointer("/rules/filters")
            .and_then(|v| v.as_u64())
            .unwrap_or(0)
            == 0 =>
        {
            "режим включён, действующих фильтров нет"
        }
        "OK" => "режим включён, правила подтверждены",
        "DOWN" => "соединение с VPN пропало",
        "OFF" => "туннель VPN выключен",
        "PAUSED" => "сетевые ограничения на паузе",
        "PORTAL" => "окно для входа в Wi-Fi",
        "CHECKING" => "проверка новых правил",
        "SETUP" => "нужна настройка",
        "STALE" => "туннель сменился — подтвердите",
        "BREACH" => "правила изменили извне — восстанавливаю",
        "LOCKDOWN" => "карантин для программ в пузырях",
        "NOCTRL" => "нет связи с контроллером",
        _ => "неизвестно",
    };
    let mut out = format!("{state}: {words}");
    if get("dryRun").as_bool() == Some(true) {
        out.push_str("\n  режим DRY-RUN: правила и заморозка не применяются");
    }
    if let Some(r) = get("setupReason").as_str() {
        out.push_str(&format!("\n  причина настройки: {r}"));
    }
    if let Some(t) = s.pointer("/tunnel/alias").and_then(|v| v.as_str()) {
        out.push_str(&format!("\n  туннель: {t}"));
    } else {
        out.push_str("\n  туннель: не найден");
    }
    if s["checksEnabled"].as_bool() == Some(false) {
        out.push_str("\n  внешние проверки связи выключены");
    } else if let Some(c) = s.get("lastCheck").filter(|c| !c.is_null()) {
        let ok = c["ok"].as_bool() == Some(true) && c["viaTunnel"].as_bool() == Some(true);
        out.push_str(&format!(
            "\n  последняя проверка: {} ({} мс, {} с назад){}",
            if ok {
                "адрес ответил через туннель"
            } else {
                "не прошла"
            },
            c["ms"],
            c["agoS"],
            c["error"]
                .as_str()
                .map(|e| format!(" — {e}"))
                .unwrap_or_default()
        ));
    }
    if let Some(n) = s.pointer("/pauseLeftS").and_then(|v| v.as_u64()) {
        out.push_str(&format!("\n  до конца паузы: {} мин {} с", n / 60, n % 60));
    }
    out.push_str(&format!(
        "\n  правила: {} ({} фильтров)\n  программ в пузыре: {}, заморожено: {}",
        s.pointer("/rules/set")
            .and_then(|v| v.as_str())
            .unwrap_or("?"),
        s.pointer("/rules/filters")
            .unwrap_or(&serde_json::Value::Null),
        s.pointer("/bubble/processes")
            .and_then(|v| v.as_array())
            .map_or(0, Vec::len),
        s.pointer("/bubble/frozen")
            .unwrap_or(&serde_json::Value::Null),
    ));
    if s.pointer("/rules/verified").and_then(|v| v.as_bool()) != Some(true) {
        out.push_str("\n  проверка правил: не подтверждена");
    }
    out
}

fn confirmed_check(data: &serde_json::Value, dry_run: bool) -> bool {
    !dry_run && data["ok"].as_bool() == Some(true) && data["viaTunnel"].as_bool() == Some(true)
}

#[cfg(windows)]
fn service_command(words: &[&str]) -> Result<(), String> {
    use nullora_svc::api::{call, Request};
    let req = match words {
        ["status"] => Request::Status,
        ["check"] => Request::Check,
        ["pause"] => Request::Pause { minutes: None },
        ["pause", m] => Request::Pause {
            minutes: Some(
                m.parse()
                    .map_err(|_| format!("минуты: нужно число, получено «{m}»"))?,
            ),
        },
        ["resume"] => Request::Resume,
        ["protect-now"] => Request::ProtectNow,
        ["lockdown"] => Request::Lockdown,
        ["unlock"] => Request::Unlock,
        ["setup-done"] => Request::SetupDone,
        ["release", "--confirm"] => Request::Release,
        ["log", rest @ ..] => {
            let n: usize = rest.first().and_then(|v| v.parse().ok()).unwrap_or(20);
            let (_, data) = call(&Request::Log { since: 0 })?;
            let entries = data.as_array().cloned().unwrap_or_default();
            for e in entries.iter().rev().take(n).rev() {
                println!(
                    "{:<6} {:<16} {}",
                    e["level"].as_str().unwrap_or(""),
                    e["code"].as_str().unwrap_or(""),
                    e["text"].as_str().unwrap_or("")
                );
            }
            return Ok(());
        }
        ["policy", "show"] => {
            let (_, data) = call(&Request::PolicyGet)?;
            println!(
                "{}",
                serde_json::to_string_pretty(&data).unwrap_or_default()
            );
            return Ok(());
        }
        _ => return Err(format!("непонятная команда\n\n{USAGE}")),
    };
    let (pipe, data) = call(&req)?;
    if req == Request::Check {
        let dry_run = pipe == nullora_svc::api::DRY_PIPE;
        let ok = confirmed_check(&data, dry_run);
        let message = match (ok, dry_run, data["error"].as_str()) {
            (true, _, _) => "проверочный адрес ответил через туннель",
            (_, true, _) => "DRY-RUN: результат модели не подтверждает реальное соединение",
            (_, _, Some("checks disabled")) => "внешние проверки связи выключены",
            _ => "адрес не подтверждён через туннель",
        };
        println!(
            "проверка: {} за {} мс{}",
            message,
            data["ms"],
            data["error"]
                .as_str()
                .map(|e| format!(" — {e}"))
                .unwrap_or_default()
        );
        if !ok {
            return Err("Проверка VPN не подтверждена".into());
        }
    } else {
        println!("{}", describe(&data));
    }
    if pipe == nullora_svc::api::DRY_PIPE {
        println!("  (ответила служба в режиме dry-run)");
    }
    Ok(())
}

#[cfg(windows)]
fn panic_release(confirmed: bool) -> Result<(), String> {
    if !confirmed {
        return Err("это снимет всю защиту Nullora. Повторите с --confirm".into());
    }
    let layout = nullora_install::Layout::system().map_err(|e| e.to_string())?;
    let removed =
        nullora_install::flow::emergency_release(&nullora_install::WinHost::system(), &layout)?;
    println!("Сняты правила Nullora ({removed}). Защиту можно включить заново после восстановления связи.");
    Ok(())
}

#[cfg(windows)]
fn emergency_release(words: &[&str]) -> Result<(), String> {
    use nullora_svc::recovery;
    use nullora_win::recovery_report;

    let report = match words {
        ["emergency-release", "--confirm"] => None,
        ["emergency-release", "--confirm", "--report", token]
            if recovery_report::valid_token(token) =>
        {
            Some(*token)
        }
        _ => return Err("Confirm emergency recovery with --confirm.".into()),
    };
    if !nullora_win::identity::current_is_admin() {
        return Err("Run emergency recovery as a Windows administrator.".into());
    }
    let layout = nullora_install::Layout::system().map_err(|e| e.to_string())?;
    let host = nullora_install::WinHost::system();
    let mut closed = recovery::ClosedApps::default();
    let removed = nullora_install::flow::emergency_release_after(&host, &layout, || {
        let bytes = std::fs::read(layout.data_dir.join("policy.json"))
            .map_err(|_| recovery::POLICY_UNAVAILABLE)?;
        let policy = Policy::from_json(&bytes).map_err(|_| recovery::POLICY_UNAVAILABLE)?;
        closed = recovery::close_bubble_apps(&policy).map_err(|_| recovery::APPS_RUNNING)?;
        Ok(())
    })?;
    if let Some(token) = report {
        let result = serde_json::to_vec(&closed)
            .map_err(std::io::Error::other)
            .and_then(|data| recovery_report::write(token, &data));
        if let Err(error) = result {
            eprintln!("Recovery report unavailable: {error}");
        }
    }
    println!("Nullora restrictions removed ({removed} rules).");
    Ok(())
}

#[cfg(not(windows))]
fn service_command(_: &[&str]) -> Result<(), String> {
    Err("только в Windows".into())
}

#[cfg(not(windows))]
fn panic_release(_: bool) -> Result<(), String> {
    Err("только в Windows".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dangerous_commands_need_confirm() {
        assert!(run(&["panic-release"]).unwrap_err().contains("--confirm"));
        assert!(run(&["release"]).unwrap_err().contains("--confirm"));
        // Extra arguments never authorize a real recovery or release.
        assert!(run(&["panic-release", "--confirm", "extra"])
            .unwrap_err()
            .contains("--confirm"));
        assert!(run(&["release", "extra", "--confirm"])
            .unwrap_err()
            .contains("--confirm"));
        #[cfg(windows)]
        assert!(emergency_release(&["emergency-release"])
            .unwrap_err()
            .contains("--confirm"));
    }

    #[test]
    fn unknown_command_shows_usage() {
        assert!(run(&["frobnicate"]).unwrap_err().contains("nlr policy"));
        assert!(run(&["pause", "x"]).unwrap_err().contains("число"));
    }

    #[test]
    fn status_text_names_the_state_and_dry_run() {
        let s = serde_json::json!({
            "state": "DOWN", "dryRun": true, "tunnel": null,
            "rules": {"set": "normal", "filters": 20}, "bubble": {"processes": [], "frozen": 0}
        });
        let t = describe(&s);
        assert!(t.contains("с VPN пропало") && t.contains("DRY-RUN") && t.contains("не найден"));
    }

    #[test]
    fn status_does_not_claim_confirmation_from_state_alone() {
        let mut status = serde_json::json!({"state":"OK","dryRun":false,"rules":{"set":"normal","filters":20,"verified":null}});
        assert!(describe(&status).contains("правила не подтверждены"));
        status["rules"]["verified"] = serde_json::json!(true);
        status["rules"]["filters"] = serde_json::json!(0);
        assert!(describe(&status).contains("действующих фильтров нет"));
        status["rules"]["filters"] = serde_json::json!(20);
        assert!(describe(&status).contains("правила подтверждены"));
        status["dryRun"] = serde_json::json!(true);
        assert!(describe(&status).contains("не действующая защита"));
    }

    #[test]
    fn check_requires_real_verified_tunnel() {
        let yes = serde_json::json!({"ok":true,"viaTunnel":true});
        assert!(confirmed_check(&yes, false));
        assert!(!confirmed_check(&yes, true));
        assert!(!confirmed_check(
            &serde_json::json!({"ok":true,"viaTunnel":false}),
            false
        ));
        assert!(!confirmed_check(
            &serde_json::json!({"ok":false,"viaTunnel":true}),
            false
        ));
        assert!(!confirmed_check(&serde_json::json!({}), false));
    }

    #[test]
    fn policy_check_reports_problems() {
        let dir = std::env::temp_dir().join(format!("nlr-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let good = dir.join("good.json");
        std::fs::write(&good, Policy::default().to_json()).unwrap();
        assert!(policy_check(good.to_str().unwrap()).is_ok());
        let bad = dir.join("bad.json");
        std::fs::write(&bad, r#"{"pauseDefaultMin": 7}"#).unwrap();
        assert!(policy_check(bad.to_str().unwrap()).is_err());
        std::fs::remove_dir_all(&dir).ok();
    }
}
