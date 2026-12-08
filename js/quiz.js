'use strict';
/* ==========================================================================
   Disboard — Quiz openingów
   10 sekund openingu → wpisz anime (autouzupełnianie) i numer OP, gdy sezon ma kilka.
   Gra bez końca: liczy się seria trafień z rzędu, pierwsza pomyłka kończy podejście.
   3 podpowiedzi na podejście, +1 co 10 trafień. Audio: AnimeThemes.moe.
   Rekordy i historia podejść: S.meta.quiz (synchronizują się z kontem).
   ========================================================================== */

const QuizData = (() => {
  let db = null, loading = null;
  function load() {
    if (db) return Promise.resolve(db);
    if (!loading) {
      loading = fetch('data/themes.json')
        .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
        .then((j) => { db = QuizCore.prepare(j); return db; })
        .catch((e) => { loading = null; throw e; });
    }
    return loading;
  }
  return { load };
})();

const QuizStore = (() => {
  const RECENT_KEY = 'disboard.quiz.recent', VOL_KEY = 'disboard.quiz.vol';
  const recent = () => { try { return JSON.parse(localStorage.getItem(RECENT_KEY)) || []; } catch { return []; } };
  const pushRecent = (key) => {
    const l = recent().filter((k) => k !== key); l.push(key);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(l.slice(-300))); } catch { /* */ }
  };
  const vol = () => { const v = Number(localStorage.getItem(VOL_KEY)); return Number.isFinite(v) && localStorage.getItem(VOL_KEY) != null ? clamp(v, 0, 1) : 0.6; };
  const setVol = (v) => { try { localStorage.setItem(VOL_KEY, String(v)); } catch { /* */ } };
  // stan w S.meta (synchronizowany): rekordy, ostatnie podejścia, najczęstsze pomyłki
  function meta() {
    const q = S.meta.quiz = S.meta.quiz || {};
    q.best = q.best || {};
    q.runs = Array.isArray(q.runs) ? q.runs : [];
    q.miss = q.miss || {};
    return q;
  }
  function finish(run, missKey) {
    const q = meta();
    const prev = q.best[run.level];
    const record = run.streak > 0 && (!prev || run.streak > prev.n);
    if (record) q.best[run.level] = { n: run.streak, hints: run.used, at: Date.now() };
    q.runs = [{ lv: run.level, n: run.streak, hints: run.used, at: Date.now(), miss: missKey || null }, ...q.runs].slice(0, 20);
    if (missKey) {
      q.miss[missKey] = (q.miss[missKey] || 0) + 1;
      const keys = Object.keys(q.miss);
      if (keys.length > 120) keys.sort((a, b) => q.miss[a] - q.miss[b]).slice(0, keys.length - 120).forEach((k) => delete q.miss[k]);
    }
    save();
    return { record, prev };
  }
  return { recent, pushRecent, vol, setVol, meta, finish };
})();

Pages.quiz = (ctx) => {
  ctx.title('Quiz openingów');
  const C = QuizCore;
  const st = {
    phase: 'menu',   // menu | loading | play | reveal | over | error
    level: (S.meta.quiz && S.meta.quiz.lastLevel) || 'easy',
    db: null, run: null, q: null, next: null,
    audio: null, start: 0, playing: false, raf: 0,
    hintsShown: 0, pick: null, seq: null, sugg: [], sel: -1, result: null, answer: null,
    showVideo: false, bonus: false, endInfo: null,
  };

  ctx.el.innerHTML = `<div class="page quiz-page">
    <header class="quiz-head">
      <p class="quiz-kicker">AnimeThemes · quiz openingów</p>
      <h2 class="quiz-title">Jaki to opening?</h2>
      <p class="quiz-lead">Słuchasz 10 sekund openingu i wpisujesz anime. Gdy sezon ma kilka openingów, wybierasz też numer OP. Grasz, dopóki się nie pomylisz.</p>
    </header>
    <div class="quiz-grid">
      <section class="quiz-stage" id="qz-stage" aria-live="polite"></section>
      <aside class="quiz-side" id="qz-side"></aside>
    </div>
  </div>`;
  const stage = $('#qz-stage'), side = $('#qz-side');

  /* ---------- pomocnicze ---------- */
  const lvName = (k) => C.level(k).name;
  const titleA = (a) => {
    const pref = S.settings.titleLang;
    if (pref === 'native') return a.n || a.r || a.e;
    if (pref === 'romaji') return a.r || a.e || a.n;
    return a.e || a.r || a.n;
  };
  const subA = (a) => [a.r, a.e, a.n].find((x) => x && x !== titleA(a)) || '';
  const metaA = (a) => [a.f ? (FORMAT_PL[a.f] || a.f) : null, a.q != null ? seasonLabel(SEASONS[a.q], a.y) : (a.y || null)].filter(Boolean).join(' · ');
  const coverA = (a, cls = '') => {
    const src = st.db ? C.coverUrl(st.db, a) : '';
    return `<div class="cover ${cls}"><span class="cover-fb" aria-hidden="true">${esc((titleA(a) || '?').slice(0, 2).toUpperCase())}</span>${src ? `<img src="${esc(src)}" alt="" loading="lazy" onerror="this.remove()">` : ''}</div>`;
  };
  const opsText = (a) => `${a.op.length} ${plural(a.op.length, 'opening', 'openingi', 'openingów')}`;
  const best = (k) => (S.meta.quiz && S.meta.quiz.best && S.meta.quiz.best[k]) || null;

  /* ---------- audio ---------- */
  // przygotowanie klipu: metadane → losowy początek → przewinięcie i bufor; po 12 s rezygnujemy
  function prepareClip(q) {
    const audio = new Audio();
    audio.preload = 'auto';
    audio.volume = QuizStore.vol();
    // bezpiecznik: klip gra tylko w trakcie swojego pytania (nie w odsłonie, nie w tle)
    audio.addEventListener('playing', () => { if (!ctx.alive() || st.audio !== audio || st.phase !== 'play') audio.pause(); });
    const p = new Promise((resolve, reject) => {
      const to = setTimeout(() => { cleanup(); reject(new Error('timeout')); }, 12000);
      const cleanup = () => { clearTimeout(to); audio.onloadedmetadata = audio.oncanplay = audio.onseeked = audio.onerror = null; };
      const done = () => { cleanup(); resolve(audio); };
      audio.onerror = () => { cleanup(); reject(new Error('audio')); };
      audio.onloadedmetadata = () => {
        q.start = C.clipStart(audio.duration, st.run ? st.run.level : 'easy');
        // po przewinięciu „canplay” nie przychodzi, gdy to miejsce jest już w buforze
        audio.onseeked = () => { if (audio.readyState >= 3) done(); else audio.oncanplay = done; };
        audio.currentTime = q.start;
      };
    });
    audio.src = C.audioUrl(st.db, q);
    return { audio, ready: p };
  }
  function stopAudio({ keep = false } = {}) {
    cancelAnimationFrame(st.raf);
    st.playing = false;
    if (st.audio && !keep) { st.audio.pause(); }
    renderMeter();
  }
  function playClip() {
    const a = st.audio;
    if (!a || !st.q || st.phase !== 'play') return;
    a.currentTime = st.q.start;
    a.volume = QuizStore.vol();
    st.playing = true;
    a.play().catch((err) => {
      // AbortError = odtwarzanie przerwane pauzą (odpowiedź w trakcie startu), to nie blokada
      if (!ctx.alive() || st.audio !== a || st.phase !== 'play' || (err && err.name === 'AbortError')) return;
      st.playing = false; renderMeter();
      toast('Przeglądarka zablokowała dźwięk. Kliknij „Odtwórz jeszcze raz”.', { kind: 'warn' });
    });
    const tick = () => {
      if (!ctx.alive() || !st.playing) return;
      const t = a.currentTime - st.q.start;
      renderMeter(t);
      if (t >= C.CLIP || a.ended) { stopAudio(); return; }
      st.raf = requestAnimationFrame(tick);
    };
    st.raf = requestAnimationFrame(tick);
    renderMeter(0);
  }
  // po odpowiedzi i po „Nie wiem” zawsze cisza, także gdy fragment jeszcze trwał
  function silence() {
    cancelAnimationFrame(st.raf);
    st.playing = false;
    if (st.audio) st.audio.pause();
  }

  /* ---------- przebieg gry ---------- */
  async function start(k) {
    st.level = k;
    QuizStore.meta().lastLevel = k;
    st.phase = 'loading'; render();
    try { st.db = await QuizData.load(); } catch (e) {
      if (!ctx.alive()) return;
      st.phase = 'error'; st.err = location.protocol === 'file:' ? 'Z pliku otwartego z dysku przeglądarka nie wczyta bazy openingów. Uruchom Disboard przez stronę (GitHub Pages) albo python -m http.server.' : `Nie udało się wczytać bazy openingów (${e.message}).`;
      render(); return;
    }
    if (!ctx.alive()) return;
    st.pool = C.pool(st.db, k, S.entries);
    if (st.pool.length < 5) {
      st.phase = 'menu'; render();
      toast(C.level(k).mine ? 'Na Twojej liście jest za mało anime z openingami w bazie AnimeThemes.' : 'Za mało openingów w tej puli.', { kind: 'warn' });
      return;
    }
    st.run = C.newRun(k);
    st.next = null;
    await nextQuestion();
  }

  function queueNext() {
    const q = C.pick(st.pool, st.run.seen, QuizStore.recent());
    if (!q) return null;
    st.run.seen.add(q.key);
    const prep = prepareClip(q);
    return { q, ...prep };
  }

  async function nextQuestion(skipped = 0) {
    if (st.audio) { st.audio.pause(); st.audio.removeAttribute('src'); st.audio.load(); }
    st.audio = null;
    const n = st.next || queueNext();
    st.next = null;
    if (!n) { endRun(null, { emptied: true }); return; }
    Object.assign(st, { q: n.q, hintsShown: 0, pick: null, seq: null, sugg: [], sel: -1, result: null, answer: null, showVideo: false, bonus: false, phase: 'loading' });
    render();
    try {
      st.audio = await n.ready;
    } catch {
      if (!ctx.alive()) return;
      // klip się nie wczytał: pytanie przepada bez utraty serii
      if (skipped >= 4) { st.phase = 'error'; st.err = 'Serwer z nagraniami (AnimeThemes) nie odpowiada. Spróbuj za kilka minut; seria nie przepadła, ale podejście trzeba zacząć od nowa.'; render(); return; }
      toast('Ten opening się nie wczytał. Pomijam go, seria trwa dalej.', { kind: 'warn', ms: 2600 });
      nextQuestion(skipped + 1);
      return;
    }
    if (!ctx.alive()) { st.audio.pause(); return; }
    QuizStore.pushRecent(st.q.key);
    st.phase = 'play';
    render();
    playClip();
    $('#qz-in') && $('#qz-in').focus();
    // następny klip ładuje się w tle, gdy ten już gra
    setTimeout(() => { if (ctx.alive() && st.run && !st.next) { st.next = queueNext(); if (st.next) st.next.ready.catch(() => {}); } }, 1500);
  }

  function submit() {
    if (st.phase !== 'play' || !st.pick) return;
    if (C.needsSeq(st.pick) && st.seq == null) { toast(`Wybierz numer openingu: ${st.pick.op.map((o) => C.opLabel(o.seq)).join(', ')}.`, { kind: 'warn', ms: 2600 }); return; }
    const res = C.check(st.q, { id: st.pick.id, seq: st.seq }, st.db);
    st.answer = { a: st.pick, seq: C.needsSeq(st.pick) ? st.seq : st.pick.op[0].seq };
    st.result = res;
    if (res.ok) {
      st.bonus = C.scored(st.run);
      st.phase = 'reveal';
      const b = best(st.run.level);
      if (C.milestone(st.run.streak) || (b && st.run.streak === b.n + 1)) celebrate();
    } else {
      endRun(st.q.key);
    }
    silence();
    render();
    warmMedia(st.q.a.id);
  }
  function giveUp() {
    if (st.phase !== 'play') return;
    st.answer = null; st.result = { ok: false, gaveUp: true };
    endRun(st.q.key);
    silence();
    render();
    warmMedia(st.q.a.id);
  }
  function endRun(missKey, { emptied = false } = {}) {
    if (!st.run) return;
    st.endInfo = { ...QuizStore.finish(st.run, missKey), emptied };
    st.phase = 'over';
    if (st.endInfo.record && st.run.streak >= 3) celebrate(true);
    if (emptied) render();
  }
  // wyjście w trakcie podejścia (menu, inna zakładka): seria się liczy, bez pomyłki
  function abandon() {
    if (st.run && st.phase !== 'over' && st.run.streak > 0) QuizStore.finish(st.run, null);
    st.run = st.phase === 'over' ? st.run : null;
  }
  function celebrate(big = false) {
    if (!FX.on('confetti')) return;
    const r = stage.getBoundingClientRect();
    FX.burst({ x: r.left + r.width / 2, y: r.top + 120, n: big ? 90 : 50, glyphs: '♪♫♬♩', speed: big ? 12 : 9, gravity: 0.25 });
  }
  function useHint() {
    if (st.phase !== 'play' || !C.useHint(st.run, st.hintsShown)) {
      if (st.phase === 'play' && st.run.hints <= 0) toast('Nie masz już podpowiedzi. Kolejna przybywa co 10 trafień z rzędu.', { kind: 'warn', ms: 2600 });
      return;
    }
    st.hintsShown++;
    renderHints();
    renderTop();
  }
  // pełne dane z AniList do szybkiego dodawania na listę (menu statusów pod „+”)
  function warmMedia(id) {
    if (UI.media.get(id) || Lib.get(id)) return;
    Ani.byIds([id]).then((r) => { (r.media || []).forEach((m) => UI.remember(m)); }).catch(() => {});
  }

  /* ---------- rysowanie ---------- */
  function render() {
    if (st.phase === 'menu') stage.innerHTML = menuHtml();
    else if (st.phase === 'loading') stage.innerHTML = `${st.run ? topHtml() : ''}<div class="qz-loading"><div class="qz-eq big" aria-hidden="true">${'<i></i>'.repeat(7)}</div><p>${st.db ? 'Wczytuję opening…' : 'Wczytuję bazę openingów…'}</p></div>`;
    else if (st.phase === 'error') stage.innerHTML = `${UI.empty('Coś nie gra', esc(st.err || ''))}<div class="btn-row qz-center"><button class="btn" type="button" data-qz="menu">Wróć do wyboru poziomu</button></div>`;
    else stage.innerHTML = `${topHtml()}${st.phase === 'play' ? playHtml() : revealHtml()}`;
    renderSide();
    if (st.phase === 'play') { renderHints(); renderPick(); renderMeter(); }
    if (st.phase === 'reveal' || st.phase === 'over') { const nb = $('#qz-next'); if (nb) nb.focus({ preventScroll: true }); }
  }

  function menuHtml() {
    return `<div class="qz-menu">
      <h3 class="sub-h">Wybierz poziom</h3>
      <div class="qz-levels">${C.LEVELS.map((l) => {
        const b = best(l.k);
        return `<button type="button" class="qz-level${l.k === st.level ? ' on' : ''}${l.mine ? ' mine' : ''}" data-level="${l.k}">
          <b>${esc(l.name)}</b><span>${esc(l.desc)}</span>
          <small class="num">${b ? `rekord ${b.n}${b.hints ? ` · ${b.hints} ${plural(b.hints, 'podpowiedź', 'podpowiedzi', 'podpowiedzi')}` : ''}` : 'bez rekordu'}</small>
        </button>`;
      }).join('')}</div>
      <ul class="qz-rules">
        <li>Fragment trwa <b>10 sekund</b> i zaczyna się w losowym miejscu piosenki. Możesz go odtworzyć jeszcze raz.</li>
        <li>Wpisz tytuł i wybierz anime z listy. Liczy się <b>dokładny sezon</b>, a gdy ma kilka openingów, także <b>numer OP</b> (klawisze 1–9).</li>
        <li><b>3 podpowiedzi</b> na całe podejście i jedna więcej co 10 trafień z rzędu.</li>
        <li>Pierwsza pomyłka kończy podejście. Opening, który się nie wczyta, przepada bez utraty serii.</li>
      </ul>
      <div class="qz-vol">${volHtml()}</div>
      <p class="qz-keys"><kbd>Enter</kbd> wybór i zatwierdzenie · <kbd>1</kbd>–<kbd>9</kbd> numer OP · <kbd>Alt</kbd>+<kbd>H</kbd> podpowiedź · <kbd>Alt</kbd>+<kbd>R</kbd> odtwórz jeszcze raz</p>
      <button class="btn qz-go" type="button" data-qz="start">${ICON.play}Graj: ${esc(lvName(st.level))}</button>
    </div>`;
  }
  const volHtml = () => `<label class="qz-volume"><span>Głośność</span><input type="range" min="0" max="1" step="0.05" value="${QuizStore.vol()}" data-qz-vol aria-label="Głośność"></label>`;

  function topHtml() {
    const r = st.run;
    const b = best(r.level);
    return `<div class="qz-top">
      <div class="qz-streak"><small>seria</small><b class="num" id="qz-streak">${r.streak}</b></div>
      <div class="qz-topmeta">
        <span class="chip">${esc(lvName(r.level))}</span>
        <span class="qz-best num">rekord: ${b ? b.n : '—'}</span>
      </div>
      <div class="qz-hintpool" id="qz-hintpool" title="Podpowiedzi do wykorzystania w tym podejściu">${hintPoolHtml()}</div>
    </div>`;
  }
  const hintPoolHtml = () => `<span>podpowiedzi</span>${Array.from({ length: Math.max(st.run.hints, 0) }, () => '<i class="on"></i>').join('')}${st.run.hints ? '' : '<em>brak</em>'}`;
  function renderTop() {
    const hp = $('#qz-hintpool'); if (hp) hp.innerHTML = hintPoolHtml();
    const s = $('#qz-streak'); if (s) s.textContent = st.run.streak;
  }

  function playHtml() {
    return `<div class="qz-player">
      <div class="qz-eq" id="qz-eq" aria-hidden="true">${'<i></i>'.repeat(24)}</div>
      <div class="qz-meter"><i id="qz-bar"></i></div>
      <div class="qz-ctrl">
        <span class="qz-time num" id="qz-time">0,0 / ${C.CLIP} s</span>
        <button class="btn ghost sm" type="button" data-qz="replay" title="Alt+R">${ICON.repeat}Odtwórz jeszcze raz</button>
        ${volHtml()}
      </div>
    </div>
    <div class="qz-hints" id="qz-hints"></div>
    <div class="qz-answer">
      <div class="qz-field" id="qz-field">
        ${ICON.search}
        <input id="qz-in" type="text" autocomplete="off" spellcheck="false" placeholder="Wpisz tytuł anime…" role="combobox" aria-expanded="false" aria-controls="qz-sugg" aria-autocomplete="list">
        <ul class="qz-sugg" id="qz-sugg" role="listbox" hidden></ul>
      </div>
      <div class="qz-pick" id="qz-pick"></div>
      <div class="btn-row">
        <button class="btn" type="button" data-qz="submit" id="qz-submit" disabled>${ICON.check}Zatwierdź</button>
        <button class="btn ghost" type="button" data-qz="hint" id="qz-hintbtn" title="Alt+H">Podpowiedź</button>
        <button class="btn danger ghost" type="button" data-qz="giveup">Nie wiem</button>
      </div>
    </div>`;
  }

  function renderMeter(t = null) {
    const bar = $('#qz-bar'), time = $('#qz-time'), eq = $('#qz-eq');
    if (!bar) return;
    const v = t == null ? (st.playing ? 0 : C.CLIP) : clamp(t, 0, C.CLIP);
    bar.style.width = `${(v / C.CLIP) * 100}%`;
    time.textContent = `${NF1.format(v)} / ${C.CLIP} s`;
    eq.classList.toggle('on', st.playing);
  }

  function hintLines() {
    const a = st.q.a, out = [];
    if (st.hintsShown >= 1) {
      const g = (a.g || []).slice(0, 3).join(', ');
      out.push(`<b>1.</b> ${esc(metaA(a) || 'brak daty')} · ${esc(opsText(a))} w tym sezonie${g ? ` · ${esc(g)}` : ''}`);
    }
    if (st.hintsShown >= 2) {
      const e = Lib.get(a.id);
      out.push(e
        ? `<b>2.</b> <span class="qz-own">Masz to w kolekcji</span>: ${esc(LSTATUS_PL[e.status])}${e.score != null ? ` · Twoja ocena ${NF1.format(e.score)}` : ''}`
        : '<b>2.</b> Nie masz tego anime na liście.');
    }
    if (st.hintsShown >= 3) out.push(`<b>3.</b> <span class="qz-mask">${esc(C.mask(a.r || titleA(a)))}</span>`);
    return out;
  }
  function renderHints() {
    const box = $('#qz-hints'), btn = $('#qz-hintbtn');
    if (!box) return;
    const lines = hintLines();
    box.innerHTML = lines.map((l) => `<p>${l}</p>`).join('');
    box.hidden = !lines.length;
    btn.disabled = st.hintsShown >= C.HINT_LEVELS || st.run.hints <= 0;
    btn.textContent = st.hintsShown >= C.HINT_LEVELS ? 'Wszystkie podpowiedzi odsłonięte' : `Podpowiedź ${st.hintsShown + 1}/${C.HINT_LEVELS}`;
  }

  function renderSugg() {
    const ul = $('#qz-sugg'), inp = $('#qz-in');
    if (!ul) return;
    ul.hidden = !st.sugg.length;
    inp.setAttribute('aria-expanded', String(!!st.sugg.length));
    ul.innerHTML = st.sugg.map((a, i) => `<li role="option" id="qz-o${i}" data-sugg="${i}" class="${i === st.sel ? 'on' : ''}" aria-selected="${i === st.sel}">
      ${coverA(a, 'xs')}
      <span class="qz-st"><b>${esc(titleA(a))}</b><small>${esc([metaA(a), subA(a)].filter(Boolean).join(' · '))}</small></span>
      ${a.op.length > 1 ? `<span class="qz-ops num" title="Ten sezon ma ${a.op.length} openingi: trzeba wybrać numer">${a.op.length} OP</span>` : ''}
    </li>`).join('');
    if (st.sel >= 0) inp.setAttribute('aria-activedescendant', `qz-o${st.sel}`); else inp.removeAttribute('aria-activedescendant');
  }

  function choose(a) {
    st.pick = a;
    st.seq = C.needsSeq(a) ? null : a.op[0].seq;
    st.sugg = []; st.sel = -1;
    const inp = $('#qz-in');
    inp.value = titleA(a);
    inp.readOnly = true;
    renderSugg();
    renderPick();
    inp.focus();
  }
  function unpick() {
    st.pick = null; st.seq = null;
    const inp = $('#qz-in');
    inp.readOnly = false;
    inp.value = '';
    renderPick();
    inp.focus();
  }
  function renderPick() {
    const box = $('#qz-pick'), sub = $('#qz-submit'), field = $('#qz-field');
    if (!box) return;
    const a = st.pick;
    field.classList.toggle('picked', !!a);
    sub.disabled = !a || (C.needsSeq(a) && st.seq == null);
    if (!a) { box.innerHTML = ''; return; }
    box.innerHTML = `<div class="qz-chosen">${coverA(a, 'xs')}<span><b>${esc(titleA(a))}</b><small>${esc(metaA(a))}</small></span>
      <button class="icon-btn sm" type="button" data-qz="unpick" aria-label="Zmień tytuł (Backspace)">${ICON.x}</button></div>
      ${C.needsSeq(a) ? `<div class="qz-seq" role="radiogroup" aria-label="Który opening?"><span>Ten sezon ma ${esc(opsText(a))}. Który?</span>
        ${a.op.map((o, i) => `<button type="button" role="radio" aria-checked="${o.seq === st.seq}" class="chip-btn${o.seq === st.seq ? ' on' : ''}" data-seq="${o.seq}">${C.opLabel(o.seq)}${i < 9 ? ` <span>${i + 1}</span>` : ''}</button>`).join('')}</div>` : ''}`;
  }

  function revealHtml() {
    const q = st.q, a = q.a, r = st.result || {};
    const e = Lib.get(a.id);
    const over = st.phase === 'over';
    const ans = st.answer;
    const verdict = r.ok
      ? `<p class="qz-verdict ok">${ICON.check}Dobrze!${r.same === 'song' ? ' Ta sama piosenka gra też w wybranym sezonie.' : ''}${st.bonus ? ' <b>+1 podpowiedź</b> za 10 z rzędu.' : ''}</p>`
      : `<p class="qz-verdict bad">${ICON.x}${r.gaveUp ? 'Poddane.' : `Pudło: ${esc(titleA(ans.a))}${C.needsSeq(ans.a) ? `, ${C.opLabel(ans.seq)}` : ''}${r.wrongSeq ? ' (dobry sezon, inny opening)' : ''}.`}</p>`;
    const end = over ? endHtml() : '';
    return `${verdict}
    <article class="qz-reveal">
      <div class="qz-rv-media" id="qz-media">${st.showVideo ? `<video src="${esc(C.videoUrl(st.db, q))}" controls autoplay playsinline></video>` : coverA(a, 'lg')}</div>
      <div class="qz-rv-info">
        <p class="qz-rv-op num">${C.opLabel(q.seq)}${q.seq && a.op.length > 1 ? ` z ${a.op.length}` : ''}</p>
        <h3 class="qz-rv-title"><a href="${animeHref(a.id)}">${esc(titleA(a))}</a></h3>
        ${subA(a) ? `<p class="qz-rv-sub">${esc(subA(a))}</p>` : ''}
        <p class="qz-rv-song">${ICON.play}<span><b>${esc(q.song || 'Bez tytułu')}</b>${q.by ? ` · ${esc(q.by)}` : ''}</span></p>
        <p class="qz-rv-meta">${esc([metaA(a), `#${a.rank + 1} w popularności`].filter(Boolean).join(' · '))}</p>
        <div class="btn-row qz-rv-act" id="qz-act">${actHtml(a, e)}</div>
      </div>
    </article>
    ${end}
    <div class="btn-row qz-center">
      ${over
        ? `<button class="btn" type="button" id="qz-next" data-qz="again">${ICON.repeat}Jeszcze raz: ${esc(lvName(st.run.level))}</button><button class="btn ghost" type="button" data-qz="menu">Zmień poziom</button>`
        : `<button class="btn" type="button" id="qz-next" data-qz="next">Dalej ${ICON.chevron}</button><span class="qz-hint-key"><kbd>Enter</kbd></span>`}
    </div>`;
  }
  function actHtml(a, e) {
    const add = e
      ? `<button class="hit-status st-${e.status}" type="button" data-qmenu="${a.id}" aria-haspopup="menu">${esc(LSTATUS_PL[e.status])}${ICON.chevron}</button>`
      : `<button class="btn sm" type="button" data-add="${a.id}" data-status="planning" data-quick="1" aria-haspopup="menu" title="Klik: ${esc(LSTATUS_PL[UI.quickStatus('planning')])} · najedź: wybierz status">${ICON.plus}Dodaj do listy</button>`;
    return `${add}
      ${st.showVideo ? '' : `<button class="btn ghost sm" type="button" data-qz="video">${ICON.play}Zobacz opening</button>`}
      <a class="btn ghost sm" href="${animeHref(a.id)}">Szczegóły ${ICON.chevron}</a>`;
  }
  function endHtml() {
    const r = st.run, info = st.endInfo || {};
    const msg = info.emptied ? 'Pula openingów się skończyła. Przeszedłeś wszystko!' : info.record ? (info.prev ? `Nowy rekord! Poprzedni: ${info.prev.n}.` : 'Pierwszy rekord na tym poziomie.') : (best(r.level) ? `Rekord: ${best(r.level).n}.` : '');
    return `<div class="qz-over${info.record ? ' rec' : ''}">
      <p class="qz-over-l">Koniec podejścia</p>
      <p class="qz-over-n num">${r.streak}<small>${plural(r.streak, 'trafienie', 'trafienia', 'trafień')} z rzędu</small></p>
      <p class="qz-over-m">${esc(msg)}${r.used ? ` Wykorzystane podpowiedzi: ${r.used}.` : ''}</p>
    </div>`;
  }

  function renderSide() {
    const q = S.meta.quiz || {};
    const runs = (q.runs || []).slice(0, 6);
    const miss = Object.entries(q.miss || {}).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const missRow = ([key, n]) => {
      const [id, seq] = key.split(':').map(Number);
      const a = st.db && st.db.byId.get(id);
      return a ? `<li><a href="${animeHref(id)}">${esc(titleA(a))}</a> <small class="num">${C.opLabel(seq)} · ${n}×</small></li>` : '';
    };
    side.innerHTML = `
      <div class="qz-card">
        <h3>Rekordy</h3>
        <dl class="qz-recs">${C.LEVELS.map((l) => { const b = best(l.k); return `<div><dt>${esc(l.name)}</dt><dd class="num">${b ? b.n : '—'}${b && b.hints ? `<small> · ${b.hints} podp.</small>` : ''}</dd></div>`; }).join('')}</dl>
      </div>
      ${runs.length ? `<div class="qz-card"><h3>Ostatnie podejścia</h3><ul class="qz-runs">${runs.map((x) => `<li><b class="num">${x.n}</b><span>${esc(lvName(x.lv))}</span><small>${esc(relTime(x.at))}</small></li>`).join('')}</ul></div>` : ''}
      ${miss.length && st.db ? `<div class="qz-card"><h3>Najczęściej Cię zaskakują</h3><ul class="qz-miss">${miss.map(missRow).join('')}</ul></div>` : ''}
      <p class="qz-src">Nagrania: <a href="https://animethemes.moe" target="_blank" rel="noopener">AnimeThemes.moe</a> · dane: AniList${st.db && st.db.at ? ` · baza z ${esc(fmtDate(Date.parse(st.db.at)))}` : ''}${st.db ? ` · ${NF.format(st.db.themes.length)} openingów` : ''}</p>`;
  }

  /* ---------- zdarzenia ---------- */
  stage.addEventListener('click', (ev) => {
    const lv = ev.target.closest('[data-level]');
    if (lv) { st.level = lv.dataset.level; render(); return; }
    const sg = ev.target.closest('[data-sugg]');
    if (sg) { choose(st.sugg[Number(sg.dataset.sugg)]); return; }
    const sq = ev.target.closest('[data-seq]');
    if (sq) { st.seq = Number(sq.dataset.seq); renderPick(); $('#qz-in').focus(); return; }
    const b = ev.target.closest('[data-qz]');
    if (!b) return;
    const act = b.dataset.qz;
    if (act === 'start' || act === 'again') start(act === 'again' ? st.run.level : st.level);
    else if (act === 'menu') { abandon(); stopAudio(); st.phase = 'menu'; st.run = null; render(); }
    else if (act === 'replay') { playClip(); $('#qz-in').focus(); }
    else if (act === 'submit') submit();
    else if (act === 'hint') useHint();
    else if (act === 'giveup') giveUp();
    else if (act === 'unpick') unpick();
    else if (act === 'next') nextQuestion();
    else if (act === 'video') {
      st.showVideo = true;
      if (st.audio) st.audio.pause();
      $('#qz-media').innerHTML = `<video src="${esc(C.videoUrl(st.db, st.q))}" controls autoplay playsinline></video>`;
      $('#qz-act').innerHTML = actHtml(st.q.a, Lib.get(st.q.a.id));
      const v = $('#qz-media video');
      v.volume = QuizStore.vol();
      if (st.audio && st.audio.currentTime) v.addEventListener('loadedmetadata', () => { v.currentTime = Math.min(st.audio.currentTime, v.duration - 1 || 0); }, { once: true });
    }
  });
  stage.addEventListener('input', (ev) => {
    if (ev.target.matches('[data-qz-vol]')) {
      const v = Number(ev.target.value);
      QuizStore.setVol(v);
      if (st.audio) st.audio.volume = v;
      return;
    }
    if (ev.target.id === 'qz-in' && !st.pick) {
      st.sugg = st.db ? C.search(st.db, ev.target.value, 8) : [];
      st.sel = st.sugg.length ? 0 : -1;
      renderSugg();
    }
  });
  stage.addEventListener('keydown', (ev) => {
    if (ev.target.id !== 'qz-in' || st.phase !== 'play') return;
    if (st.pick) {
      if (/^[1-9]$/.test(ev.key) && C.needsSeq(st.pick)) {
        ev.preventDefault();
        const o = st.pick.op[Number(ev.key) - 1];
        if (o) { st.seq = o.seq; renderPick(); }
      } else if (ev.key === 'Backspace' || ev.key === 'Delete') { ev.preventDefault(); unpick(); }
      else if (ev.key === 'Enter') { ev.preventDefault(); submit(); }
      else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
        if (!C.needsSeq(st.pick)) return;
        ev.preventDefault();
        const ops = st.pick.op, i = ops.findIndex((o) => o.seq === st.seq);
        const j = i < 0 ? 0 : clamp(i + (ev.key === 'ArrowRight' ? 1 : -1), 0, ops.length - 1);
        st.seq = ops[j].seq; renderPick();
      } else if (ev.key.length === 1 && !ev.ctrlKey && !ev.altKey && !ev.metaKey) ev.preventDefault();
      return;
    }
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      if (!st.sugg.length) return;
      ev.preventDefault();
      st.sel = (st.sel + (ev.key === 'ArrowDown' ? 1 : -1) + st.sugg.length) % st.sugg.length;
      renderSugg();
    } else if (ev.key === 'Enter') {
      ev.preventDefault();
      if (st.sugg.length) choose(st.sugg[Math.max(0, st.sel)]);
    } else if (ev.key === 'Escape' && st.sugg.length) {
      ev.preventDefault(); ev.stopPropagation();
      st.sugg = []; renderSugg();
    }
  });
  stage.addEventListener('focusout', (ev) => {
    if (ev.target.id !== 'qz-in') return;
    setTimeout(() => { if (ctx.alive() && !stage.contains(document.activeElement) && st.sugg.length) { st.sugg = []; renderSugg(); } }, 150);
  });

  // skróty strony; litera poza polem w trakcie pytania trafia do pola (a nie do wyszukiwarki)
  const EDITABLE = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]';
  const onKey = (ev) => {
    if (ev.isComposing || QuickAdd.isOpen()) return;
    if (ev.altKey && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey && (ev.code === 'KeyH' || ev.code === 'KeyR')) {
      if (st.phase !== 'play') return;
      ev.preventDefault();
      if (ev.code === 'KeyH') useHint(); else playClip();
      return;
    }
    const t = ev.target;
    const inEditable = t && t.closest && t.closest(EDITABLE);
    if ((st.phase === 'reveal' || st.phase === 'over') && ev.key === 'Enter' && !(t && t.closest && t.closest('button, a, input, video'))) {
      ev.preventDefault();
      if (st.phase === 'reveal') nextQuestion(); else start(st.run.level);
      return;
    }
    if (inEditable || ev.ctrlKey || ev.metaKey || (ev.altKey && !(ev.getModifierState && ev.getModifierState('AltGraph')))) return;
    if (!ev.key || ev.key.length !== 1 || ev.key === ' ') return;
    if (st.phase === 'play') {
      const inp = $('#qz-in');
      if (!inp) return;
      ev.preventDefault();
      inp.focus();
      if (!st.pick) { inp.value += ev.key; inp.dispatchEvent(new Event('input', { bubbles: true })); }
      else if (/^[1-9]$/.test(ev.key)) inp.dispatchEvent(new KeyboardEvent('keydown', { key: ev.key, bubbles: true }));
    } else if (st.phase !== 'menu') ev.preventDefault(); // w odsłonie pisanie nie przenosi do wyszukiwarki
  };
  document.addEventListener('keydown', onKey, true);
  ctx.onLeave(() => {
    document.removeEventListener('keydown', onKey, true);
    cancelAnimationFrame(st.raf);
    if (st.audio) st.audio.pause();
    if (st.next && st.next.audio) { st.next.audio.pause(); st.next.audio.removeAttribute('src'); }
    abandon();
  });
  ctx.onLibrary(() => {
    const act = $('#qz-act');
    if (act && st.q) act.innerHTML = actHtml(st.q.a, Lib.get(st.q.a.id));
  });

  render();
  // baza w tle, żeby boczny panel i start były gotowe od razu
  QuizData.load().then((db) => { if (!ctx.alive()) return; st.db = db; if (st.phase === 'menu') renderSide(); }).catch(() => {});
};
