const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

function inline(text) {
  return esc(text)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
}

export function markdown(src) {
  const out = [];
  const lines = src.replace(/\r/g, '').split('\n');
  let para = [];
  let list = [];
  let listTag = 'ul';
  let table = [];
  let code = null;
  const flush = () => {
    if (para.length) out.push(`<p>${inline(para.join(' '))}</p>`);
    if (list.length) out.push(`<${listTag}>${list.map((l) => `<li>${inline(l)}</li>`).join('')}</${listTag}>`);
    if (table.length) {
      const rows = table.filter((r) => !/^\|\s*-/.test(r)).map((r) => r.replace(/^\||\|$/g, '').split('|').map((c) => c.trim()));
      out.push(`<table>${rows.map((r, i) => `<tr>${r.map((c) => (i ? `<td>${inline(c)}</td>` : `<th>${inline(c)}</th>`)).join('')}</tr>`).join('')}</table>`);
    }
    para = [];
    list = [];
    table = [];
  };
  for (const line of lines) {
    if (line.startsWith('```')) {
      flush();
      if (code) {
        out.push(`<pre><code>${esc(code.join('\n'))}</code></pre>`);
        code = null;
      } else {
        code = [];
      }
      continue;
    }
    if (code) {
      code.push(line);
      continue;
    }
    const heading = line.match(/^(#{1,3}) (.*)/);
    const item = line.match(/^\s*([-*]|\d+\.) (.+)/);
    if (heading) {
      flush();
      const level = heading[1].length;
      out.push(`<h${level}>${inline(heading[2])}</h${level}>`);
    } else if (item) {
      const tag = item[1].endsWith('.') ? 'ol' : 'ul';
      if (para.length || table.length || listTag !== tag) flush();
      listTag = tag;
      list.push(item[2]);
    } else if (/^\|/.test(line)) {
      if (para.length || list.length) flush();
      table.push(line);
    } else if (!line.trim() || line.trim() === '---') {
      flush();
    } else if (list.length && /^\s+/.test(line)) {
      list[list.length - 1] += ` ${line.trim()}`;
    } else {
      if (list.length || table.length) flush();
      para.push(line.trim());
    }
  }
  flush();
  if (code) out.push(`<pre><code>${esc(code.join('\n'))}</code></pre>`);
  return out.join('');
}

export function documentMarkup(file, source, lang) {
  if (!file.endsWith('.md')) return `<pre>${esc(source)}</pre>`;
  const languages = source.split(/\r?\n---\r?\n(?=\s*# )/);
  const content = languages.length === 2 ? languages[lang === 'en' ? 1 : 0] : source;
  return markdown(content).replace(/^<h1>.*?<\/h1>/, '');
}
