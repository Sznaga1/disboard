'use strict';
/* ==========================================================================
   Disboard — quiz openingów: logika bez interfejsu (testy: tests/quiz.test.mjs)
   Dane: data/themes.json (tools/build-themes.mjs), posortowane od najpopularniejszych.
   Odpowiedź = konkretny wpis AniList (sezon) + numer OP, gdy ten sezon ma kilka openingów.
   ========================================================================== */

const QuizCore = (() => {
  const CLIP = 10;          // sekundy fragmentu
  const START_HINTS = 3;    // podpowiedzi na start podejścia
  const BONUS_EVERY = 10;   // +1 podpowiedź co tyle trafień z rzędu
  const MAX_HINTS = 9;
  const HINT_LEVELS = 3;    // ile podpowiedzi da się odsłonić przy jednym pytaniu

  // poziomy: pula = najpopularniejsze anime (miejsce w AniList wśród anime z openingami)
  // i najwyżej taki numer OP; „Moja lista” bierze wszystko z listy poza „Planuję”
  const LEVELS = [
    { k: 'easy', name: 'Łatwy', top: 300, maxSeq: 2, desc: '300 najpopularniejszych anime, OP1 i OP2' },
    { k: 'medium', name: 'Średni', top: 1000, maxSeq: 4, desc: '1000 najpopularniejszych, do OP4' },
    { k: 'hard', name: 'Trudny', top: 2500, maxSeq: Infinity, desc: '2500 najpopularniejszych, wszystkie OP' },
    { k: 'otaku', name: 'Otaku', top: Infinity, maxSeq: Infinity, desc: 'cała baza AnimeThemes' },
    { k: 'mine', name: 'Moja lista', mine: true, desc: 'anime z Twojej listy (bez Planuję)' },
  ];
  const level = (k) => LEVELS.find((l) => l.k === k) || LEVELS[0];

  /* ---------- tytuły ---------- */
  // małe litery, bez akcentów i makronów (ō → o), bez znaków przestankowych; japońskie znaki zostają
  function norm(s) {
    return String(s || '')
      .normalize('NFKD').replace(/[̀-ͯ]/g, '').normalize('NFC') // dakuten (ゲ) wraca na miejsce
      .toLowerCase()
      .replace(/[×✕]/g, 'x').replace(/&/g, ' and ')
      .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ')
      .trim().replace(/\s+/g, ' ');
  }
  const compact = (s) => s.replace(/ /g, '');

  const opLabel = (seq) => (seq ? `OP${seq}` : 'OP');

  // przygotowanie pliku: miejsce w popularności, klucze do szukania, płaska lista openingów
  function prepare(data) {
    const anime = data.anime.map((a, rank) => {
      const titles = [a.r, a.e, a.n, ...(a.s || [])].filter(Boolean);
      const keys = [...new Set(titles.map(norm).filter(Boolean))];
      return { ...a, rank, keys, ckeys: keys.map(compact) };
    });
    const byId = new Map(anime.map((a) => [a.id, a]));
    const themes = [];
    for (const a of anime) for (const o of a.op) themes.push({ ...o, key: `${a.id}:${o.seq}`, audio: o.a, a }); // w openingu z pliku „a” to plik audio
    return { ...data, anime, byId, themes };
  }

  const coverUrl = (db, a) => (!a.c ? '' : /^https?:/.test(a.c) ? a.c : db.cover + a.c);
  const audioUrl = (db, t) => `${db.audio}${t.audio}.ogg`;
  const videoUrl = (db, t) => `${db.video}${t.v || t.audio}.webm`;

  /* ---------- pula pytań ---------- */
  // entries: S.entries (status listy), potrzebne tylko w trybie „Moja lista”
  function pool(db, k, entries = {}) {
    const l = level(k);
    if (l.mine) return db.themes.filter((t) => { const e = entries[t.a.id]; return e && e.status !== 'planning'; });
    return db.themes.filter((t) => t.a.rank < l.top && (t.seq || 1) <= l.maxSeq);
  }

  // losowanie bez powtórek w podejściu; ostatnio grane (z poprzednich podejść) tylko w ostateczności
  function pick(list, seen, recent = [], rnd = Math.random) {
    const fresh = list.filter((t) => !seen.has(t.key));
    if (!fresh.length) return null;
    const rec = new Set(recent);
    const best = fresh.filter((t) => !rec.has(t.key));
    const from = best.length ? best : fresh;
    return from[Math.floor(rnd() * from.length)];
  }

  // początek fragmentu: na Łatwym bliżej początku piosenki (intro i pierwsza zwrotka)
  function clipStart(duration, k, rnd = Math.random) {
    const d = Number.isFinite(duration) && duration > 0 ? duration : 90;
    const room = Math.max(0, d - CLIP - 1);
    const span = k === 'easy' ? Math.min(room, 45) : room;
    return Math.round(rnd() * span * 10) / 10;
  }

  /* ---------- szukanie ---------- */
  function scoreKey(nq, cq, toks, key, ckey) {
    if (key === nq) return 100;
    if (key.startsWith(nq)) return 85;
    if (ckey.startsWith(cq)) return 75;
    const kt = key.split(' ');
    if (toks.every((t) => kt.some((w) => w.startsWith(t)))) return 60;
    if (cq.length >= 3 && ckey.includes(cq)) return 40;
    return 0;
  }
  function search(db, q, limit = 8) {
    const nq = norm(q);
    if (!nq) return [];
    const cq = compact(nq), toks = nq.split(' ');
    const hits = [];
    for (const a of db.anime) {
      let s = 0;
      for (let i = 0; i < a.keys.length && s < 100; i++) s = Math.max(s, scoreKey(nq, cq, toks, a.keys[i], a.ckeys[i]));
      // popularność rozstrzyga remisy (log, żeby hit sprzed lat nie zasłaniał trafienia w tytuł)
      if (s) hits.push({ a, s: s + Math.log10(a.p + 10) * 2 });
    }
    return hits.sort((x, y) => y.s - x.s).slice(0, limit).map((h) => h.a);
  }

  /* ---------- odpowiedź ---------- */
  const needsSeq = (a) => !!a && a.op.length > 1;
  // ok: ten sam sezon i numer OP albo ta sama piosenka (np. ten sam opening w dwóch częściach sezonu)
  function check(q, ans, db) {
    if (!ans || !ans.id) return { ok: false };
    const a = db.byId.get(ans.id);
    if (!a) return { ok: false };
    const chosen = a.op.length === 1 ? a.op[0] : a.op.find((o) => o.seq === ans.seq);
    if (!chosen) return { ok: false };
    if (a.id === q.a.id && chosen.seq === q.seq) return { ok: true };
    if ((q.sid && chosen.sid === q.sid) || chosen.a === q.audio) return { ok: true, same: 'song' };
    return { ok: false, wrongSeq: a.id === q.a.id };
  }

  /* ---------- podpowiedzi ---------- */
  // „Shingeki no Kyojin” → „S_______ n_ K_____”; cyfry i znaki zostają
  function mask(title) {
    return String(title || '').replace(/[\p{L}\p{N}]+/gu, (w) => (/^\p{N}+$/u.test(w) ? w : w[0] + '_'.repeat(Math.max(0, [...w].length - 1))));
  }
  const newRun = (k) => ({ level: k, streak: 0, hints: START_HINTS, used: 0, seen: new Set(), at: Date.now() });
  // po trafieniu: co 10 z rzędu bonusowa podpowiedź; zwraca true, gdy przybyła
  function scored(run) {
    run.streak++;
    if (run.streak % BONUS_EVERY === 0 && run.hints < MAX_HINTS) { run.hints++; return true; }
    return false;
  }
  function useHint(run, shown) {
    if (run.hints <= 0 || shown >= HINT_LEVELS) return false;
    run.hints--; run.used++;
    return true;
  }

  const MILESTONES = [10, 25, 50, 75, 100];
  const milestone = (n) => MILESTONES.includes(n) || (n > 100 && n % 50 === 0);

  return {
    CLIP, START_HINTS, BONUS_EVERY, HINT_LEVELS, LEVELS, level, norm, opLabel, prepare, coverUrl, audioUrl, videoUrl,
    pool, pick, clipStart, search, needsSeq, check, mask, newRun, scored, useHint, milestone,
  };
})();
