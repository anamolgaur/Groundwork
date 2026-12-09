/* =====================================================================
 * app.js — draws the pages and wires everything together.
 * ---------------------------------------------------------------------
 * Pages (chosen by the part of the URL after #, so Back/Forward and
 * bookmarks work, and a reload returns to the same place):
 *   #home                 overview + continue where you left off
 *   #t-<track>            a track's contents
 *   #<item>               a lesson, exam, assessment or problem
 *   #<item>--code         the exercise of a lesson / a practice problem
 *   #<item>--task-<n>     task n of a lab assessment
 * The exercise screen ("IDE") is a component, mountIDE(), reused by the
 * exercise pages and inside exams.
 * ===================================================================== */
(function () {
  const C = GW.course, S = GW.store, esc = GW.esc;
  const $ = s => document.querySelector(s);
  const view = $('#view'), rail = $('#rail'), crumb = $('#crumb');
  let openTrack = null;           // which track is expanded in the rail
  let cleanup = [];               // things to undo when leaving a page (timers, listeners)

  // ---------------------------------------------------------------
  // Completion rules (computed from stored progress, never cached)
  // ---------------------------------------------------------------
  const PASS = 0.6;               // a quiz counts as passed at 60%
  function quizOk(it) {
    if (!it.quiz || !it.quiz.length) return true;
    const q = S.quiz(it.id); return !!q && q.score / q.total >= PASS;
  }
  function tasksOk(it) { return (it.tasks || []).every(t => S.exPassed(t.key) || !GW.LANGS[t.langs[0]].runs && S.isDone(t.key)); }
  function complete(it) {
    if (it.type === 'exam') { const e = S.exam(it.id); return !!e && e.score / e.total >= 0.5; }
    if (it.type === 'lesson' && !it.quiz && !it.tasks) return S.isDone(it.id);
    return quizOk(it) && tasksOk(it);
  }
  function trackProgress(tid) { const l = C.trackItems(tid); return { done: l.filter(complete).length, total: l.length }; }

  // ---------------------------------------------------------------
  // Small helpers
  // ---------------------------------------------------------------
  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => t.style.display = 'none', 1800); }
  async function copy(text) { try { await navigator.clipboard.writeText(text); toast('Copied'); } catch (e) { toast('Copy was blocked by the browser: select the text and copy it yourself.'); } }
  function dialog(html, wire) { $('#dlg').innerHTML = html; $('#modal').classList.add('on'); wire && wire($('#dlg')); const f = $('#dlg').querySelector('button,textarea,input'); f && f.focus(); }
  function closeDialog() { $('#modal').classList.remove('on'); }
  $('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeDialog(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeDialog(); });
  const icon = it => complete(it) ? '✓' : it.type === 'exam' ? '◇' : it.type === 'assessment' ? '□' : '·';
  const typeLabel = { lesson: 'Lesson', exam: 'Exam', assessment: 'Lab assessment', problem: 'Problem' };
  // One colour per track, so each language is recognisable at a glance in the rail,
  // the home list, progress bars and tags. These are tuned for black backgrounds;
  // on the light theme styles.css darkens them (--tcx) to keep text readable.
  const TRACK_COLORS = {
    foundations: '#d8c8aa', c: '#82aaff', cpp: '#b39dff', dsa: '#4fd8a0', oop: '#ff8fbf', practice: '#3fd0d8',
    python: '#ffd43b', javascript: '#d4e157', typescript: '#3d8bff', java: '#ff7a59', rust: '#e8975f'
  };
  const tcolor = id => TRACK_COLORS[id] || '#d8c8aa';
  const tstyle = id => `style="--tc:${tcolor(id)}"`;          // values come from the table above, never from input
  const tbadge = t => `<span class="tbadge" ${tstyle(t.id)} aria-hidden="true">${esc(t.short)}</span>`;
  // Add "Copy" buttons to every code block on the page.
  function addCopyButtons(root) {
    root.querySelectorAll('.page pre, .ex-l pre').forEach(p => {
      if (p.querySelector('.copy') || p.closest('.q') || p.closest('.walk') || p.closest('.tr-g')) return;
      const b = document.createElement('button'); b.className = 'btn sm copy'; b.textContent = 'Copy';
      b.onclick = () => copy(p.querySelector('code').textContent); p.appendChild(b);
    });
  }

  // ---------------------------------------------------------------
  // Left rail: tracks and their items
  // ---------------------------------------------------------------
  function drawRail(filter) {
    const cur = location.hash.slice(1).split('--')[0];
    const f = (filter || '').trim().toLowerCase();
    rail.innerHTML = C.tracks.map(t => {
      const items = C.trackItems(t.id).filter(it => !f || (it.title + ' ' + (it.tags || []).join(' ')).toLowerCase().includes(f));
      if (f && !items.length) return '';
      const p = trackProgress(t.id), open = f || openTrack === t.id;
      let html = `<button class="r-track" ${tstyle(t.id)} aria-expanded="${!!open}" data-track="${t.id}"><span class="lang">${esc(t.short)}</span>${esc(t.title)}<span class="cnt">${p.done}/${p.total}</span></button>`;
      if (open) {
        let g = '';
        html += `<div class="r-items" ${tstyle(t.id)}>` + items.map(it => {
          const head = it.group !== g && it.group ? `<div class="r-group">${esc(g = it.group)}</div>` : '';
          const lvl = it.level ? `<span class="k">${esc(it.level)}</span>` : '';
          return head + `<a class="r-item${complete(it) ? ' done' : ''}" href="#${it.id}"${cur === it.id ? ' aria-current="page"' : ''}><i>${icon(it)}</i><span>${esc(it.title)}${lvl}</span></a>`;
        }).join('') + '</div>';
      }
      return html;
    }).join('');
    const c = rail.querySelector('[aria-current=page]'); if (c && !filter) c.scrollIntoView({ block: 'nearest' });
  }
  rail.addEventListener('click', e => {
    const b = e.target.closest('.r-track');
    if (b) { openTrack = openTrack === b.dataset.track ? null : b.dataset.track; drawRail($('#search').value); return; }
    if (e.target.closest('.r-item')) document.body.classList.remove('railopen');
  });
  $('#search').addEventListener('input', e => drawRail(e.target.value));
  $('#railBtn').onclick = () => document.body.classList.toggle('railopen');

  // ---------------------------------------------------------------
  // Home
  // ---------------------------------------------------------------
  function trackRow(t) {
    const p = trackProgress(t.id), pct = p.total ? Math.round(100 * p.done / p.total) : 0;
    return `<a class="trow track" ${tstyle(t.id)} href="#t-${t.id}"><div><h3>${tbadge(t)}${esc(t.title)}</h3><p>${esc(t.blurb)}</p></div>
      <div><div class="mlabel">${p.done} of ${p.total} done</div><div class="meter" aria-hidden="true"><span style="width:${pct}%"></span></div></div></a>`;
  }
  function home() {
    crumb.textContent = '';
    const T = id => C.track(id);
    const last = S.state.last && C.items[S.state.last.slice(1).split('--')[0]];
    const sections = [
      ['Start here', ['foundations']],
      ['For your DSA and OOP labs', ['c', 'cpp', 'dsa', 'oop', 'practice']],
      ['More languages', ['python', 'javascript', 'typescript', 'java', 'rust']]
    ];
    view.className = ''; view.innerHTML = `<div class="page">
      <h1>Programming from the ground up</h1>
      <p class="lede">C, C++, Python, JavaScript, TypeScript, Java and Rust, starting with what a compiler is and how a computer runs code. Read a short lesson, answer a few questions, then write code that is checked against tests on this page.</p>
      <p class="meta"><span>No account: progress is saved in this browser</span><span>Code compiles and runs on this device</span><span>No ads, no tracking</span></p>
      ${last ? `<div class="cont"><a class="btn pri" href="${esc(S.state.last)}">Continue: ${esc(last.title)}</a><span class="mono" style="color:var(--faint);font-size:12.5px">${esc(C.track(last.track).title)}</span></div>` : `<div class="cont"><a class="btn pri" href="#f-what-is-a-computer">Start with lesson 1</a></div>`}
      ${sections.map(([h, ids]) => `<h2>${h}</h2>` + ids.map(T).filter(Boolean).map(trackRow).join('')).join('')}
      <h2>How your code runs</h2>
      <p>Every language here runs inside your browser. Nothing you type is uploaded.</p>
      <div style="overflow-x:auto"><table><thead><tr><th>Language</th><th>What happens when you press Run</th><th>First use</th></tr></thead><tbody>
      <tr><td>C, C++</td><td>The real Clang compiler (LLVM 22), built for WebAssembly, compiles your code, then the program runs in a sandbox.</td><td>About 96 MB download, then cached</td></tr>
      <tr><td>Python</td><td>CPython 3, the standard interpreter, compiled to WebAssembly (Pyodide).</td><td>About 13 MB</td></tr>
      <tr><td>JavaScript</td><td>Your browser's own JavaScript engine, in an isolated worker.</td><td>Nothing</td></tr>
      <tr><td>TypeScript</td><td>The official TypeScript compiler checks types and converts to JavaScript.</td><td>About 4 MB</td></tr>
      <tr><td>Java</td><td>No Java compiler fits in this page yet. Lessons show the expected output, and you check your own run with a JDK on your computer.</td><td>n/a</td></tr>
      <tr><td>Rust</td><td>No Rust compiler can run in a browser tab today. Run on your computer with <code>cargo</code>, or press "Open in Rust Playground", which sends the code to rust-lang.org.</td><td>n/a</td></tr>
      </tbody></table></div>
    </div>`;
  }

  // ---------------------------------------------------------------
  // Track overview
  // ---------------------------------------------------------------
  function trackPage(t) {
    crumb.textContent = t.title;
    openTrack = t.id;
    const items = C.trackItems(t.id); let g = '', gi = -1;
    const next = items.find(it => !complete(it));
    // Problem tracks (the practice set) get a filter bar: difficulty, topic, unsolved only.
    const problems = items.filter(it => it.type === 'problem');
    const lvl = it => it.level || (it.tasks && it.tasks[0] && it.tasks[0].level) || '';
    const tagsOf = it => it.tags || (it.tasks && it.tasks[0] && it.tasks[0].tags) || [];
    // Lower-case values for matching; show each topic as first written ("DP", not "dp").
    const tagName = {}; problems.flatMap(tagsOf).forEach(x => { tagName[x.toLowerCase()] ??= x; });
    const allTags = Object.keys(tagName).sort();
    const filterBar = problems.length ? `<div class="filters" role="group" aria-label="Filter problems">
        <label>Difficulty <select class="inp" id="f-level"><option value="">Any</option><option>easy</option><option>medium</option><option>hard</option></select></label>
        <label>Topic <select class="inp" id="f-tag"><option value="">Any</option>${allTags.map(x => `<option value="${esc(x)}">${esc(tagName[x])}</option>`).join('')}</select></label>
        <label class="chk"><input type="checkbox" id="f-open"> Unsolved only</label>
        <button class="btn" id="f-random">Random unsolved problem</button>
        <span class="mlabel" id="f-count" aria-live="polite"></span>
      </div>` : '';
    view.className = ''; view.innerHTML = `<div class="page">
      <h1>${tbadge(t)}${esc(t.title)}</h1>
      <div class="lede">${GW.md(t.intro || t.blurb)}</div>
      ${next ? `<div class="cont"><a class="btn pri" href="#${next.id}">${trackProgress(t.id).done ? 'Continue' : 'Start'}: ${esc(next.title)}</a></div>` : '<p class="score">Track complete.</p>'}
      ${filterBar}
      ${items.map(it => {
        const head = it.group !== g && it.group ? `<h2 data-g="${++gi}">${esc(g = it.group)}</h2>` : '';
        const sub = it.summary || (it.type === 'exam' ? 'Timed exam' : it.type === 'assessment' ? `${it.tasks.length} tasks` : '');
        const tags = tagsOf(it);
        const meta = it.type === 'problem' ? [lvl(it), ...tags].filter(Boolean).join(' · ') : `${typeLabel[it.type]}${it.level ? ' · ' + it.level : ''}${sub ? ' · ' + sub : ''}`;
        return head + `<a class="trow" href="#${it.id}" data-g="${gi}" data-level="${esc(lvl(it))}" data-tags="${esc(tags.map(x => x.toLowerCase()).join('|'))}" data-done="${complete(it) ? 1 : 0}"><div><h3>${complete(it) ? '<span class="ck">✓</span> ' : ''}${esc(it.title)}</h3><p>${esc(meta)}</p></div><div class="mlabel">${statusText(it)}</div></a>`;
      }).join('')}
    </div>`;
    if (!problems.length) return;
    // Remember the filter for this browser session so going back to the list keeps it.
    const saved = JSON.parse(sessionStorage.getItem('gw-filter-' + t.id) || '{}');
    const fl = $('#f-level'), ft = $('#f-tag'), fo = $('#f-open');
    fl.value = saved.level || ''; ft.value = saved.tag || ''; fo.checked = !!saved.open;
    const apply = () => {
      sessionStorage.setItem('gw-filter-' + t.id, JSON.stringify({ level: fl.value, tag: ft.value, open: fo.checked }));
      let shown = 0; const groupsShown = new Set();
      view.querySelectorAll('.trow').forEach(r => {
        const ok = (!fl.value || r.dataset.level === fl.value) && (!ft.value || r.dataset.tags.split('|').includes(ft.value)) && (!fo.checked || r.dataset.done === '0');
        r.hidden = !ok;
        if (ok) { shown++; groupsShown.add(r.dataset.g); }
      });
      view.querySelectorAll('h2[data-g]').forEach(h => { h.hidden = !groupsShown.has(h.dataset.g); });
      $('#f-count').textContent = `${shown} of ${problems.length} shown`;
    };
    [fl, ft, fo].forEach(el => el.onchange = apply);
    $('#f-random').onclick = () => {
      // Pick among the problems the current filters show that are not solved yet.
      const pool = [...view.querySelectorAll('.trow')].filter(r => !r.hidden && r.dataset.done === '0');
      if (!pool.length) { toast('No unsolved problems match these filters.'); return; }
      location.hash = pool[Math.floor(Math.random() * pool.length)].getAttribute('href');
    };
    apply();
  }
  function statusText(it) {
    if (it.type === 'exam') { const e = S.exam(it.id); return e ? `best ${e.score}/${e.total}` : ''; }
    const parts = [];
    if (it.quiz) { const q = S.quiz(it.id); parts.push(q ? `quiz ${q.score}/${q.total}` : ''); }
    if (it.tasks) { const n = it.tasks.filter(t => S.exPassed(t.key)).length; parts.push(`${n}/${it.tasks.length} passed`); }
    return parts.filter(Boolean).join(' · ');
  }

  // ---------------------------------------------------------------
  // Quiz (used by lessons and exams)
  // ---------------------------------------------------------------
  function quizHTML(qs, name, unnumbered) {
    return qs.map((q, i) => `<div class="q" data-i="${i}"><p>${unnumbered ? '' : (i + 1) + '. '}${GW.inline(q.q)}</p>${q.code ? `<pre><code>${GW.hl(q.code, q.lang || 'text')}</code></pre>` : ''}
      ${q.choices.map((c, j) => `<label class="ch"><input type="radio" name="${name}-${i}" value="${j}"><span>${GW.inline(c)}</span></label>`).join('')}
      <p class="why">${GW.inline(q.why || '')}</p></div>`).join('');
  }
  // Mark answers. Returns the score. `reveal` shows right/wrong + explanations.
  // `itemId` (optional): record each answer so wrong ones show up on the Review page.
  // `idx` (optional): maps position i to the question's index in its lesson (Review mixes lessons).
  function gradeQuiz(root, qs, name, reveal, itemId, idx) {
    let score = 0;
    qs.forEach((q, i) => {
      const box = root.querySelector(`.q[data-i="${i}"]`);
      const sel = box.querySelector(`input[name="${name}-${i}"]:checked`);
      const v = sel ? +sel.value : -1;
      if (v === q.answer) score++;
      if (itemId && v >= 0) S.noteAnswer(typeof itemId === 'function' ? itemId(i) : itemId, idx ? idx(i) : i, v === q.answer);
      if (reveal) {
        box.classList.add('answered');
        box.querySelectorAll('.ch').forEach((l, j) => { l.classList.toggle('right', j === q.answer); l.classList.toggle('wrong', j === v && v !== q.answer); });
      }
    });
    if (itemId) updateReviewCount();
    return score;
  }

  // ---------------------------------------------------------------
  // Lesson page
  // ---------------------------------------------------------------
  function lessonPage(it) {
    const t = C.track(it.track); crumb.textContent = t.title + ' / ' + it.title;
    const { prev, next } = C.neighbours(it.id);
    const ex = it.tasks && it.tasks[0];
    const q = S.quiz(it.id);
    view.className = ''; view.innerHTML = `<div class="page">
      <h1>${esc(it.title)}</h1>
      <p class="meta"><span class="tname" ${tstyle(t.id)}>${esc(t.title)}</span>${it.minutes ? `<span>about ${it.minutes} min</span>` : ''}<span style="color:var(--ok)">${complete(it) ? '✓ complete' : ''}</span></p>
      <div class="lbody">${GW.md(it.body)}</div>
      ${it.quiz ? `<section class="quiz"><h2>Check your understanding</h2><p>${it.quiz.length} questions. Pick an answer for each, then check. You need ${Math.ceil(it.quiz.length * PASS)} right to pass; you can retake it any time.</p>
        <div id="qz">${quizHTML(it.quiz, 'q')}</div><div class="cont"><button class="btn pri" id="qcheck">Check answers</button><button class="btn" id="qretry" hidden>Try again</button><span class="score" id="qscore">${q ? `Best so far: ${q.score} of ${q.total}` : ''}</span></div></section>` : ''}
      ${it.tasks && it.tasks.length > 1 ? `<section class="quiz"><h2>Exercises</h2><p>${it.tasks.length} exercises, from easier to harder. Each one checks your code against its tests.</p>
        ${it.tasks.map((x, i) => `<a class="trow" href="#${it.id}--task-${i + 1}"><div><h3>${S.exPassed(x.key) || S.isDone(x.key) ? '✓ ' : ''}${i + 1}. ${esc(x.title)}</h3><p>${esc(x.level || '')}${x.tests ? ' · ' + x.tests.length + ' tests' : ''}</p></div></a>`).join('')}</section>`
      : ex ? `<section class="quiz"><h2>Exercise: ${esc(ex.title)}</h2>${GW.md(ex.teaser || firstPara(ex.prompt))}
        <div class="cont"><a class="btn pri" href="#${it.id}--code">Open the exercise</a><span class="mono" style="color:var(--faint);font-size:12.5px">${S.exPassed(ex.key) ? '✓ passed' : ex.tests ? ex.tests.length + ' tests' : ''}</span></div></section>` : ''}
      ${!it.quiz && !ex ? `<div class="cont"><button class="btn${S.isDone(it.id) ? '' : ' pri'}" id="markread">${S.isDone(it.id) ? '✓ Marked as read' : 'Mark as read'}</button></div>` : ''}
      <div class="nextprev">${prev ? `<a href="#${prev.id}">Previous: ${esc(prev.title)}</a>` : '<span></span>'}${next ? `<a href="#${next.id}">Next: ${esc(next.title)}</a>` : ''}</div>
    </div>`;
    addCopyButtons(view);
    placeChecks(it);
    if (it.quiz) {
      const qz = $('#qz');
      $('#qcheck').onclick = () => {
        const unanswered = it.quiz.filter((_, i) => !qz.querySelector(`input[name="q-${i}"]:checked`)).length;
        if (unanswered) { $('#qscore').textContent = `${unanswered} question${unanswered > 1 ? 's' : ''} still unanswered.`; return; }
        const s = gradeQuiz(qz, it.quiz, 'q', true, it.id);
        S.setQuiz(it.id, s, it.quiz.length);
        $('#qscore').textContent = `${s} of ${it.quiz.length} right` + (s / it.quiz.length >= PASS ? ' — passed.' : ' — read the explanations under each question, then try again.');
        $('#qcheck').hidden = true; $('#qretry').hidden = false;
        qz.querySelectorAll('input').forEach(x => x.disabled = true);
        drawRail();
      };
      $('#qretry').onclick = () => lessonPage(it);
    }
    const mr = $('#markread'); if (mr) mr.onclick = () => { S.markDone(it.id); lessonPage(it); drawRail(); };
  }
  const firstPara = md => (String(md || '').split(/\n\s*\n/)[0] || '');

  // ---------------------------------------------------------------
  // Assessment page (a list of tasks)
  // ---------------------------------------------------------------
  function assessmentPage(it) {
    const t = C.track(it.track); crumb.textContent = t.title + ' / ' + it.title;
    const { prev, next } = C.neighbours(it.id);
    view.className = ''; view.innerHTML = `<div class="page">
      <h1>${esc(it.title)}</h1>
      <p class="meta"><span>${esc(t.title)}</span><span>${it.tasks.length} tasks, easy to hard</span>${it.minutes ? `<span>lab time ${it.minutes} min</span>` : ''}</p>
      ${GW.md(it.body || '')}
      <h2>Tasks</h2>
      ${it.tasks.map((x, i) => `<a class="trow" href="#${it.id}--task-${i + 1}"><div><h3>${S.exPassed(x.key) ? '✓ ' : ''}${i + 1}. ${esc(x.title)}</h3><p>${esc(x.level || '')}${x.tests ? ' · ' + x.tests.length + ' tests' : ''}</p></div><div class="mlabel">${S.exPassed(x.key) ? 'passed' : ''}</div></a>`).join('')}
      ${it.after ? GW.md(it.after) : ''}
      <div class="nextprev">${prev ? `<a href="#${prev.id}">Previous: ${esc(prev.title)}</a>` : '<span></span>'}${next ? `<a href="#${next.id}">Next: ${esc(next.title)}</a>` : ''}</div>
    </div>`;
    addCopyButtons(view);
  }

  // ---------------------------------------------------------------
  // Exam page: timer, multiple-choice section, coding section
  // ---------------------------------------------------------------
  function examPage(it) {
    const t = C.track(it.track); crumb.textContent = t.title + ' / ' + it.title;
    const best = S.exam(it.id);
    const total = (it.quiz || []).length + (it.tasks || []).length * 2;
    view.className = ''; view.innerHTML = `<div class="page">
      <h1>${esc(it.title)}</h1>
      <p class="meta"><span>${esc(t.title)}</span><span>${(it.quiz || []).length} questions${it.tasks ? `, ${it.tasks.length} coding task${it.tasks.length > 1 ? 's' : ''}` : ''}</span><span>${it.minutes} minutes</span>${best ? `<span>best ${best.score}/${best.total}</span>` : ''}</p>
      ${GW.md(it.body || 'This exam covers everything in the lessons above it. Hints and solutions are hidden until you submit. Each question is worth 1 mark; each coding task is worth 2 (1 if only some tests pass).')}
      <div class="cont"><button class="btn pri" id="start">Start the exam</button><span>The timer starts when you press it. You can submit early.</span></div>
      <div id="exam"></div>
    </div>`;
    $('#start').onclick = () => {
      $('#start').parentElement.remove();
      const box = $('#exam');
      box.innerHTML = `<div class="cont" style="position:sticky;top:0;background:var(--desk);z-index:3;border-bottom:1px solid var(--rule)"><span>Time left</span><span class="timer" id="timer"></span><span class="sp"></span><button class="btn pri" id="submit">Submit</button></div>
        ${it.quiz ? `<h2>Questions</h2><div id="eq">${quizHTML(it.quiz, 'e')}</div>` : ''}
        ${it.tasks ? `<h2>Coding</h2>` + it.tasks.map((x, i) => `<div class="examtask"><h3>Task ${i + 1}: ${esc(x.title)}</h3>${GW.md(x.prompt)}<div class="ide" id="ide${i}" style="height:520px;border:1px solid var(--rule);border-radius:8px;overflow:hidden"></div></div>`).join('') : ''}
        <div id="eresult"></div>`;
      const ides = (it.tasks || []).map((x, i) => mountIDE($('#ide' + i), x, { exam: true }));
      let left = it.minutes * 60;
      const tick = () => {
        $('#timer').textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
        if (left-- <= 0) submit();
      };
      tick(); const iv = setInterval(tick, 1000); cleanup.push(() => clearInterval(iv));
      let submitted = false;
      async function submit() {
        if (submitted) return; submitted = true; clearInterval(iv);
        $('#submit').disabled = true; $('#submit').textContent = 'Marking…';
        let score = it.quiz ? gradeQuiz($('#eq'), it.quiz, 'e', true, it.id) : 0;
        const lines = [];
        for (let i = 0; i < ides.length; i++) {
          const r = await ides[i].check();
          const pts = r.passed === r.total ? 2 : r.passed > 0 ? 1 : 0;
          score += pts; lines.push(`Task ${i + 1}: ${r.passed} of ${r.total} tests passed (${pts}/2)`);
        }
        S.setExam(it.id, score, total); drawRail();
        $('#submit').textContent = 'Submitted';
        $('#eresult').innerHTML = `<h2>Result: ${score} of ${total}</h2><p>${score / total >= 0.5 ? 'Passed.' : 'Not passed yet (50% needed).'} Explanations are now shown under each question.</p>${lines.map(l => `<p>${esc(l)}</p>`).join('')}
          ${it.tasks ? '<p>Model solutions: open the matching lesson exercises, or use “Show solution” in each task above.</p>' : ''}<div class="cont"><button class="btn" id="again">Retake</button></div>`;
        ides.forEach(d => d.reveal());
        $('#again').onclick = () => examPage(it);
        $('#eresult').scrollIntoView({ behavior: 'smooth' });
      }
      $('#submit').onclick = submit;
    };
  }

  // ---------------------------------------------------------------
  // Exercise page: statement on the left, IDE on the right
  // ---------------------------------------------------------------
  function exercisePage(it, x) {
    const t = C.track(it.track); crumb.textContent = t.title + ' / ' + it.title + (it.type === 'assessment' ? ' / task ' + (x.index + 1) : it.type === 'lesson' && it.tasks.length > 1 ? ' / exercise ' + (x.index + 1) : '');
    const back = it.type === 'problem' ? `#t-${it.track}` : `#${it.id}`;
    const sibling = it.type === 'assessment' || it.type === 'lesson' ? it.tasks[x.index + 1] : null;
    view.className = 'split';
    view.innerHTML = `<div class="ex"><div class="ex-l">
      <p class="meta" style="margin-bottom:10px"><a href="${back}">Back to ${esc(it.type === 'problem' ? t.title : it.title)}</a>${x.level ? `<span class="tag ${esc(x.level)}">${esc(x.level)}</span>` : ''}${(x.tags || []).map(g => `<span class="tag">${esc(g)}</span>`).join('')}</p>
      <h1>${esc(x.title)}</h1>
      ${GW.md(x.prompt)}
      ${(x.tests || []).filter(c => !c.hidden).slice(0, 2).map((c, i) => `<h3>Example ${i + 1}</h3><div class="tr-g"><div><small>Input</small><pre>${esc(c.in || '(none)')}</pre></div><div><small>Expected output</small><pre>${esc(c.out)}</pre></div></div>`).join('')}
      ${x.links ? `<h3>Elsewhere</h3><ul>${x.links.map(l => `<li><a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)}</a></li>`).join('')}</ul>` : ''}
      ${(x.hints || []).map((h, i) => `<details class="hint"><summary>Hint ${i + 1}</summary>${GW.md(h)}</details>`).join('')}
      <div id="sol"></div>
      ${sibling ? `<div class="nextprev"><span></span><a href="#${it.id}--task-${x.index + 2}">Next ${it.type === 'lesson' ? 'exercise' : 'task'}: ${esc(sibling.title)}</a></div>` : ''}
    </div><div class="ex-r" id="ide"></div></div>`;
    addCopyButtons(view);
    const ide = mountIDE($('#ide'), x, {
      onPass: () => { drawRail(); },
      solutionBox: $('#sol')
    });
    cleanup.push(ide.destroy);
  }

  // ---------------------------------------------------------------
  // The IDE component
  // ---------------------------------------------------------------
  function mountIDE(host, x, opt = {}) {
    const trackLangPref = S.lang(C.items[x.parent].track);
    let lang = x.langs.includes(trackLangPref) ? trackLangPref : x.langs[0];
    const L = () => GW.LANGS[lang];
    const starter = () => (x.starter && (x.starter[lang] ?? x.starter.any)) || defaultStarter(lang);
    const saved = () => S.code(x.key, lang);
    host.classList.add('ex-r'); host.style.display = 'grid';
    host.innerHTML = `
      <div class="ex-bar">
        ${x.langs.length > 1 ? `<select class="inp" id="lang" aria-label="Language" style="height:30px">${x.langs.map(l => `<option value="${l}"${l === lang ? ' selected' : ''}>${GW.LANGS[l].name}</option>`).join('')}</select>` : `<span class="tag lang" ${tstyle((C.items[x.parent] || {}).track)}>${L().name}</span>`}
        <button class="btn sm" data-a="run" title="Run with the text in the Input tab (Ctrl+Enter)">Run</button>
        <button class="btn sm pri" data-a="check" title="Run every test">Check</button>
        <button class="btn sm ghost" data-a="reset">Reset</button>
        ${!opt.exam ? '<button class="btn sm ghost" data-a="solution">Solution</button>' : ''}
        <span class="st" data-st></span>
      </div>
      <div class="edhost" style="min-height:0;display:flex;flex-direction:column"></div>
      <div></div>
      <div class="panel">
        <div class="tabs" role="tablist">
          <button role="tab" data-t="in" aria-selected="false">Input</button>
          <button role="tab" data-t="out" aria-selected="true">Output</button>
          <button role="tab" data-t="tests" aria-selected="false">Tests<span class="badge" data-tb></span></button>
          <button role="tab" data-t="probs" aria-selected="false">Problems<span class="badge" data-pb></span></button>
        </div>
        <div class="pbody">
          <div data-p="in"><textarea class="stdin" spellcheck="false" aria-label="Program input (stdin)" placeholder="Text typed here is given to your program as input (stdin) when you press Run."></textarea></div>
          <div data-p="out" class="on"><pre class="out" aria-live="polite"><span class="f">Press Run to compile and run with your own input, or Check to run the tests.</span></pre></div>
          <div data-p="tests"><div class="trs"></div></div>
          <div data-p="probs"><div class="probs"><p class="load">No problems reported.</p></div></div>
        </div>
      </div>`;
    const q = s => host.querySelector(s);
    const st = q('[data-st]'), out = q('.out'), stdinBox = q('.stdin');
    stdinBox.value = (x.tests && x.tests[0] && x.tests[0].in) || '';
    const ed = GW.editor(q('.edhost'), {
      value: saved() ?? starter(), lang,
      onChange: v => S.setCode(x.key, lang, v),
      onRun: () => run()
    });
    const tab = name => { host.querySelectorAll('.tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.t === name)); host.querySelectorAll('[data-p]').forEach(p => p.classList.toggle('on', p.dataset.p === name)); };
    host.querySelector('.tabs').onclick = e => { const b = e.target.closest('button'); if (b) tab(b.dataset.t); };
    let busy = false;

    // Show download/compile progress from the runners.
    const off = GW.onRunnerStatus(s => {
      if (!busy) return;
      if (s.phase === 'download') st.textContent = s.cached ? 'Loading compiler from this device…' : `Downloading the C/C++ compiler (once): ${Math.round(s.done / 1048576)} of ${Math.round(s.total / 1048576)} MB`;
      else if (s.phase === 'compiling') st.textContent = 'Compiling…';
      else if (s.phase === 'loading') st.textContent = 'Starting Python (downloads about 13 MB the first time)…';
    });

    if (!L().runs) {
      unsupported();
    } else if (!opt.exam) setTimeout(() => GW.warm(lang), 300);

    function unsupported() {
      const isRust = lang === 'rust';
      q('[data-a=run]').disabled = q('[data-a=check]').disabled = true;
      out.innerHTML = `<span class="w">${L().name} can't run inside this page.</span>\n\n` + (isRust
        ? `Run it on your computer:  cargo new demo && cd demo, paste into src/main.rs, then  cargo run\nOr press "Open in Rust Playground" below (this sends your code to play.rust-lang.org).\n\n`
        : `Run it on your computer:  save as Main.java, then  java Main.java   (JDK 17 or newer)\n\n`) +
        `Compare your output with each test in the Tests tab, then mark it as checked.`;
      const bar = q('.ex-bar');
      if (isRust) { const a = document.createElement('a'); a.className = 'btn sm'; a.textContent = 'Open in Rust Playground'; a.target = '_blank'; a.rel = 'noopener'; a.onmouseenter = a.onfocus = () => a.href = 'https://play.rust-lang.org/?version=stable&mode=debug&edition=2021&code=' + encodeURIComponent(ed.value); a.href = '#'; bar.insertBefore(a, st); }
      const b = document.createElement('button'); b.className = 'btn sm'; b.textContent = S.isDone(x.key) ? '✓ Checked' : 'My output matches'; b.onclick = () => { S.markDone(x.key); b.textContent = '✓ Checked'; opt.onPass && opt.onPass(); showSolution(); };
      bar.insertBefore(b, st);
      drawTests((x.tests || []).map(c => ({ c, res: null })));
    }

    // Starter code when an exercise has none for this language. Each one shows the
    // usual way to read all of standard input in that language, because every
    // problem here reads its input from stdin and prints to stdout.
    function defaultStarter(l) {
      return {
        c: '#include <stdio.h>\n\nint main(void) {\n    // Read with scanf, e.g.  int n; scanf("%d", &n);\n    // scanf returns how many values it read: use that to loop until the input ends.\n\n    return 0;\n}\n',
        cpp: '#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    ios::sync_with_stdio(false);   // faster cin/cout\n    cin.tie(nullptr);\n    // Read with cin, e.g.  int n; cin >> n;  vector<int> a(n); for (auto &x : a) cin >> x;\n\n    return 0;\n}\n',
        python: 'import sys\n\n# All of standard input, split into whitespace-separated tokens.\n# For line-by-line input use: for line in sys.stdin:\ndata = sys.stdin.read().split()\n\n',
        js: '// prompt() returns the next input line, or null at the end of the input.\nconst lines = [];\nlet line;\nwhile ((line = prompt()) !== null) lines.push(line);\n\n',
        ts: '// prompt() returns the next input line (string), or null at the end of the input.\nconst lines: string[] = [];\nlet line: string | null;\nwhile ((line = prompt()) !== null) lines.push(line);\n\n',
        java: 'import java.util.*;\n\npublic class Main {\n    public static void main(String[] args) {\n        Scanner in = new Scanner(System.in);\n        // e.g.  int n = in.nextInt();   while (in.hasNextInt()) { ... }\n\n    }\n}\n',
        rust: 'use std::io::{self, Read};\n\nfn main() {\n    let mut input = String::new();\n    io::stdin().read_to_string(&mut input).unwrap();\n    let mut it = input.split_whitespace();\n    // e.g.  let n: usize = it.next().unwrap().parse().unwrap();\n\n}\n'
      }[l] || '';
    }

    // Draw compiler diagnostics with explanations and paint the gutter.
    function showProblems(diags, runtime) {
      const marks = {};
      diags.forEach(d => { if (d.line) marks[d.line] = d.severity === 'error' ? 'err' : (marks[d.line] || 'warn'); });
      if (runtime && runtime.line) marks[runtime.line] = 'err';
      ed.mark(marks);
      const errs = diags.filter(d => d.severity === 'error').length, warns = diags.length - errs;
      const pb = q('[data-pb]');
      pb.textContent = errs ? ` ${errs}` : warns ? ` ${warns}` : runtime ? ' 1' : '';
      pb.className = 'badge ' + (errs || runtime ? 'bad' : '');
      const box = q('.probs');
      if (!diags.length && !runtime) { box.innerHTML = '<p class="load">No problems reported.</p>'; return; }
      box.innerHTML = (runtime ? `<div class="prob"><div class="loc">${runtime.line ? 'line ' + runtime.line : 'while running'}</div><b>${esc(runtime.title)}</b><p class="plain">${GW.inline(runtime.what)}</p><p class="plain"><b>How to fix:</b> ${GW.inline(runtime.fix)}</p>${runtime.raw ? `<pre class="msg">${esc(runtime.raw)}</pre>` : ''}</div>` : '') +
        diags.map((d, i) => {
          const ex = GW.explainDiag(lang, d);
          return `<div class="prob"><div class="loc">${d.where ? `in library file ${esc(d.where)}${d.line ? ` (included from line ${d.line})` : ''}` : d.line ? `${L().file}, line ${d.line}${d.col ? ', column ' + d.col : ''}` : d.link ? 'linker' : 'compiler'} · ${d.severity}${d.code ? ' TS' + d.code : ''}</div>
            <div class="msg${d.severity !== 'error' ? ' w' : ''}">${esc(d.message)}${d.snippet ? '\n' + esc(d.snippet) : ''}</div>
            ${ex ? `<p class="plain"><b>What it means:</b> ${GW.inline(ex.what)}</p><p class="plain"><b>How to fix:</b> ${GW.inline(ex.fix)}</p>` : ''}
            ${(d.notes || []).map(n => `<div class="msg w">note (line ${n.line}): ${esc(n.message)}</div>`).join('')}
            ${d.line ? `<button class="goto" data-line="${d.line}">Go to line ${d.line}</button>` : ''}</div>`;
        }).join('');
      box.querySelectorAll('.goto').forEach(b => b.onclick = () => ed.gotoLine(+b.dataset.line));
    }

    async function prepare() {
      busy = true; st.textContent = lang === 'c' || lang === 'cpp' ? 'Compiling…' : lang === 'ts' ? 'Type-checking…' : '';
      const p = await GW.prepare(lang, ed.value);
      showProblems(p.diagnostics, null);
      return p;
    }

    async function run() {
      if (busy || !L().runs) return;
      tab('out'); out.innerHTML = '';
      const p = await prepare();
      if (!p.ok) { busy = false; st.textContent = 'Compile errors'; out.innerHTML = '<span class="e">The program did not compile. See the Problems tab for each error explained.</span>'; tab('probs'); return; }
      if (p.diagnostics.some(d => d.severity === 'error')) out.innerHTML = '<span class="w">Type errors were found (see Problems). Running the JavaScript anyway, like tsc does.</span>\n';
      st.textContent = 'Running…';
      const r = await GW.execute(p, stdinBox.value, 8000, (kind, text) => {
        const s = document.createElement('span'); if (kind === 'err') s.className = 'e'; s.textContent = text; out.appendChild(s);
      });
      busy = false;
      const rt = GW.explainRuntime(lang, r);
      if (rt) { const s = document.createElement('span'); s.className = 'e'; s.textContent = `\n${rt.title}. See the Problems tab.`; out.appendChild(s); showProblems(p.diagnostics, rt); }
      const tail = document.createElement('span'); tail.className = 'f';
      tail.textContent = `\n— finished in ${r.ms} ms, exit code ${r.exitCode}` + (r.exitCode && !rt ? ` (${GW.explainExit(r.exitCode)})` : '');
      out.appendChild(tail);
      st.textContent = rt ? rt.title : 'Done';
    }

    // Run every test and draw a pass/fail table with the first difference marked.
    async function check() {
      if (busy || !L().runs) return { passed: 0, total: (x.tests || []).length };
      const p = await prepare();
      const tests = x.tests || [];
      if (!p.ok) { busy = false; st.textContent = 'Compile errors'; tab('probs'); drawTests(tests.map(c => ({ c, res: null }))); return { passed: 0, total: tests.length }; }
      const tsErrors = lang === 'ts' && p.diagnostics.some(d => d.severity === 'error');
      const results = []; let firstRt = null;
      for (let i = 0; i < tests.length; i++) {
        st.textContent = `Test ${i + 1} of ${tests.length}…`;
        const r = await GW.execute(p, tests[i].in || '', x.timeout || 4000);
        const cmp = GW.compareOutput(r.stdout, tests[i].out, x.check);
        const rt = GW.explainRuntime(lang, r);
        if (rt && !firstRt) firstRt = rt;
        results.push({ c: tests[i], res: r, pass: cmp.pass && !rt && !tsErrors, cmp, rt });
      }
      busy = false;
      const passed = results.filter(r => r.pass).length;
      drawTests(results);
      if (firstRt) showProblems(p.diagnostics, firstRt);
      q('[data-tb]').textContent = ` ${passed}/${tests.length}`;
      q('[data-tb]').className = 'badge ' + (passed === tests.length ? 'ok' : 'bad');
      st.textContent = passed === tests.length ? (tsErrors ? 'Fix the type errors to pass' : 'All tests passed') : `${passed} of ${tests.length} tests passed`;
      if (tsErrors) { st.textContent = 'Tests ran, but type errors must be fixed first'; }
      tab('tests');
      if (passed === tests.length && tests.length) {
        if (!opt.exam) { S.markEx(x.key); showSolution(); opt.onPass && opt.onPass(); }
      } else failures++;
      return { passed, total: tests.length };
    }
    let failures = 0;

    function drawTests(results) {
      q('.trs').innerHTML = results.map((r, i) => {
        const c = r.c, hidden = c.hidden && !opt.revealHidden;
        let detail = '';
        if (r.res && !r.pass) {
          const got = r.res.stdout;
          const gl = got.replace(/\r/g, '').split('\n'), wl = String(c.out).split('\n');
          const bad = r.cmp && r.cmp.line != null ? r.cmp.line : -1;
          const mark = (lines, n) => lines.map((l, j) => j === n ? `<span class="diffline">${esc(l) || ' '}</span>` : esc(l)).join('\n');
          const why = r.res.timedOut ? 'Time limit exceeded (an endless loop, or too slow).' : r.rt ? r.rt.title + '.' : bad >= 0 ? `First difference on output line ${bad + 1}.` : r.cmp && r.cmp.token != null ? `Value ${r.cmp.token + 1} differs.` : 'Output differs.';
          detail = `<p style="margin:6px 0 0;font-size:13.5px;color:var(--danger)">${esc(why)}</p>` + (hidden ? '<p style="font-size:13px;color:var(--faint)">This is a hidden test: its input stays private, like in a real judge. Think about edge cases: empty input, one element, negatives, duplicates, large values.</p>' :
            `<div class="tr-g"><div><small>Input</small><pre>${esc(c.in || '(none)')}</pre></div><div><small>Expected</small><pre>${mark(wl, bad)}</pre></div><div><small>Your output</small><pre>${mark(gl, bad)}</pre></div></div>`);
        } else if (!r.res && !hidden) {
          detail = `<div class="tr-g"><div><small>Input</small><pre>${esc(c.in || '(none)')}</pre></div><div><small>Expected</small><pre>${esc(c.out)}</pre></div></div>`;
        }
        const cls = r.res ? (r.pass ? 'pass' : 'fail') : '';
        return `<div class="tr ${cls}"><div class="tr-h"><i>${r.res ? (r.pass ? '✓' : '✗') : '·'}</i><span>Test ${i + 1}${hidden ? ' (hidden)' : ''}${c.note ? ' — ' + esc(c.note) : ''}</span><span class="sp"></span><span class="mono" style="font-size:12px;color:var(--faint)">${r.res ? r.res.ms + ' ms' : ''}</span></div>${detail}</div>`;
      }).join('') || '<p class="load">This exercise has no automatic tests.</p>';
    }
    drawTests((x.tests || []).map(c => ({ c, res: null })));

    // Solution + step-by-step walkthrough. Shown after passing, or on request.
    function showSolution() {
      const box = opt.solutionBox; if (!box || box.dataset.shown) return;
      box.dataset.shown = '1';
      const sl = x.solution && (x.solution[lang] ? lang : Object.keys(x.solution)[0]);
      box.innerHTML = `<h2>Step by step</h2>` +
        (x.walk ? `<ol class="walk">${x.walk.map(w => `<li><div>${GW.md(w.text)}${w.code ? `<pre><code>${GW.hl(w.code, sl || lang)}</code></pre>` : ''}</div></li>`).join('')}</ol>` : '') +
        (sl ? `<h3>Model solution (${GW.LANGS[sl].name})</h3><pre><code>${GW.hl(x.solution[sl], sl)}</code></pre>` : '') +
        (x.after ? GW.md(x.after) : '');
      addCopyButtons(box.closest('.ex-l') || box);
    }

    host.querySelector('.ex-bar').onclick = e => {
      const a = e.target.closest('[data-a]'); if (!a) return;
      if (a.dataset.a === 'run') run();
      if (a.dataset.a === 'check') check();
      if (a.dataset.a === 'reset') dialog(`<h2>Reset the code?</h2><p>Your code for this exercise in ${L().name} is replaced by the starter code. This can't be undone.</p><div class="row"><button class="btn" id="no">Cancel</button><button class="btn pri" id="yes">Reset</button></div>`, d => {
        d.querySelector('#no').onclick = closeDialog;
        d.querySelector('#yes').onclick = () => { S.clearCode(x.key, lang); ed.value = starter(); closeDialog(); };
      });
      if (a.dataset.a === 'solution') {
        if (S.exPassed(x.key) || failures >= 2 || S.isDone(x.key)) { showSolution(); opt.solutionBox && opt.solutionBox.scrollIntoView({ behavior: 'smooth' }); return; }
        dialog(`<h2>See the solution now?</h2><p>You learn far more from a struggle that ends in success. Try the hints first; the solution opens by itself after two failed checks. Open it anyway?</p><div class="row"><button class="btn" id="no">Keep trying</button><button class="btn pri" id="yes">Show solution</button></div>`, d => {
          d.querySelector('#no').onclick = closeDialog;
          d.querySelector('#yes').onclick = () => { closeDialog(); showSolution(); opt.solutionBox && opt.solutionBox.scrollIntoView({ behavior: 'smooth' }); };
        });
      }
    };
    const sel = q('#lang');
    if (sel) sel.onchange = () => {
      lang = sel.value; S.setLang(C.items[x.parent].track, lang);
      ed.setLang(lang); ed.value = saved() ?? starter();
      GW.warm(lang);
    };
    if (S.exPassed(x.key) && !opt.exam) showSolution();

    return {
      check,
      reveal() { opt.revealHidden = true; },
      destroy() { off(); }
    };
  }

  // ---------------------------------------------------------------
  // ---------------------------------------------------------------
  // Settings: theme, accent, editor colours, editor font size, tab width.
  // Changes apply immediately (GW.prefs.set) and are kept in this browser.
  // ---------------------------------------------------------------
  const PREVIEW = `// Sum of the even numbers
#include <stdio.h>

int sumEven(const int *a, int n) {
\tint total = 0;   /* tab-indented */
\tfor (int i = 0; i < n; i++)
\t\tif (a[i] % 2 == 0) total += a[i];
\treturn total;
}

int main(void) {
\tint a[] = {3, 8, 10, 7};
\tprintf("%d\\n", sumEven(a, 4));   // 18
\treturn 0;
}`;
  const LABELS = {
    theme: { black: 'Black', dim: 'Dim', light: 'Light' },
    accent: { cream: 'Cream', sky: 'Sky', mint: 'Mint', lilac: 'Lilac', rose: 'Rose', amber: 'Amber', track: 'Language colour' },
    edtheme: { auto: 'Groundwork', vivid: 'Vivid', ember: 'Ember', ocean: 'Ocean', mono: 'Mono', daylight: 'Daylight' }
  };
  const SWATCH = { cream: '#f4ebdd', sky: '#8ab4ff', mint: '#7ee0b0', lilac: '#c3a6ff', rose: '#ff9ab8', amber: '#ffc85c' };
  function settingsDialog() {
    const P = GW.prefs;
    const seg = (key, extra) => `<div class="seg" role="group" aria-label="${key}">${P.CHOICES[key].map(v =>
      `<button type="button" data-k="${key}" data-v="${v}" aria-pressed="${P.get()[key] === v}">${extra ? extra(v) : ''}${esc(LABELS[key] ? LABELS[key][v] : String(v))}</button>`).join('')}</div>`;
    const swatch = v => v === 'track'
      ? `<span class="sw" style="background:conic-gradient(${Object.values(TRACK_COLORS).join(',')})"></span>`
      : `<span class="sw" style="background:${SWATCH[v]}"></span>`;
    dialog(`<h2>Settings</h2>
      <p style="color:var(--faint);font-size:13.5px;margin:0 0 6px">Saved in this browser. Your course progress isn't affected.</p>
      <div class="set"><h3>Theme</h3>${seg('theme')}</div>
      <div class="set"><h3>Accent colour</h3>${seg('accent', swatch)}
        <p style="color:var(--faint);font-size:13px;margin:8px 0 0">Used for the main button, focus outlines and the active tab. "Language colour" switches it to the colour of the track you're in.</p></div>
      <div class="set"><h3>Editor colours</h3>${seg('edtheme')}
        <p style="color:var(--faint);font-size:13px;margin:8px 0 0">Also used for code samples in lessons. Groundwork switches to Daylight on the light theme.</p>
        <pre class="edprev" id="edprev"></pre></div>
      <div class="set"><h3>Editor text</h3>
        <label class="rng">Font size <input type="range" id="edsize" min="${P.SIZE_MIN}" max="${P.SIZE_MAX}" step="0.5" value="${P.get().size}"><span class="mono" id="edsizev">${P.get().size}px</span></label>
        <div style="margin-top:12px"><span class="rng" style="display:inline-flex;margin-right:10px">Tab width</span>${seg('tab')}</div>
      </div>
      <div class="row"><button class="btn" id="sreset">Restore defaults</button><span class="sp"></span><button class="btn pri" id="sclose">Done</button></div>`, d => {
      const refresh = () => {
        const cur = P.get();
        d.querySelectorAll('.seg button').forEach(b => b.setAttribute('aria-pressed', String(String(cur[b.dataset.k]) === b.dataset.v)));
        d.querySelector('#edsize').value = cur.size;
        d.querySelector('#edsizev').textContent = cur.size + 'px';
      };
      d.querySelector('#edprev').innerHTML = GW.hl(PREVIEW, 'c');
      d.querySelectorAll('.seg button').forEach(b => b.onclick = () => {
        P.set(b.dataset.k, b.dataset.k === 'tab' ? +b.dataset.v : b.dataset.v);
        refresh();
      });
      d.querySelector('#edsize').oninput = e => { P.set('size', +e.target.value); refresh(); };
      d.querySelector('#sreset').onclick = () => { P.reset(); refresh(); };
      d.querySelector('#sclose').onclick = closeDialog;
    });
  }
  $('#setBtn').onclick = settingsDialog;

  // Progress dialog: export / import / reset
  // ---------------------------------------------------------------
  $('#dataBtn').onclick = () => dialog(`<h2>Your progress</h2>
    <p>Progress is stored in this browser only${S.persistent ? '' : ' — <b>but this browser is blocking storage, so it will be lost when the tab closes</b>'}. To move it to another browser, copy the text below there and paste it into the same box.</p>
    <textarea class="inp" id="pd" rows="6" aria-label="Progress data">${esc(S.exportText())}</textarea>
    <p id="pmsg" style="color:var(--faint);font-size:13.5px"></p>
    <div class="row"><button class="btn" id="reset">Reset all progress</button><span class="sp"></span><button class="btn" id="cp">Copy</button><button class="btn" id="imp">Load pasted progress</button><button class="btn pri" id="close">Close</button></div>`, d => {
    d.querySelector('#close').onclick = closeDialog;
    d.querySelector('#cp').onclick = () => copy(d.querySelector('#pd').value);
    d.querySelector('#imp').onclick = () => { try { S.importText(d.querySelector('#pd').value); closeDialog(); route(); toast('Progress loaded'); } catch (e) { d.querySelector('#pmsg').textContent = e.message.includes('JSON') ? 'That text is not valid progress data.' : e.message; } };
    d.querySelector('#reset').onclick = () => {
      d.querySelector('#pmsg').innerHTML = 'Type <b>reset</b> and press Enter to erase all progress and saved code.';
      const i = document.createElement('input'); i.className = 'inp'; i.setAttribute('aria-label', 'Type reset to confirm'); d.querySelector('#pmsg').appendChild(document.createElement('br')); d.querySelector('#pmsg').appendChild(i); i.focus();
      i.onkeydown = e => { if (e.key === 'Enter' && i.value.trim().toLowerCase() === 'reset') { S.reset(); closeDialog(); route(); toast('Progress erased'); } };
    };
  });


  // ---------------------------------------------------------------
  // "Check yourself" questions inside the lesson text. Each one sits at the
  // end of the ## section it belongs to and is marked as soon as you pick an
  // answer. Wrong answers go to the Review page (key "lessonId:cN").
  // ---------------------------------------------------------------
  const flatChecks = it => (it.checks || []).flatMap(c => c.qs);
  function placeChecks(it) {
    if (!it.checks) return;
    const body = view.querySelector('.lbody');
    const heads = [...body.querySelectorAll('h2')];
    let n = 0;
    it.checks.forEach(c => {
      // Insert before the next h2 after the matching heading, or at the end of the text.
      const h = heads.find(x => x.textContent.trim().toLowerCase() === c.after.trim().toLowerCase());
      const nextHead = h ? heads[heads.indexOf(h) + 1] : null;
      c.qs.forEach(q => {
        const k = n++;
        const box = document.createElement('section');
        box.className = 'check';
        box.innerHTML = `<p class="check-h">Check yourself</p>${quizHTML([q], 'c' + k, true)}`;
        if (nextHead) body.insertBefore(box, nextHead); else body.appendChild(box);
        box.addEventListener('change', () => {
          const right = gradeQuiz(box, [q], 'c' + k, true, it.id, () => 'c' + k);
          box.classList.add(right ? 'ok' : 'bad');
          box.querySelectorAll('input').forEach(x => x.disabled = true);
        });
      });
    });
  }
  // A missed question for the Review page: "3" is quiz question 3, "c3" is check 3.
  function missedQuestion(m) {
    const it = C.items[m.id]; if (!it) return null;
    return String(m.q).startsWith('c') ? flatChecks(it)[+String(m.q).slice(1)] : (it.quiz || [])[+m.q];
  }

  // ---------------------------------------------------------------
  // Review: quiz and exam questions you answered wrong, asked again.
  // A question leaves the list once you answer it right (here or in its lesson).
  // Most-missed first, then oldest, at most 15 per round.
  // ---------------------------------------------------------------
  function reviewPage() {
    crumb.textContent = 'Review';
    const list = S.misses()
      .filter(m => missedQuestion(m))   // skip questions that no longer exist
      .sort((a, b) => b.n - a.n || a.at - b.at)
      .slice(0, 15);
    view.className = '';
    if (!list.length) {
      view.innerHTML = `<div class="page"><h1>Review</h1><p class="lede">Questions you answer wrong in lesson quizzes and exams collect here, so you can try them again later. There's nothing to review right now.</p><p><a href="#home">Back to the course</a></p></div>`;
      return;
    }
    const qs = list.map(missedQuestion);
    view.innerHTML = `<div class="page">
      <h1>Review</h1>
      <p class="lede">${list.length} question${list.length > 1 ? 's' : ''} you got wrong before. Answer them again; the ones you get right leave this list.</p>
      <div id="rq">${quizHTML(qs, 'r')}</div>
      <div class="cont"><button class="btn pri" id="rcheck">Check answers</button><button class="btn" id="rnext" hidden>Next round</button><span id="rscore" class="score"></span></div>
    </div>`;
    // Under each question, link back to the lesson it came from.
    list.forEach((m, i) => {
      const it = C.items[m.id];
      const from = document.createElement('p'); from.className = 'meta';
      from.innerHTML = `From <a href="#${esc(it.id)}">${esc(it.title)}</a>${m.n > 1 ? ` · missed ${m.n} times` : ''}`;
      $(`#rq .q[data-i="${i}"]`).appendChild(from);
    });
    $('#rcheck').onclick = () => {
      const s = gradeQuiz($('#rq'), qs, 'r', true, i => list[i].id, i => list[i].q);
      $('#rscore').textContent = `${s} of ${qs.length} right.`;
      $('#rcheck').hidden = true; $('#rnext').hidden = false;
      $('#rq').querySelectorAll('input').forEach(x => x.disabled = true);
      updateReviewCount();
    };
    $('#rnext').onclick = () => reviewPage();
  }
  // The count on the top-bar Review button.
  function updateReviewCount() {
    const n = S.misses().filter(m => missedQuestion(m)).length;
    const b = $('#reviewBtn'); if (b) b.textContent = n ? `Review (${n})` : 'Review';
  }

  // ---------------------------------------------------------------
  // Router
  // ---------------------------------------------------------------
  function route() {
    cleanup.forEach(f => { try { f(); } catch (e) { } }); cleanup = [];
    const h = location.hash.slice(1) || 'home';
    const [id, sub] = h.split('--');
    let it = C.items[id];
    try {
      if (h === 'review') reviewPage();
      else if (h === 'home' || (!it && !id.startsWith('t-'))) home();
      else if (id.startsWith('t-') && C.track(id.slice(2))) trackPage(C.track(id.slice(2)));
      else if (it) {
        openTrack = it.track;
        if (sub === 'code' && it.tasks) exercisePage(it, it.tasks[0]);
        else if (sub && sub.startsWith('task-') && it.tasks && it.tasks[+sub.slice(5) - 1]) exercisePage(it, it.tasks[+sub.slice(5) - 1]);
        else if (it.type === 'lesson') lessonPage(it);
        else if (it.type === 'exam') examPage(it);
        else if (it.type === 'assessment') assessmentPage(it);
        else if (it.type === 'problem') exercisePage(it, it.tasks[0]);
        S.setLast('#' + h);
      } else home();
    } catch (err) {
      console.error(err);
      view.className = ''; view.innerHTML = `<div class="page"><h1>Something broke on this page</h1><p>${esc(err.message)}</p><p><a href="#home">Go home</a></p></div>`;
    }
    drawRail($('#search').value);
    updateReviewCount();
    // Accent "Language colour" (Settings): the accent takes the colour of the track you're in.
    const onTrack = it ? it.track : id.startsWith('t-') ? id.slice(2) : null;
    if (onTrack && TRACK_COLORS[onTrack]) document.documentElement.style.setProperty('--track-accent', TRACK_COLORS[onTrack]);
    else document.documentElement.style.removeProperty('--track-accent');
    if (!view.classList.contains('split')) view.scrollTop = 0;
    document.title = (crumb.textContent ? crumb.textContent.split(' / ').pop() + ' · ' : '') + 'Groundwork';
  }
  window.addEventListener('hashchange', route);
  if (!S.persistent) setTimeout(() => toast('This browser blocks storage: progress will not be saved after you close the tab.'), 800);
  route();
})();
