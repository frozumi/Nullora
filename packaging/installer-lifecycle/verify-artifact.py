"""Inert, exact archive verification. No installer execution."""
import hashlib
import json
import re
import sys
import zipfile
from pathlib import Path

def require(v, reason):
    if not v: raise RuntimeError(reason)

def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()

def extract_file(z, name, path, max_size):
    members=[i for i in z.infolist() if i.filename.casefold()==name.casefold()]
    require(len(members)==1 and members[0].filename==name, f"Missing or ambiguous {name}")
    info=members[0]
    require(0<info.file_size<=max_size and not info.is_dir() and not (info.external_attr >> 16) & 0o170000 == 0o120000,
            f"Invalid member {name}")
    with z.open(info) as src, path.open("xb") as dest:
        while chunk:=src.read(1024*1024): dest.write(chunk)
    require(path.stat().st_size==info.file_size, "Member length mismatch")

def verify(outer, destination, target):
    require(digest(outer)==target["artifactSha"], "Actions ZIP digest mismatch")
    ver, sha=target["version"],target["commit"]
    prefix=f"Nullora-{ver}"
    assets={prefix+"-Setup-x64.exe",prefix+"-windows-x64.zip",prefix+"-source.zip",prefix+"-LICENSES.zip",
            prefix+"-SBOM.cdx.json","TEST_RESULTS.md","BUILD-INFO.json","RELEASE-MANIFEST.json","SHA256SUMS.txt"}
    destination.mkdir()
    stage=destination/"release"
    stage.mkdir()
    with zipfile.ZipFile(outer) as z:
        require(len(z.infolist())==len(assets) and set(z.namelist())==assets, "Unexpected outer archive entries")
        for name in sorted(assets): extract_file(z, name, stage/name, 256*1024*1024)
    manifest=json.loads((stage/"RELEASE-MANIFEST.json").read_text(encoding="utf8"))
    build=json.loads((stage/"BUILD-INFO.json").read_text(encoding="utf8"))
    require(manifest["product"]=="Nullora" and manifest["schemaVersion"]==1 and manifest["version"]==ver
            and manifest["sourceCommit"]==sha and manifest["signature"]=="unsigned","Unexpected release manifest")
    require(build["version"]==ver and build["gitCommit"]==sha and build["sourceModified"] is False
            and build["signedRelease"] is False,"Unexpected build metadata")
    rows=manifest["assets"]
    expected=assets-{"RELEASE-MANIFEST.json","SHA256SUMS.txt"}
    require(len(rows)==len(expected) and {r["name"] for r in rows}==expected, "Unexpected release manifest assets")
    for r in rows:
        p=stage/r["name"]
        require(p.stat().st_size==r["size"] and digest(p)==r["sha256"],"Manifest size/hash mismatch: "+p.name)
    sums={}
    for line in (stage/"SHA256SUMS.txt").read_text(encoding="utf8").splitlines():
        m=re.fullmatch(r"([a-f0-9]{64})  ([A-Za-z0-9_.-]+)",line)
        require(m and m[2] not in sums,"Unrecognized checksum")
        sums[m[2]]=m[1]
    require(set(sums)==assets-{"SHA256SUMS.txt"} and all(digest(stage/n)==v for n,v in sums.items()), "Checksum set mismatch")
    exe=stage/(prefix+"-Setup-x64.exe")
    windows=stage/(prefix+"-windows-x64.zip")
    require(not target["setupSha"] or digest(exe)==target["setupSha"],"Unexpected pinned installer SHA")
    require(not target["windowsSha"] or digest(windows)==target["windowsSha"],"Unexpected pinned Windows ZIP SHA")
    # Extract only exact binaries and collect hashes of every installed release member to compare.
    # Payload members in all reviewed versions are flat; security/TEST_RESULTS is ZIP-only.
    with zipfile.ZipFile(windows) as z:
        require(len(z.namelist())==len(set(n.casefold() for n in z.namelist())), "Ambiguous Windows ZIP names")
        require(hashlib.sha256(z.read("NulloraSetup.exe")).hexdigest()==digest(exe),"ZIP and release installer differ")
        files={}
        for n in ("Nullora.exe","nullora-svc.exe","nlr.exe"):
            p=destination/n
            extract_file(z,n,p,128*1024*1024)
            with p.open("rb") as f: require(f.read(2)==b"MZ", "Wrong executable header")
            files[n]=digest(p)
        for n in ("emergency-release.ps1","BUILD-INFO.json","NLR-HELP-APP_ICONS.md","NLR-HELP-FONTS.md","NLR-HELP-BUBBLE_ORGANIZER.md","NLR-HELP-PROCESS_INSPECTOR.md"):
            files[n]=hashlib.sha256(z.read(n)).hexdigest()
        if ver=="1.13.2":
            n="NLR-HELP-RELEASE_NOTES.md"
            files[n]=hashlib.sha256(z.read(n)).hexdigest()
    (destination/"receipt.json").write_text(json.dumps({"version":ver,"commit":sha,"setupSha":digest(exe),"windowsSha":digest(windows),"files":files},indent=2),encoding="utf8")
    print(f"Verified {ver} exact Actions artifact, SHA256SUMS, manifest and Windows ZIP, unsigned EXE SHA256 {digest(exe)}",flush=True)

if __name__=="__main__":
    target=json.loads(Path(sys.argv[3]).read_text(encoding="utf-8-sig"))
    verify(Path(sys.argv[1]),Path(sys.argv[2]),target)
