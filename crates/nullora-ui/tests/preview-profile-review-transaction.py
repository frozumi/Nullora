"""Independent acceptance of the import transaction on inert browser preview.
No native bridge, system rules, personal files or external requests. Route
responses are fixtures and expose writes so cancelled/stale reviews are testable.
Run from the repo root: python -B crates/nullora-ui/tests/preview-profile-review-transaction.py
"""
import json
import re
import runpy
import sys
from pathlib import Path
from urllib.parse import urlsplit

helpers = runpy.run_path(str(Path(__file__).with_name("preview-functional.py")))
EDGE, UI, PREFS = (helpers[key] for key in ("EDGE", "UI", "PREFS"))
sync_playwright, expect = helpers["sync_playwright"], helpers["expect"]
DOC_ROUTE = helpers["route_request"]

def route_request(route):
    parsed = urlsplit(route.request.url)
    if parsed.scheme != "https" or parsed.netloc != "nullora.test" or parsed.path != "/js/preview.js":
        DOC_ROUTE(route)
        return
    script = (UI / "js/preview.js").read_text(encoding="utf-8")
    marker = "window.__mock = status;"
    assert script.count(marker) == 1
    script = script.replace(marker, marker + r"""
  const profileFixture = {
    writes: [], reads: 0, behavior: 'normal', requireConfirmation: false, staged: null,
    alter() { policy.autoQuarantineS = 42; },
    exactCoverage(complete = true) {
      const first = 'C:\\Synthetic\\First\\Twin.exe', second = 'C:\\Synthetic\\Second\\Twin.exe';
      policy.mode = 'bubble';
      policy.bubbles = [
        {id:'first',name:'First fixture',enabled:true,apps:[{name:'First Twin',path:first}]},
        {id:'second',name:'Second fixture',enabled:true,apps:[{name:'Second Twin',path:second}]},
        {id:'disabled',name:'Disabled fixture',enabled:false,apps:[{name:'Disabled Twin',path:second}]},
      ];
      Object.assign(status, {mode:'bubble',state:'OK',dryRun:false,lastFailure:null,canary:null,
        checksEnabled:true,lastCheck:{ok:true,viaTunnel:true,agoS:2,ms:12},
        bubble:{processes:[],coveredProcesses:[]},bubbleServers:{}});
      // Native reservation evidence includes every configured group, even
      // disabled/empty ones. The deliberately incomplete variant must never
      // produce a precise application target.
      status.rules={set:'normal',filters:20,verified:true,coveredApps:{first:[first],second:[]},reservedApps:{first:[],second:[],...(complete?{disabled:[]}:{})},paths:[],learned:{}};
    },
    swapCoverage() {
      const first = policy.bubbles[0].apps[0].path, second = policy.bubbles[1].apps[0].path;
      status.rules.coveredApps = {first:[],second:[second]};
    },
    settle(accepted) {
      if (accepted && this.staged) {
        Object.assign(policy, structuredClone(this.staged));
        status.mode = policy.mode;
      }
      this.staged = null;
      status.busy = null;
    },
  };
  window.__profileFixture = profileFixture;""")
    marker = "case 'policyGet':"
    assert script.count(marker) == 1
    script = script.replace(marker, marker + """
          profileFixture.reads++;""")
    marker = "case 'policySet':"
    assert script.count(marker) == 1
    script = script.replace(marker, marker + """
          profileFixture.writes.push({confirm: req.confirm === true, policy: structuredClone(req.policy), close: req.confirmClose === true});
          if (profileFixture.requireConfirmation && !req.confirm) throw new Error('weakens protection, confirm needed: ProgramsUnprotected(1)');
          if (profileFixture.behavior === 'rejected') throw new Error('invalid policy: synthetic rejection');
          if (profileFixture.behavior === 'denied') throw new Error('access denied: Windows account');
          if (profileFixture.behavior === 'pending') {
            profileFixture.staged = structuredClone(req.policy);
            status.busy = true;
            return { pipe: 'preview', data: structuredClone(status) };
          }""")
    route.fulfill(status=200, content_type="text/javascript", body=script)

def fresh(browser, size=(860, 680), lang="en", zoom=100, look=None):
    context = browser.new_context(viewport={"width": size[0], "height": size[1]}, service_workers="block")
    context.route("**/*", route_request)
    initial = {**PREFS, "lang": lang, "zoom": zoom, "size": "compact" if size[0] <= 420 else "normal", "closeToTray": True, "notify": True}
    if look is not None:
        initial["lookStyle"] = look
    context.add_init_script(
        "Object.defineProperty(window, '__TAURI__', {value: undefined, writable: false});"
        "localStorage.setItem('nullora.prefs', " + json.dumps(json.dumps(initial)) + ");"
    )
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto("https://nullora.test/")
    page.wait_for_function("window.__nullora && window.__nullora.store.policy && !window.__TAURI__")
    page.locator("#nav [data-page='settings']").click()
    expect(page.locator("#page")).to_have_attribute("data-page", "settings")
    compact = page.locator('.set-compact-nav')
    if compact.is_visible(): compact.select_option('backup')
    else: page.locator(".set-nav-item[data-id='backup']").click()
    return context, page, errors

def profile():
    return {
        "format": "nullora-profile", "version": 1,
        "bubbles": [
            {"id": "claude", "name": "Replacement", "enabled": True, "apps": [
                {"name": "Independent fixture", "path": "C:\\Synthetic\\ProfileAcceptance\\New.exe"}]},
            {"id": "fixture-only", "name": "Fixture", "enabled": True, "apps": [
                {"name": "Fixture", "path": "C:\\Synthetic\\ProfileAcceptance\\Fixture.exe"}]},
        ],
        "interface": {"lang": "en", "level": "dev", "closeToTray": False, "notify": False},
    }

def active_dialog(page):
    return page.locator(".dialog:not(.leaving)").last

def start_review(page, data=None):
    # Backup's import action is the last existing row, before any preview dialog.
    trigger = page.locator("#set-backup .row button").last
    prior_writes = len(writes(page))
    trigger.click()
    source = active_dialog(page)
    expect(source).to_be_visible()
    source.locator("textarea").fill(json.dumps(data if data is not None else profile()))
    source.locator(".dialog-actions button.solid").click()
    page.wait_for_function("(count) => !!document.querySelector('.dialog:not(.leaving) .profile-import-review') || window.__profileFixture.writes.length > count", arg=prior_writes, timeout=8000)
    assert len(writes(page)) == prior_writes, "payload was submitted before the review"
    review = active_dialog(page).filter(has=page.locator(".profile-import-review"))
    expect(review).to_be_visible(timeout=5000)
    return review

def writes(page):
    return page.evaluate("window.__profileFixture.writes")

def persisted(page):
    return page.evaluate("JSON.parse(localStorage.getItem('nullora.prefs'))")

def current(page):
    return page.evaluate("window.__nullora.store.policy")

def cancel_review(page):
    original = current(page)
    prefs = persisted(page)
    review = start_review(page)
    assert writes(page) == [], "source preview must not send policySet"
    assert persisted(page) == prefs, "source preview must not write preferences"
    assert "ProfileAcceptance" not in review.inner_text()
    page.keyboard.press("Escape")
    expect(active_dialog(page)).to_have_count(0)
    assert writes(page) == []
    assert current(page) == original
    assert persisted(page) == prefs

def choose(review, *categories):
    for category in categories:
        review.locator(f"input[name='import-category'][value='{category}']").check()

def apply(review):
    review.locator(".dialog-actions button").last.click()

def no_dialogs(page):
    expect(page.locator(".dialog:not(.leaving)")).to_have_count(0)

def keep_collision(page):
    prefs = persisted(page)
    review = start_review(page)
    choose(review, "bubbles")
    expect(review.locator("input[name='import-collision'][value='keep']")).to_be_checked()
    assert writes(page) == []
    apply(review)
    page.wait_for_function("window.__profileFixture.writes.length === 1")
    page.wait_for_function("window.__nullora.store.policy.bubbles.some(b => b.id === 'fixture-only')")
    result = writes(page)[0]
    assert not result["confirm"], result
    assert {b["id"]: b["name"] for b in result["policy"]["bubbles"]} == {
        "claude": "Claude", "discord": "Discord", "fixture-only": "Fixture"
    }
    assert persisted(page) == prefs, "unchecked interface category was imported"

def replace_gate(page, accepted):
    prefs = persisted(page)
    page.evaluate("window.__profileFixture.requireConfirmation = true")
    review = start_review(page)
    choose(review, "bubbles", "interface")
    review.locator("input[name='import-collision'][value='some']").check()
    review.locator("input[name='import-replace-ordinal'][value='1']").check()
    apply(review)
    gate = active_dialog(page).filter(has=page.locator(".policy-review"))
    expect(gate).to_be_visible()
    assert [w["confirm"] for w in writes(page)] == [False]
    assert persisted(page) == prefs
    assert writes(page)[0]["policy"]["bubbles"][0]["name"] == "Replacement"
    if not accepted:
        page.keyboard.press("Escape")
        no_dialogs(page)
        assert [w["confirm"] for w in writes(page)] == [False]
        assert persisted(page) == prefs, "backend confirmation cancelled but preferences changed"
        assert current(page)["bubbles"][0]["name"] == "Claude"
        return
    gate.locator(".dialog-actions button").last.click()
    page.wait_for_function("window.__profileFixture.writes.length === 2")
    page.wait_for_function("window.__nullora.store.policy.bubbles[0].name === 'Replacement'")
    page.wait_for_function("JSON.parse(localStorage.getItem('nullora.prefs')).closeToTray === false")
    assert [w["confirm"] for w in writes(page)] == [False, True]
    assert persisted(page)["notify"] is False

def stale_after_gate(page):
    prefs = persisted(page)
    page.evaluate("window.__profileFixture.requireConfirmation = true")
    review = start_review(page)
    choose(review, "bubbles", "interface")
    review.locator("input[name='import-collision'][value='some']").check()
    review.locator("input[name='import-replace-ordinal'][value='1']").check()
    apply(review)
    gate = active_dialog(page).filter(has=page.locator(".policy-review"))
    expect(gate).to_be_visible()
    assert [w["confirm"] for w in writes(page)] == [False]
    page.evaluate("window.__profileFixture.alter()")
    gate.locator(".dialog-actions button").last.click()
    no_dialogs(page)
    page.wait_for_function("window.__nullora.store.policy && window.__nullora.store.policy.autoQuarantineS === 42")
    assert [w["confirm"] for w in writes(page)] == [False]
    assert persisted(page) == prefs

def cancel_close_hold(page):
    prefs = persisted(page)
    protection = {key: value for key, value in current(page).items() if key != "bubbles"}
    protection["bubbleAction"] = "kill"
    data = {"format":"nullora-profile", "version":1, "protection":protection, "interface":profile()["interface"]}
    review = start_review(page, data)
    choose(review, "protection", "interface")
    apply(review)
    hold = active_dialog(page)
    expect(hold).to_be_visible()
    expect(hold.locator(".dialog-actions button").last).to_contain_text("Hold")
    assert writes(page) == []
    page.keyboard.press("Escape")
    no_dialogs(page)
    assert writes(page) == []
    assert current(page)["bubbleAction"] == "freeze"
    assert persisted(page) == prefs

def stale_policy(page):
    prefs = persisted(page)
    review = start_review(page)
    choose(review, "bubbles", "interface")
    before_reads = page.evaluate("window.__profileFixture.reads")
    page.evaluate("window.__profileFixture.alter()")
    apply(review)
    no_dialogs(page)
    page.wait_for_function("(old) => window.__profileFixture.reads > old", arg=before_reads)
    assert writes(page) == [], "a stale review was submitted"
    assert persisted(page) == prefs

def stale_prefs(page):
    review = start_review(page)
    choose(review, "bubbles", "interface")
    page.evaluate("async () => { const m = await import('./js/store.js'); m.setPref('level', 'plus'); }")
    if review.is_visible():
        apply(review)
    no_dialogs(page)
    assert writes(page) == [], "a review with stale selected preferences was submitted"
    assert persisted(page)["level"] == "plus"

def rejected(page, behavior):
    prefs = persisted(page)
    page.evaluate("behavior => window.__profileFixture.behavior = behavior", behavior)
    review = start_review(page)
    choose(review, "bubbles", "interface")
    apply(review)
    page.wait_for_function("window.__profileFixture.writes.length === 1")
    no_dialogs(page)
    page.wait_for_timeout(350)
    assert [w["confirm"] for w in writes(page)] == [False]
    assert persisted(page) == prefs
    if behavior == "rejected":
        assert current(page)["bubbles"][0]["name"] == "Claude"

def pending_rollback(page):
    prefs = persisted(page)
    page.evaluate("window.__profileFixture.behavior = 'pending'")
    review = start_review(page)
    choose(review, "bubbles", "interface")
    apply(review)
    page.wait_for_function("window.__profileFixture.writes.length === 1 && window.__nullora.store.policyPending === true")
    assert persisted(page) == prefs
    page.evaluate("window.__profileFixture.settle(false)")
    page.wait_for_function("!window.__nullora.store.policyPending && window.__nullora.store.policy && !window.__nullora.store.policy.bubbles.some(b => b.id === 'fixture-only')")
    page.wait_for_timeout(250)
    assert persisted(page) == prefs, "staged/reverted network import still changed local preferences"
    assert [w["confirm"] for w in writes(page)] == [False]

def legacy_cancel(page):
    prefs = persisted(page)
    raw = current(page)
    assert raw and raw.get("schemaVersion") == 1
    raw["bubbles"] = raw["bubbles"][:1]
    review = start_review(page, raw)
    apply_button = review.locator(".dialog-actions button").last
    expect(apply_button).to_be_disabled()
    choose(review, "legacyReplace")
    expect(apply_button).to_be_enabled()
    page.keyboard.press("Escape")
    no_dialogs(page)
    assert writes(page) == []
    assert len(current(page)["bubbles"]) == 2
    assert persisted(page) == prefs

def legacy_apply(page):
    prefs = persisted(page)
    raw = current(page)
    raw["bubbles"] = raw["bubbles"][:1]
    page.evaluate("window.__profileFixture.requireConfirmation = true")
    review = start_review(page, raw)
    choose(review, "legacyReplace")
    apply(review)
    gate = active_dialog(page).filter(has=page.locator(".policy-review"))
    expect(gate).to_be_visible()
    assert [w["confirm"] for w in writes(page)] == [False]
    gate.locator(".dialog-actions button").last.click()
    page.wait_for_function("window.__profileFixture.writes.length === 2")
    page.wait_for_function("window.__nullora.store.policy.bubbles.length === 1")
    assert [w["confirm"] for w in writes(page)] == [False, True]
    assert writes(page)[-1]["policy"] == raw
    assert persisted(page) == prefs

def compact_review(page):
    data = profile()
    # Hostile labels remain inert; private path/peer data must not appear
    # in the preview even when user-provided application names are unusual.
    data["bubbles"][0]["name"] = "Very long imported label " * 2
    data["bubbles"][1]["name"] = "C:\\Synthetic\\ProfileAcceptance\\Group"
    review = start_review(page, data)
    choose(review, "bubbles")
    assert "ProfileAcceptance" not in review.inner_text()
    assert review.evaluate("node => node.scrollWidth <= node.clientWidth + 2")
    box = review.locator(".dialog-actions button").last.bounding_box()
    viewport = page.viewport_size
    assert box and box["y"] >= 0 and box["y"] + box["height"] <= viewport["height"] + 1
    page.keyboard.press("Escape")
    no_dialogs(page)
    assert writes(page) == []

FIRST_PATH=r"C:\Synthetic\First\Twin.exe"
SECOND_PATH=r"C:\Synthetic\Second\Twin.exe"

def proof(page):
    return page.evaluate("""async()=>{const {store}=await import('./js/store.js');
      const c=await import('./js/coverage-evidence.js');
      const report=c.coverageReport(store);return {
        exact:c.exactCoverageContext(store),target:report.target,targets:report.targets,
        incomplete:report.incomplete,policyIds:store.policy.bubbles.map(b=>b.id),
        buckets:Object.keys(store.status.rules.reservedApps),
        state:store.status.state,dryRun:store.status.dryRun,mode:store.status.mode,
        tunnel:typeof store.status.tunnel?.alias==='string'&&!!store.status.tunnel.alias.trim(),
        checked:store.status.checksEnabled&&store.status.lastCheck?.ok===true&&store.status.lastCheck?.viaTunnel===true&&store.status.lastCheck.agoS<=90,
        verified:store.status.rules.verified,covered:store.status.rules.coveredApps,
        policyFresh:store.policyFresh};
    }""")

def prepare_coverage(page, complete=True):
    page.evaluate("""async (complete) => {
      window.__profileFixture.exactCoverage(complete);
      const m = await import('./js/store.js');
      await m.loadPolicy();
      // Latest-wins polling may supersede a caller's sample. Assert the
      // accepted fixture rather than an unaccepted mutable preview object.
      for(let i=0;i<4;i++){
        await m.refresh();
        if(m.store.policy?.bubbles?.length===3&&m.store.policyFresh&&
          !!Object.hasOwn(m.store.status?.rules?.reservedApps||{},'disabled')===complete)return;
      }
      throw Error('Expected synthetic coverage was not accepted');
    }""",complete)
    page.locator("#nav [data-page='home']").click()
    expect(page.locator("#page")).to_have_attribute("data-page", "home")
    accepted=proof(page)
    assert accepted["policyIds"]==["first","second","disabled"],accepted
    # The missing-bucket negative differs ONLY in completeness of reservation
    # evidence; otherwise this fixture is an accepted, currently checked route.
    assert accepted["state"]=="OK" and accepted["mode"]=="bubble" and accepted["dryRun"] is False,accepted
    assert accepted["tunnel"] and accepted["checked"] and accepted["verified"] and accepted["policyFresh"],accepted
    assert accepted["covered"]=={"first":[FIRST_PATH],"second":[]},accepted
    assert accepted["exact"] is complete,accepted
    assert set(accepted["buckets"])==({"first","second","disabled"} if complete else {"first","second"}),accepted
    target=page.locator(".home-bubbles")
    expect(target).to_be_visible()
    if complete:
        assert accepted["target"]["kind"]=="app" and accepted["target"]["bubbleId"]=="second" and accepted["target"]["appPath"]==SECOND_PATH,accepted
        assert len(accepted["targets"])==1,accepted
        expect(target).to_have_attribute("data-coverage-target","")
    else:
        assert accepted["incomplete"] and accepted["target"] is None and accepted["targets"]==[],accepted
        expect(page.locator(".home-bubbles[data-coverage-target],.home-details[data-coverage-target]")).to_have_count(0)
    return target

def center_hit(locator):
    assert locator.evaluate("""b=>{const r=b.getBoundingClientRect();return r.width>0&&r.height>0&&b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}"""),"Control is not pointer-hittable"

def verify_home_detail(page):
    look=page.locator("html").get_attribute("data-look-style")
    if look=="classic":
        # Keep the legacy exact visible text contract in the Classic look.
        state=page.locator(".state-text")
        expect(state).to_be_visible()
        expect(state).to_contain_text("Second Twin")
        expect(state).to_have_attribute("title",re.compile(r"Second Twin.*Second fixture"))
    else:
        assert look=="glass",look
        # Glass intentionally moved redundant Home paragraph text into the
        # actual Details surface; both the exact reason and real target action
        # must be present, legible and hit-testable there.
        detail=page.locator(".home-details[data-coverage-target]")
        expect(detail).to_be_visible()
        center_hit(detail)
        detail.click()
        dialog=active_dialog(page)
        reason=dialog.locator(".coverage-detail")
        expect(reason).to_be_visible()
        expect(reason).to_contain_text('Second Twin')
        expect(reason).to_contain_text('Second fixture')
        assert 'First Twin' not in reason.inner_text() and 'Disabled Twin' not in reason.inner_text()
        action=dialog.locator(".dialog-actions button.solid")
        expect(action).to_be_visible()
        center_hit(action)
        return action
    return None

def assert_exact_destination(page):
    expect(page.locator("#page")).to_have_attribute("data-page", "bubbles")
    focused=page.locator(".bubble-card[data-focus-key='second'] .app-row[data-coverage-focus]")
    expect(focused).to_be_visible()
    expect(focused).to_be_focused()
    expect(focused).to_have_attribute("data-focus-key","coverage-app:"+SECOND_PATH)
    expect(focused).to_contain_text("Second Twin")
    expect(page.locator("[data-coverage-focus]")).to_have_count(1)
    expect(page.locator(".bubble-card[data-focus-key='first'] [data-coverage-focus],.bubble-card[data-focus-key='disabled'] [data-coverage-focus]")).to_have_count(0)
    page.evaluate("async () => { const m=await import('./js/store.js'); await m.refresh(); }")
    expect(focused).to_be_focused()
    expect(focused).to_have_attribute("data-focus-key","coverage-app:"+SECOND_PATH)
    assert writes(page)==[]

def exact_home_target(page, via_details=False):
    target=prepare_coverage(page)
    prefs=persisted(page)
    policy=current(page)
    action=verify_home_detail(page)
    if via_details:
        assert action is not None
        action.click()
    else:
        if action is not None:
            active_dialog(page).locator(".dialog-actions button").first.click()
            expect(page.locator(".dialog,.backdrop")).to_have_count(0)
        center_hit(target)
        target.click()
    assert_exact_destination(page)
    assert persisted(page)==prefs and current(page)==policy

def stale_home_target(page):
    target=prepare_coverage(page)
    prefs=persisted(page)
    policy=current(page)
    center_hit(target)
    page.evaluate("""() => {
      // The already-rendered target names Second. Before its real action
      // reaches the destination, current service evidence instead points to
      // First. Never opportunistically redirect to that different path.
      window.__profileFixture.swapCoverage();
      document.querySelector('.home-bubbles[data-coverage-target]').click();
    }""")
    expect(page.locator("#page")).to_have_attribute("data-page", "bubbles")
    note=page.locator(".coverage-target-note[role=status]")
    expect(note).to_be_visible()
    expect(note).to_be_focused()
    expect(page.locator("[data-coverage-focus]")).to_have_count(0)
    page.evaluate("async () => { const m=await import('./js/store.js'); await m.refresh(); }")
    accepted=proof(page)
    assert accepted["exact"] and accepted["target"]["bubbleId"]=="first" and accepted["target"]["appPath"]==FIRST_PATH,accepted
    expect(note).to_be_visible()
    expect(note).to_be_focused()
    expect(page.locator("[data-coverage-focus]")).to_have_count(0)
    assert writes(page)==[] and persisted(page)==prefs and current(page)==policy

def incomplete_home_target(page):
    target=prepare_coverage(page,complete=False)
    prefs=persisted(page)
    policy=current(page)
    detail=page.locator(".home-details")
    center_hit(detail)
    detail.click()
    dialog=active_dialog(page)
    expect(dialog.locator(".coverage-detail")).to_have_count(0)
    expect(dialog.locator(".dialog-actions button")).to_have_count(1)
    dialog.locator(".dialog-actions button").first.click()
    expect(page.locator(".dialog,.backdrop")).to_have_count(0)
    center_hit(target)
    target.click()
    expect(page.locator("#page")).to_have_attribute("data-page","bubbles")
    expect(page.locator("[data-coverage-focus]")).to_have_count(0)
    expect(page.locator(".coverage-target-note")).to_be_hidden()
    # The remaining configured groups exist, but their application coverage
    # is unknown: absent reserved evidence does not count as an empty bucket.
    for bubble in ("first","second"):
        expect(page.locator(f".bubble-card[data-focus-key='{bubble}'] .app-row .app-coverage")).to_have_class("app-coverage unknown")
    assert writes(page)==[] and persisted(page)==prefs and current(page)==policy

def main(browser):
    cases = [
        ("cancel", cancel_review, {}),
        ("default keep", keep_collision, {}),
        ("replace gate cancelled", lambda p: replace_gate(p, False), {}),
        ("replace gate accepted", lambda p: replace_gate(p, True), {}),
        ("stale after backend review", stale_after_gate, {}),
        ("close-app hold cancelled", cancel_close_hold, {}),
        ("stale service policy", stale_policy, {}),
        ("stale selected prefs", stale_prefs, {}),
        ("rejected", lambda p: rejected(p, "rejected"), {}),
        ("denied", lambda p: rejected(p, "denied"), {}),
        ("pending then rolled back", pending_rollback, {}),
        ("legacy full replace cancelled", legacy_cancel, {}),
        ("legacy full replace applied", legacy_apply, {}),
        ("RU compact review 130%", compact_review, {"size": (380, 320), "lang": "ru", "zoom": 130}),
        ("exact Home target, shared basename", exact_home_target, {"look":"classic"}),
        ("stale Home target, no redirect", stale_home_target, {"look":"classic"}),
        ("Glass exact Home target, shared basename", exact_home_target, {"look":"glass"}),
        ("Glass exact Details target, shared basename", lambda p:exact_home_target(p,via_details=True), {"look":"glass"}),
        ("Glass stale Home target, no redirect", stale_home_target, {"look":"glass"}),
        ("Classic incomplete reservation evidence", incomplete_home_target, {"look":"classic"}),
        ("Glass incomplete reservation evidence", incomplete_home_target, {"look":"glass"}),
    ]
    selected = sys.argv[1:]
    if selected:
        cases = [case for case in cases if case[0] in selected]
        assert cases, "No matching case"
    failed = []
    for label, fn, kwargs in cases:
        context, page, errors = fresh(browser, **kwargs)
        page.set_default_timeout(7000)
        try:
            fn(page)
            assert not errors, errors
            print("PASS", label, flush=True)
        except Exception as error:
            print("FAIL", label, str(error).split("Aria snapshot:", 1)[0], flush=True)
            failed.append(label)
        finally:
            context.close()
    assert not failed, failed

if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, executable_path=str(EDGE), args=["--disable-background-networking", "--no-first-run", "--disable-features=OptimizationHints,MediaRouter"])
        try:
            main(browser)
        finally:
            browser.close()
    print("PASS selected independent import/coverage acceptance checks; isolated browser fixture only")
