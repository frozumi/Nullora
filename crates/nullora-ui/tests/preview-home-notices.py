"""Service notices never mask Glass Home, and other messages remain independent."""
from pathlib import Path
import runpy

f=runpy.run_path(str(Path(__file__).with_name("preview-control-center-acceptance.py")))

def set_state(page, state):
    page.evaluate("""async state=>{window.__centerQA.status.state=state;
      await (await import('/js/store.js')).refresh();}""", state)

def main():
    with f['sync_playwright']() as pw:
        b=pw.chromium.launch(executable_path=str(f['EDGE']),headless=True,args=['--disable-background-networking','--disable-gpu'])
        try:
            c,p,errors,external=f['fresh'](b,lang='ru',size=(380,320),zoom=130,extra={'notify':True,'lookStyle':'glass'})
            try:
                h=p.locator('#page h1.state-title[aria-live=polite]'); toast=p.locator('#toasts .toast')
                f['expect'](h).to_be_visible()
                for state in ('BREACH','LOCKDOWN','PAUSED','BREACH'):
                    set_state(p,state);f['expect'](toast).to_have_count(0)
                f['navigate'](p,'help');set_state(p,'PAUSED');f['expect'](toast).to_have_count(1)
                set_state(p,'LOCKDOWN');f['expect'](toast).to_have_count(1)
                p.evaluate("async()=>(await import('/js/ui.js')).toast('Local action result','info')")
                f['expect'](toast).to_have_count(2)
                f['navigate'](p,'home')
                f['expect'](toast).to_have_count(1);f['expect'](toast).to_contain_text('Local action result')
                f['expect'](h).to_be_visible()
                assert not errors and not external,(errors,external)
                f['no_mutation'](p); print("PASS live heading, single off-Home status, independent action result")
            finally:c.close()
        finally:b.close()

if __name__=='__main__':main()
