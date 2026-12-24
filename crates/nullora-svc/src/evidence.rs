//! A bounded projection of membership the policy selector already established.
//! This is private, ephemeral observation only, never input to enforcement.
use serde_json::{json, Value};
use std::io::{self, Write};
use std::time::{Instant, SystemTime, UNIX_EPOCH};

const MAX_ROWS: usize = 256;
const DETAIL_BYTES: usize = 1024;
const MAX_DOCUMENT: usize = 192 * 1024;
const FRESH_MS: u64 = 5_000;
// Reserve space for api::ok's envelope and delimiter. Never enlarge the pipe.
const MAX_STATUS: usize = (nullora_win::pipe::MAX_LINE * 4) as usize - 64;

#[derive(Default)]
pub(crate) struct Batch {
    rows: Vec<Row>,
    pub partial: bool,
    truncated: bool,
}
struct Row {
    bubble: String,
    pid: u32,
    start: u64,
    name: String,
    path: Option<String>,
    configured: bool,
    shared: &'static str,
}

impl Batch {
    pub fn observe(
        &mut self,
        bubble: &str,
        process: &nullora_win::procs::Proc,
        info: &nullora_win::procs::ProcessInfo,
        configured: bool,
        shared: impl FnOnce() -> &'static str,
    ) {
        let (pid, start) = (process.pid, info.start);
        let (name, path) = (process.name.as_str(), info.path.as_str());
        if self.rows.len() >= MAX_ROWS
            || name.is_empty()
            || name.len() > DETAIL_BYTES
            || name.chars().any(char::is_control)
            || start == 0
            || pid <= 4
        {
            self.truncated = true;
            return;
        }
        let path = (path.len() <= DETAIL_BYTES
            && !path.chars().any(char::is_control)
            && std::path::Path::new(path).is_absolute())
        .then(|| path.to_owned());
        self.rows.push(Row {
            bubble: bubble.to_owned(),
            pid,
            start,
            name: name.to_owned(),
            path,
            configured,
            shared: shared(),
        });
    }
}
pub(crate) struct Cache {
    session: String,
    revision: u64,
    generation: u64,
    at: Option<Instant>,
    retained: bool,
    batch: Batch,
}
impl Default for Cache {
    fn default() -> Self {
        // Not a credential, just an opaque comparison namespace. Time+PID separates
        // service restarts; a process-local ordinal separates concurrent test hosts.
        use std::sync::atomic::{AtomicU64, Ordering};
        static NEXT: AtomicU64 = AtomicU64::new(1);
        let epoch = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos();
        let ordinal = NEXT.fetch_add(1, Ordering::Relaxed);
        Self {
            session: format!("{epoch:x}-{:x}-{ordinal:x}", std::process::id()),
            revision: 1,
            generation: 0,
            at: None,
            retained: false,
            batch: Batch::default(),
        }
    }
}
impl Cache {
    pub fn accept(&mut self, at: Instant, batch: Batch) {
        self.generation = self.generation.saturating_add(1);
        self.at = Some(at);
        self.retained = false;
        self.batch = batch;
    }
    pub fn failed(&mut self) {
        self.retained = self.at.is_some();
    }
    pub fn revise(&mut self) {
        self.revision = self.revision.saturating_add(1);
        self.generation = 0;
        self.at = None;
        self.retained = false;
        self.batch = Batch::default();
    }
    pub fn add_to_status(
        &self,
        status: &mut Value,
        now: Instant,
        scope_known: bool,
        rules_coherent: bool,
        rule_for: impl Fn(&str, &str) -> &'static str,
    ) {
        let age = self.at.filter(|_| scope_known).map(|at| {
            now.saturating_duration_since(at)
                .as_millis()
                .min(u128::from(u32::MAX)) as u64
        });
        let outcome = match (age, self.retained) {
            (None, _) => "unavailable",
            (Some(_), true) => "retained",
            _ => "sampled",
        };
        let eligible = outcome == "sampled"
            && age.is_some_and(|ms| ms <= FRESH_MS)
            && !self.batch.partial
            && !self.batch.truncated
            && rules_coherent;
        let mut header = json!({
            "version":1,"session":self.session,"policyRevision":self.revision,
            "generation":if age.is_some() {self.generation} else {0},
            "outcome":outcome,"ageMs":age,"partial":age.is_some() && self.batch.partial,
            "truncated":age.is_some() && self.batch.truncated,"rows":[]
        });
        let Some(space) = MAX_STATUS.checked_sub(wire_len(status).saturating_add(24)) else {
            return;
        };
        let budget = MAX_DOCUMENT.min(space);
        let mut size = wire_len(&header);
        if size > budget {
            return;
        }
        let mut rows: Vec<Value> = Vec::new();
        if age.is_some() {
            for r in &self.batch.rows {
                let rule = r
                    .path
                    .as_deref()
                    .filter(|_| eligible)
                    .map_or("unknown", |path| rule_for(&r.bubble, path));
                let row = json!({"bubbleId":r.bubble,"pid":r.pid,"start":r.start.to_string(),
                    "role":if r.configured {"configured"} else {"descendant"},
                    "sharedKind":r.shared,"name":r.name,"path":r.path,"rule":rule});
                size = size.saturating_add(wire_len(&row) + 1);
                if size > budget {
                    header["truncated"] = json!(true);
                    // The observed prefix is still useful, but not a complete sample.
                    for old in &mut rows {
                        old["rule"] = json!("unknown");
                    }
                    break;
                }
                rows.push(row);
            }
        }
        header["rows"] = Value::Array(rows);
        status["processEvidence"] = header;
    }
}
// Counting doesn't allocate a second copy of the legacy payload.
fn wire_len(value: &Value) -> usize {
    struct Count(usize);
    impl Write for Count {
        fn write(&mut self, bytes: &[u8]) -> io::Result<usize> {
            self.0 = self.0.saturating_add(bytes.len());
            Ok(bytes.len())
        }
        fn flush(&mut self) -> io::Result<()> {
            Ok(())
        }
    }
    let mut counter = Count(0);
    if serde_json::to_writer(&mut counter, value).is_err() {
        return usize::MAX;
    }
    counter.0
}

#[cfg(test)]
mod tests {
    use super::*;
    use nullora_win::procs::{Proc, ProcessInfo};
    use std::time::Duration;
    fn add(b: &mut Batch, pid: u32, path: &str) {
        b.observe(
            "tools",
            &Proc {
                pid,
                ppid: 1,
                name: "helper.exe".into(),
            },
            &ProcessInfo {
                start: u64::MAX,
                path: path.into(),
            },
            false,
            || "none",
        );
    }
    fn with_one() -> Batch {
        let mut b = Batch::default();
        add(&mut b, 21, r"C:\Tools\helper.exe");
        b
    }
    fn doc(cache: &Cache, at: Instant) -> Value {
        let mut status = json!({});
        cache.add_to_status(&mut status, at, true, true, |_, _| "verifiedPath");
        status["processEvidence"].take()
    }
    #[test]
    fn unavailable_retention_generation_and_epochs_are_distinct() {
        let now = Instant::now();
        let mut cache = Cache::default();
        cache.failed();
        let missing = doc(&cache, now);
        assert!(missing["ageMs"].is_null());
        assert_eq!(missing["outcome"], "unavailable");
        cache.accept(now, with_one());
        let current = doc(&cache, now);
        assert_eq!(current["rows"][0]["start"], u64::MAX.to_string());
        assert_eq!(current["generation"], 1);
        assert_eq!(current["rows"][0]["rule"], "verifiedPath");
        assert_eq!(
            doc(&cache, now + Duration::from_millis(FRESH_MS + 1))["rows"][0]["rule"],
            "unknown"
        );
        cache.failed();
        let retained = doc(&cache, now + Duration::from_millis(50));
        assert_eq!(retained["outcome"], "retained");
        assert_eq!(retained["generation"], current["generation"]);
        assert_eq!(retained["ageMs"], 50);
        assert_eq!(retained["rows"][0]["rule"], "unknown");
        cache.accept(now, Batch::default());
        let empty = doc(&cache, now);
        assert_eq!(empty["outcome"], "sampled");
        assert_eq!(empty["generation"], 2);
        assert_eq!(empty["rows"], json!([]));
        cache.revise();
        let revised = doc(&cache, now);
        assert_eq!(revised["generation"], 0);
        assert_eq!(revised["policyRevision"], 2);
        assert_eq!(revised["outcome"], "unavailable");
        assert_ne!(revised["session"], doc(&Cache::default(), now)["session"]);
    }
    #[test]
    fn denied_or_wrong_scope_never_invents_rules() {
        let now = Instant::now();
        let mut b = with_one();
        b.partial = true;
        let mut cache = Cache::default();
        cache.accept(now, b);
        let partial = doc(&cache, now);
        assert_eq!(partial["partial"], true);
        assert_eq!(partial["rows"][0]["rule"], "unknown");
        let mut s = json!({});
        cache.add_to_status(&mut s, now, false, true, |_, _| panic!("unavailable"));
        let missing = &s["processEvidence"];
        assert_eq!(missing["outcome"], "unavailable");
        assert_eq!(missing["rows"], json!([]));
        assert_eq!(missing["generation"], 0);
        cache.accept(now, with_one());
        cache.add_to_status(&mut s, now, true, false, |_, _| panic!("unverified"));
        assert_eq!(s["processEvidence"]["rows"][0]["rule"], "unknown");
    }
    #[test]
    fn paths_are_exact_or_omitted_and_row_limit_is_explicit() {
        let now = Instant::now();
        let mut b = Batch::default();
        add(&mut b, 6, "helper.exe");
        add(&mut b, 7, &format!("C:\\{}.exe", "Ж".repeat(900)));
        let mut cache = Cache::default();
        cache.accept(now, b);
        let evidence = doc(&cache, now);
        for row in evidence["rows"].as_array().unwrap() {
            assert!(row["path"].is_null());
            assert_eq!(row["rule"], "unknown");
        }
        let mut b = Batch::default();
        for pid in 10..(10 + MAX_ROWS as u32 + 1) {
            add(&mut b, pid, r"C:\Long\helper.exe");
        }
        cache.accept(now, b);
        let limited = doc(&cache, now);
        assert_eq!(limited["rows"].as_array().unwrap().len(), MAX_ROWS);
        assert_eq!(limited["truncated"], true);
        assert!(limited["rows"]
            .as_array()
            .unwrap()
            .iter()
            .all(|row| row["rule"] == "unknown"));
    }
    #[test]
    fn wire_budget_with_escaped_unicode_and_legacy_payload_never_breaks_status() {
        let now = Instant::now();
        let mut b = Batch::default();
        let path = format!("C:\\{}\\helper.exe", "Ж\\".repeat(295));
        for pid in 10..(10 + MAX_ROWS as u32) {
            add(&mut b, pid, &path);
        }
        let mut cache = Cache::default();
        cache.accept(now, b);
        for size in [0, MAX_STATUS - 900, MAX_STATUS - 1] {
            let legacy = " ".repeat(size);
            let mut s = json!({"legacy":legacy});
            cache.add_to_status(&mut s, now, true, true, |_, _| "verifiedPath");
            if let Some(e) = s.get("processEvidence") {
                assert!(wire_len(e) <= MAX_DOCUMENT);
                assert!(wire_len(&s) < MAX_STATUS);
                assert_eq!(e["truncated"], true);
                assert!(e["rows"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .all(|row| row["rule"] == "unknown"));
            } else {
                assert!(size > MAX_STATUS - 100);
            }
            assert_eq!(s["legacy"], legacy);
        }
    }
}
