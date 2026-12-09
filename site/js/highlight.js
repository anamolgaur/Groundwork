/* =====================================================================
 * highlight.js — a small, fast syntax highlighter for 7 languages.
 * ---------------------------------------------------------------------
 * It is a single left-to-right scan with one regular expression per
 * language. Each match is classified as: comment, string, number,
 * preprocessor line, keyword, type, or function call. Anything else is
 * copied through escaped. This is not a parser — it only needs to make
 * code readable, and it must be fast enough to re-run on every keystroke
 * in the editor (it re-highlights the whole file, which is fine for the
 * sizes of programs in a course).
 * Colour classes (t-k, t-t …) are defined in styles.css.
 * ===================================================================== */
(function () {
  const esc = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const words = s => new Set(s.split(/\s+/).filter(Boolean));

  // Keywords and type names per language. Types get a different colour so
  // students can see at a glance what is a type and what is a statement.
  const L = {
    c: {
      k: words('auto break case const continue default do else enum extern for goto if inline register restrict return sizeof static struct switch typedef union volatile while NULL true false'),
      t: words('int char float double long short signed unsigned void bool size_t FILE int8_t int16_t int32_t int64_t uint8_t uint16_t uint32_t uint64_t'),
      line: '//', block: true, pp: true, sq: true
    },
    cpp: {
      k: words('alignas alignof and asm auto break case catch class const constexpr const_cast continue decltype default delete do dynamic_cast else enum explicit export extern false final for friend goto if inline mutable namespace new noexcept not nullptr operator or override private protected public register reinterpret_cast return sizeof static static_assert static_cast struct switch template this throw true try typedef typeid typename union using virtual volatile while'),
      t: words('int char float double long short signed unsigned void bool size_t string vector map set unordered_map unordered_set pair stack queue deque priority_queue list array unique_ptr shared_ptr weak_ptr ostream istream std cout cin endl auto'),
      line: '//', block: true, pp: true, sq: true
    },
    java: {
      k: words('abstract assert break case catch class const continue default do else enum extends final finally for goto if implements import instanceof interface native new package private protected public return static strictfp super switch synchronized this throw throws transient try volatile while true false null var record'),
      t: words('int char float double long short byte boolean void String Integer Long Double Boolean Character Object List ArrayList Map HashMap Set HashSet Scanner System Math Arrays Collections StringBuilder Deque ArrayDeque Queue LinkedList PriorityQueue'),
      line: '//', block: true, sq: true
    },
    js: {
      k: words('async await break case catch class const continue debugger default delete do else export extends finally for function if import in instanceof let new of return static super switch this throw try typeof var void while yield true false null undefined'),
      t: words('Array Object String Number Boolean Map Set Promise Math JSON console Date Error RegExp Symbol BigInt'),
      line: '//', block: true, sq: true, bt: true
    },
    python: {
      k: words('and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield True False None'),
      t: words('int float str bool list dict set tuple range len print input self object Exception ValueError TypeError KeyError IndexError'),
      line: '#', block: false, sq: true, triple: true
    },
    rust: {
      k: words('as async await break const continue crate dyn else enum extern false fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait true type unsafe use where while'),
      t: words('i8 i16 i32 i64 i128 isize u8 u16 u32 u64 u128 usize f32 f64 bool char str String Vec Option Some None Result Ok Err Box HashMap HashSet BTreeMap VecDeque'),
      line: '//', block: true, sq: false
    }
  };
  L.ts = { ...L.js, k: new Set([...L.js.k, ...words('interface type enum implements private public protected readonly abstract declare namespace keyof as is satisfies')]), t: new Set([...L.js.t, ...words('string number boolean any unknown never void object Record Partial Readonly Pick Omit')]) };
  L.javascript = L.js; L.typescript = L.ts; L['c++'] = L.cpp; L.py = L.python; L.h = L.c;

  // One combined regex per language, built on first use and cached.
  const cache = {};
  function rx(lang) {
    if (cache[lang]) return cache[lang];
    const d = L[lang]; const parts = [];
    if (d.triple) parts.push('"""[\\s\\S]*?(?:"""|$)', "'''[\\s\\S]*?(?:'''|$)");
    if (d.block) parts.push('/\\*[\\s\\S]*?(?:\\*/|$)');
    parts.push(d.line === '#' ? '#[^\\n]*' : '//[^\\n]*');
    if (d.pp) parts.push('^[ \\t]*#[^\\n]*');
    parts.push('"(?:\\\\.|[^"\\\\\\n])*"?');
    if (d.sq) parts.push("'(?:\\\\.|[^'\\\\\\n])*'?");
    else parts.push("'(?:\\\\.|[^'\\\\\\n])'"); // Rust char literal (lifetimes stay plain)
    if (d.bt) parts.push('`(?:\\\\.|[^`\\\\])*`?');
    parts.push('\\b(?:0x[0-9a-fA-F]+|\\d+(?:\\.\\d+)?(?:[eE][+-]?\\d+)?)[uUlLfF]*\\b');
    parts.push('[A-Za-z_][A-Za-z0-9_]*(?=\\s*\\()'); // name followed by "(" = call
    parts.push('[A-Za-z_][A-Za-z0-9_]*');
    return (cache[lang] = new RegExp(parts.join('|'), 'gm'));
  }

  window.GW = window.GW || {};
  GW.hl = function (code, lang) {
    lang = (lang || '').toLowerCase();
    const d = L[lang];
    if (!d) return esc(code);
    const re = rx(lang); re.lastIndex = 0;
    let out = '', last = 0, m;
    while ((m = re.exec(code))) {
      const tok = m[0];
      if (!tok) { re.lastIndex++; continue; }
      out += esc(code.slice(last, m.index));
      let cls = '';
      const c0 = tok[0];
      if (tok.startsWith('//') || tok.startsWith('/*') || (d.line === '#' && c0 === '#')) cls = 't-c';
      else if (d.pp && /^\s*#/.test(tok)) cls = 't-p';
      else if (c0 === '"' || c0 === "'" || c0 === '`') cls = 't-s';
      else if (/^\d/.test(tok)) cls = 't-n';
      else if (d.k.has(tok)) cls = 't-k';
      else if (d.t.has(tok)) cls = 't-t';
      else if (code[m.index + tok.length] === '(' || /^\s*\(/.test(code.slice(m.index + tok.length, m.index + tok.length + 4))) cls = 't-f';
      out += cls ? `<span class="${cls}">${esc(tok)}</span>` : esc(tok);
      last = m.index + tok.length;
    }
    return out + esc(code.slice(last));
  };
})();
