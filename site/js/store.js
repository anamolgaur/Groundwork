/* =====================================================================
 * store.js — progress that survives reloads, with no account.
 * ---------------------------------------------------------------------
 * Everything is kept in ONE localStorage entry ("groundwork.v1") as JSON:
 *   done:    { itemId: timestamp }        lessons/assessments finished
 *   quiz:    { itemId: {score,total,at} } best quiz result per lesson
 *   ex:      { exerciseId: timestamp }    exercises whose tests all passed
 *   code:    { "exerciseId:lang": text }  your latest code for each exercise
 *   exam:    { examId: {score,total,at} } best exam result
 *   last:    "#hash"                      where you were, for "Continue"
 *   lang:    { trackId: "c" | "cpp" }     preferred language per lab track
 *   miss:    { "itemId:q": {n, at} }      quiz/exam questions answered wrong and
 *                                          not yet answered right since (Review page)
 * Why localStorage and not IndexedDB? The data is small (well under 1 MB
 * even with code for every exercise) and synchronous access keeps the UI
 * code simple. Where storage is blocked (some privacy modes, sandboxed
 * frames) we fall back to memory and tell the user once.
 * Export/Import lets you move progress between browsers as a JSON text.
 * ===================================================================== */
(function () {
  const KEY = 'groundwork.v1';
  const blank = () => ({ v: 1, done: {}, quiz: {}, ex: {}, code: {}, exam: {}, last: '', lang: {}, miss: {} });
  let state = blank();
  let persistent = true;

  // Keep only the fields and value types we know, so a hand-edited or
  // malicious progress file can't smuggle markup or odd types into the page.
  const isObj = o => o && typeof o === 'object' && !Array.isArray(o);
  const num = x => (typeof x === 'number' && isFinite(x) ? x : 0);
  function clean(raw) {
    const s = blank();
    if (!isObj(raw)) return s;
    for (const k of ['done', 'ex']) if (isObj(raw[k])) for (const [id, t] of Object.entries(raw[k])) if (t) s[k][id] = num(t) || 1;
    for (const k of ['quiz', 'exam']) if (isObj(raw[k])) for (const [id, r] of Object.entries(raw[k]))
      if (isObj(r)) s[k][id] = { score: num(r.score), total: num(r.total), at: num(r.at) };
    if (isObj(raw.code)) for (const [id, c] of Object.entries(raw.code)) if (typeof c === 'string') s.code[id] = c;
    if (isObj(raw.lang)) for (const [id, l] of Object.entries(raw.lang)) if (typeof l === 'string' && /^[a-z]+$/.test(l)) s.lang[id] = l;
    if (isObj(raw.miss)) for (const [id, r] of Object.entries(raw.miss))
      if (/^[A-Za-z0-9-]+:c?\d+$/.test(id) && isObj(r)) s.miss[id] = { n: num(r.n) || 1, at: num(r.at) };
    if (typeof raw.last === 'string' && /^#[A-Za-z0-9-]*$/.test(raw.last)) s.last = raw.last;
    return s;
  }

  try {
    const raw = localStorage.getItem(KEY);
    if (raw) state = clean(JSON.parse(raw));
  } catch (e) { persistent = false; }

  // Writes are debounced: typing in the editor calls save() a lot, but we
  // only touch storage once things go quiet for 400 ms.
  let t = 0;
  function write() {
    t = 0;
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { persistent = false; }
  }
  function save() {
    clearTimeout(t);
    t = setTimeout(write, 400);
  }
  // A pending write must not be lost when the tab is closed or reloaded within 400 ms.
  addEventListener('pagehide', () => { if (t) { clearTimeout(t); write(); } });

  GW.store = {
    get persistent() { return persistent; },
    get state() { return state; },
    isDone: id => !!state.done[id],
    markDone(id) { if (!state.done[id]) { state.done[id] = Date.now(); save(); } },
    exPassed: id => !!state.ex[id],
    markEx(id) { state.ex[id] = state.ex[id] || Date.now(); save(); },
    quiz: id => state.quiz[id],
    // Keep the BEST quiz/exam score, so a re-take never lowers progress.
    setQuiz(id, score, total) {
      const old = state.quiz[id];
      if (!old || score / total >= old.score / old.total) state.quiz[id] = { score, total, at: Date.now() };
      save();
    },
    exam: id => state.exam[id],
    setExam(id, score, total) {
      const old = state.exam[id];
      if (!old || score / total >= old.score / old.total) state.exam[id] = { score, total, at: Date.now() };
      save();
    },
    code: (id, lang) => state.code[id + ':' + lang],
    setCode(id, lang, text) { state.code[id + ':' + lang] = text; save(); },
    clearCode(id, lang) { delete state.code[id + ':' + lang]; save(); },
    setLast(h) { state.last = h; save(); },
    // Review: remember wrong answers; a right answer later removes the question.
    misses: () => Object.entries(state.miss).map(([k, r]) => ({ key: k, id: k.split(':')[0], q: k.split(':')[1], n: r.n, at: r.at })),
    noteAnswer(itemId, qIndex, right) {
      const k = itemId + ':' + qIndex;
      if (right) delete state.miss[k];
      else state.miss[k] = { n: ((state.miss[k] || {}).n || 0) + 1, at: Date.now() };
      save();
    },
    lang: tr => state.lang[tr],
    setLang(tr, l) { state.lang[tr] = l; save(); },
    exportText: () => JSON.stringify(state),
    importText(txt) {
      const obj = JSON.parse(txt);                      // throws on bad JSON
      if (typeof obj !== 'object' || !obj || obj.v !== 1) throw new Error('This is not a Groundwork progress file.');
      state = clean(obj); save();
    },
    reset() { state = blank(); save(); }
  };
})();
