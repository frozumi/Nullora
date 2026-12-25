//! Fail the setup build before embedding an incomplete module graph.
//! Setup intentionally uses a curated, flat shared module set, not the main UI.
use std::collections::BTreeSet;
use std::fs;
use std::path::{Component, Path, PathBuf};

fn copy(source: &Path, target: &Path) {
    println!("cargo:rerun-if-changed={}", source.display());
    fs::copy(source, target).unwrap_or_else(|e| panic!("{}: {e}", source.display()));
}

pub fn stage_setup_assets(here: &Path) {
    let root = here.join("../..");
    let dist = here.join("dist");
    match fs::remove_dir_all(&dist) {
        Ok(()) => {}
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
        Err(error) => panic!("clear generated setup assets: {error}"),
    }
    fs::create_dir_all(dist.join("css")).expect("create setup frontend path");
    fs::create_dir_all(dist.join("js")).expect("create setup script path");
    fs::create_dir_all(dist.join("legal")).expect("create setup documents path");
    fs::create_dir_all(dist.join("fonts")).expect("create setup fonts path");
    fs::create_dir_all(dist.join("assets/brand/mark")).expect("create setup asset path");
    for file in ["index.html", "setup.css", "setup.js"] {
        copy(&here.join("ui").join(file), &dist.join(file));
    }
    for file in [
        "base.css",
        "controls.css",
        "fx.css",
        "motion.css",
        "reader.css",
    ] {
        copy(
            &root.join("crates/nullora-ui/ui/css").join(file),
            &dist.join("css").join(file),
        );
    }
    for file in [
        "fx.js",
        "markdown.js",
        "motion.js",
        "motion-policy.js",
        "stage-states.js",
        "stage.js",
        "symbol.js",
    ] {
        copy(
            &root.join("crates/nullora-ui/ui/js").join(file),
            &dist.join("js").join(file),
        );
    }
    for file in ["LICENSE", "PRIVACY.md"] {
        copy(&root.join(file), &dist.join("legal").join(file));
    }
    for file in ["InterVariable.woff2", "Inter-OFL.txt"] {
        copy(
            &root.join("crates/nullora-ui/ui/fonts").join(file),
            &dist.join("fonts").join(file),
        );
    }
    for file in ["nullora-mark-paper.svg", "nullora-mark-ink.svg"] {
        copy(
            &root.join("assets/brand/mark").join(file),
            &dist.join("assets/brand/mark").join(file),
        );
    }

    verify_setup_graph(&dist).expect("complete setup module graph");
}

fn module_reference(line: &str) -> Result<Option<&str>, String> {
    let line = line.trim();
    if line.starts_with("//") || line.starts_with('*') || line.is_empty() {
        return Ok(None);
    }
    // Setup modules may use static literal ESM imports/re-exports only. This
    // deliberately rejects unsupported declarations instead of guessing at paths.
    // The dependency graph is independently exercised by the browser startup test.
    let compact: String = line.chars().filter(|c| !c.is_whitespace()).collect();
    if compact.contains("import(") {
        return Err("dynamic import is not supported in setup assets".into());
    }
    let import = line.strip_prefix("import").is_some_and(|tail| {
        tail.starts_with(|c: char| c.is_whitespace() || matches!(c, '{' | '*' | '\'' | '"'))
    });
    let from = [
        " from ", " from'", " from\"", "}from ", "}from'", "}from\"", "*from ",
    ]
    .iter()
    .find_map(|s| line.rsplit_once(s).map(|(_, tail)| tail));
    let candidate = if import {
        Some(line)
    } else if line.starts_with("export ") || line.starts_with("export{") || line.starts_with('}') {
        from
    } else {
        None
    };
    let Some(candidate) = candidate else {
        return Ok(None);
    };
    let start = candidate
        .find(['\'', '"'])
        .ok_or("setup imports must use one-line literal declarations")?;
    let quote = candidate.as_bytes()[start] as char;
    let rest = &candidate[start + 1..];
    let end = rest.find(quote).ok_or("unterminated setup import")?;
    let spec = &rest[..end];
    if !spec.starts_with("./")
        || !spec.ends_with(".js")
        || spec.contains(['\\', ':', '?', '#', '%'])
    {
        return Err("only local setup JS modules are allowed".into());
    }
    Ok(Some(spec))
}

fn walk(
    mut read: impl FnMut(&Path) -> Result<String, String>,
) -> Result<BTreeSet<PathBuf>, String> {
    let mut pending = vec![PathBuf::from("setup.js")];
    let mut seen = BTreeSet::new();
    while let Some(file) = pending.pop() {
        if !seen.insert(file.clone()) {
            continue;
        }
        let source = read(&file)?;
        for line in source.lines() {
            if let Some(spec) =
                module_reference(line).map_err(|why| format!("{}: {why}", file.display()))?
            {
                // All modules use same-tree, ordinary relative paths. No URL,
                // external module, traversal, or implicit filename resolution.
                let path = Path::new(&spec[2..]);
                if path
                    .components()
                    .any(|c| !matches!(c, Component::Normal(_)))
                {
                    return Err(format!("{}: unsafe setup module reference", file.display()));
                }
                let target = file.parent().unwrap_or(Path::new("")).join(path);
                pending.push(target);
            }
        }
    }
    Ok(seen)
}

pub fn verify_setup_graph(dist: &Path) -> Result<BTreeSet<PathBuf>, String> {
    walk(|file| {
        fs::read_to_string(dist.join(file))
            .map_err(|e| format!("setup module {} missing or unreadable: {e}", file.display()))
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn missing_transitive_module_fails_the_graph() {
        let read = |file: &Path| match file.to_str().unwrap().replace('\\', "/").as_str() {
            "setup.js" => Ok("import {x} from './js/fx.js';".into()),
            "js/fx.js" => Ok("import {y} from './motion-policy.js';".into()),
            _ => Err(format!("missing {}", file.display())),
        };
        let error = walk(read).unwrap_err();
        assert!(error.contains("motion-policy.js"));
    }
    #[test]
    fn static_graph_handles_cycles_and_reexports() {
        let read = |file: &Path| match file.to_str().unwrap().replace('\\', "/").as_str() {
            "setup.js" => Ok("import './js/a.js';".into()),
            "js/a.js" => Ok("export {b} from './b.js';".into()),
            "js/b.js" => Ok("import './a.js';".into()),
            _ => Err("missing".into()),
        };
        assert_eq!(walk(read).unwrap().len(), 3);
    }
    #[test]
    fn unsupported_declarations_fail_closed() {
        for bad in [
            "import {",
            "import 'https://example.test/a.js';",
            "import x from 'bare';",
            "const x=import('./lazy.js')",
            "import './a.js?x';",
        ] {
            assert!(module_reference(bad).is_err(), "{bad}");
        }
        let err = walk(|_| Ok("import './js/../secret.js';".into())).unwrap_err();
        assert!(err.contains("unsafe"));
    }
    #[test]
    fn actual_generated_setup_dist_has_complete_graph() {
        let base = Path::new(env!("CARGO_MANIFEST_DIR")).join("dist");
        let graph = verify_setup_graph(&base).unwrap();
        assert!(graph.contains(&Path::new("js").join("motion-policy.js")));
        assert!(graph.contains(Path::new("setup.js")));
    }
}
