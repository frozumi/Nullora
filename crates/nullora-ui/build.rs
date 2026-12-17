use std::fs;
use std::path::Path;

const LEGAL_DOCS: [&str; 10] = [
    "LICENSE",
    "AUTHORS.md",
    "DISCLAIMER.md",
    "PRIVACY.md",
    "THIRD_PARTY_NOTICES.md",
    "TRADEMARK.md",
    "SECURITY.md",
    "docs/RECOVERY.md",
    "docs/THREAT_MODEL.md",
    "docs/DATA_FLOW.md",
];

fn copy_dir(from: &Path, to: &Path, skip: &[&str]) -> std::io::Result<()> {
    fs::create_dir_all(to)?;
    for entry in fs::read_dir(from)? {
        let entry = entry?;
        let name = entry.file_name();
        if skip.iter().any(|s| name == *s) {
            continue;
        }
        let (src, dst) = (entry.path(), to.join(&name));
        if entry.file_type()?.is_dir() {
            copy_dir(&src, &dst, skip)?;
        } else {
            fs::copy(&src, &dst)?;
        }
    }
    Ok(())
}

fn main() {
    let here = Path::new(env!("CARGO_MANIFEST_DIR"));
    let root = here.join("../..");
    let dist = here.join("dist");
    let _ = fs::remove_dir_all(&dist);
    copy_dir(&here.join("ui"), &dist, &["preview.js"]).expect("copy ui");
    copy_dir(&root.join("assets/brand"), &dist.join("assets/brand"), &[]).expect("copy assets");
    let legal = dist.join("legal");
    fs::create_dir_all(&legal).expect("create legal");
    for doc in LEGAL_DOCS {
        let name = Path::new(doc).file_name().expect("legal filename");
        fs::copy(root.join(doc), legal.join(name)).expect("copy legal document");
        println!("cargo:rerun-if-changed=../../{doc}");
    }
    println!("cargo:rerun-if-changed=ui");
    println!("cargo:rerun-if-changed=../../assets/brand");
    println!("cargo:rerun-if-env-changed=NULLORA_BUILD_DATE");
    println!("cargo:rerun-if-env-changed=NULLORA_BUILD_COMMIT");
    println!("cargo:rerun-if-env-changed=NULLORA_BUILD_DIRTY");
    println!("cargo:rerun-if-env-changed=NULLORA_RELEASE_REPO");
    tauri_build::build();
}
