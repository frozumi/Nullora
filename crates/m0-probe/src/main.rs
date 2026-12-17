#[cfg(windows)]
use nullora_win::{net, procs};

use std::path::PathBuf;
use std::process::ExitCode;

const USAGE: &str = "\
m0-probe — проверки M0 (docs/M0.md)

Только чтение:
  tree [--root Claude.exe]          дерево процессов с путями (вопрос 7)
  interfaces                        адаптеры и их LUID; помечает похожие на туннель
  plan --app <exe>... [--tun LUID] [--private none|all]
                                    показать фильтры пузыря, ничего не ставя

Меняют сеть (нужен --confirm, динамическая сессия WFP, сами снимаются):
  bubble --app <exe>... --tun LUID [--private none|all] [--seconds 60] --confirm
                                    поставить пузырь (вопрос 5)
  txn --tun LUID [--rounds 1000] --confirm
                                    замены набора одной транзакцией + счёт пакетов (вопрос 2)
  runner-check                      есть ли права на WFP (P8); фильтр только на порт 9 самого прототипа

Ещё не реализовано: canary, etw, forward, boottime.

Nullora Copyright (C) 2026 Nullora contributors. Без каких-либо гарантий; свободная программа по GPL-3.0-or-later.";

const MAX_SECONDS: u64 = 600;

struct Args(Vec<String>);

impl Args {
    fn flag(&self, name: &str) -> bool {
        self.0.iter().any(|a| a == name)
    }
    fn values(&self, name: &str) -> Vec<String> {
        self.0
            .windows(2)
            .filter(|w| w[0] == name)
            .map(|w| w[1].clone())
            .collect()
    }
    fn value(&self, name: &str) -> Option<String> {
        self.values(name).into_iter().next()
    }
    fn number(&self, name: &str, default: u64) -> Result<u64, String> {
        self.value(name)
            .map(|v| {
                v.parse()
                    .map_err(|_| format!("{name}: нужно число, получено «{v}»"))
            })
            .unwrap_or(Ok(default))
    }
}

fn main() -> ExitCode {
    let mut argv: Vec<String> = std::env::args().skip(1).collect();
    if argv.is_empty() || argv[0] == "--help" || argv[0] == "-h" {
        println!("{USAGE}");
        return ExitCode::SUCCESS;
    }
    let cmd = argv.remove(0);
    match run(&cmd, &Args(argv)) {
        Ok(()) => ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("ошибка: {e}");
            ExitCode::FAILURE
        }
    }
}

fn private_nets(args: &Args) -> Result<Vec<nullora_wfp::Net>, String> {
    match args.value("--private").as_deref() {
        None | Some("all") => Ok(nullora_wfp::PRIVATE_ALL.to_vec()),
        Some("none") => Ok(Vec::new()),
        Some(v) => Err(format!("--private: none или all, получено «{v}»")),
    }
}

fn plan_from(args: &Args) -> Result<Vec<nullora_wfp::FilterSpec>, String> {
    let apps = args
        .values("--app")
        .into_iter()
        .map(|a| std::path::absolute(&a).map_err(|e| format!("{a}: {e}")))
        .collect::<Result<Vec<PathBuf>, _>>()?;
    if apps.is_empty() {
        return Err("нужен хотя бы один --app <путь к exe>".into());
    }
    if let Some(missing) = apps.iter().find(|p| !p.is_file()) {
        return Err(format!("нет такого файла: {}", missing.display()));
    }
    let tun = args.number("--tun", 0)?;
    Ok(nullora_wfp::bubble(&apps, tun, &private_nets(args)?))
}

fn print_plan(plan: &[nullora_wfp::FilterSpec]) {
    for f in plan {
        let conds: Vec<String> = f.conds.iter().map(|c| format!("{c:?}")).collect();
        println!(
            "{:<13} вес {:>2}  {:<6}  {:<18}  {}",
            format!("{:?}", f.layer),
            f.weight,
            format!("{:?}", f.action),
            f.name,
            conds.join(" & ")
        );
    }
    println!("всего фильтров: {}", plan.len());
}

#[cfg(not(windows))]
fn run(cmd: &str, args: &Args) -> Result<(), String> {
    match cmd {
        "plan" => {
            print_plan(&plan_from(args)?);
            Ok(())
        }
        _ => Err("эта команда работает только в Windows".into()),
    }
}

#[cfg(windows)]
fn run(cmd: &str, args: &Args) -> Result<(), String> {
    match cmd {
        "tree" => tree(&args.value("--root").unwrap_or_else(|| "Claude.exe".into())),
        "interfaces" => interfaces(),
        "plan" => {
            print_plan(&plan_from(args)?);
            Ok(())
        }
        "bubble" => bubble(args),
        "txn" => txn(args),
        "runner-check" => runner_check(),
        "canary" | "etw" | "forward" | "boottime" => {
            Err(format!("«{cmd}» ещё не реализован в этой сборке"))
        }
        _ => Err(format!("неизвестная команда «{cmd}»\n\n{USAGE}")),
    }
}

#[cfg(windows)]
fn tree(root: &str) -> Result<(), String> {
    use std::collections::{HashMap, HashSet};
    let procs = procs::processes().map_err(|e| e.to_string())?;
    let by_pid: HashMap<u32, &procs::Proc> = procs.iter().map(|p| (p.pid, p)).collect();
    let is_root = |p: &procs::Proc| p.name.eq_ignore_ascii_case(root);
    let roots: Vec<&procs::Proc> = procs
        .iter()
        .filter(|p| is_root(p) && !by_pid.get(&p.ppid).is_some_and(|pp| is_root(pp)))
        .collect();
    if roots.is_empty() {
        println!("процессов «{root}» нет — запустите программу и повторите");
        return Ok(());
    }
    let mut seen = HashSet::new();
    fn walk(p: &procs::Proc, depth: usize, procs: &[procs::Proc], seen: &mut HashSet<u32>) {
        if !seen.insert(p.pid) {
            return;
        }
        let path = procs::image_path(p.pid).unwrap_or_else(|| "(путь закрыт)".into());
        println!("{}{} [{}]  {}", "  ".repeat(depth), p.name, p.pid, path);
        for c in procs.iter().filter(|c| c.ppid == p.pid && c.pid != p.pid) {
            walk(c, depth + 1, procs, seen);
        }
    }
    for r in roots {
        walk(r, 0, &procs, &mut seen);
    }
    println!("\nиздатели и командные строки в этой сборке не читаются");
    Ok(())
}

#[cfg(windows)]
fn interfaces() -> Result<(), String> {
    let list = net::interfaces().map_err(|e| e.to_string())?;
    for i in list.iter().filter(|i| i.up) {
        let mark = if i.looks_like_tun() {
            "← туннель?"
        } else {
            ""
        };
        println!(
            "LUID {:>20}  #{:<3} {:<28} {:<44} {mark}",
            i.luid, i.index, i.alias, i.description
        );
    }
    println!("\nпоказаны только включённые адаптеры; LUID туннеля передайте в --tun");
    Ok(())
}

#[cfg(windows)]
fn open_dynamic() -> Result<nullora_wfp::Engine, String> {
    let e = nullora_wfp::Engine::open(nullora_wfp::Session::Dynamic).map_err(|e| e.to_string())?;
    e.ensure_provider().map_err(|e| e.to_string())?;
    Ok(e)
}

#[cfg(windows)]
fn require_confirm(args: &Args) -> Result<u64, String> {
    if !args.flag("--confirm") {
        return Err("команда меняет сеть: добавьте --confirm (или посмотрите `plan`)".into());
    }
    Ok(args.number("--seconds", 60)?.min(MAX_SECONDS))
}

#[cfg(windows)]
fn bubble(args: &Args) -> Result<(), String> {
    let seconds = require_confirm(args)?;
    if args.value("--tun").is_none() {
        return Err("нужен --tun LUID (см. `interfaces`)".into());
    }
    let plan = plan_from(args)?;
    let engine = open_dynamic()?;
    let ids = engine.apply(&plan).map_err(|e| e.to_string())?;
    println!(
        "пузырь стоит: {} фильтров. Снимется через {seconds} с или при закрытии окна.",
        ids.len()
    );
    std::thread::sleep(std::time::Duration::from_secs(seconds));
    println!("время вышло — сессия закрывается, фильтры снимаются");
    Ok(())
}

#[cfg(windows)]
fn txn(args: &Args) -> Result<(), String> {
    use std::sync::atomic::{AtomicBool, AtomicU64, Ordering::Relaxed};
    use std::time::Instant;
    require_confirm(args)?;
    let tun = args
        .value("--tun")
        .ok_or("нужен --tun LUID (см. `interfaces`)")?
        .parse::<u64>()
        .map_err(|_| "--tun: нужно число")?;
    let rounds = args.number("--rounds", 1000)?;
    let me = std::env::current_exe().map_err(|e| e.to_string())?;
    let plan = nullora_wfp::bubble(&[me], tun, &[]);
    let engine = open_dynamic()?;
    let mut ids = engine.apply(&plan).map_err(|e| e.to_string())?;

    let stop = AtomicBool::new(false);
    let (sent, denied) = (AtomicU64::new(0), AtomicU64::new(0));
    let started = Instant::now();
    std::thread::scope(|s| -> Result<(), String> {
        s.spawn(|| {
            while !stop.load(Relaxed) {
                let ok = std::net::UdpSocket::bind("0.0.0.0:0")
                    .and_then(|u| u.send_to(b"nullora-m0", "192.0.2.1:9"))
                    .is_ok();
                if ok { &sent } else { &denied }.fetch_add(1, Relaxed);
            }
        });
        let swaps = (0..rounds).try_for_each(|_| {
            ids = engine.replace(&ids, &plan).map_err(|e| e.to_string())?;
            Ok::<(), String>(())
        });
        stop.store(true, Relaxed);
        swaps
    })?;
    let ms = started.elapsed().as_secs_f64() * 1000.0;
    println!(
        "замен: {rounds}, в среднем {:.2} мс; UDP мимо туннеля: отправлено {}, запрещено {}",
        ms / rounds.max(1) as f64,
        sent.load(Relaxed),
        denied.load(Relaxed)
    );
    println!(
        "«отправлено» должно быть 0, если маршрут по умолчанию не через туннель; сверяйте с pktmon"
    );
    Ok(())
}

#[cfg(windows)]
fn runner_check() -> Result<(), String> {
    let me = std::env::current_exe().map_err(|e| e.to_string())?;
    let spec = nullora_wfp::FilterSpec {
        name: "runner-check",
        layer: nullora_wfp::Layer::ConnectV4,
        weight: 1,
        action: nullora_wfp::Action::Block,
        conds: vec![nullora_wfp::Cond::App(me), nullora_wfp::Cond::RemotePort(9)],
    };
    let engine = open_dynamic()?;
    let ids = engine.apply(&[spec]).map_err(|e| e.to_string())?;
    let found = engine.our_filters().map_err(|e| e.to_string())?;
    if !found.contains(&ids[0]) {
        return Err("фильтр добавлен, но не найден перечислением".into());
    }
    println!(
        "ok: движок открыт, динамический фильтр добавлен и найден ({} наших)",
        found.len()
    );
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn args(s: &str) -> Args {
        Args(s.split_whitespace().map(String::from).collect())
    }

    #[test]
    fn repeated_values_and_numbers() {
        let a = args("--app a.exe --app b.exe --seconds 5 --confirm");
        assert_eq!(a.values("--app"), ["a.exe", "b.exe"]);
        assert_eq!(a.number("--seconds", 60), Ok(5));
        assert_eq!(a.number("--rounds", 1000), Ok(1000));
        assert!(a.flag("--confirm") && !a.flag("--dry"));
        assert!(args("--tun x").number("--tun", 0).is_err());
    }

    #[test]
    fn plan_needs_an_existing_app() {
        assert!(plan_from(&args("--tun 1")).is_err());
        assert!(plan_from(&args("--app Z:\\nope\\x.exe --tun 1")).is_err());
    }

    #[test]
    fn private_choice() {
        assert_eq!(
            private_nets(&args("")).unwrap().len(),
            nullora_wfp::PRIVATE_ALL.len()
        );
        assert!(private_nets(&args("--private none")).unwrap().is_empty());
        assert!(private_nets(&args("--private some")).is_err());
    }
}
