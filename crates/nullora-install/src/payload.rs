use flate2::read::GzDecoder;
use flate2::write::GzEncoder;
use flate2::Compression;
use std::collections::HashSet;
use std::io::{self, Error, ErrorKind, Read, Write};
use std::path::Path;

const MAGIC: &[u8; 5] = b"NLRP1";
const MAX_NAME: usize = 64;
const MAX_TOTAL: u64 = 256 * 1024 * 1024;
const RESERVED: [&str; 22] = [
    "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8",
    "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
];

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Entry {
    pub name: String,
    pub data: Vec<u8>,
}

fn invalid(what: &str) -> Error {
    Error::new(ErrorKind::InvalidData, what.to_string())
}

pub fn safe_name(name: &str) -> bool {
    let plain = |c: char| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.');
    let stem = name.split('.').next().unwrap_or("").to_ascii_uppercase();
    !name.is_empty()
        && name.len() <= MAX_NAME
        && name.chars().all(plain)
        && !name.starts_with('.')
        && !name.ends_with('.')
        && !RESERVED.contains(&stem.as_str())
}

pub fn pack(entries: &[Entry]) -> io::Result<Vec<u8>> {
    let mut body = Vec::new();
    body.extend_from_slice(MAGIC);
    body.extend_from_slice(&(entries.len() as u32).to_le_bytes());
    for entry in entries {
        if !safe_name(&entry.name) {
            return Err(invalid("unsafe file name in payload"));
        }
        body.push(entry.name.len() as u8);
        body.extend_from_slice(entry.name.as_bytes());
        body.extend_from_slice(&(entry.data.len() as u64).to_le_bytes());
        body.extend_from_slice(&entry.data);
    }
    let mut encoder = GzEncoder::new(Vec::new(), Compression::best());
    encoder.write_all(&body)?;
    encoder.finish()
}

struct Cursor<'a> {
    bytes: &'a [u8],
    at: usize,
}

impl<'a> Cursor<'a> {
    fn take(&mut self, n: usize) -> io::Result<&'a [u8]> {
        let end = self
            .at
            .checked_add(n)
            .filter(|&end| end <= self.bytes.len())
            .ok_or_else(|| invalid("payload is truncated"))?;
        let slice = &self.bytes[self.at..end];
        self.at = end;
        Ok(slice)
    }

    fn array<const N: usize>(&mut self) -> io::Result<[u8; N]> {
        let mut out = [0u8; N];
        out.copy_from_slice(self.take(N)?);
        Ok(out)
    }
}

pub fn unpack(packed: &[u8]) -> io::Result<Vec<Entry>> {
    let mut body = Vec::new();
    GzDecoder::new(packed)
        .take(MAX_TOTAL + 1)
        .read_to_end(&mut body)?;
    if body.len() as u64 > MAX_TOTAL {
        return Err(invalid("payload is too large"));
    }
    let mut cursor = Cursor {
        bytes: &body,
        at: 0,
    };
    if &cursor.array::<5>()? != MAGIC {
        return Err(invalid("not a Nullora payload"));
    }
    let count = u32::from_le_bytes(cursor.array()?) as usize;
    let mut seen = HashSet::new();
    let mut entries = Vec::new();
    for _ in 0..count {
        let [name_len] = cursor.array::<1>()?;
        let name = std::str::from_utf8(cursor.take(name_len as usize)?)
            .map_err(|_| invalid("file name is not text"))?
            .to_string();
        if !safe_name(&name) || !seen.insert(name.to_ascii_lowercase()) {
            return Err(invalid("unsafe or repeated file name in payload"));
        }
        let len = usize::try_from(u64::from_le_bytes(cursor.array()?))
            .map_err(|_| invalid("payload is truncated"))?;
        let data = cursor.take(len)?.to_vec();
        entries.push(Entry { name, data });
    }
    if cursor.at != body.len() {
        return Err(invalid("payload has trailing data"));
    }
    Ok(entries)
}

pub fn extract(entries: &[Entry], dir: &Path) -> io::Result<()> {
    std::fs::create_dir_all(dir)?;
    for entry in entries {
        if !safe_name(&entry.name) {
            return Err(invalid("unsafe file name in payload"));
        }
        std::fs::write(dir.join(&entry.name), &entry.data)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(name: &str, data: &[u8]) -> Entry {
        Entry {
            name: name.into(),
            data: data.to_vec(),
        }
    }

    #[test]
    fn files_survive_a_round_trip() {
        let files = vec![entry("Nullora.exe", &[7; 5000]), entry("LICENSE", b"GPL")];
        let packed = pack(&files).unwrap();
        assert!(packed.len() < 400, "repeated bytes should compress");
        assert_eq!(unpack(&packed).unwrap(), files);
    }

    #[test]
    fn an_empty_payload_is_valid() {
        assert!(unpack(&pack(&[]).unwrap()).unwrap().is_empty());
    }

    #[test]
    fn names_that_could_escape_the_folder_are_refused() {
        for bad in [
            "", "..", ".", "a/b", "a\\b", "C:x", "x:stream", "CON", "nul.txt", "Com1.exe", "a.",
            ".hidden", "sp ace", "ü.exe",
        ] {
            assert!(!safe_name(bad), "{bad:?} must be refused");
            assert!(pack(&[entry(bad, b"x")]).is_err(), "{bad:?} must not pack");
        }
        for good in [
            "Nullora.exe",
            "emergency-release.ps1",
            "THIRD_PARTY_NOTICES.md",
        ] {
            assert!(safe_name(good), "{good:?} must be allowed");
        }
    }

    #[test]
    fn damaged_data_is_an_error_not_a_panic() {
        let packed = pack(&[entry("a.txt", &[1; 100])]).unwrap();
        assert!(unpack(&packed[..packed.len() / 2]).is_err());
        assert!(unpack(b"not gzip").is_err());
        let mut flipped = packed.clone();
        let middle = flipped.len() / 2;
        flipped[middle] ^= 0xFF;
        assert!(unpack(&flipped).is_err());
    }

    #[test]
    fn lengths_larger_than_the_data_are_refused() {
        let mut body = MAGIC.to_vec();
        body.extend_from_slice(&1u32.to_le_bytes());
        body.push(5);
        body.extend_from_slice(b"a.txt");
        body.extend_from_slice(&u64::MAX.to_le_bytes());
        let mut encoder = GzEncoder::new(Vec::new(), Compression::fast());
        encoder.write_all(&body).unwrap();
        assert!(unpack(&encoder.finish().unwrap()).is_err());
    }

    #[test]
    fn repeated_names_differing_only_in_case_are_refused() {
        let files = vec![entry("a.txt", b"1"), entry("A.TXT", b"2")];
        assert!(unpack(&pack(&files).unwrap()).is_err());
    }

    #[test]
    fn extraction_writes_into_the_given_folder_only() {
        let dir = std::env::temp_dir().join(format!("nullora-payload-{}", std::process::id()));
        let files = vec![entry("one.txt", b"1"), entry("two.txt", b"22")];
        extract(&files, &dir).unwrap();
        assert_eq!(std::fs::read(dir.join("two.txt")).unwrap(), b"22");
        assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 2);
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
