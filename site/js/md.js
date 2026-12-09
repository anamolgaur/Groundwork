/* =====================================================================
 * md.js — a deliberately small Markdown renderer for lesson text.
 * ---------------------------------------------------------------------
 * Why not a library? The course must work offline and the lesson text is
 * written by us, so we only need a handful of features:
 *   ## and ### headings      paragraphs        - and 1. lists
 *   ```lang fenced code```   `inline code`     **bold**   _italic_
 *   [text](https://…) links  | pipe | tables |  > note blocks
 * Everything is HTML-escaped FIRST, then the few patterns above are turned
 * into tags, so lesson text can never inject markup by accident.
 * ===================================================================== */
window.GW = window.GW || {};

(function () {
  // Escape the five characters that matter in HTML text and attributes.
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  GW.esc = esc;

  // Inline formatting inside one line/paragraph. Inline code is cut out
  // first and put back at the end, so "**" inside code stays literal.
  function inline(s) {
    const codes = [];
    s = esc(s).replace(/`([^`]+)`/g, (_, c) => { codes.push(c); return '\u0000' + (codes.length - 1) + '\u0000'; });
    s = s
      .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
      .replace(/(^|[\s(])_([^_]+)_(?=[\s).,;:!?]|$)/g, '$1<i>$2</i>')
      // Only http(s) links and in-page #links are allowed.
      .replace(/\[([^\]]+)\]\(((?:https?:\/\/|#)[^)\s]+)\)/g, (_, t, u) =>
        u.startsWith('#') ? `<a href="${u}">${t}</a>` : `<a href="${u}" target="_blank" rel="noopener">${t}</a>`);
    return s.replace(/\u0000(\d+)\u0000/g, (_, i) => '<code>' + codes[+i] + '</code>');
  }
  GW.inline = inline;

  // Block-level pass: walk the lines and group them into blocks.
  GW.md = function (src) {
    const lines = String(src || '').replace(/\r/g, '').split('\n');
    const out = [];
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      // Fenced code: ```lang … ``` — highlighted with the course highlighter.
      const fence = line.match(/^```\s*([\w+#-]*)/);
      if (fence) {
        const lang = fence[1] || 'text'; const buf = [];
        i++;
        while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
        i++;
        out.push(`<pre data-lang="${esc(lang)}"><code>${GW.hl ? GW.hl(buf.join('\n'), lang) : esc(buf.join('\n'))}</code></pre>`);
        continue;
      }
      if (/^\s*$/.test(line)) { i++; continue; }
      let h = line.match(/^(#{2,4})\s+(.*)/);
      if (h) { out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`); i++; continue; }
      if (/^---\s*$/.test(line)) { out.push('<hr>'); i++; continue; }
      // > note: consecutive quoted lines become one ruled note block.
      if (/^>\s?/.test(line)) {
        const buf = [];
        while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ''));
        out.push(`<div class="note">${buf.map(inline).join('<br>')}</div>`);
        continue;
      }
      // Tables: a header row, a |---| separator, then body rows.
      if (/^\|/.test(line) && i + 1 < lines.length && /^\|[\s:|-]+\|\s*$/.test(lines[i + 1])) {
        const cells = r => r.trim().replace(/^\||\|$/g, '').split('|').map(c => inline(c.trim()));
        const head = cells(line); i += 2; const rows = [];
        while (i < lines.length && /^\|/.test(lines[i])) rows.push(cells(lines[i++]));
        out.push('<div style="overflow-x:auto"><table><thead><tr>' + head.map(c => `<th>${c}</th>`).join('') + '</tr></thead><tbody>' +
          rows.map(r => '<tr>' + r.map(c => `<td>${c}</td>`).join('') + '</tr>').join('') + '</tbody></table></div>');
        continue;
      }
      // Lists: "- item" or "1. item"; indented continuation lines join the item.
      const li = line.match(/^(\s*)([-*]|\d+\.)\s+(.*)/);
      if (li) {
        const ordered = /\d/.test(li[2]); const items = [];
        while (i < lines.length) {
          const m = lines[i].match(/^(\s*)([-*]|\d+\.)\s+(.*)/);
          if (m) { items.push(m[3]); i++; continue; }
          if (/^\s{2,}\S/.test(lines[i]) && items.length) { items[items.length - 1] += ' ' + lines[i].trim(); i++; continue; }
          break;
        }
        const tag = ordered ? 'ol' : 'ul';
        out.push(`<${tag}>` + items.map(t => `<li>${inline(t)}</li>`).join('') + `</${tag}>`);
        continue;
      }
      // Paragraph: gather lines until a blank line or another block starts.
      const buf = [];
      while (i < lines.length && !/^\s*$/.test(lines[i]) && !/^(```|#{2,4}\s|>|\||\s*([-*]|\d+\.)\s)/.test(lines[i])) buf.push(lines[i++]);
      if (!buf.length) { buf.push(lines[i++]); }
      out.push(`<p>${inline(buf.join(' '))}</p>`);
    }
    return out.join('\n');
  };
})();
