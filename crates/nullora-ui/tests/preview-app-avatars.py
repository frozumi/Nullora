"""Bubble SVG avatar regression; local synthetic preview, no native bridge.
Run python tests/preview-app-avatars.py from crates/nullora-ui.
All browser requests intercepted to repository resources, no VPN or discovery.
"""
import json
from pathlib import Path
import runpy
import sys
import tempfile
import traceback

sys.dont_write_bytecode = True
sys.stdout.reconfigure(encoding='utf-8', errors='replace')
h = runpy.run_path(str(Path(__file__).with_name('preview-coverage-functional.py')))
expect, EDGE, sync_playwright = h['expect'], h['EDGE'], h['sync_playwright']

A = r'C:\Fixture\Long Product A\Same.exe'
B = r'C:\Fixture\Long Product B\Same.exe'
APPS = [
    {'name':'Same', 'path':A},
    {'name':'Same', 'path':B},
    {'name':'Редактор Фото', 'path':r'C:\Fixture\Photo.exe'},
    {'name':'Google Chrome', 'path':r'C:\Fixture\Chrome.exe'},
    {'name':'<svg onload="alert(1)">', 'path':r'C:\Fixture\Literal.exe'},
    {'name':'X'*60, 'path':r'C:\Fixture\Long.exe'},
    {'name':'🫧', 'path':r'C:\Fixture\Emoji.exe'},
]
FIXTURE = [{'id':'fixture','name':'Fixture apps','enabled':True,'preset':None,'apps':APPS}]
STATUS = {**h['BASE'], 'rules':{**h['BASE']['rules'], 'coveredApps':{'fixture':[a['path'] for a in APPS if a['path'] != B]}, 'reservedApps':{'fixture':[]}}}
CASES = [
    (380,320,'ru','dark',130,'compact'),
    (380,320,'ru','light',130,'compact'),
    (1100,720,'en','dark',100,'normal'),
    (1100,720,'en','light',100,'normal'),
]

def fresh(browser, case):
    w, ht, lang, theme, zoom, size = case
    ctx = browser.new_context(viewport={'width':w,'height':ht}, color_scheme=theme,
                              reduced_motion='reduce', service_workers='block')
    ctx.route('**/*', h['router'])
    prefs = {'lang':lang,'theme':theme,'size':size,'level':'dev','onboarded':True,'fxMode':'static','zoom':zoom}
    ctx.add_init_script("Object.defineProperty(window,'__TAURI__',{value:undefined,writable:false});localStorage.setItem('nullora.prefs',"+json.dumps(json.dumps(prefs))+");")
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto('https://nullora.test/')
    page.wait_for_function('window.__nullora && window.__nullora.store.policy && !window.__TAURI__')
    page.set_default_timeout(7000)
    h['fixture'](page, STATUS, FIXTURE)
    return ctx, page, errors

def inspect(page, case, out):
    h['open_target'](page)
    h['assert_target'](page, 'app', 'fixture', B)
    rows = page.locator('.bubble-card .app-row')
    expect(rows).to_have_count(len(APPS))
    page.evaluate('document.fonts.ready')
    info = rows.evaluate_all('''rows => {
      const bounds = e=>e.getBoundingClientRect(), withinX=(a,b)=>a.left>=b.left-1&&a.right<=b.right+1;
      const overlaps=(a,b)=>a.left<b.right-1&&a.right>b.left+1&&a.top<b.bottom-1&&a.bottom>b.top+1;
      return rows.map(row=>{
        const svg=row.querySelector('.bubble-app-avatar'), label=svg.querySelector('text'), mark=svg.querySelector('path');
        const text=row.querySelector('.text'), path=row.querySelector('.path'), cover=row.querySelector('.app-coverage'), button=row.querySelector('button');
        const box=bounds(row), art=bounds(svg), txt=bounds(text), action=bounds(button), state=bounds(cover), letter=label.getBBox();
        const group=[art,txt,action,state], range=document.createRange();range.selectNodeContents(path);
        return {key:row.dataset.focusKey, initials:label.textContent, pattern:mark.getAttribute('d'), hidden:svg.getAttribute('aria-hidden'), focusable:svg.getAttribute('focusable'), role:row.getAttribute('role'), aria:row.getAttribute('aria-label'),
          safe:svg.children.length===3&&[...svg.children].map(c=>c.tagName).join(',')==='rect,path,text'&&!svg.querySelector('[href],[src],[onload],script,image,foreignObject'),
          nonoverlap:group.every((a,i)=>group.slice(i+1).every(b=>!overlaps(a,b))), inside:group.every(b=>withinX(b,box)), ratio:art.width/art.height,
          lettersFit:letter.x>=0&&letter.x+letter.width<=36&&letter.y>=0&&letter.y+letter.height<=36,
          duplicate:row.classList.contains('duplicate-app-basename'), pathFits:[...range.getClientRects()].every(r=>withinX(r,bounds(path))), pathText:path.textContent,
          buttonOpacity:Number(getComputedStyle(button).opacity), rowWidth:box.width, avatarWidth:art.width};
      });
    }''')
    assert len(info)==len(APPS)
    assert all(r['hidden']=='true' and r['focusable']=='false' and r['role']=='group' and r['aria'] and r['safe'] and r['nonoverlap'] and r['inside'] and r['lettersFit'] and 0.99<=r['ratio']<=1.01 for r in info),info
    assert [r['initials'] for r in info]==['SA','SA','РФ','GC','SO','XX','?'],info
    assert info[0]['pattern']!=info[1]['pattern'],info[:2]
    assert info[0]['duplicate'] and info[1]['duplicate'] and info[0]['pathFits'] and info[1]['pathFits'],info[:2]
    assert not any(r['duplicate'] for r in info[2:]),info
    assert [r['pathText'] for r in info]==[a['path'] for a in APPS]
    assert page.evaluate('''() => {let p=document.querySelector('#page');return p.scrollWidth-p.clientWidth<=1&&document.documentElement.scrollWidth<=innerWidth+1}''')
    if case[0]==380:
        assert all(r['buttonOpacity']==1 for r in info),info
    # Capture actual coverage-row focus; same basename remains a separate key.
    page.locator('[data-coverage-focus]').scroll_into_view_if_needed()
    screenshot=out/f'{case[0]}-{case[2]}-{case[3]}-{case[4]}.png'
    page.screenshot(path=str(screenshot))
    # Rebuild with new synthetic learned-count evidence. Preserve specific focus
    # and identical local initials/pattern, rather than moving to the other Same.exe.
    page.evaluate("async()=>{const m=await import('./js/store.js');window.__mock.rules.learned={fixture:2};await m.refresh()}")
    h['assert_target'](page, 'app', 'fixture', B)
    new_pattern=page.locator('[data-coverage-focus] .bubble-app-avatar path').get_attribute('d')
    assert new_pattern==info[1]['pattern']
    # The exact remove action must stay usable in narrow and wide modes.
    target=page.locator('[data-coverage-focus] button')
    target.focus()
    expect(target).to_be_focused()
    # Wide mode deliberately reveals the controls on hover or keyboard focus.
    expect(target).to_have_css('opacity','1')
    target.press('Enter')
    page.wait_for_function('b=>!window.__nullora.store.policy.bubbles[0].apps.some(a=>a.path===b)', arg=B)
    assert page.evaluate('a=>window.__nullora.store.policy.bubbles[0].apps.some(x=>x.path===a)', A)
    expect(page.locator('.bubble-card .app-row')).to_have_count(len(APPS)-1)
    assert page.evaluate('window.__coverageCommands.every(c=>["status","policyGet","log","policySet"].includes(c))')
    return screenshot

if __name__=='__main__':
    out=Path(tempfile.gettempdir())/'nullora-1.8-app-avatars';out.mkdir(exist_ok=True)
    failures=[]
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True,executable_path=str(EDGE),args=['--disable-background-networking','--no-first-run','--disable-features=OptimizationHints,MediaRouter'])
        try:
            for case in CASES:
                ctx,page,errors=fresh(browser,case)
                try:
                    screenshot=inspect(page,case,out)
                    assert not errors,errors
                    print('PASS',case,screenshot,flush=True)
                except Exception as error:
                    print('FAIL',case,str(error),flush=True);failures.append(case)
                    traceback.print_exc()
                    page.screenshot(path=str(out/f'failed-{case[0]}-{case[3]}.png'))
                finally:ctx.close()
        finally:browser.close()
    print(f'{len(CASES)-len(failures)}/{len(CASES)} isolated SVG avatar viewport/action checks; no native networking',flush=True)
    raise SystemExit(bool(failures))
