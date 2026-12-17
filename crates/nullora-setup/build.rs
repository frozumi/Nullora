use nullora_install::{layout, payload};
use std::env;
use std::fs;
use std::path::{Path, PathBuf};

fn copy(source: &Path, target: &Path) {
    println!("cargo:rerun-if-changed={}", source.display());
    fs::copy(source, target).unwrap_or_else(|e| panic!("{}: {e}", source.display()));
}

fn main() {
    let here = Path::new(env!("CARGO_MANIFEST_DIR"));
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

    println!("cargo:rerun-if-env-changed=NULLORA_SETUP_PAYLOAD_DIR");
    let mut files = Vec::new();
    if let Some(dir) = env::var_os("NULLORA_SETUP_PAYLOAD_DIR").map(PathBuf::from) {
        for name in layout::SHIPPED_FILES {
            let path = dir.join(name);
            println!("cargo:rerun-if-changed={}", path.display());
            let data = fs::read(&path).unwrap_or_else(|e| panic!("{}: {e}", path.display()));
            files.push(payload::Entry {
                name: name.into(),
                data,
            });
        }
    }
    let out = PathBuf::from(env::var_os("OUT_DIR").expect("OUT_DIR"));
    fs::write(
        out.join("payload.gz"),
        payload::pack(&files).expect("pack setup files"),
    )
    .expect("write setup payload");

    tauri_build::build();
}
