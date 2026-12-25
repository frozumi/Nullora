import argparse
import hashlib
import json
import os
import platform
import posixpath
import re
import shutil
import stat
import struct
import subprocess
import tomllib
import unicodedata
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
    # Reject an output that would become a member of its own streaming archive.
    if destination.resolve().is_relative_to(source.resolve()):
        raise ValueError("Archive destination must be outside its source directory")
    with zipfile.ZipFile(destination, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as out:
        for file in sorted(source.rglob("*"), key=lambda p: p.relative_to(source).as_posix()):
            info = file.lstat()
            if stat.S_ISLNK(info.st_mode) or (
                getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT
            ):
                raise ValueError(f"Unexpected link when packaging {file.name}")
            if not file.is_file():
                continue
            name = file.relative_to(source).as_posix()
            item = zipfile.ZipInfo(name, (1980, 1, 1, 0, 0, 0))
            item.compress_type = zipfile.ZIP_DEFLATED
            # Streaming entries must advertise their size so ZipFile selects Zip64
            # up front when necessary, rather than failing after writing all bytes.
            item.file_size = info.st_size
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


def cargo_inventory(metadata, shipped, root_ref):
    packages = {p["id"]: p for p in metadata["packages"]}
    workspace = {packages[i]["name"]: i for i in metadata["workspace_members"]}
    roots = [workspace[name] for name in shipped]
    deps = {node["id"]: node["deps"] for node in metadata["resolve"]["nodes"]}
    refs = {i: references(p) if p["source"] else f'pkg:generic/nullora/{p["name"]}@{p["version"]}'
            for i, p in packages.items()}
    macros = {i for i, p in packages.items() if any("proc-macro" in t["kind"] for t in p["targets"])}
    roles, edges = {}, {}
    pending = [(i, "normal") for i in roots]
    while pending:
        i, role = pending.pop()
        if role in roles.setdefault(i, set()):
            continue
        roles[i].add(role)
        children = edges.setdefault(refs[i], set())
        for dep in deps[i]:
            child = dep["pkg"]
            for kind in dep["dep_kinds"]:
                if kind["kind"] == "dev":
                    continue
                children.add(refs[child])
                is_build = role == "build" or kind["kind"] == "build" or child in macros
                pending.append((child, "build" if is_build else "normal"))
    graph = [{"ref": root_ref, "dependsOn": sorted(refs[i] for i in roots)}]
    graph.extend({"ref": ref, "dependsOn": sorted(children)} for ref, children in sorted(edges.items()))
    return refs, roles, graph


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


def check_runtime(executables):
    for path in executables:
        image = path.read_bytes()
        header = struct.unpack_from("<I", image, 0x3c)[0]
        machine, section_count, _, _, _, optional_size, _ = struct.unpack_from(
            "<HHIIIHH", image, header + 4
        )
        optional = header + 24
        if image[:2] != b"MZ" or image[header:header + 4] != b"PE\0\0" or machine != 0x8664:
            raise ValueError(f"{path.name} is not a Windows x64 executable")
        if optional_size < 128 or struct.unpack_from("<H", image, optional)[0] != 0x20b:
            raise ValueError(f"Unexpected optional image header in {path.name}")
        sections = [
            struct.unpack_from("<IIII", image, optional + optional_size + i * 40 + 8)
            for i in range(section_count)
        ]

        def offset(rva):
            for _, start, size, file_offset in sections:
                if start <= rva < start + size:
                    return file_offset + rva - start
            raise ValueError(f"Invalid PE import address in {path.name}")

        imports_rva, imports_size = struct.unpack_from("<II", image, optional + 120)
        if imports_rva == 0:
            continue
        imports = offset(imports_rva)
        for i in range(0, imports_size, 20):
            descriptor = struct.unpack_from("<IIIII", image, imports + i)
            if not any(descriptor):
                break
            start = offset(descriptor[3])
            end = image.index(b"\0", start, start + 260)
            library = image[start:end].lower()
            if library.startswith((b"vcruntime", b"msvcp", b"concrt")):
                raise ValueError(f"{path.name} requires {library.decode('ascii')}")


# The installer deliberately accepts only flat names. Keep the existing public
# names and give additional pages a product-specific name in Program Files.
LEGACY_HELP = {
    "AUTHORS.md", "DISCLAIMER.md", "PRIVACY.md", "README.md", "SECURITY.md",
    "THIRD_PARTY_NOTICES.md", "TRADEMARK.md", "docs/COMPATIBILITY.md",
    "docs/DATA_FLOW.md", "docs/KNOWN_ISSUES.md", "docs/RECOVERY.md", "docs/THREAT_MODEL.md",
}
HELP_ART = {
    "assets/brand/avatar/nullora-avatar-ink-1024.png": "NLR-HELP-AVATAR.png",
    "assets/brand/screenshot-home.png": "NLR-HELP-HOME.png",
    "assets/brand/screenshot-bubbles.png": "NLR-HELP-BUBBLES.png",
}
HELP_DEST = re.compile(
    r"(?P<ticks>\x60+)[^\n]*?(?P=ticks)|(?<=\]\()(?P<md>[^()<>\s]+)(?=[)\s])"
    r"|(?P<html>\b(?:href|src)\s*=\s*)(?P<quote>['\"])(?P<attr>[^'\"]+)(?P=quote)", re.I
)
REMOTE_BADGE = re.compile(r'<img src="https://img\.shields\.io/[^"<>]+" alt="([^"<>]+)"\s*/?>', re.I)


# GitHub can display large responsive galleries; installed help stays local.
# Explicit markers keep ordinary page links subject to the existing strict check.
OFFLINE_GALLERY = {
    "home": "![Nullora overview](assets/brand/screenshot-home.png)\n",
    "inspector": "[Read the Process Inspector guide](docs/PROCESS_INSPECTOR.md).\n",
    "ru": "[Инспектор процессов](docs/PROCESS_INSPECTOR.md) · [Организатор пузырей](docs/BUBBLE_ORGANIZER.md).\n",
}


def offline_readme(text):
    lines, active, fence = [], None, ""
    for line in text.splitlines(keepends=True):
        token = line.strip()
        marker = re.match(r"^ {0,3}(`{3,}|~{3,})(.*)$", line)
        if not fence and token.startswith("<!-- nullora:web-gallery:"):
            match = re.fullmatch(r"<!-- nullora:web-gallery:([a-z]+) -->", token)
            if active or not match or match[1] not in OFFLINE_GALLERY:
                raise ValueError("Invalid or nested repository gallery marker")
            active = match[1]
            lines.append(OFFLINE_GALLERY[active])
            continue
        if not fence and token == "<!-- /nullora:web-gallery -->":
            if active is None:
                raise ValueError("Unexpected repository gallery end")
            active = None
            continue
        if active is None:
            lines.append(line)
            if marker and not fence:
                fence = marker[1]
            elif fence and marker and marker[1].startswith(fence) and not marker[2].strip():
                fence = ""
    if active:
        raise ValueError("Unclosed repository gallery")
    return "".join(lines)


def stage_flat_help(source, app):
    # Source is the curated release staging tree, not the checkout or vendor/.
    pages = sorted(p for directory in (source, source / "docs", source / "security")
                   for p in directory.glob("*.md"))
    targets = {"LICENSE": "LICENSE"}
    for rel, name in HELP_ART.items():
        if (source / rel).is_file():
            shutil.copyfile(source / rel, app / name)
            targets[rel] = name
    for page in pages:
        key = page.relative_to(source).as_posix()
        if re.fullmatch(r"docs/RELEASE_NOTES_[0-9]+\.[0-9]+\.[0-9]+\.md", key):
            targets[key] = "NLR-HELP-RELEASE_NOTES.md"
        else:
            targets[key] = page.name if key in LEGACY_HELP else "NLR-HELP-" + page.name
    if len({s.casefold() for s in targets.values()}) != len(targets):
        raise ValueError("Duplicate flat help name")

    for page in pages:
        key = page.relative_to(source).as_posix()

        def rewrite(match):
            ref = match["md"] or match["attr"]
            if ref is None:
                return match.group()
            url = urllib.parse.urlsplit(ref)
            if url.scheme or url.netloc or not url.path:
                return match.group()
            doc = posixpath.normpath(posixpath.join(posixpath.dirname(key), urllib.parse.unquote(url.path)))
            if doc not in targets:
                raise ValueError(f"Unshipped help target: {key}: {ref}")
            dest = targets[doc] + ref[len(url.path):]
            return match["html"] + match["quote"] + dest + match["quote"] if match["html"] else dest

        lines, fence = [], ""
        content = page.read_text(encoding="utf-8")
        if key == "README.md":
            content = offline_readme(content)
        for line in content.splitlines(keepends=True):
            marker = re.match(r"^ {0,3}(`{3,}|~{3,})(.*)$", line)
            if marker and not fence:
                fence = marker[1]
            elif fence and marker and marker[1].startswith(fence) and not marker[2].strip():
                fence = ""
            elif not fence:
                # A packaged README should not fetch badge images just to display link labels.
                line = HELP_DEST.sub(rewrite, REMOTE_BADGE.sub(r"\1", line))
            lines.append(line)
        (app / targets[key]).write_text("".join(lines), encoding="utf-8", newline="\n")



def bundled_app_icons(root, notices, components, graph):
    # The static app artwork is a build input, not a Cargo dependency. Keep its
    # upstream dedication and separate third-party trademark notes with releases.
    revision = "875d71c5a8e4aa90a33f8b3ea15b8945de9cc183"
    icons = root / "crates/nullora-ui/ui/app-icons"
    directory = notices / "svg-logos"
    directory.mkdir()
    shutil.copyfile(icons / "LICENSE.txt", directory / "CC0-1.0.txt")
    shutil.copyfile(root / "docs/APP_ICONS.md", directory / "APP_ICONS.md")
    for filename in ("discord-icon.svg", "chrome.svg", "telegram.svg", "visual-studio-code.svg", "firefox.svg"):
        ref = f"svg-logo:{filename}@{revision}"
        components.append({
            "type": "file", "name": filename, "version": revision, "bom-ref": ref,
            "licenses": [{"expression": "CC0-1.0"}],
            "hashes": [{"alg": "SHA-256", "content": digest(icons / filename)}],
            "properties": [{"name": "nullora:trademarks", "value": "Third-party app identification only; see APP_ICONS.md"}],
            "externalReferences": [{"type": "distribution", "url": f"https://github.com/gilbarbara/logos/blob/{revision}/logos/{filename}"}],
        })
        graph[0]["dependsOn"].append(ref)
        graph.append({"ref": ref, "dependsOn": []})



def font_inventory(root, notices, components, graph):
    """Use the same pinned catalog as the UI/native loader; never fetch here.

    Optional downloadables are declared separately as optional components with
    expected hashes; their binaries must not be included in the shipped tree.
    Their unmodified OFL texts accompany the bundled catalog.
    """
    fonts = root / "crates/nullora-ui/ui/fonts"
    catalog = json.loads((fonts / "catalog.json").read_text(encoding="utf-8"))
    if catalog.get("version") != 1 or not re.fullmatch(r"[0-9a-f]{40}", catalog.get("sourceCommit", "")):
        raise ValueError("Invalid font catalog version or source revision")
    entries = catalog.get("fonts")
    if not isinstance(entries, list) or not entries:
        raise ValueError("Missing font catalog entries")
    seen_ids, seen_files, expected_binaries, expected_licenses = set(), set(), set(), set()
    provenance = notices / "font-catalog"
    provenance.mkdir()
    shutil.copyfile(fonts / "catalog.json", provenance / "catalog.json")
    shutil.copyfile(root / "docs/FONTS.md", provenance / "FONTS.md")
    for entry in entries:
        slug, mode, family = entry["id"], entry["mode"], entry["family"]
        if not re.fullmatch(r"[a-z][a-z0-9-]{0,40}", slug) or slug in seen_ids or not family:
            raise ValueError("Invalid or duplicated font catalog ID")
        seen_ids.add(slug)
        if mode == "system":
            if entry["size"] != 0 or entry["filename"] is not None or entry["sha256"] is not None or entry["licenseFilename"] is not None:
                raise ValueError("System font must not be a distributed file")
            continue
        if mode not in {"bundled", "optional"}:
            raise ValueError("Invalid font delivery mode")
        filename, license_name = entry["filename"], entry["licenseFilename"]
        if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]*\.(?:ttf|woff2)", filename) or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]*\.txt", license_name):
            raise ValueError("Unsafe font catalog filename")
        if filename.casefold() in seen_files or license_name.casefold() in seen_files:
            raise ValueError("Duplicated font catalog file")
        seen_files.update((filename.casefold(), license_name.casefold()))
        sha, size, license_sha, license_size = entry["sha256"], entry["size"], entry["licenseSha256"], entry["licenseSize"]
        if (not re.fullmatch(r"[0-9a-f]{64}", sha) or not re.fullmatch(r"[0-9a-f]{64}", license_sha)
                or type(size) is not int or not 1 <= size <= 1024 * 1024
                or type(license_size) is not int or not 1 <= license_size <= 64 * 1024):
            raise ValueError("Invalid font size or expected hash")
        source_url = entry["sourceUrl"]
        parsed = urllib.parse.urlsplit(source_url)
        if parsed.scheme != "https" or parsed.hostname not in {"github.com", "raw.githubusercontent.com"} or parsed.username or parsed.password or parsed.query or parsed.fragment or parsed.port is not None:
            raise ValueError("Invalid font provenance URL")
        if mode == "optional":
            raw = urllib.parse.urlsplit(entry["url"])
            if (raw.scheme != "https" or raw.netloc != "raw.githubusercontent.com" or raw.query or raw.fragment
                    or not raw.path.startswith(f"/google/fonts/{catalog['sourceCommit']}/ofl/")
                    or not raw.path.endswith(".ttf") or entry["version"] != catalog["sourceCommit"]):
                raise ValueError("Optional font is not pinned to the approved source")
            if (fonts / filename).exists():
                raise ValueError("Optional font binary must not be bundled")
        else:
            asset = fonts / filename
            if not asset.is_file() or asset.stat().st_size != size or digest(asset) != sha:
                raise ValueError(f"Bundled font bytes do not match catalog: {slug}")
            expected_binaries.add(filename)
        license_file = fonts / license_name
        if not license_file.is_file() or license_file.stat().st_size != license_size or digest(license_file) != license_sha:
            raise ValueError(f"Font license bytes do not match catalog: {slug}")
        expected_licenses.add(license_name)
        directory = notices / slug
        directory.mkdir()
        shutil.copyfile(license_file, directory / "OFL.txt")
        ref = f"font:{slug}@{entry['version']}"
        components.append({
            "type": "file", "name": family, "version": entry["version"], "bom-ref": ref,
            "scope": "required" if mode == "bundled" else "optional",
            "licenses": [{"expression": "OFL-1.1"}],
            "hashes": [{"alg": "SHA-256", "content": sha}],
            "properties": [{"name": "nullora:delivery", "value": "bundled" if mode == "bundled" else "explicit optional download; not bundled"},
                           {"name": "nullora:bytes", "value": str(size)},
                           {"name": "nullora:license-sha256", "value": license_sha}],
            "externalReferences": [{"type": "distribution", "url": source_url}],
        })
        graph[0]["dependsOn"].append(ref)
        graph.append({"ref": ref, "dependsOn": []})
    if {p.name for p in fonts.iterdir() if p.suffix.lower() in {".ttf", ".woff2", ".otf", ".woff"}} != expected_binaries:
        raise ValueError("Unexpected bundled font file")
    if {p.name for p in fonts.iterdir() if p.suffix.lower() == ".txt"} != expected_licenses:
        raise ValueError("Unexpected font license file")


def prepare(root, stage, source, app, version, signed):
    metadata = json.loads(command(
        "cargo", "metadata", "--locked", "--format-version", "1",
        "--filter-platform", TARGET, "--features", "nullora-ui/custom-protocol,nullora-setup/custom-protocol", cwd=root,
    ))
    lock = tomllib.loads((root / "Cargo.lock").read_text(encoding="utf-8"))
    package_info = tomllib.loads((root / "Cargo.toml").read_text(encoding="utf-8"))["workspace"]["package"]
    checksums = {(p["name"], p["version"]): p["checksum"] for p in lock["package"] if "checksum" in p}
    root_ref = f"pkg:generic/nullora@{version}"
    refs, roles, graph = cargo_inventory(metadata, ["nullora-ui", "nullora-svc", "nlr", "nullora-setup"], root_ref)
    packages = sorted(
        metadata["packages"],
        key=lambda p: (p["name"], p["version"]),
    )
    stage_flat_help(source, app)
    vendor = vendored_source(root, source)
    notices = stage / "notices"
    notices.mkdir()
    supplements = root / "packaging" / "license-supplements"
    shutil.copyfile(supplements / "UPSTREAM.md", notices / "UPSTREAM.md")
    components = []
    for package in packages:
        name, pkg_version = package["name"], package["version"]
        folder = f"{name}-{pkg_version}"
        if package["source"]:
            copy_notices(vendor / folder, supplements / folder, notices / folder, package)
        if package["id"] not in roles:
            continue
        purl = refs[package["id"]]
        component = {
            "type": "application" if any("bin" in t["kind"] for t in package["targets"]) and not package["source"] else "library",
            "name": name, "version": pkg_version,
            "bom-ref": purl, "purl": purl,
            "licenses": [{"expression": license_expression(package)}],
            "properties": [{"name": "nullora:cargo-path", "value": role} for role in sorted(roles[package["id"]])],
        }
        if package["source"]:
            component["hashes"] = [{"alg": "SHA-256", "content": checksums[(name, pkg_version)]}]
        source_url = package.get("repository")
        if source_url and source_url.startswith("https://"):
            component["externalReferences"] = [{"type": "vcs", "url": source_url}]
        components.append(component)

    font_inventory(root, notices, components, graph)

    bundled_app_icons(root, notices, components, graph)

    sbom = {
        "bomFormat": "CycloneDX", "specVersion": "1.6", "version": 1,
        "metadata": {
            "component": {
                "type": "application", "name": "Nullora", "version": version, "bom-ref": root_ref,
                "purl": root_ref, "licenses": [{"expression": package_info["license"]}],
            },
            "properties": [{"name": "nullora:target", "value": TARGET},
                           {"name": "nullora:inventory", "value": "Resolved normal/build Cargo paths from packaged crates, plus bundled fonts, explicitly optional pinned font downloads, and app SVGs. Optional font bytes are not bundled. Not a binary linkage trace."}],
        },
        "components": components,
        "dependencies": graph,
    }
    archive(notices, app / "LICENSES.zip")
    write_json(app / "SBOM.cdx.json", sbom)
    write_json(app / "BUILD-INFO.json", {
        "schemaVersion": 1,
        "version": version, "target": TARGET, "signedRelease": signed,
        "license": package_info["license"],
        "buildDate": os.environ.get("NULLORA_BUILD_DATE"),
        "gitCommit": os.environ.get("NULLORA_BUILD_COMMIT") or None,
        "gitTag": os.environ.get("NULLORA_BUILD_TAG") or None,
        "sourceModified": os.environ.get("NULLORA_BUILD_DIRTY") == "true",
        "buildEnvironment": platform.platform(aliased=False, terse=True),
        "rustc": command("rustc", "--version", cwd=root),
        "cargo": command("cargo", "--version", cwd=root),
        "python": platform.python_version(),
        "dependencyLockSHA256": digest(root / "Cargo.lock"),
    })
    for name in ("LICENSES.zip", "SBOM.cdx.json", "BUILD-INFO.json"):
        shutil.copyfile(app / name, source / name)


def release_files(version):
    # Match the update client's three canonical unsigned 32-bit components.
    if (not re.fullmatch(r"(?:0|[1-9][0-9]{0,9})(?:\.(?:0|[1-9][0-9]{0,9})){2}", version)
            or any(int(part) > 0xFFFFFFFF for part in version.split("."))):
        raise ValueError("Invalid release version")
    prefix = f"Nullora-{version}"
    return [
        f"{prefix}-Setup-x64.exe", f"{prefix}-windows-x64.zip", f"{prefix}-source.zip",
        f"{prefix}-LICENSES.zip", f"{prefix}-SBOM.cdx.json", "BUILD-INFO.json",
        "TEST_RESULTS.md",
    ]


def release_manifest(stage, version):
    build = json.loads((stage / "BUILD-INFO.json").read_text(encoding="utf-8"))
    if build["version"] != version:
        raise ValueError("Build information version mismatch")
    write_json(stage / "RELEASE-MANIFEST.json", {
        "schemaVersion": 1,
        "product": "Nullora",
        "version": version,
        "sourceCommit": build["gitCommit"],
        "sourceTag": build["gitTag"],
        "signature": "authenticode" if build["signedRelease"] else "unsigned",
        "assets": [
            {"name": name, "size": (stage / name).stat().st_size, "sha256": digest(stage / name)}
            for name in release_files(version)
        ],
    })


def check_archive_members(bundle):
    paths, directories = set(), set()
    # Win32 reserves these device names even with an extension and inside a folder.
    devices = re.compile(r"(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])", re.I)
    for member in bundle.infolist():
        name = member.orig_filename
        parts = name.split("/")
        if "\\" in name or any(
            not part or part in {".", ".."} or part.endswith((".", " "))
            or any(ord(char) < 32 or char in '<>:"|?*' for char in part)
            or devices.fullmatch(part.split(".", 1)[0].rstrip(" "))
            for part in parts
        ):
            raise ValueError("Unsupported Windows archive entry")
        key = unicodedata.normalize("NFC", name).casefold()
        if key in paths or stat.S_ISLNK(member.external_attr >> 16):
            raise ValueError("Duplicate or linked archive entry")
        # A regular file cannot also be an implicit parent directory on extract.
        parents = {key[:i] for i, char in enumerate(key) if char == "/"}
        if key in directories or parents & paths:
            raise ValueError("File-directory collision in archive")
        paths.add(key)
        directories.update(parents)
    if bundle.testzip() is not None:
        raise ValueError("Archive content failed the CRC check")



def verify_font_evidence(source, licenses, sbom):
    """Independently verify the delivered font bytes and optional inventory."""
    prefix = "crates/nullora-ui/ui/fonts/"
    def member(bundle, name, limit):
        info = bundle.getinfo(name)
        if info.file_size > limit:
            raise ValueError(f"Oversize font evidence: {name}")
        return bundle.read(info)
    try:
        raw = member(source, prefix + "catalog.json", 64 * 1024)
        if raw != member(licenses, "font-catalog/catalog.json", 64 * 1024) or member(source, "docs/FONTS.md", 128 * 1024) != member(licenses, "font-catalog/FONTS.md", 128 * 1024):
            raise ValueError("Font catalog provenance mismatch")
        catalog = json.loads(raw)
        entries = [e for e in catalog["fonts"] if e["mode"] != "system"]
        actual = [c for c in sbom["components"] if c["bom-ref"].startswith("font:")]
        if len(entries) != len(actual) or len({c["bom-ref"] for c in actual}) != len(actual):
            raise ValueError("Font inventory count mismatch")
        refs = {c["bom-ref"]: c for c in actual}
        allowed_members = set()
        for entry in entries:
            ref = f"font:{entry['id']}@{entry['version']}"
            component = refs.pop(ref)
            if (component["name"] != entry["family"] or component["scope"] != ("required" if entry["mode"] == "bundled" else "optional")
                    or component["hashes"] != [{"alg": "SHA-256", "content": entry["sha256"]}]
                    or component["licenses"] != [{"expression": "OFL-1.1"}]):
                raise ValueError("Font SBOM entry mismatch")
            license_bytes = member(source, prefix + entry["licenseFilename"], 64 * 1024)
            if (len(license_bytes) != entry["licenseSize"] or hashlib.sha256(license_bytes).hexdigest() != entry["licenseSha256"]
                    or license_bytes != member(licenses, f"{entry['id']}/OFL.txt", 64 * 1024)):
                raise ValueError("Font license mismatch")
            name = prefix + entry["filename"]
            if entry["mode"] == "bundled":
                allowed_members.add(name)
                data = member(source, name, 1024 * 1024)
                if len(data) != entry["size"] or hashlib.sha256(data).hexdigest() != entry["sha256"]:
                    raise ValueError("Bundled font content mismatch")
            elif entry["mode"] != "optional" or name in source.namelist():
                raise ValueError("Optional font incorrectly bundled")
        actual_members = {n for n in source.namelist() if n.startswith(prefix) and Path(n).suffix.lower() in {".ttf", ".woff2", ".otf", ".woff"}}
        if actual_members != allowed_members or refs:
            raise ValueError("Unexpected source font members")
    except (KeyError, TypeError, json.JSONDecodeError) as error:
        raise ValueError("Missing or invalid font evidence") from error


def verify_release(stage, version):
    files = release_files(version)
    manifest = json.loads((stage / "RELEASE-MANIFEST.json").read_text(encoding="utf-8"))
    if manifest["schemaVersion"] != 1 or manifest["product"] != "Nullora" or manifest["version"] != version:
        raise ValueError("Unsupported release manifest")
    if [asset["name"] for asset in manifest["assets"]] != files:
        raise ValueError("Unexpected release asset list")
    for asset in manifest["assets"]:
        path = stage / asset["name"]
        if path.stat().st_size != asset["size"] or digest(path) != asset["sha256"]:
            raise ValueError(f"Release asset verification failed: {path.name}")
        if path.suffix == ".zip":
            with zipfile.ZipFile(path) as bundle:
                check_archive_members(bundle)
    expected_checksums = [
        f"{digest(stage / file)}  {file}" for file in [*files, "RELEASE-MANIFEST.json"]
    ]
    actual_checksums = (stage / "SHA256SUMS.txt").read_text(encoding="utf-8").splitlines()
    if actual_checksums != expected_checksums:
        raise ValueError("SHA256SUMS.txt does not match the release")
    build = json.loads((stage / "BUILD-INFO.json").read_text(encoding="utf-8"))
    if (build["schemaVersion"] != 1 or build["version"] != version or build["target"] != TARGET
            or type(build["signedRelease"]) is not bool
            or manifest["sourceCommit"] != build["gitCommit"] or manifest["sourceTag"] != build["gitTag"]
            or manifest["signature"] != ("authenticode" if build["signedRelease"] else "unsigned")):
        raise ValueError("Release manifest and build information disagree")
    commit, tag, modified = build.get("gitCommit"), build.get("gitTag"), build.get("sourceModified")
    if (type(modified) is not bool
            or (commit is not None and (not isinstance(commit, str)
                                        or not re.fullmatch(r"[a-f0-9]{40}(?:[a-f0-9]{24})?", commit)))
            or (tag is not None and (tag != f"v{version}" or modified or commit is None))):
        raise ValueError("Build provenance does not match the release version")

    # Matching checksums alone cannot reveal an internally consistent package
    # built from stale version metadata.
    sbom = json.loads((stage / files[4]).read_text(encoding="utf-8"))
    try:
        component = sbom["metadata"]["component"]
        matches_sbom = (sbom["bomFormat"] == "CycloneDX" and sbom["specVersion"] == "1.6"
                        and component["name"] == "Nullora" and component["version"] == version)
    except (KeyError, TypeError):
        matches_sbom = False
    if not matches_sbom:
        raise ValueError("SBOM product or version does not match release")
    evidence = dict(zip(("LICENSES.zip", "SBOM.cdx.json", "BUILD-INFO.json", "security/TEST_RESULTS.md"),
                        files[3:], strict=True))
    for package in files[1:3]:
        with zipfile.ZipFile(stage / package) as bundle:
            for entry, standalone in evidence.items():
                with bundle.open(entry) as stream:
                    if hashlib.file_digest(stream, "sha256").hexdigest() != digest(stage / standalone):
                        raise ValueError(f"{package}: {entry} differs from {standalone}")
    with zipfile.ZipFile(stage / files[1]) as app:
        for name in ("Nullora.exe", "nullora-svc.exe", "nlr.exe"):
            if name not in app.namelist() or app.getinfo(name).file_size == 0:
                raise ValueError(f"Missing Windows archive member: {name}")
        if hashlib.sha256(app.read("NulloraSetup.exe")).hexdigest() != digest(stage / files[0]):
            raise ValueError("The installer inside the app archive differs from the release installer")
    with zipfile.ZipFile(stage / files[2]) as source:
        if tuple(map(int, version.split("."))) >= (1, 11, 0) or "crates/nullora-ui/ui/fonts/catalog.json" in source.namelist():
            with zipfile.ZipFile(stage / files[3]) as licenses:
                verify_font_evidence(source, licenses, sbom)
        lock_bytes = source.read("Cargo.lock")
        if hashlib.sha256(lock_bytes).hexdigest() != build["dependencyLockSHA256"]:
            raise ValueError("Packaged source lockfile does not match build metadata")
        try:
            workspace_version = tomllib.loads(source.read("Cargo.toml").decode("utf-8"))["workspace"]["package"]["version"]
            app_versions = [
                json.loads(source.read(f"crates/{crate}/tauri.conf.json"))["version"]
                for crate in ("nullora-ui", "nullora-setup")
            ]
        except (KeyError, TypeError, ValueError) as error:
            raise ValueError("Source version mismatch: missing or invalid version metadata") from error
        if workspace_version != version or any(candidate != version for candidate in app_versions):
            raise ValueError("Source version mismatch: workspace or Tauri configuration")
        try:
            locked_packages = tomllib.loads(lock_bytes.decode("utf-8"))["package"]
            for crate in ("nullora-ui", "nullora-setup", "nullora-svc", "nlr"):
                versions = [package["version"] for package in locked_packages
                            if package["name"] == crate and "source" not in package]
                if versions != [version]:
                    raise ValueError(f"Source lockfile version mismatch: {crate}")
        except (KeyError, TypeError) as error:
            raise ValueError("Source lockfile version mismatch: invalid package metadata") from error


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
    runtime = actions.add_parser("check-crt")
    runtime.add_argument("executables", type=Path, nargs="+")
    for action in ("manifest", "verify"):
        release = actions.add_parser(action)
        release.add_argument("stage", type=Path)
        release.add_argument("version")
    args = parser.parse_args()
    if args.action == "prepare":
        prepare(args.root, args.stage, args.source, args.app, args.version, args.signed)
    elif args.action == "zip":
        archive(args.source, args.destination)
    elif args.action == "check-paths":
        check_local_paths(args.root, args.executables)
    elif args.action == "check-crt":
        check_runtime(args.executables)
    elif args.action == "manifest":
        release_manifest(args.stage, args.version)
    else:
        verify_release(args.stage, args.version)


if __name__ == "__main__":
    main()
