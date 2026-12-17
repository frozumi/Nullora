use std::process::ExitCode;

const USAGE: &str = "\
nullora-svc — служба Nullora

  console --dry-run   вся служба в окне, но БЕЗ правил и заморозки (безопасно, без прав администратора)
  console             то же с настоящими правилами (нужны права администратора)
  install             зарегистрировать службу Windows (автозапуск, LocalSystem)
  start | stop        запустить / остановить службу
  uninstall           удалить службу (правила остаются; снять их: nlr panic-release --confirm)
  service             точка входа для диспетчера служб, вручную не вызывается

Nullora Copyright (C) 2026 Nullora contributors. Без каких-либо гарантий; свободная программа по GPL-3.0-or-later.";

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let words: Vec<&str> = args.iter().map(String::as_str).collect();
    match run(&words) {
        Ok(()) => ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("ошибка: {e}");
            ExitCode::FAILURE
        }
    }
}

fn under_root(exe: &str, root: &str) -> bool {
    let root = root.trim_end_matches('\\').to_lowercase();
    !root.is_empty() && exe.to_lowercase().starts_with(&format!("{root}\\"))
}

#[cfg(windows)]
fn in_program_files(exe: &std::path::Path) -> bool {
    let exe = exe.to_string_lossy();
    ["ProgramFiles", "ProgramW6432"]
        .iter()
        .filter_map(|key| std::env::var(key).ok())
        .any(|root| under_root(&exe, &root))
}

#[cfg(not(windows))]
fn run(_: &[&str]) -> Result<(), String> {
    Err("служба работает только в Windows".into())
}

#[cfg(windows)]
fn run(words: &[&str]) -> Result<(), String> {
    use nullora_svc::daemon::{self, Options};
    use nullora_win::service;
    use nullora_win::service::NAME;
    let e = |e: std::io::Error| e.to_string();
    match words {
        ["console", rest @ ..] => {
            let opts = if rest.contains(&"--dry-run") {
                Options::dry_run()
            } else {
                Options::service()
            };
            println!(
                "Nullora {}: журнал в {}\\log\\service.log, Ctrl+C — остановить",
                if opts.dry {
                    "DRY-RUN"
                } else {
                    "служба в консоли"
                },
                opts.data_dir.display()
            );
            let (tx, rx) = std::sync::mpsc::channel();
            nullora_win::console::on_stop(tx).map_err(e)?;
            daemon::run(opts, rx)
        }
        ["service"] => {
            service::run(NAME, |stop| daemon::run(Options::service(), stop).is_ok()).map_err(e)
        }
        ["install"] => {
            let exe = std::env::current_exe().map_err(e)?;
            if !in_program_files(&exe) {
                return Err(format!(
                    "служба работает от имени LocalSystem и должна лежать в Program Files, а не в {}; используйте packaging\\install.ps1",
                    exe.display()
                ));
            }
            service::install(
                NAME,
                service::DISPLAY,
                service::DESCRIPTION,
                &format!("\"{}\" service", exe.display()),
            )
            .map_err(e)?;
            println!("служба Nullora установлена; запустите: nullora-svc start");
            Ok(())
        }
        ["start"] => service::start(NAME).map_err(e),
        ["stop"] => service::stop(NAME).map_err(e),
        ["uninstall"] => {
            service::uninstall(NAME).map_err(e)?;
            println!("служба удалена; правила WFP остаются, пока их не снимет nlr panic-release --confirm");
            Ok(())
        }
        _ => {
            println!("{USAGE}");
            Ok(())
        }
    }
}

#[cfg(test)]
mod tests {
    use super::under_root;

    #[test]
    fn only_paths_inside_the_root_count() {
        assert!(under_root(
            r"C:\Program Files\Nullora\nullora-svc.exe",
            r"C:\Program Files"
        ));
        assert!(under_root(
            r"c:\program files\Nullora\a.exe",
            "C:\\PROGRAM FILES\\"
        ));
        assert!(!under_root(
            r"C:\Program Files (x86)\a.exe",
            r"C:\Program Files"
        ));
        assert!(!under_root(
            r"C:\Users\x\Downloads\a.exe",
            r"C:\Program Files"
        ));
        assert!(!under_root(r"C:\Program Files\a.exe", ""));
    }
}
