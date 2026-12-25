mod build_assets;

use nullora_install::{layout, payload};
use std::env;
use std::fs;
use std::path::{Path, PathBuf};

fn main() {
    let here = Path::new(env!("CARGO_MANIFEST_DIR"));
    println!("cargo:rerun-if-changed=build_assets.rs");
    build_assets::stage_setup_assets(here);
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
