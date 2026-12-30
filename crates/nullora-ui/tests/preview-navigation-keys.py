"""Actual-entry keyboard navigation, using the isolated Control Center mock only."""
import runpy
from pathlib import Path

F = runpy.run_path(str(Path(__file__).with_name('preview-control-center-acceptance.py')))

def main():
    with F['sync_playwright']() as pw:
        browser = pw.chromium.launch(executable_path=str(F['EDGE']), headless=True,
            args=['--disable-background-networking', '--disable-gpu'])
        try:
            for appearance, count in [('glass', 10), ('classic', 7)]:
                context, page, errors, external = F['fresh'](browser, extra={'level':'basic', 'lookStyle':appearance})
                try:
                    pane = page.locator('#page')
                    order = page.locator('#nav button[data-page]').evaluate_all('ns=>ns.map(n=>n.dataset.page)')
                    assert len(order) == count, (appearance, order)
                    for number, route in enumerate(order, 1):
                        pane.focus()
                        page.keyboard.press('0' if number == 10 else str(number))
                        F['expect'](pane).to_have_attribute('data-page', route)
                    # Chords, editors, and real modal context never navigate.
                    for chord in ('Control+1','Alt+2','Shift+3'):
                        pane.focus(); page.keyboard.press(chord)
                        F['expect'](pane).to_have_attribute('data-page', order[-1])
                    page.evaluate("""() => {const node=document.createElement('input');node.id='qa-input';document.body.append(node);node.focus();}""")
                    page.keyboard.type('10')
                    F['expect'](page.locator('#qa-input')).to_have_value('10')
                    F['expect'](pane).to_have_attribute('data-page', order[-1])
                    page.evaluate("""() => {document.querySelector('#qa-input').remove();const shield=document.createElement('div');shield.setAttribute('aria-modal','true');document.body.append(shield);}""")
                    pane.focus(); page.keyboard.press('1')
                    F['expect'](pane).to_have_attribute('data-page', order[-1])
                    assert not errors and not external, (errors,external)
                    print('PASS', appearance, count, 'routes; chords, editor and modal did not navigate')
                finally:
                    context.close()
        finally:
            browser.close()

if __name__ == '__main__':
    main()
