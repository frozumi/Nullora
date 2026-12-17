import { localizedFaq, searchFaq } from '../faq-data.js';
import { getLang, t } from '../i18n.js';
import { icon } from '../icons.js';
import { debounce, el, esc } from '../ui.js';
import { legalFooter } from '../main.js';

const CATS = ['basics', 'install', 'whole', 'drop', 'buttons', 'apps', 'journal', 'privacy', 'settings', 'trouble', 'tech'];

function highlight(text, terms) {
  if (!terms.length) return esc(text);
  const pattern = new RegExp(terms.map((term) => term.source).join('|'), 'giu');
  let end = 0;
  let html = '';
  for (const match of text.matchAll(pattern)) {
    html += esc(text.slice(end, match.index)) + `<mark>${esc(match[0])}</mark>`;
    end = match.index + match[0].length;
  }
  return html + esc(text.slice(end));
}

export function mount(root, { category } = {}) {
  root.innerHTML = `<div class="page-inner">
    <header class="page-head"><div><h1>${esc(t('nav.help'))}</h1><p>${esc(t('help.lead'))}</p></div></header>
    <div class="search">${icon('search')}<input type="search" placeholder="${esc(t('help.search'))}" aria-label="${esc(t('help.search'))}"></div>
    <div class="chips faq-cats" role="group" aria-label="${esc(t('nav.help'))}"></div>
    <p class="faq-summary" role="status"></p>
    <div class="rows faq" style="padding:0 12px"></div>
    <div class="page-footer"></div></div>`;
  root.querySelector('.page-footer').append(legalFooter());
  const input = root.querySelector('input');
  const cats = root.querySelector('.faq-cats');
  const summary = root.querySelector('.faq-summary');
  const list = root.querySelector('.faq');
  const faq = localizedFaq(getLang());
  let cat = CATS.includes(category) ? category : 'all';

  const render = () => {
    const subset = cat === 'all' ? faq : faq.filter((entry) => entry.c === cat);
    const { items, related, terms } = searchFaq(subset, input.value);
    summary.textContent = related ? t('help.related') : t('help.count', { n: items.length });
    list.replaceChildren(
      ...(items.length
        ? items.map((f) =>
            el(`<details class="faq-item"${terms.length && items.length < 4 ? ' open' : ''}><summary><span>${highlight(f.q, terms)}</span>${icon('chevron')}</summary><p>${highlight(f.a, terms)}</p></details>`),
          )
        : [el(`<div class="empty"><p>${esc(t('help.none'))}</p><button class="btn" type="button">${esc(t('help.clear'))}</button></div>`)]),
    );
    if (!items.length) list.querySelector('.empty .btn').addEventListener('click', () => {
      input.value = '';
      select('all');
      input.focus();
    });
  };

  const select = (choice) => {
    cat = choice;
    for (const button of cats.children) button.setAttribute('aria-pressed', String(button.dataset.category === cat));
    render();
  };
  cats.replaceChildren(
    ...['all', ...CATS].map((c) => {
      const b = el(`<button class="chip" type="button" data-category="${c}" aria-pressed="${c === cat}">${esc(c === 'all' ? t('help.all') : t(`faq.${c}`))}</button>`);
      b.addEventListener('click', () => select(c));
      return b;
    }),
  );
  input.addEventListener('input', debounce(render, 120));
  render();
}
