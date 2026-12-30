import io
import hashlib
import json
import os
import re
import tomllib
import runpy
import shutil
import subprocess
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path


release = runpy.run_path(str(Path(__file__).with_name("release-assets.py")))


class ArchiveTests(unittest.TestCase):
    def check_members(self, members):
        data = io.BytesIO()
        with zipfile.ZipFile(data, "w") as archive:
            for name in members:
                archive.writestr(name, "fixture")
        with zipfile.ZipFile(data) as archive:
            release["check_archive_members"](archive)

    def test_reads_plain_release_files(self):
        self.check_members(["README.md", "docs/DATA_FLOW.md"])

    def test_refuses_ambiguous_names_on_windows(self):
        with self.assertRaisesRegex(ValueError, "Duplicate"):
            self.check_members(["docs/Readme.md", "docs/README.md"])

    def test_refuses_reserved_windows_device_names_in_any_path_component(self):
        for name in ("NUL.txt", "docs/AuX.tar.gz", "data/COM1.log", "LPT³/safe.txt"):
            with self.subTest(name=name), self.assertRaisesRegex(ValueError, "Unsupported Windows"):
                self.check_members([name])
        self.check_members(["docs/NUL-notes.md", "LPT10/config.json"])

    def test_refuses_file_directory_collisions_in_both_entry_orders(self):
        for names in (["docs/Readme", "docs/Readme/a.txt"],
                      ["docs/Readme/a.txt", "DOCS/README"]):
            with self.subTest(names=names), self.assertRaisesRegex(ValueError, "File-directory"):
                self.check_members(names)
        self.check_members(["docs/Readme/a.txt", "docs/Readme/b.txt"])

    def test_archive_rejects_output_inside_source_before_opening_zip(self):
        from unittest.mock import patch
        with tempfile.TemporaryDirectory() as temp:
            source = Path(temp)
            with patch.object(zipfile, "ZipFile", side_effect=AssertionError("Must not open destination")):
                with self.assertRaisesRegex(ValueError, "outside"):
                    release["archive"](source, source / "output.zip")

    def test_archive_supports_entries_past_zip64_boundary(self):
        # Exercise Zip64 without creating a huge fixture or consuming disk.
        from unittest.mock import patch
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            source = root / "source"
            source.mkdir()
            payload = b"fixture" * 100
            (source / "large.txt").write_bytes(payload)
            target = root / "bundle.zip"
            with patch.object(zipfile, "ZIP64_LIMIT", 128):
                release["archive"](source, target)
            with zipfile.ZipFile(target) as bundle:
                self.assertEqual(bundle.read("large.txt"), payload)

    def test_archive_compresses_repeatable_fixture_and_is_deterministic(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            source = root / "source"
            source.mkdir()
            payload = b"repeatable release fixture" * 4000
            (source / "readme.txt").write_bytes(payload)
            first, second = root / "first.zip", root / "second.zip"
            release["archive"](source, first)
            release["archive"](source, second)
            self.assertEqual(first.read_bytes(), second.read_bytes())
            self.assertLess(first.stat().st_size, len(payload))
            with zipfile.ZipFile(first) as bundle:
                release["check_archive_members"](bundle)
                self.assertEqual(bundle.read("readme.txt"), payload)


class FlatHelpTests(unittest.TestCase):
    def test_isolated_help_preserves_labels_anchors_examples_and_remote_links(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            source, out = root / "source", root / "app"
            (source / "docs").mkdir(parents=True)
            out.mkdir()
            (source / "README.md").write_text("[Privacy](docs/RELEASE.md#legal)\n", encoding="utf-8")
            (source / "docs/RELEASE.md").write_text(
                "## legal\n[Справка](../README.md#обзор) [English](../README.md#overview) "
                "[Internet](https://example.invalid/path)\n"
                "```md\n[example](../ignored)\n```\n", encoding="utf-8")
            release["stage_flat_help"](source, out)
            self.assertEqual((out / "README.md").read_text(encoding="utf-8"),
                             "[Privacy](NLR-HELP-RELEASE.md#legal)\n")
            self.assertEqual((out / "NLR-HELP-RELEASE.md").read_text(encoding="utf-8"),
                             "## legal\n[Справка](README.md#обзор) [English](README.md#overview) "
                             "[Internet](https://example.invalid/path)\n"
                             "```md\n[example](../ignored)\n```\n")
            (source / "docs/RELEASE.md").write_text("[outside](../../secret.md)", encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "Unshipped help target"):
                release["stage_flat_help"](source, out)


    def test_packed_readme_has_offline_art_and_html_guide_links(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            source, out = root / "source", root / "app"
            (source / "docs").mkdir(parents=True)
            out.mkdir()
            image = source / "assets/preview/glass-home-ru.png"
            image.parent.mkdir(parents=True)
            image.write_bytes(b"fixture image")
            (source / "docs/TESTING.md").write_text("## Guide\n", encoding="utf-8")
            (source / "README.md").write_text(
                '<a href="docs/TESTING.md#guide">Руководство</a>\n'
                '<a href="assets/preview/glass-home-ru.png"><img src="assets/preview/glass-home-ru.png"></a>\n'
                '<a href="https://example.invalid/"><img src="https://img.shields.io/example" alt="Release"></a>\n',
                encoding="utf-8")
            release["stage_flat_help"](source, out)
            self.assertEqual((out / "NLR-HELP-HOME.png").read_bytes(), b"fixture image")
            self.assertEqual((out / "README.md").read_text(encoding="utf-8"),
                             '<a href="NLR-HELP-TESTING.md#guide">Руководство</a>\n'
                             '<a href="NLR-HELP-HOME.png"><img src="NLR-HELP-HOME.png"></a>\n'
                             '<a href="https://example.invalid/">Release</a>\n')


    def test_curated_build_source_includes_all_help_links_and_icon_provenance(self):
        # Exercise the actual build's curated PowerShell source selection, not
        # the full checkout which can mask a missing document in source.zip.
        root = Path(__file__).resolve().parents[1]
        script = (root / "packaging/build-release.ps1").read_text(encoding="utf-8")
        def selected(pattern):
            match = re.search(pattern, script, re.S)
            self.assertIsNotNone(match)
            return re.findall(r"'([^']+)'", match.group(1))
        docs = selected(r"\$docs = (.*?)\n\$releaseNotes =")
        items = selected(r"\$items = (.*?)\n    foreach \(\$item in \$items\)")
        version = tomllib.loads((root / "Cargo.toml").read_text(encoding="utf-8"))["workspace"]["package"]["version"]
        release_notes = f"RELEASE_NOTES_{version}.md"
        if (root / "docs" / release_notes).is_file():
            docs.append(release_notes)
        with tempfile.TemporaryDirectory() as temp:
            source, out = Path(temp) / "source", Path(temp) / "app"
            source.mkdir()
            out.mkdir()
            for item in items:
                origin = root / item
                if origin.is_file():
                    shutil.copyfile(origin, source / item)
            for section, filenames in (("docs", docs), ("security", ["TEST_RESULTS.md", "SECURITY_AUDIT.md"])):
                (source / section).mkdir()
                for name in filenames:
                    shutil.copyfile(root / section / name, source / section / name)
            for rel in release["HELP_ART"]:
                dest = source / rel
                dest.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(root / rel, dest)
            release["stage_flat_help"](source, out)
            self.assertTrue((out / "NLR-HELP-APP_ICONS.md").is_file())
            self.assertTrue((out / "NLR-HELP-FONTS.md").is_file())
            self.assertTrue((out / "NLR-HELP-BUBBLE_ORGANIZER.md").is_file())
            self.assertTrue((out / "NLR-HELP-PROCESS_INSPECTOR.md").is_file())
            # Every flat help page linked from the installed guides must also
            # be inside the embedded installer allowlist, not only the ZIP.
            layout = (root / "crates/nullora-install/src/layout.rs").read_text(encoding="utf-8")
            shipped = set(re.findall(r'"([^"]+)"', layout.split("pub const SHIPPED_FILES:", 1)[1].split("];", 1)[0]))
            declared = re.search(r"pub const SHIPPED_FILES: \[&str; (\d+)\]", layout)
            aliases = dict(re.findall(r'pub const (\w+): &str = "([^"]+)";', layout))
            array = layout.split("pub const SHIPPED_FILES:", 1)[1].split("= [", 1)[1].split("];", 1)[0]
            entries = [part.strip() for part in array.split(",") if part.strip()]
            resolved = [entry[1:-1] if entry.startswith('"') else aliases[entry] for entry in entries]
            self.assertEqual(int(declared.group(1)), len(resolved))
            self.assertEqual(len(resolved), len(set(resolved)))
            self.assertIn("NLR-HELP-SETTINGS.png", shipped)
            self.assertEqual((out / "NLR-HELP-SETTINGS.png").read_bytes(), (root / "assets/preview/glass-settings-en.png").read_bytes())
            self.assertFalse((out / "NLR-HELP-design.md").exists())
            for guide in (out / n for n in ("NLR-HELP-APP_ICONS.md", "NLR-HELP-FONTS.md", "NLR-HELP-BUBBLE_ORGANIZER.md", "NLR-HELP-PROCESS_INSPECTOR.md", "NLR-HELP-RELEASE_NOTES.md")):
                self.assertTrue(guide.is_file())
                self.assertIn(guide.name, shipped)

            self.assertIn("NLR-HELP-APP_ICONS.md", (out / "NLR-HELP-TEST_RESULTS.md").read_text(encoding="utf-8"))
            self.assertTrue((source / ".gitattributes").is_file())


class InventoryTests(unittest.TestCase):
    def test_graph_uses_resolved_edges_and_distinguishes_build_inputs(self):
        names = ("nullora-ui", "helper", "library", "builder", "macro", "dev-fixture")
        packages = [{"name": n, "version": "1.0", "id": n, "source": None if i < 2 else "registry+test",
                     "targets": [{"kind": ["proc-macro" if n == "macro" else "lib"]}]}
                    for i, n in enumerate(names)]
        edges = {"nullora-ui": [("helper", None), ("builder", "build"), ("dev-fixture", "dev")],
                 "helper": [("library", None), ("macro", None)], "builder": [("library", None)]}
        metadata = {"packages": packages, "workspace_members": ["nullora-ui", "helper"], "resolve": {"nodes": [
            {"id": n, "deps": [{"pkg": to, "dep_kinds": [{"kind": kind}]} for to, kind in edges.get(n, [])]}
            for n in names]}}
        refs, roles, graph = release["cargo_inventory"](metadata, ["nullora-ui"], "product")
        by_ref = {entry["ref"]: entry["dependsOn"] for entry in graph}
        self.assertEqual(by_ref["product"], [refs["nullora-ui"]])
        self.assertEqual(set(by_ref[refs["nullora-ui"]]), {refs["helper"], refs["builder"]})
        self.assertEqual(roles["library"], {"normal", "build"})
        self.assertEqual(roles["macro"], {"build"})
        self.assertNotIn("dev-fixture", roles)
        self.assertTrue(all(not r.startswith("path+") for r in by_ref))


    def test_bundled_svg_logos_inventory_has_hashes_and_license_notice(self):
        root = Path(__file__).resolve().parents[1]
        with tempfile.TemporaryDirectory() as temp:
            notices = Path(temp)
            components = []
            graph = [{"ref": "product", "dependsOn": []}]
            release["bundled_app_icons"](root, notices, components, graph)
            assets = root / "crates/nullora-ui/ui/app-icons"
            self.assertEqual(len(components), 5)
            self.assertEqual((notices / "svg-logos/CC0-1.0.txt").read_bytes(), (assets / "LICENSE.txt").read_bytes())
            self.assertEqual((notices / "svg-logos/APP_ICONS.md").read_bytes(), (root / "docs/APP_ICONS.md").read_bytes())
            self.assertEqual(set(graph[0]["dependsOn"]), {c["bom-ref"] for c in components})
            for component in components:
                self.assertEqual(component["licenses"], [{"expression": "CC0-1.0"}])
                self.assertEqual(component["hashes"][0]["content"], hashlib.sha256((assets / component["name"]).read_bytes()).hexdigest())
                self.assertTrue(component["externalReferences"][0]["url"].endswith("/logos/" + component["name"]))



class FontInventoryTests(unittest.TestCase):
    def fixture(self, root):
        fonts = root / "crates/nullora-ui/ui/fonts"
        fonts.mkdir(parents=True)
        (root / "docs").mkdir()
        (root / "docs/FONTS.md").write_text("Fixture provenance\n", encoding="utf-8")
        revision = "a" * 40
        entries = []
        for slug, mode in (("bundled", "bundled"), ("optional", "optional")):
            data, license_text = b"fixture font bytes", b"fixture OFL notice"
            filename, license_name = slug + ".ttf", slug + "-OFL.txt"
            if mode == "bundled":
                (fonts / filename).write_bytes(data)
            (fonts / license_name).write_bytes(license_text)
            url = f"https://raw.githubusercontent.com/google/fonts/{revision}/ofl/{slug}/{filename}"
            entries.append({"id": slug, "mode": mode, "family": slug.title(), "filename": filename,
                            "size": len(data), "sha256": hashlib.sha256(data).hexdigest(),
                            "sourceUrl": url, "url": url, "version": revision,
                            "licenseFilename": license_name, "licenseSize": len(license_text),
                            "licenseSha256": hashlib.sha256(license_text).hexdigest()})
        entries.append({"id": "system", "family": "System", "mode": "system", "size": 0,
                        "filename": None, "sha256": None, "licenseFilename": None})
        catalog = {"version": 1, "sourceCommit": revision, "fonts": entries}
        (fonts / "catalog.json").write_text(json.dumps(catalog), encoding="utf-8")
        notices = root / "notices"
        notices.mkdir()
        return fonts, notices, catalog

    def test_optional_inventory_is_distinct_from_bundled_and_has_licenses(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            _, notices, _ = self.fixture(root)
            components, graph = [], [{"ref": "product", "dependsOn": []}]
            release["font_inventory"](root, notices, components, graph)
            self.assertEqual([x["scope"] for x in components], ["required", "optional"])
            self.assertEqual(len(graph[0]["dependsOn"]), 2)
            self.assertEqual((notices / "optional/OFL.txt").read_bytes(), b"fixture OFL notice")
            self.assertTrue((notices / "font-catalog/FONTS.md").is_file())
            self.assertTrue((notices / "font-catalog/catalog.json").is_file())
            self.assertIn("not bundled", components[1]["properties"][0]["value"])

    def test_rejects_tampering_unapproved_url_duplicates_and_optional_binary(self):
        for mutation in ("binary", "license", "optional-copy", "foreign-host", "duplicate", "traversal"):
            with self.subTest(mutation=mutation), tempfile.TemporaryDirectory() as temp:
                root = Path(temp)
                fonts, notices, catalog = self.fixture(root)
                if mutation == "binary":
                    (fonts / "bundled.ttf").write_bytes(b"not matching")
                elif mutation == "license":
                    (fonts / "optional-OFL.txt").write_bytes(b"changed license")
                elif mutation == "optional-copy":
                    (fonts / "optional.ttf").write_bytes(b"fixture font bytes")
                elif mutation == "foreign-host":
                    catalog["fonts"][1]["url"] = "https://example.invalid/font.ttf"
                elif mutation == "duplicate":
                    catalog["fonts"][1]["id"] = "bundled"
                else:
                    catalog["fonts"][0]["licenseFilename"] = "../outside.txt"
                (fonts / "catalog.json").write_text(json.dumps(catalog), encoding="utf-8")
                with self.assertRaises(ValueError):
                    release["font_inventory"](root, notices, [], [{"ref": "product", "dependsOn": []}])

    def test_standalone_font_evidence_detects_consistent_archive_tampering(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            fonts, notices, catalog = self.fixture(root)
            components = []
            release["font_inventory"](root, notices, components, [{"ref": "product", "dependsOn": []}])
            def evidence(mutation=None):
                source_data, license_data = io.BytesIO(), io.BytesIO()
                with zipfile.ZipFile(source_data, "w") as source, zipfile.ZipFile(license_data, "w") as license_zip:
                    for p in fonts.iterdir():
                        b = p.read_bytes()
                        if mutation == "font" and p.name == "bundled.ttf":
                            b = b"tampered bytes"
                        source.writestr(p.relative_to(root).as_posix(), b)
                    source.writestr("docs/FONTS.md", (root / "docs/FONTS.md").read_bytes())
                    if mutation == "optional":
                        source.writestr("crates/nullora-ui/ui/fonts/optional.ttf", b"fixture font bytes")
                    for p in notices.rglob("*"):
                        if p.is_file():
                            license_zip.writestr(p.relative_to(notices).as_posix(), p.read_bytes())
                sbom = {"components": json.loads(json.dumps(components))}
                if mutation == "sbom":
                    sbom["components"][1]["scope"] = "required"
                with zipfile.ZipFile(source_data) as source, zipfile.ZipFile(license_data) as license_zip:
                    release["verify_font_evidence"](source, license_zip, sbom)
            evidence()
            for mutation in ("font", "optional", "sbom"):
                with self.subTest(mutation=mutation), self.assertRaises(ValueError):
                    evidence(mutation)

    def test_repository_font_catalog_matches_bundled_bytes_and_all_licenses(self):
        root = Path(__file__).resolve().parents[1]
        with tempfile.TemporaryDirectory() as temp:
            notices = Path(temp)
            components, graph = [], [{"ref": "product", "dependsOn": []}]
            release["font_inventory"](root, notices, components, graph)
            self.assertEqual(len(components), 12)
            self.assertEqual(sum(c["scope"] == "required" for c in components), 7)
            self.assertEqual(sum(c["scope"] == "optional" for c in components), 5)
            self.assertEqual(len(graph[0]["dependsOn"]), 12)
            for c in components:
                self.assertEqual(c["licenses"], [{"expression": "OFL-1.1"}])
                self.assertEqual(len(c["hashes"][0]["content"]), 64)


class ReleaseTests(unittest.TestCase):
    version = "1.2.3"

    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.stage = Path(temp.name)
        self.files = release["release_files"](self.version)
        self.lock = ("# fixture lockfile\n" + "".join(
            f'[[package]]\nname = "{name}"\nversion = "{self.version}"\n\n'
            for name in ("nullora-ui", "nullora-setup", "nullora-svc", "nlr")
        )).encode("utf-8")
        self.build = {
            "schemaVersion": 1, "version": self.version, "target": release["TARGET"],
            "gitCommit": "a" * 40, "gitTag": None, "signedRelease": False, "sourceModified": False,
            "dependencyLockSHA256": hashlib.sha256(self.lock).hexdigest(),
        }
        self.sbom = {"bomFormat": "CycloneDX", "specVersion": "1.6",
                     "metadata": {"component": {"name": "Nullora", "version": self.version}}}
        (self.stage / self.files[0]).write_bytes(b"fixture setup")
        self.zip(self.files[3], {"OFL.txt": b"fixture notice"})
        self.write(4, self.sbom)
        self.write(5, self.build)
        (self.stage / self.files[6]).write_bytes(b"fixture result")

    def write(self, index, value):
        (self.stage / self.files[index]).write_text(json.dumps(value), encoding="utf-8")

    def zip(self, name, entries):
        with zipfile.ZipFile(self.stage / name, "w") as archive:
            for entry, content in entries.items():
                archive.writestr(entry, content)

    def prepare(self, app_override=None, source_override=None):
        shared = {
            inner: (self.stage / outer).read_bytes() for inner, outer in
            zip(("LICENSES.zip", "SBOM.cdx.json", "BUILD-INFO.json", "security/TEST_RESULTS.md"), self.files[3:])
        }
        app_files = {"Nullora.exe": b"fixture app", "nullora-svc.exe": b"fixture service", "nlr.exe": b"fixture cli"}
        self.zip(self.files[1], {**shared, **app_files, "NulloraSetup.exe": b"fixture setup", **(app_override or {})})
        source_versions = {
            "Cargo.toml": f'[workspace.package]\nversion = "{self.version}"\n'.encode("utf-8"),
            "crates/nullora-ui/tauri.conf.json": json.dumps({"version": self.version}).encode(),
            "crates/nullora-setup/tauri.conf.json": json.dumps({"version": self.version}).encode(),
        }
        self.zip(self.files[2], {**shared, **source_versions, "Cargo.lock": self.lock, **(source_override or {})})
        release["release_manifest"](self.stage, self.version)
        self.checksums()

    def checksums(self):
        rows = [f"{release['digest'](self.stage / f)}  {f}" for f in [*self.files, "RELEASE-MANIFEST.json"]]
        (self.stage / "SHA256SUMS.txt").write_text("\n".join(rows) + "\n", encoding="utf-8")

    def verify(self):
        release["verify_release"](self.stage, self.version)

    def test_consistent_offline_fixture(self):
        self.prepare()
        self.verify()

    def beta_fixture(self):
        self.version = "2.0.0"
        self.setUp()
        self.build.update(release["release_channel_fields"](self.version), gitTag="v2.0.0-beta.4")
        self.write(5, self.build)
        root = self.stage / "font-fixture"
        fonts, notices, _ = FontInventoryTests().fixture(root)
        self.sbom["components"] = []
        release["font_inventory"](root, notices, self.sbom["components"], [{"ref": "product", "dependsOn": []}])
        self.write(4, self.sbom)
        self.zip(self.files[3], {p.relative_to(notices).as_posix(): p.read_bytes()
                                for p in notices.rglob("*") if p.is_file()})
        source = {p.relative_to(root).as_posix(): p.read_bytes() for p in fonts.iterdir() if p.is_file()}
        source["docs/FONTS.md"] = (root / "docs/FONTS.md").read_bytes()
        return source

    def test_beta_core_has_explicit_channel_in_both_manifests_and_archives(self):
        source = self.beta_fixture()
        self.prepare(source_override=source)
        self.verify()
        expected = {"releaseChannel": "beta", "displayVersion": "2.0.0-beta.4"}
        for name in ("BUILD-INFO.json", "RELEASE-MANIFEST.json"):
            data = json.loads((self.stage / name).read_bytes())
            self.assertEqual(data["version"], "2.0.0")
            self.assertEqual({k: data[k] for k in expected}, expected)
        for name in self.files[1:3]:
            with zipfile.ZipFile(self.stage / name) as archive:
                self.assertEqual(json.loads(archive.read("BUILD-INFO.json"))["displayVersion"], expected["displayVersion"])

    def test_beta_channel_required_and_cannot_claim_numeric_stable_tag(self):
        source = self.beta_fixture()
        original_build = dict(self.build)
        for changes in ({"releaseChannel": None}, {"displayVersion": "2.0.0"}, {"displayVersion": None},
                        {"releaseChannel": "stable"}, {"displayVersion": "2.0.0-beta.1"},
                        {"displayVersion": "2.0.0-beta.2"}, {"displayVersion": "2.0.0-beta.3"}, {"displayVersion": "2.0.0-beta.5"}):
            with self.subTest(changes=changes):
                build = {**original_build, **changes}
                self.write(5, build)
                with self.assertRaisesRegex(ValueError, "Release channel/display"):
                    self.prepare(source_override=source)
        for key in ("releaseChannel", "displayVersion"):
            build = dict(original_build)
            del build[key]
            self.write(5, build)
            with self.assertRaisesRegex(ValueError, "Release channel/display"):
                self.prepare(source_override=source)
        self.write(5, {**original_build, "gitTag": "v2.0.0"})
        self.prepare(source_override=source)
        with self.assertRaisesRegex(ValueError, "Build provenance"):
            self.verify()

    def test_beta_channel_tampering_rejected_even_with_matching_checksums(self):
        source = self.beta_fixture()
        self.prepare(source_override=source)
        path = self.stage / "RELEASE-MANIFEST.json"
        manifest = json.loads(path.read_bytes())
        for key, wrong in (("releaseChannel", "stable"), ("displayVersion", "2.0.0")):
            with self.subTest(key=key):
                path.write_text(json.dumps({**manifest, key: wrong}), encoding="utf-8")
                self.checksums()
                with self.assertRaisesRegex(ValueError, "Release channel/display"):
                    self.verify()
        # Rewrite BUILD-INFO in both archives and recompute all outer hashes.
        # The verifier must still reject a misleading stable designation.
        self.write(5, {**self.build, "releaseChannel": "stable"})
        for name in self.files[1:3]:
            with zipfile.ZipFile(self.stage / name) as archive:
                entries = {k: archive.read(k) for k in archive.namelist()}
            entries["BUILD-INFO.json"] = (self.stage / "BUILD-INFO.json").read_bytes()
            self.zip(name, entries)
        manifest["assets"] = [
            {"name": name, "size": (self.stage / name).stat().st_size, "sha256": release["digest"](self.stage / name)}
            for name in self.files
        ]
        path.write_text(json.dumps(manifest), encoding="utf-8")
        self.checksums()
        with self.assertRaisesRegex(ValueError, "Release channel/display"):
            self.verify()

    def test_legacy_numeric_metadata_is_unchanged(self):
        self.prepare()
        self.verify()
        manifest = json.loads((self.stage / "RELEASE-MANIFEST.json").read_bytes())
        for key in ("releaseChannel", "displayVersion"):
            self.assertNotIn(key, self.build)
            self.assertNotIn(key, manifest)
        self.write(5, {**self.build, "releaseChannel": "beta", "displayVersion": "1.2.3-beta.1"})
        with self.assertRaisesRegex(ValueError, "Release channel/display"):
            self.prepare()

    def test_release_version_uses_same_stable_numeric_format_as_update_client(self):
        for version in ("01.2.3", "1.02.3", "1.2.03", "4294967296.0.0", "1.2.3-rc.1"):
            with self.subTest(version=version), self.assertRaisesRegex(ValueError, "Invalid release version"):
                release["release_files"](version)

    def test_packaged_source_version_must_match_release(self):
        for path, body in (
            ("Cargo.toml", b'[workspace.package]\nversion = "9.9.9"\n'),
            ("crates/nullora-ui/tauri.conf.json", b'{"version":"9.9.9"}'),
            ("crates/nullora-setup/tauri.conf.json", b'{"version":"9.9.9"}'),
        ):
            with self.subTest(path=path):
                self.prepare(source_override={path: body})
                with self.assertRaisesRegex(ValueError, "Source version mismatch"):
                    self.verify()

    def test_lockfile_versions_must_match_release_even_when_hash_matches(self):
        self.lock = self.lock.replace(b'name = "nullora-ui"\nversion = "1.2.3"',
                                      b'name = "nullora-ui"\nversion = "9.9.9"')
        self.build["dependencyLockSHA256"] = hashlib.sha256(self.lock).hexdigest()
        self.write(5, self.build)
        self.prepare()
        with self.assertRaisesRegex(ValueError, "Source lockfile version mismatch"):
            self.verify()

    def test_sbom_product_and_version_must_match_release(self):
        for key, wrong in (("name", "Other"), ("version", "9.9.9")):
            with self.subTest(key=key):
                original = self.sbom["metadata"]["component"][key]
                self.sbom["metadata"]["component"][key] = wrong
                self.write(4, self.sbom)
                self.prepare()
                with self.assertRaisesRegex(ValueError, "SBOM"):
                    self.verify()
                self.sbom["metadata"]["component"][key] = original

    def test_build_tag_cannot_claim_a_different_version_or_modified_source(self):
        for tag, dirty, commit in (("v9.9.9", False, "a" * 40),
                                   ("v1.2.3", True, "a" * 40),
                                   ("v1.2.3", False, None)):
            with self.subTest(tag=tag, dirty=dirty, commit=commit):
                self.build.update(gitTag=tag, sourceModified=dirty, gitCommit=commit)
                self.write(5, self.build)
                self.prepare()
                with self.assertRaisesRegex(ValueError, "Build provenance"):
                    self.verify()

    def test_untagged_local_build_and_clean_matching_tag_are_valid(self):
        for tag, dirty, commit in ((None, True, None), ("v1.2.3", False, "a" * 40)):
            with self.subTest(tag=tag):
                self.build.update(gitTag=tag, sourceModified=dirty, gitCommit=commit)
                self.write(5, self.build)
                self.prepare()
                self.verify()

    def test_windows_archive_requires_all_three_program_files(self):
        for missing in ("Nullora.exe", "nullora-svc.exe", "nlr.exe"):
            with self.subTest(missing=missing):
                self.prepare()
                with zipfile.ZipFile(self.stage / self.files[1]) as app:
                    entries = {name: app.read(name) for name in app.namelist() if name != missing}
                self.zip(self.files[1], entries)
                release["release_manifest"](self.stage, self.version)
                self.checksums()
                with self.assertRaisesRegex(ValueError, "Missing Windows archive member"):
                    self.verify()

    def test_embedded_evidence_must_match_external_files(self):
        for side in ("app_override", "source_override"):
            for name in ("SBOM.cdx.json", "LICENSES.zip", "BUILD-INFO.json", "security/TEST_RESULTS.md"):
                with self.subTest(side=side, name=name):
                    self.prepare(**{side: {name: b"another build"}})
                    with self.assertRaises(ValueError):
                        self.verify()

    def test_manifest_cannot_disagree_with_build(self):
        self.prepare()
        path = self.stage / "RELEASE-MANIFEST.json"
        base = json.loads(path.read_text(encoding="utf-8"))
        for key, wrong in (("product", "Other"), ("sourceCommit", "b" * 40),
                           ("sourceTag", "v4.0.0"), ("signature", "authenticode")):
            with self.subTest(key=key):
                path.write_text(json.dumps({**base, key: wrong}), encoding="utf-8")
                self.checksums()
                with self.assertRaises(ValueError):
                    self.verify()


class PublicBuildTests(unittest.TestCase):
    def test_public_preflight_requires_clean_matching_git_tag(self):
        self.public_preflight("1.2.3", "v1.2.3")

    def test_public_beta_preflight_requires_beta_tag_not_numeric_tag(self):
        self.public_preflight("2.0.0", "v2.0.0-beta.4")

    def public_preflight(self, version, tag):
        shell = shutil.which("pwsh") or shutil.which("powershell")
        if not shell:
            self.skipTest("PowerShell unavailable")
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            script = Path("packaging/build-release.ps1")
            (root / "packaging").mkdir()
            shutil.copyfile(Path(__file__).with_name(script.name), root / script)
            for crate in ("nullora-ui", "nullora-setup"):
                dest = root / "crates" / crate
                dest.mkdir(parents=True)
                (dest / "tauri.conf.json").write_text(json.dumps({"version": version}))
            (root / "Cargo.toml").write_text(f'version = "{version}"\n')
            # Archive metadata is an assertion, not an independently checked Git tag.
            (root / "BUILD-INFO.json").write_text(json.dumps({
                "gitCommit": "a" * 40, "gitTag": "v" + version, "sourceModified": False,
            }))
            destination = root / "output"
            env = {**os.environ, "GIT_CONFIG_NOSYSTEM": "1", "GIT_CONFIG_GLOBAL": os.devnull}
            env.setdefault("USERPROFILE", folder)
            env["FIXTURE_PYTHON"] = sys.executable
            hidden = getattr(subprocess, "CREATE_NO_WINDOW", 0)
            def gate(expected="Public packaging requires"):
                result = subprocess.run([shell, "-NoProfile", "-NonInteractive", "-Command",
                    "function cargo { throw 'TEST_BOUNDARY_BEFORE_BUILD' }; "
                    "try { & ./packaging/build-release.ps1 -Public -OutputDirectory ./output "
                    "-PythonExecutable $env:FIXTURE_PYTHON } "
                    "catch { [Console]::WriteLine($_.Exception.Message); exit 1 }"],
                    cwd=root, env=env, capture_output=True, text=True, timeout=30, creationflags=hidden)
                self.assertEqual(result.returncode, 1)
                self.assertIn(expected, result.stdout + result.stderr)
                self.assertFalse(destination.exists())
            def git(*args):
                subprocess.run(["git", "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid",
                                *args], cwd=root, env=env, check=True, capture_output=True, timeout=15,
                               creationflags=hidden)
            gate()
            git("init", "--template=")
            git("add", ".")
            git("commit", "-m", "fixture")
            gate()
            git("tag", "v" + version)
            if tag != "v" + version:
                gate()
                git("tag", tag)
            gate("TEST_BOUNDARY_BEFORE_BUILD")
            if os.name == "nt":
                with tempfile.TemporaryDirectory() as local:
                    alias = Path(local) / "Microsoft" / "WindowsApps" / "python.exe"
                    alias.parent.mkdir(parents=True)
                    alias.touch()
                    env.update(LOCALAPPDATA=local, FIXTURE_PYTHON=str(alias))
                    gate("Python launcher or Store alias refused")
                    env["FIXTURE_PYTHON"] = sys.executable
            (root / "changed").write_text("dirty")
            gate()


if __name__ == "__main__":
    unittest.main()
