/* =====================================================================
 * editor.js — the code editor used by every exercise.
 * ---------------------------------------------------------------------
 * How it works (the classic "textarea over a highlighted pre" trick):
 *   - a transparent <textarea> on top receives all typing, selection,
 *     undo/redo, IME and mobile keyboards — the browser does the hard work;
 *   - a <pre> underneath shows the same text with syntax colours;
 *   - when the textarea scrolls we move the <pre> and the line-number
 *     gutter by the same amount so everything stays lined up.
 * Extras a student expects from an IDE:
 *   Tab / Shift+Tab   indent / outdent (also for a multi-line selection)
 *   Enter             keeps the indentation, adds a level after { or :
 *   }                 typed on an empty line jumps back one level
 *   Ctrl+/            toggles line comments
 *   Ctrl+Enter        runs the code (handled by the exercise view)
 * Error lines from the compiler are painted in the gutter via mark().
 * ===================================================================== */
(function () {
  const COMMENT = { python: '# ', c: '// ', cpp: '// ', java: '// ', js: '// ', ts: '// ', rust: '// ' };
  const IND = '    '; // 4 spaces: matches most lab style guides and Python's PEP 8

  GW.editor = function (host, opts) {
    host.innerHTML = '<div class="ed"><div class="ed-gut" aria-hidden="true"></div><div class="ed-box">' +
      '<pre class="ed-hl" aria-hidden="true"></pre>' +
      '<textarea class="ed-ta" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" aria-label="Code editor"></textarea></div></div>';
    const ed = host.firstChild;
    const gut = ed.querySelector('.ed-gut');
    const hl = ed.querySelector('.ed-hl');
    const ta = ed.querySelector('textarea');
    let lang = opts.lang || 'text';
    let marks = {};          // line number -> 'err' | 'warn'

    // Re-draw the highlighted copy and the line numbers.
    function paint() {
      const v = ta.value;
      // A trailing newline needs an extra space or the <pre> is one line short.
      hl.innerHTML = GW.hl(v, lang) + '\n ';
      const n = v.split('\n').length;
      let g = '';
      for (let i = 1; i <= n; i++) g += `<div${marks[i] ? ` class="${marks[i]}"` : ''}>${i}</div>`;
      gut.innerHTML = g;
      sync();
    }
    // Keep the coloured copy and gutter under the real textarea while scrolling.
    function sync() {
      hl.style.transform = `translate(${-ta.scrollLeft}px,${-ta.scrollTop}px)`;
      gut.style.transform = `translateY(${-ta.scrollTop}px)`;
    }
    ta.addEventListener('scroll', sync);
    ta.addEventListener('input', () => { paint(); opts.onChange && opts.onChange(ta.value); });

    // Replace the current selection with text and put the caret at caret
    // offset. execCommand keeps the browser's undo stack working; if it is
    // unavailable we fall back to setRangeText (undo then skips this edit).
    function insert(text, selStart, selEnd) {
      ta.focus();
      if (selStart != null) ta.setSelectionRange(selStart, selEnd);
      if (!document.execCommand || !document.execCommand('insertText', false, text)) {
        ta.setRangeText(text, ta.selectionStart, ta.selectionEnd, 'end');
        ta.dispatchEvent(new Event('input'));
      }
    }

    ta.addEventListener('keydown', e => {
      const v = ta.value, s = ta.selectionStart, en = ta.selectionEnd;
      const lineStart = v.lastIndexOf('\n', s - 1) + 1;
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); opts.onRun && opts.onRun(); return; }
      if (e.key === 'Tab') {
        e.preventDefault();
        if (s === en && !e.shiftKey) { insert(IND); return; }
        // Indent/outdent every line touched by the selection.
        const endLine = v.indexOf('\n', en - (en > s && v[en - 1] === '\n' ? 1 : 0));
        const blockEnd = endLine < 0 ? v.length : endLine;
        const block = v.slice(lineStart, blockEnd);
        const next = block.split('\n').map(l => e.shiftKey ? l.replace(/^( {1,4}|\t)/, '') : IND + l).join('\n');
        insert(next, lineStart, blockEnd);
        ta.setSelectionRange(lineStart, lineStart + next.length);
        return;
      }
      if (e.key === 'Enter' && !e.shiftKey && !e.altKey) {
        // Carry the current indentation onto the new line; add one level
        // after an opening brace, bracket or (in Python) a colon.
        e.preventDefault();
        const cur = v.slice(lineStart, s);
        let ind = (cur.match(/^\s*/) || [''])[0];
        const before = cur.trimEnd();
        const opens = /[{[(]$/.test(before) || (lang === 'python' && /:$/.test(before));
        if (opens) {
          const after = v.slice(en);
          // Between { and } put the closing brace on its own line.
          if (/^\s*[}\])]/.test(after) && !/:$/.test(before)) {
            insert('\n' + ind + IND + '\n' + ind);
            const p = ta.selectionStart - 1 - ind.length;
            ta.setSelectionRange(p, p);
            return;
          }
          ind += IND;
        }
        insert('\n' + ind);
        return;
      }
      if (e.key === '}' && /^\s+$/.test(v.slice(lineStart, s)) && s === en) {
        // Typing "}" on a whitespace-only line removes one indent level first.
        e.preventDefault();
        const cur = v.slice(lineStart, s);
        insert(cur.replace(/( {1,4}|\t)$/, '') + '}', lineStart, s);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === '/') {
        e.preventDefault();
        const mark = COMMENT[lang] || '// ';
        const endLine = v.indexOf('\n', en); const blockEnd = endLine < 0 ? v.length : endLine;
        const lines = v.slice(lineStart, blockEnd).split('\n');
        const all = lines.every(l => !l.trim() || l.trimStart().startsWith(mark.trim()));
        const next = lines.map(l => {
          if (!l.trim()) return l;
          if (all) return l.replace(new RegExp('^(\\s*)' + mark.trim().replace(/[/#]/g, '\\$&') + ' ?'), '$1');
          return l.replace(/^(\s*)/, '$1' + mark);
        }).join('\n');
        insert(next, lineStart, blockEnd);
      }
    });

    ta.value = opts.value || '';
    paint();

    return {
      get value() { return ta.value; },
      set value(v) { ta.value = v; marks = {}; paint(); },
      setLang(l) { lang = l; paint(); },
      // mark({3:'err', 7:'warn'}) paints gutter numbers; {} clears them.
      mark(m) { marks = m || {}; paint(); },
      // Move the caret to a line (used by "Go to line" in error reports).
      gotoLine(n) {
        const lines = ta.value.split('\n');
        let pos = 0; for (let i = 0; i < Math.min(n - 1, lines.length); i++) pos += lines[i].length + 1;
        ta.focus(); ta.setSelectionRange(pos, pos + (lines[n - 1] || '').length);
        ta.scrollTop = Math.max(0, (n - 4) * (parseFloat(getComputedStyle(ta).lineHeight) || 20));   // line height follows Settings
      },
      focus() { ta.focus(); }
    };
  };
})();
