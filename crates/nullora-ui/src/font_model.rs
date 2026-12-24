use std::sync::atomic::{AtomicBool, Ordering};

pub const SOURCE_COMMIT: &str = "99c71a05dd6b9e1224bd42d3ecef52ad91f72f65";
pub const HOST: &str = "raw.githubusercontent.com";
pub const MAX_FONT_BYTES: usize = 1024 * 1024;
pub const MAX_CACHE_BYTES: u64 = 8 * 1024 * 1024;

// A failed acquisition must not construct/drop a guard and release the
// existing worker. Guard lifetime extends through the blocking operation.
pub struct JobGuard<'a>(&'a AtomicBool);
impl<'a> JobGuard<'a> {
    pub fn take(flag: &'a AtomicBool) -> Option<Self> {
        flag.compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
            .ok()
            .map(|_| Self(flag))
    }
}
impl Drop for JobGuard<'_> {
    fn drop(&mut self) {
        self.0.store(false, Ordering::Release);
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Status {
    Ready,
    Missing,
    Corrupt,
    CacheError,
    CacheLimit,
    Invalid,
    Busy,
    Unreachable,
    Timeout,
    HttpError,
    TooLarge,
    SizeMismatch,
    HashMismatch,
    Format,
}
impl Status {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Ready => "ready",
            Self::Missing => "missing",
            Self::Corrupt => "corrupt",
            Self::CacheError => "cacheError",
            Self::CacheLimit => "cacheLimit",
            Self::Invalid => "invalid",
            Self::Busy => "busy",
            Self::Unreachable => "unreachable",
            Self::Timeout => "timeout",
            Self::HttpError => "httpError",
            Self::TooLarge => "tooLarge",
            Self::SizeMismatch => "sizeMismatch",
            Self::HashMismatch => "hashMismatch",
            Self::Format => "format",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Pin {
    pub id: &'static str,
    pub source: &'static str,
    pub size: usize,
    pub sha256: &'static str,
}
impl Pin {
    // All five paths are literals pinned to an immutable commit. Neither the
    // request nor an arbitrary cache path can be supplied by an IPC caller.
    pub fn path(self) -> String {
        format!("/google/fonts/{SOURCE_COMMIT}/ofl/{}", self.source)
    }
    pub fn url(self) -> String {
        format!("https://{HOST}{}", self.path())
    }
    pub fn filename(self) -> String {
        format!("{}.ttf", self.sha256)
    }
}

pub const PINS: [Pin; 5] = [
    Pin {
        id: "ibmplexsans",
        source: "ibmplexsans/IBMPlexSans%5Bwdth%2Cwght%5D.ttf",
        size: 537244,
        sha256: "3b031aa4216174205bd8471f88a49b91f093169e9e87bd5262242bc5967fe2e3",
    },
    Pin {
        id: "nunitosans",
        source: "nunitosans/NunitoSans%5BYTLC%2Copsz%2Cwdth%2Cwght%5D.ttf",
        size: 571240,
        sha256: "f934d7142fb4784bf828da485b7dcbd90c0c80d514e9d49a5da0ed3a1ae2491d",
    },
    Pin {
        id: "montserrat",
        source: "montserrat/Montserrat%5Bwght%5D.ttf",
        size: 744936,
        sha256: "0f7b311b2f3279e4eef9b2f968bcdbab6e28f4daeb1f049f4f278a902bcd82f7",
    },
    Pin {
        id: "literata",
        source: "literata/Literata%5Bopsz%2Cwght%5D.ttf",
        size: 955132,
        sha256: "b41138c9373112f32abb589cc22e8674b06ed4048b0c513be922bdd26f274440",
    },
    Pin {
        id: "jetbrainsmono",
        source: "jetbrainsmono/JetBrainsMono%5Bwght%5D.ttf",
        size: 187208,
        sha256: "48715a42ec242c21e9f02692891e147d022299a52e48d5e413e1a942193ffeda",
    },
];
pub fn pin(id: &str) -> Option<Pin> {
    PINS.iter().copied().find(|p| p.id == id)
}

// The bundled catalog is checked against these immutable native pins. A
// mismatched catalog or optional URL is not accepted as a new download source.
pub fn manifest_matches(
    pin: Pin,
    id: &str,
    url: &str,
    size: usize,
    sha: &str,
    format: &str,
) -> bool {
    id == pin.id
        && url == pin.url()
        && size == pin.size
        && (12..=MAX_FONT_BYTES).contains(&size)
        && sha == pin.sha256
        && format == "ttf"
}

pub fn verify_bytes(
    pin: Pin,
    bytes: &[u8],
    digest: &impl Fn(&[u8]) -> String,
) -> Result<(), Status> {
    if bytes.len() > MAX_FONT_BYTES {
        return Err(Status::TooLarge);
    }
    if bytes.len() != pin.size {
        return Err(Status::SizeMismatch);
    }
    if bytes.len() < 12 || !bytes.starts_with(&[0, 1, 0, 0]) {
        return Err(Status::Format);
    }
    if digest(bytes) != pin.sha256 {
        return Err(Status::HashMismatch);
    }
    Ok(())
}

pub trait Cache {
    // None is ordinary missing. Unsafe topology, inaccessible data, or
    // oversized/corrupt existing bytes must be distinct errors.
    fn read(&mut self, pin: Pin) -> Result<Option<Vec<u8>>, Status>;
    fn preflight(&mut self, pin: Pin) -> Result<(), Status>;
    fn write_verified(&mut self, pin: Pin, bytes: &[u8]) -> Result<(), Status>;
}
pub trait Source {
    fn fetch(&mut self, pin: Pin) -> Result<Vec<u8>, Status>;
}
pub fn cached_bytes(
    cache: &mut impl Cache,
    pin: Pin,
    digest: &impl Fn(&[u8]) -> String,
) -> Result<Vec<u8>, Status> {
    let bytes = cache.read(pin)?.ok_or(Status::Missing)?;
    verify_bytes(pin, &bytes, digest).map_err(|_| Status::Corrupt)?;
    Ok(bytes)
}

// Called only by an explicit download command. Cached activation never uses
// this function or the Source trait. Cancellation/deadline is checked before
// network, after fetch and immediately before publishing; failure leaves the
// prior UI selection unchanged (the adapter never applies a font).
pub fn fetch_or_cached(
    cache: &mut impl Cache,
    source: &mut impl Source,
    pin: Pin,
    digest: &impl Fn(&[u8]) -> String,
    mut within_deadline: impl FnMut() -> bool,
) -> Result<(), Status> {
    if !within_deadline() {
        return Err(Status::Timeout);
    }
    match cached_bytes(cache, pin, digest) {
        Ok(_) => {
            return if within_deadline() {
                Ok(())
            } else {
                Err(Status::Timeout)
            }
        }
        Err(Status::Missing | Status::Corrupt) => {}
        Err(error) => return Err(error),
    }
    cache.preflight(pin)?;
    if !within_deadline() {
        return Err(Status::Timeout);
    }
    let bytes = source.fetch(pin)?;
    if !within_deadline() {
        return Err(Status::Timeout);
    }
    verify_bytes(pin, &bytes, digest)?;
    if !within_deadline() {
        return Err(Status::Timeout);
    }
    cache.write_verified(pin, &bytes)?;
    cached_bytes(cache, pin, digest)?;
    if within_deadline() {
        Ok(())
    } else {
        Err(Status::Timeout)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const DUMMY: Pin = Pin {
        id: "fixture",
        source: "fixture/font.ttf",
        size: 12,
        sha256: "verified",
    };
    const GOOD: [u8; 12] = [0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0];
    fn hash(bytes: &[u8]) -> String {
        if bytes == GOOD {
            "verified".into()
        } else {
            "wrong".into()
        }
    }
    #[derive(Default)]
    struct MockCache {
        bytes: Option<Vec<u8>>,
        reads: usize,
        checks: usize,
        writes: usize,
        blocked: Option<Status>,
        corrupt_write: bool,
    }
    impl Cache for MockCache {
        fn read(&mut self, _: Pin) -> Result<Option<Vec<u8>>, Status> {
            self.reads += 1;
            Ok(self.bytes.clone())
        }
        fn preflight(&mut self, _: Pin) -> Result<(), Status> {
            self.checks += 1;
            self.blocked.map_or(Ok(()), Err)
        }
        fn write_verified(&mut self, _: Pin, bytes: &[u8]) -> Result<(), Status> {
            self.writes += 1;
            self.bytes = Some(if self.corrupt_write {
                vec![0; bytes.len()]
            } else {
                bytes.to_vec()
            });
            Ok(())
        }
    }
    struct MockSource {
        result: Result<Vec<u8>, Status>,
        calls: usize,
    }
    impl Source for MockSource {
        fn fetch(&mut self, _: Pin) -> Result<Vec<u8>, Status> {
            self.calls += 1;
            self.result.clone()
        }
    }
    fn source() -> MockSource {
        MockSource {
            result: Ok(GOOD.to_vec()),
            calls: 0,
        }
    }

    #[test]
    fn exclusive_worker_does_not_unlock_on_failed_acquisition() {
        let busy = AtomicBool::new(false);
        let first = JobGuard::take(&busy).unwrap();
        assert!(JobGuard::take(&busy).is_none());
        assert!(busy.load(Ordering::Acquire));
        drop(first);
        assert!(JobGuard::take(&busy).is_some());
    }

    #[test]
    fn immutable_allowlist_and_manifest_pin() {
        assert_eq!(PINS.len(), 5);
        assert!(pin("https://example.invalid/font.ttf").is_none());
        assert!(pin("../../secret").is_none());
        assert!(pin("inter").is_none());
        let total: usize = PINS.iter().map(|p| p.size).sum();
        assert!((total as u64) <= MAX_CACHE_BYTES);
        for p in PINS {
            assert!(manifest_matches(p, p.id, &p.url(), p.size, p.sha256, "ttf"));
            assert!(p.sha256.len() == 64 && p.sha256.bytes().all(|c| c.is_ascii_hexdigit()));
            assert!(!manifest_matches(
                p,
                p.id,
                &(p.url() + "?x=1"),
                p.size,
                p.sha256,
                "ttf"
            ));
            assert!(!manifest_matches(
                p,
                p.id,
                &p.url(),
                p.size + 1,
                p.sha256,
                "ttf"
            ));
            assert!(!manifest_matches(p, p.id, &p.url(), p.size, "wrong", "ttf"));
        }
    }

    #[test]
    fn magic_hash_and_size_are_independent_and_bounded() {
        assert_eq!(verify_bytes(DUMMY, &GOOD, &hash), Ok(()));
        assert_eq!(
            verify_bytes(DUMMY, &vec![0; MAX_FONT_BYTES + 1], &hash),
            Err(Status::TooLarge)
        );
        assert_eq!(
            verify_bytes(DUMMY, &GOOD[..11], &hash),
            Err(Status::SizeMismatch)
        );
        assert_eq!(
            verify_bytes(DUMMY, b"<!DOCTYPE h>", &hash),
            Err(Status::Format)
        );
        let mut wrong = GOOD;
        wrong[11] = 1;
        assert_eq!(
            verify_bytes(DUMMY, &wrong, &hash),
            Err(Status::HashMismatch)
        );
    }
    #[test]
    fn verified_cache_has_no_network_and_each_load_rehashes() {
        let mut cache = MockCache {
            bytes: Some(GOOD.to_vec()),
            ..Default::default()
        };
        let mut net = source();
        assert_eq!(
            fetch_or_cached(&mut cache, &mut net, DUMMY, &hash, || true),
            Ok(())
        );
        assert_eq!(net.calls, 0);
        assert_eq!(cache.writes, 0);
        cache.bytes = Some(vec![0; 12]);
        assert_eq!(cached_bytes(&mut cache, DUMMY, &hash), Err(Status::Corrupt));
        assert_eq!(net.calls, 0);
    }
    #[test]
    fn explicit_download_repairs_corrupt_and_reopens_cache() {
        let mut cache = MockCache {
            bytes: Some(vec![0; 12]),
            ..Default::default()
        };
        let mut net = source();
        assert_eq!(
            fetch_or_cached(&mut cache, &mut net, DUMMY, &hash, || true),
            Ok(())
        );
        assert_eq!(net.calls, 1);
        assert_eq!(cache.writes, 1);
        assert_eq!(cache.reads, 2);
        let mut cache = MockCache {
            corrupt_write: true,
            ..Default::default()
        };
        assert_eq!(
            fetch_or_cached(&mut cache, &mut net, DUMMY, &hash, || true),
            Err(Status::Corrupt)
        );
    }
    #[test]
    fn bad_http_content_never_writes_or_retries() {
        let mut wrong = GOOD;
        wrong[11] = 1;
        for (result, expected) in [
            (Err(Status::HttpError), Status::HttpError),
            (Err(Status::Unreachable), Status::Unreachable),
            (Err(Status::Timeout), Status::Timeout),
            (Ok(vec![0; MAX_FONT_BYTES + 1]), Status::TooLarge),
            (Ok(GOOD[..11].to_vec()), Status::SizeMismatch),
            (Ok(b"<!DOCTYPE h>".to_vec()), Status::Format),
            (Ok(wrong.to_vec()), Status::HashMismatch),
        ] {
            let mut net = MockSource { result, calls: 0 };
            let mut cache = MockCache::default();
            assert_eq!(
                fetch_or_cached(&mut cache, &mut net, DUMMY, &hash, || true),
                Err(expected)
            );
            assert_eq!(net.calls, 1);
            assert_eq!(cache.writes, 0);
        }
    }
    #[test]
    fn unsafe_cache_or_deadline_stops_before_publish() {
        let mut cache = MockCache {
            blocked: Some(Status::CacheLimit),
            ..Default::default()
        };
        let mut net = source();
        assert_eq!(
            fetch_or_cached(&mut cache, &mut net, DUMMY, &hash, || true),
            Err(Status::CacheLimit)
        );
        assert_eq!(net.calls, 0);
        let mut cache = MockCache::default();
        let mut ticks = 0;
        assert_eq!(
            fetch_or_cached(&mut cache, &mut net, DUMMY, &hash, || {
                ticks += 1;
                ticks < 3
            }),
            Err(Status::Timeout)
        );
        assert_eq!(net.calls, 1);
        assert_eq!(cache.writes, 0);
    }
}
