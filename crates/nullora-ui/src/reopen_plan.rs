//! Coordinates the exact reviewed local entries. The callbacks are pure fixtures in tests.
use nullora_svc::api::ReviewedOutageApp;
use serde::Serialize;
use serde_json::Value;
use std::collections::HashSet;

#[derive(Clone, Copy, PartialEq, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Outcome {
    Requested,
    AlreadyRunning,
    Skipped,
    LaunchFailed,
}
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Receipt {
    pub outcome: Outcome,
    pub acknowledged: Option<bool>,
}

pub fn healthy(status: &Value) -> bool {
    status.get("state").and_then(Value::as_str) == Some("OK")
        && status.get("dryRun").and_then(Value::as_bool) == Some(false)
        && status.get("busy").is_some_and(Value::is_null)
        && status.get("lastFailure").is_some_and(Value::is_null)
        && status
            .get("canary")
            .is_some_and(|v| v.is_null() || v["leaked"].as_bool() == Some(false))
        && status["tunnel"]["alias"]
            .as_str()
            .is_some_and(|s| !s.trim().is_empty())
        && status["checksEnabled"].as_bool() == Some(true)
        && status["lastCheck"]["ok"].as_bool() == Some(true)
        && status["lastCheck"]["viaTunnel"].as_bool() == Some(true)
        && status["lastCheck"]["agoS"]
            .as_u64()
            .is_some_and(|age| age <= 90)
        && status["rules"]["set"] == "normal"
        && status["rules"]["verified"].as_bool() == Some(true)
        && status["rules"]["filters"].as_u64().is_some_and(|n| n > 0)
}

fn eligible(status: &Value, e: &ReviewedOutageApp) -> bool {
    if status["recoveryScope"].as_str() != Some(e.scope.as_str()) {
        return false;
    }
    let Some(apps) = status.get("outageApps").and_then(Value::as_array) else {
        return false;
    };
    let mut same = apps.iter().filter(|r| {
        r["path"]
            .as_str()
            .is_some_and(|p| p.eq_ignore_ascii_case(&e.path))
    });
    let Some(row) = same.next() else {
        return false;
    };
    same.next().is_none()
        && row["path"] == e.path
        && row["revision"] == e.revision
        && row["canReopen"].as_bool() == Some(true)
}

pub fn run(
    entries: &[ReviewedOutageApp],
    mut status: impl FnMut() -> Option<Value>,
    mut running: impl FnMut(&str) -> Option<bool>,
    mut launch: impl FnMut(&str) -> bool,
    mut ack: impl FnMut(&ReviewedOutageApp) -> bool,
) -> Result<Vec<Receipt>, &'static str> {
    let mut unique = HashSet::new();
    if entries.is_empty()
        || entries.len() > 200
        || entries.iter().any(|e| {
            e.scope.is_empty()
                || e.scope.len() > 20
                || !e.scope.bytes().all(|n| n.is_ascii_digit())
                || e.revision.is_empty()
                || e.revision.len() > 80
                || e.path.is_empty()
                || e.path.encode_utf16().count() > 32767
                || !unique.insert(e.path.replace('/', "\\").to_lowercase())
        })
    {
        return Err("outage:invalid-review");
    }
    let mut rows: Vec<_> = entries
        .iter()
        .map(|_| Receipt {
            outcome: Outcome::Skipped,
            acknowledged: None,
        })
        .collect();
    for (e, row) in entries.iter().zip(&mut rows) {
        // Validate the identity before probing anything named by the WebView.
        let Some(first) = status().filter(healthy) else {
            break;
        };
        if !eligible(&first, e) {
            continue;
        }
        let Some(existing) = running(&e.path) else {
            continue;
        };
        // Inspection may take time. Revalidate now, not just once for the batch.
        let Some(last) = status().filter(healthy) else {
            break;
        };
        if !eligible(&last, e) {
            continue;
        }
        row.outcome = if existing {
            Outcome::AlreadyRunning
        } else if launch(&e.path) {
            Outcome::Requested
        } else {
            Outcome::LaunchFailed
        };
        if matches!(row.outcome, Outcome::Requested | Outcome::AlreadyRunning) {
            let recorded = ack(e);
            row.acknowledged = Some(recorded);
            if !recorded {
                break;
            } // No retry or further starts after an uncertain acknowledgement.
        }
    }
    Ok(rows)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    fn entry(p: &str) -> ReviewedOutageApp {
        ReviewedOutageApp {
            path: p.into(),
            revision: "r1".into(),
            scope: "1".into(),
        }
    }
    fn good() -> Value {
        json!({"state":"OK","recoveryScope":"1","dryRun":false,"busy":null,"lastFailure":null,"canary":null,
        "tunnel":{"alias":"fixture"},"checksEnabled":true,"lastCheck":{"ok":true,"viaTunnel":true,"agoS":3},
        "rules":{"set":"normal","verified":true,"filters":2},
        "outageApps":[{"path":"A.exe","revision":"r1","canReopen":true},{"path":"B.exe","revision":"r1","canReopen":true}]})
    }
    #[test]
    fn reports_request_running_and_ack_separately() {
        let (mut launches, mut acks) = (vec![], vec![]);
        let result = run(
            &[entry("A.exe"), entry("B.exe")],
            || Some(good()),
            |p| Some(p == "B.exe"),
            |p| {
                launches.push(p.to_owned());
                true
            },
            |e| {
                acks.push(e.path.clone());
                true
            },
        )
        .unwrap();
        assert_eq!(launches, ["A.exe"]);
        assert_eq!(acks, ["A.exe", "B.exe"]);
        assert_eq!(result[0].outcome, Outcome::Requested);
        assert_eq!(result[1].outcome, Outcome::AlreadyRunning);
    }
    #[test]
    fn eligibility_must_survive_inspection_and_changes_between_rows() {
        let mut ticks = 0;
        let mut started = vec![];
        let r = run(
            &[entry("A.exe"), entry("B.exe")],
            || {
                ticks += 1;
                let mut s = good();
                if ticks == 2 {
                    s["outageApps"][0]["revision"] = json!("r2");
                }
                if ticks == 4 {
                    s["lastCheck"]["agoS"] = json!(91);
                }
                Some(s)
            },
            |_| Some(false),
            |p| {
                started.push(p.to_owned());
                true
            },
            |_| true,
        )
        .unwrap();
        assert!(started.is_empty());
        assert!(r
            .iter()
            .all(|r| r.outcome == Outcome::Skipped && r.acknowledged.is_none()));
        assert_eq!(ticks, 4);
    }
    #[test]
    fn missing_duplicate_and_stale_rows_do_not_probe_or_launch() {
        for mut s in [good(), good(), good(), good()].into_iter().enumerate() {
            match s.0 {
                0 => s.1["outageApps"] = json!([]),
                1 => s.1["outageApps"][1] = s.1["outageApps"][0].clone(),
                2 => s.1["dryRun"] = json!(true),
                _ => s.1["rules"]["verified"] = Value::Null,
            };
            let r = run(
                &[entry("A.exe")],
                || Some(s.1.clone()),
                |_| panic!(),
                |_| panic!(),
                |_| panic!(),
            )
            .unwrap();
            assert_eq!(r[0].outcome, Outcome::Skipped);
        }
    }
    #[test]
    fn only_remaining_entry_is_skipped_after_scope_change() {
        let mut calls = 0;
        let mut opened = Vec::new();
        let rows = run(
            &[entry("A.exe"), entry("B.exe")],
            || {
                calls += 1;
                let mut s = good();
                if calls == 4 {
                    s["recoveryScope"] = json!("2");
                }
                Some(s)
            },
            |_| Some(false),
            |p| {
                opened.push(p.to_owned());
                true
            },
            |_| true,
        )
        .unwrap();
        assert_eq!(opened, ["A.exe"]);
        assert_eq!(rows[0].acknowledged, Some(true));
        assert_eq!(rows[1].outcome, Outcome::Skipped);
        assert_eq!(rows[1].acknowledged, None);
    }

    #[test]
    fn unknown_ack_stops_subsequent_rows_and_never_relaunches() {
        let mut launches = 0;
        let r = run(
            &[entry("A.exe"), entry("B.exe")],
            || Some(good()),
            |_| Some(false),
            |_| {
                launches += 1;
                true
            },
            |_| false,
        )
        .unwrap();
        assert_eq!(launches, 1);
        assert_eq!(r[0].outcome, Outcome::Requested);
        assert_eq!(r[0].acknowledged, Some(false));
        assert_eq!(r[1].outcome, Outcome::Skipped);
    }
    #[test]
    fn unknown_process_or_failed_spawn_never_acknowledges() {
        let r = run(
            &[entry("A.exe"), entry("B.exe")],
            || Some(good()),
            |p| if p == "A.exe" { None } else { Some(false) },
            |_| false,
            |_| panic!(),
        )
        .unwrap();
        assert_eq!(r[0].outcome, Outcome::Skipped);
        assert_eq!(r[1].outcome, Outcome::LaunchFailed);
    }
    #[test]
    fn malformed_duplicate_review_is_rejected_before_any_io() {
        assert!(run(
            &[entry("A.exe"), entry("a.exe")],
            || panic!(),
            |_| panic!(),
            |_| panic!(),
            |_| panic!()
        )
        .is_err());
    }
}
