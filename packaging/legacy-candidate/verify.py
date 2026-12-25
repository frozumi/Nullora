"""Verify, do not rebuild or repack, the frozen historical 1.3.5 package."""
import hashlib
import json
import pathlib
import re
import shutil
import stat
import struct
import sys
import zipfile

src, dst = map(pathlib.Path, sys.argv[1:3])
sha = sys.argv[3]
if sha != "43e995dff837dd53385f23d15c9334174ee41339":
    raise ValueError("Not the audited historical source.")
version = "1.3.5"
prefix = "Nullora-" + version
names = [prefix + suffix for suffix in ("-Setup-x64.exe", "-windows-x64.zip", "-source.zip", "-LICENSES.zip", "-SBOM.cdx.json")] + ["BUILD-INFO.json", "TEST_RESULTS.md"]
def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()
def require(result, message):
    if not result:
        raise ValueError(message)
expected = [f"{digest(src/name)}  {name}" for name in names]
require((src/"SHA256SUMS.txt").read_text(encoding="utf-8-sig").splitlines() == expected, "Historical checksums differ")
require({p.name for p in src.iterdir() if p.is_file()} == set(names+["SHA256SUMS.txt"]), "Unexpected set of build files")
info = json.loads((src/names[5]).read_bytes())
require(info.get("version") == version and info.get("gitCommit") == sha and info.get("signedRelease") is False and info.get("sourceModified") is False, "Build identity mismatch")
require(info.get("target") == "x86_64-pc-windows-msvc", "Target mismatch")
sbom=json.loads((src/names[4]).read_bytes())
require(sbom.get("bomFormat")=="CycloneDX" and sbom.get("components"),"Missing SBOM evidence")
with (src/names[0]).open("rb") as f:
    require(f.read(2)==b"MZ","Not an installer PE")
    f.seek(0x3c); offset=struct.unpack("<I",f.read(4))[0];f.seek(offset)
    require(f.read(6)==b"PE\0\0\x64\x86","Not x64")
for filename in names[1:4]:
    with zipfile.ZipFile(src/filename) as z:
        seen=set()
        for member in z.infolist():
            parts=member.filename.rstrip("/").split("/")
            require(all(part and part not in (".","..") and not re.search(r'[\\:\x00-\x1f]',part) for part in parts),"Unsafe archive member")
            require(not stat.S_ISLNK(member.external_attr >> 16) and member.filename.casefold() not in seen,"Linked or duplicate archive member")
            seen.add(member.filename.casefold())
        require(z.testzip() is None,"ZIP integrity failure")
        if filename==names[1]:
            require(json.loads(z.read("BUILD-INFO.json"))==info,"Inner and outer provenance differ")
            require(hashlib.sha256(z.read("NulloraSetup.exe")).hexdigest()==digest(src/names[0]),"Inner and outer installer differ")
        if filename==names[2]:
            require(json.loads(z.read("BUILD-INFO.json"))==info and "Cargo.lock" in z.namelist(),"Source provenance differs")
dst.mkdir(exist_ok=False)
for name in names:
    shutil.copyfile(src/name,dst/name)
manifest={"schemaVersion":1,"product":"Nullora","version":version,"sourceCommit":sha,"sourceTag":None,"signature":"unsigned","assets":[{"name":n,"size":(dst/n).stat().st_size,"sha256":digest(dst/n)} for n in names]}
manifest_path=dst/"RELEASE-MANIFEST.json"
manifest_path.write_text(json.dumps(manifest,indent=2)+"\n",encoding="utf-8",newline="\n")
(dst/"SHA256SUMS.txt").write_text("\n".join(expected+[digest(manifest_path)+"  RELEASE-MANIFEST.json"])+"\n",encoding="utf-8",newline="\n")
for entry in manifest["assets"]:
    require(digest(src/entry["name"])==entry["sha256"],"Copy verification failed")
print("PASS: original 8-file legacy bundle, archived source and app metadata, x64 PE, ZIP CRC, identical inner installer, seven payloads plus verified release manifest and checksums")
