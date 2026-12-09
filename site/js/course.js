/* =====================================================================
 * course.js — the registry that content files add themselves to.
 * ---------------------------------------------------------------------
 * Each file in content/ calls GW.addTrack({...}). A track looks like:
 *   { id, title, short, lang, blurb, intro, groups: [ {title, items: [...]} ] }
 * Items have a `type`:
 *   lesson      theory (Markdown) + quiz + optional exercise
 *   exam        timed mix of quiz questions and coding tasks
 *   assessment  a lab assessment: several coding tasks, easy -> hard
 *   problem     one practice problem (Striver / LeetCode-style)
 * An exercise looks like:
 *   { title, prompt, langs:['c','cpp'], starter:{c,cpp}, tests:[{in,out,hidden}],
 *     hints:[], solution:{cpp:'…'}, walk:[{text, code?}], check:'exact'|'tokens'|'float',
 *     links:[{label,url}], level:'easy'|'medium'|'hard' }
 * This file only stores and indexes; app.js draws everything.
 * ===================================================================== */
(function () {
  const C = GW.course = { tracks: [], items: {}, order: [] };

  GW.addTrack = function (t) {
    t.groups = t.groups || [];
    C.tracks.push(t);
    for (const g of t.groups) for (const it of g.items) {
      if (C.items[it.id]) console.warn('Duplicate item id', it.id);
      it.track = t.id; it.group = g.title;
      C.items[it.id] = it; C.order.push(it.id);
      // Normalise exercises: always an array of tasks internally.
      if (it.type === 'lesson' && it.exercise) it.tasks = [it.exercise].concat(it.tasks || []);
      if (it.type === 'problem') it.tasks = [it];
      (it.tasks || []).forEach((x, i) => { // A lesson's first exercise keeps the plain lesson id as its key, so progress saved
      // before lessons had several exercises still counts.
      x.key = it.id + ((it.type === 'lesson' ? i > 0 : it.tasks.length > 1 || it.type === 'assessment' || it.type === 'exam') ? '-' + (i + 1) : ''); x.parent = it.id; x.index = i; x.langs = x.langs || t.langs || [t.lang]; });
    }
  };

  // Items of one track, in order.
  C.trackItems = tid => C.order.map(id => C.items[id]).filter(it => it.track === tid);
  C.track = tid => C.tracks.find(t => t.id === tid);
  // Previous / next item within the same track, for the bottom links.
  C.neighbours = id => {
    const it = C.items[id]; const list = C.trackItems(it.track); const i = list.indexOf(it);
    return { prev: list[i - 1], next: list[i + 1] };
  };
})();
