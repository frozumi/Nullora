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
import re
import xml.etree.ElementTree as ET

sys.dont_write_bytecode = True
sys.stdout.reconfigure(encoding='utf-8', errors='replace')
h = runpy.run_path(str(Path(__file__).with_name('preview-coverage-functional.py')))
expect, EDGE, sync_playwright = h['expect'], h['EDGE'], h['sync_playwright']

A = r'C:\Fixture\Long Product A\Same.exe'
B = r'C:\Fixture\Long Product B\Same.exe'
APPS = [
    {'name':'Same', 'path':A},
    {'name':'Same', 'path':B},
    {'name':'Discord', 'path':r'C:\Fixture\Discord.exe'},
    {'name':'Google Chrome', 'path':r'C:\Fixture\Chrome.exe'},
    {'name':'Telegram Desktop', 'path':r'C:\Fixture\Telegram.exe'},
    {'name':'Visual Studio Code', 'path':r'C:\Fixture\Code.exe'},
    {'name':'Firefox', 'path':r'C:\Fixture\Firefox.exe'},
    {'name':'Редактор Фото', 'path':r'C:\Fixture\Photo.exe'},
    {'name':'<svg onload="alert(1)">', 'path':r'C:\Fixture\Literal.exe'},
    {'name':'X'*60, 'path':r'C:\Fixture\Long.exe'},
    {'name':'🫧', 'path':r'C:\Fixture\Emoji.exe'},
]
ASSETS = [None,None,'discord-icon.svg','chrome.svg','telegram.svg','visual-studio-code.svg','firefox.svg',None,None,None,None]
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

def verify_vendored_xml():
    # These are reviewed image files, not user-provided SVG. Validate that all
    # nontrivial SVG references stay inside the individual document.
    folder=Path(__file__).resolve().parents[1]/'ui'/'app-icons'
    tags={'svg','g','path','title','defs','linearGradient','radialGradient','stop','mask','use'}
    attrs={'d','fill','fill-rule','height','preserveAspectRatio','version','viewBox','width','id','offset','stop-color','x1','x2','y1','y2','fill-opacity','mask','stop-opacity','href','cx','cy','gradientTransform','gradientUnits','r'}
    for asset in filter(None,ASSETS):
        raw=(folder/asset).read_bytes()
        assert not re.search(rb'<!DOCTYPE|<!ENTITY|<\?xml-stylesheet',raw,re.I),asset
        root=ET.fromstring(raw); ids={e.attrib['id'] for e in root.iter() if 'id' in e.attrib}
        assert root.tag=='{http://www.w3.org/2000/svg}svg',asset
        for node in root.iter():
            assert node.tag in {'{http://www.w3.org/2000/svg}'+tag for tag in tags},(asset,node.tag)
            for key,val in node.attrib.items():
                local=key.split('}')[-1]
                assert local in attrs and not re.search(r'(?:https?:|javascript:|data:|file:|\\\\)',val,re.I),(asset,key,val)
                if local=='href': assert val.startswith('#') and val[1:] in ids,(asset,key,val)
                if 'url(' in val:
                    match=re.fullmatch(r'url\(#([A-Za-z0-9_.:-]+)\)',val)
                    assert match and match.group(1) in ids,(asset,key,val)

def inspect(page, case, out):
    h['open_target'](page)
    h['assert_target'](page, 'app', 'fixture', B)
    rows = page.locator('.bubble-card .app-row')
    expect(rows).to_have_count(len(APPS))
    page.evaluate('document.fonts.ready')
    page.wait_for_function("[...document.querySelectorAll('.bubble-app-avatar-art')].every(img=>img.complete)")
    info = rows.evaluate_all('''rows => {
      const bounds = e=>e.getBoundingClientRect(), withinX=(a,b)=>a.left>=b.left-1&&a.right<=b.right+1;
      const within=(a,b)=>withinX(a,b)&&a.top>=b.top-1&&a.bottom<=b.bottom+1;
      const positive=b=>b.width>0&&b.height>0;
      const overlaps=(a,b)=>a.left<b.right-1&&a.right>b.left+1&&a.top<b.bottom-1&&a.bottom>b.top+1;
      return rows.map(row=>{
        const avatar=row.querySelector('.bubble-app-avatar'), img=avatar.querySelector('img'), generic=avatar.querySelector('svg');
        // Since staged file repair the text group contains a second button.
        // Compare the row's four sibling regions, not text against its child.
        const text=row.querySelector(':scope > .text'), path=text.querySelector('.path'), cover=row.querySelector(':scope > .app-coverage');
        const remove=row.querySelector(':scope > [data-app-remove]'), fileCheck=text.querySelector(':scope > [data-app-file-check]');
        const box=bounds(row), art=bounds(avatar), gfx=bounds(avatar.firstElementChild),txt=bounds(text), action=bounds(remove), state=bounds(cover), file=bounds(fileCheck);
        const group=[art,txt,action,state], fileNeighbors=[art,action,state,...[...text.children].filter(child=>child!==fileCheck).map(bounds)];
        const range=document.createRange();range.selectNodeContents(path);
        return {key:row.dataset.focusKey, asset:img?.getAttribute('src')?.split('/').at(-1)||null, hidden:avatar.getAttribute('aria-hidden'), role:row.getAttribute('role'), aria:row.getAttribute('aria-label'),
          safe:avatar.children.length===1&&(img?img.alt===''&&img.getAttribute('src').startsWith('app-icons/')&&img.complete&&img.naturalWidth>0&&img.naturalHeight>0:generic.getAttribute('focusable')==='false'&&[...generic.children].map(c=>c.tagName).join(',')==='rect,path'&&!generic.querySelector('[href],[src],[onload],script,image,foreignObject,text')),
          nonoverlap:group.every((a,i)=>group.slice(i+1).every(b=>!overlaps(a,b))), inside:group.every(b=>positive(b)&&within(b,box)), ratio:art.width/art.height,
          distinctActions:row.querySelectorAll('[data-app-remove]').length===1&&row.querySelectorAll('[data-app-file-check]').length===1&&!remove.disabled&&!fileCheck.disabled,
          fileCheckInside:positive(file)&&within(file,txt)&&within(file,box),
          fileCheckNonoverlap:fileNeighbors.every(b=>!overlaps(file,b)),
          removeKey:remove.dataset.focusKey, fileCheckKey:fileCheck.dataset.focusKey,
          glyphFits:positive(gfx)&&within(gfx,art),
          duplicate:row.classList.contains('duplicate-app-basename'), pathFits:[...range.getClientRects()].every(r=>withinX(r,bounds(path))), pathText:path.textContent,
          removeOpacity:Number(getComputedStyle(remove).opacity), rowWidth:box.width, avatarWidth:art.width};
      });
    }''')
    assert len(info)==len(APPS)
    assert all(r['hidden']=='true' and r['role']=='group' and r['aria'] and r['safe'] and r['nonoverlap'] and r['inside'] and r['glyphFits'] and 0.99<=r['ratio']<=1.01 for r in info),info
    assert all(r['distinctActions'] and r['fileCheckInside'] and r['fileCheckNonoverlap'] for r in info),info
    assert [r['removeKey'] for r in info]==[f"remove:{i}:{a['path']}" for i,a in enumerate(APPS)],info
    assert [r['fileCheckKey'] for r in info]==[f"file-check:{i}:{a['path']}" for i,a in enumerate(APPS)],info
    assert [r['asset'] for r in info]==ASSETS,info
    assert info[0]['duplicate'] and info[1]['duplicate'] and info[0]['pathFits'] and info[1]['pathFits'],info[:2]
    assert not any(r['duplicate'] for r in info[2:]),info
    assert [r['pathText'] for r in info]==[a['path'] for a in APPS]
    assert page.evaluate('''() => {let p=document.querySelector('#page');return p.scrollWidth-p.clientWidth<=1&&document.documentElement.scrollWidth<=innerWidth+1}''')
    if case[0]==380:
        assert all(r['removeOpacity']==1 for r in info),info
    # Capture actual coverage-row focus; same basename remains a separate key.
    page.locator('[data-coverage-focus]').scroll_into_view_if_needed()
    screenshot=out/f'{case[0]}-{case[2]}-{case[3]}-{case[4]}.png'
    page.screenshot(path=str(screenshot))
    # Rebuild with new synthetic learned-count evidence. Preserve specific focus
    # and the same generic app glyph, rather than moving to the other Same.exe.
    page.evaluate("async()=>{const m=await import('./js/store.js');window.__mock.rules.learned={fixture:2};await m.refresh()}")
    h['assert_target'](page, 'app', 'fixture', B)
    expect(page.locator('[data-coverage-focus] .bubble-app-avatar-generic')).to_have_count(1)
    # The exact remove action must stay usable in narrow and wide modes.
    assert page.evaluate('window.__coverageCommands.every(c=>["status","policyGet","log"].includes(c))')
    target=page.locator('[data-coverage-focus] > [data-app-remove]')
    expect(target).to_have_count(1)
    expect(target).to_have_attribute('data-focus-key','remove:1:'+B)
    expect(target).to_be_enabled()
    target.focus()
    expect(target).to_be_focused()
    # Wide mode deliberately reveals the controls on hover or keyboard focus.
    expect(target).to_have_css('opacity','1')
    target.press('Enter')
    page.wait_for_function('b=>window.__nullora.store.policyFresh===true&&!window.__nullora.store.policy.bubbles[0].apps.some(a=>a.path===b)', arg=B)
    assert page.evaluate('window.__nullora.store.policy.bubbles[0].apps')==[a for a in APPS if a['path']!=B]
    assert page.evaluate('window.__coveragePolicy.bubbles[0].apps')==[a for a in APPS if a['path']!=B]
    expect(page.locator('.bubble-card .app-row')).to_have_count(len(APPS)-1)
    commands=page.evaluate('window.__coverageCommands')
    assert commands.count('policySet')==1,commands
    assert all(c in ["status","policyGet","log","policySet"] for c in commands),commands
    return screenshot

if __name__=='__main__':
    verify_vendored_xml()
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
