import argparse
import hashlib
import json
import os
import shutil
import subprocess
import tomllib
import urllib.parse
import zipfile
from pathlib import Path


TARGET = "x86_64-pc-windows-msvc"
NOTICE_PREFIXES = ("license", "licence", "copying", "notice", "copyright", "unlicense", "ofl")


def command(*args, cwd):
    return subprocess.check_output(args, cwd=cwd, encoding="utf-8").strip()


def write_json(path, value):
    path.write_text(json.dumps(value, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def archive(source, destination):
    with zipfile.ZipFile(destination, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as out:
        for file in sorted(source.rglob("*"), key=lambda p: p.relative_to(source).as_posix()):
            if not file.is_file():
                continue
            name = file.relative_to(source).as_posix()
            item = zipfile.ZipInfo(name, (1980, 1, 1, 0, 0, 0))
            item.compress_type = zipfile.ZIP_DEFLATED
            item.external_attr = 0o100644 << 16
            with file.open("rb") as incoming, out.open(item, "w") as outgoing:
                shutil.copyfileobj(incoming, outgoing)


def vendored_source(root, source):
    vendor = source / "vendor"
    if (root / "vendor").is_dir():
        shutil.copytree(root / "vendor", vendor)
    else:
        command("cargo", "vendor", "--locked", "--versioned-dirs", str(vendor), cwd=root)
    config = source / ".cargo"
    config.mkdir(exist_ok=True)
    (config / "config.toml").write_text(
        '[source.crates-io]\nreplace-with = "vendored-sources"\n\n'
        '[source.vendored-sources]\ndirectory = "vendor"\n',
        encoding="utf-8",
    )
    return vendor


def references(package):
    name = urllib.parse.quote(package["name"], safe="")
    version = urllib.parse.quote(package["version"], safe="")
    return f"pkg:cargo/{name}@{version}"


def license_expression(package):
    value = package.get("license")
    if value:
        return value.replace("/", " OR ")
    if package.get("license_file"):
        return "LicenseRef-" + package["name"]
    raise ValueError(f"No license declaration for {package['name']} {package['version']}")


def copy_notices(directory, supplements, destination, package):
    files = [
        path for path in directory.rglob("*")
        if path.is_file() and path.name.lower().startswith(NOTICE_PREFIXES)
    ]
    explicit = package.get("license_file")
    if explicit and (directory / explicit).is_file():
        files.append(directory / explicit)
    if not files and not supplements.is_dir():
        raise ValueError(f"License text missing from {directory.name}")
    for path in sorted(set(files)):
        relative = path.relative_to(directory)
        target = destination / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(path, target)
    if supplements.is_dir():
        shutil.copytree(supplements, destination / "upstream", dirs_exist_ok=True)


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def check_local_paths(root, executables):
    folders = {root.resolve(), Path.home()}
    patterns = {
        spelling.lower().encode(encoding)
        for folder in folders
        for spelling in (str(folder), folder.as_posix())
        for encoding in ("utf-8", "utf-16le")
    }
    for executable in executables:
        contents = executable.read_bytes().lower()
        if any(pattern in contents for pattern in patterns):
            raise ValueError(f"{executable.name} contains a local build or user path")


def prepare(root, stage, source, app, version, signed):
    metadata = json.loads(command(
        "cargo", "metadata", "--locked", "--format-version", "1",
        "--filter-platform", TARGET, cwd=root,
    ))
    lock = tomllib.loads((root / "Cargo.lock").read_text(encoding="utf-8"))
    package_info = tomllib.loads((root / "Cargo.toml").read_text(encoding="utf-8"))["workspace"]["package"]
    checksums = {(p["name"], p["version"]): p["checksum"] for p in lock["package"] if "checksum" in p}
    packages = sorted(
        (p for p in metadata["packages"] if p["source"]),
        key=lambda p: (p["name"], p["version"]),
    )
    vendor = vendored_source(root, source)
    notices = stage / "notices"
    notices.mkdir()
    supplements = root / "packaging" / "license-supplements"
    shutil.copyfile(supplements / "UPSTREAM.md", notices / "UPSTREAM.md")
    components = []
    for package in packages:
        name, pkg_version = package["name"], package["version"]
        folder = f"{name}-{pkg_version}"
        copy_notices(vendor / folder, supplements / folder, notices / folder, package)
        purl = references(package)
        component = {
            "type": "library", "name": name, "version": pkg_version,
            "bom-ref": purl, "purl": purl,
            "licenses": [{"expression": license_expression(package)}],
            "hashes": [{"alg": "SHA-256", "content": checksums[(name, pkg_version)]}],
        }
        source_url = package.get("repository")
        if source_url and source_url.startswith("https://"):
            component["externalReferences"] = [{"type": "vcs", "url": source_url}]
        components.append(component)

    fonts = root / "crates/nullora-ui/ui/fonts"
    font_revision = "99c71a05dd6b9e1224bd42d3ecef52ad91f72f65"
    google_fonts = f"https://github.com/google/fonts/tree/{font_revision}/ofl"
    font_releases = (
        ("Golos Text", "golostext", "GolosText.ttf", "GolosText-OFL.txt", font_revision, f"{google_fonts}/golostext"),
        ("Onest", "onest", "Onest.ttf", "Onest-OFL.txt", font_revision, f"{google_fonts}/onest"),
        ("Manrope", "manrope", "Manrope.ttf", "Manrope-OFL.txt", font_revision, f"{google_fonts}/manrope"),
        ("Inter", "inter", "InterVariable.woff2", "Inter-OFL.txt", "4.1", "https://github.com/rsms/inter/releases/tag/v4.1"),
    )
    for name, slug, filename, notice, version_ref, source_url in font_releases:
        directory = notices / slug
        directory.mkdir()
        shutil.copyfile(fonts / notice, directory / "OFL.txt")
        components.append({
            "type": "file", "name": name, "version": version_ref,
            "bom-ref": f"font:{slug}@{version_ref}",
            "licenses": [{"expression": "OFL-1.1"}],
            "hashes": [{"alg": "SHA-256", "content": digest(fonts / filename)}],
            "externalReferences": [{"type": "distribution", "url": source_url}],
        })

    root_ref = f"pkg:generic/nullora@{version}"
    sbom = {
        "bomFormat": "CycloneDX", "specVersion": "1.6", "version": 1,
        "metadata": {
            "component": {
                "type": "application", "name": "Nullora", "version": version, "bom-ref": root_ref,
                "purl": root_ref, "licenses": [{"expression": package_info["license"]}],
            },
            "properties": [{"name": "nullora:target", "value": TARGET}],
        },
        "components": components,
        "dependencies": [{"ref": root_ref, "dependsOn": [p["bom-ref"] for p in components]}],
    }
    archive(notices, app / "LICENSES.zip")
    write_json(app / "SBOM.cdx.json", sbom)
    write_json(app / "BUILD-INFO.json", {
        "version": version, "target": TARGET, "signedRelease": signed,
        "license": package_info["license"],
        "buildDate": os.environ.get("NULLORA_BUILD_DATE"),
        "gitCommit": os.environ.get("NULLORA_BUILD_COMMIT"),
        "sourceModified": os.environ.get("NULLORA_BUILD_DIRTY") == "true",
        "rustc": command("rustc", "--version", cwd=root),
        "cargo": command("cargo", "--version", cwd=root),
        "dependencyLockSHA256": digest(root / "Cargo.lock"),
    })
    for name in ("LICENSES.zip", "SBOM.cdx.json", "BUILD-INFO.json"):
        shutil.copyfile(app / name, source / name)


def main():
    parser = argparse.ArgumentParser()
    actions = parser.add_subparsers(dest="action", required=True)
    collect = actions.add_parser("prepare")
    for name in ("root", "stage", "source", "app"):
        collect.add_argument(name, type=Path)
    collect.add_argument("version")
    collect.add_argument("--signed", action="store_true")
    pack = actions.add_parser("zip")
    pack.add_argument("source", type=Path)
    pack.add_argument("destination", type=Path)
    check = actions.add_parser("check-paths")
    check.add_argument("root", type=Path)
    check.add_argument("executables", type=Path, nargs="+")
    args = parser.parse_args()
    if args.action == "prepare":
        prepare(args.root, args.stage, args.source, args.app, args.version, args.signed)
    elif args.action == "zip":
        archive(args.source, args.destination)
    else:
        check_local_paths(args.root, args.executables)


if __name__ == "__main__":
    main()
