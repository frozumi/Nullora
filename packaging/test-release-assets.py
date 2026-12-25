import io
import hashlib
import json
import os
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
            image = source / "assets/brand/screenshot-home.png"
            image.parent.mkdir(parents=True)
            image.write_bytes(b"fixture image")
            (source / "docs/TESTING.md").write_text("## Guide\n", encoding="utf-8")
            (source / "README.md").write_text(
                '<a href="docs/TESTING.md#guide">Руководство</a>\n'
                '<a href="assets/brand/screenshot-home.png"><img src="assets/brand/screenshot-home.png"></a>\n'
                '<a href="https://example.invalid/"><img src="https://img.shields.io/example" alt="Release"></a>\n',
                encoding="utf-8")
            release["stage_flat_help"](source, out)
            self.assertEqual((out / "NLR-HELP-HOME.png").read_bytes(), b"fixture image")
            self.assertEqual((out / "README.md").read_text(encoding="utf-8"),
                             '<a href="NLR-HELP-TESTING.md#guide">Руководство</a>\n'
                             '<a href="NLR-HELP-HOME.png"><img src="NLR-HELP-HOME.png"></a>\n'
                             '<a href="https://example.invalid/">Release</a>\n')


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


class ReleaseTests(unittest.TestCase):
    version = "1.2.3"

    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.stage = Path(temp.name)
        self.files = release["release_files"](self.version)
        self.lock = b"# fixture\n"
        self.build = {
            "schemaVersion": 1, "version": self.version, "target": release["TARGET"],
            "gitCommit": "a" * 40, "gitTag": None, "signedRelease": False,
            "dependencyLockSHA256": hashlib.sha256(self.lock).hexdigest(),
        }
        self.sbom = {"bomFormat": "CycloneDX", "specVersion": "1.6",
                     "metadata": {"component": {"version": self.version}}}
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
        self.zip(self.files[1], {**shared, "NulloraSetup.exe": b"fixture setup", **(app_override or {})})
        self.zip(self.files[2], {**shared, "Cargo.lock": self.lock, **(source_override or {})})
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
        shell = shutil.which("pwsh") or shutil.which("powershell")
        if not shell:
            self.skipTest("PowerShell unavailable")
        version = "1.2.3"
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
