'use strict';
/* ==========================================================================
   Disboard — „Twój ruch”: którą z oglądanych serii warto teraz włączyć.
   Liczone lokalnie z listy i historii, bez sieci. Punkty każdej serii to suma:
     nowe odcinki emitowanej serii, blisko końca, Twój gust (gatunki tytułów
     ulubionych, wysoko ocenionych i oglądanych ponownie), ocena, przerwa
     w oglądaniu; minus za serię oglądaną przed chwilą, rewatch i bardzo
     długie zaległości. Mały losowy dodatek zmienia się raz dziennie.
   ========================================================================== */
const NextMove = (() => {
  const DAY = 864e5;
  const SKIP_KEY = 'disboard.ruch'; // „Inny ruch”: pominięte dzisiaj, tylko w tej przeglądarce
  const clamp01 = (x) => Math.max(0, Math.min(1, x));

  // ile razy częściej gatunek trafia się wśród lubianych tytułów niż na całej liście
  function taste(entries) {
    const all = {}, liked = {};
    let nAll = 0, nLiked = 0;
    for (const e of entries) {
      const w = (e.favorite ? 3 : 0) + (e.score >= 9 ? 2 : e.score >= 8 ? 1 : 0) + Math.min(2, e.sessions.length - 1);
      nAll++; nLiked += w;
      for (const g of (e.media && e.media.genres) || []) { all[g] = (all[g] || 0) + 1; if (w) liked[g] = (liked[g] || 0) + w; }
    }
    if (nLiked < 5) return {}; // za mało danych, żeby mówić o guście
    const base = 6; // wygładzenie: rzadki gatunek nie wygrywa jednym tytułem
    return Object.fromEntries(Object.keys(all).map((g) => {
      const p = all[g] / nAll;
      return [g, ((liked[g] || 0) + base * p) / (nLiked + base) / p];
    }));
  }

  // stały w ciągu dnia dodatek 0–1 dla danej serii
  function dice(id, day) {
    let h = (id * 2654435761 + day * 40503) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
    return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
  }

  const left1 = (n) => (n === 1 ? 'został ostatni odcinek' : `${plural(n, 'został', 'zostały', 'zostało')} ${nUnit(n, 'episode')} do końca`);

  // → [{ e, score, why }], najlepsza pierwsza; why: najwyżej dwa powody
  function rank({ entries, history, now = Date.now() }) {
    const list = Object.values(entries);
    const like = taste(list);
    const seen = {};
    for (const h of history) if (h.k === 'ep' && !h.past && h.t > (seen[h.m] || 0)) seen[h.m] = h.t;
    const day = Math.floor((now - new Date(now).getTimezoneOffset() * 6e4) / DAY);
    const out = [];
    for (const e of list) {
      const m = e.media;
      if (e.status !== 'watching' || !m || m.isAdult) continue;
      const last = Lib.lastEp(e), total = Lib.epTotal(e), aired = Lib.airedEpisodes(m);
      const end = aired ?? total;
      if (end != null && last >= end) continue; // nie ma jeszcze czego włączyć
      const parts = [];
      const add = (pts, why = '') => parts.push({ pts, why });

      const behind = aired != null ? aired - last : 0;
      if (m.status === 'RELEASING' && behind >= 1 && behind <= 3) add(32, behind === 1 ? 'nowy odcinek czeka' : `${behind} nowe odcinki czekają`);
      const left = total ? total - last : null;
      if (left != null && m.status === 'FINISHED') {
        if (left <= 3) add(30 - left * 2, left1(left));
        else add(16 * (last / total), last / total >= 0.5 ? 'jesteś za połową' : '');
      }
      const g = (m.genres || []).filter((x) => like[x]);
      if (g.length) {
        const avg = g.reduce((a, x) => a + like[x], 0) / g.length;
        const top = g.filter((x) => like[x] >= 1.1).sort((a, b) => like[b] - like[a]).slice(0, 2);
        add(30 * clamp01((avg - 0.7) / 0.7), avg >= 1.1 && top.length ? `Twoje klimaty: ${top.join(' i ')}` : '');
      }
      if (e.score != null) add(24 * clamp01((e.score - 5) / 5), e.score >= 8 ? `Twoja ocena ${NF1.format(e.score)}` : '');
      else if (m.averageScore) add(24 * clamp01((m.averageScore - 58) / 30), m.averageScore >= 80 ? `${m.averageScore}% na AniList` : '');

      const gap = seen[e.id] ? (now - seen[e.id]) / DAY : null;
      if (gap != null) {
        if (gap < 2) add(-30);
        else if (gap < 6) add(-12);
        else if (gap >= 10 && gap <= 60) add(12, `przerwa od ${nUnit(Math.round(gap), 'day')}`);
      }
      if (Lib.isRewatch(e)) add(-14);
      if (behind > 60) add(-14);
      add(14 * dice(e.id, day));

      out.push({
        e,
        score: parts.reduce((a, p) => a + p.pts, 0),
        why: parts.filter((p) => p.why && p.pts > 4).sort((a, b) => b.pts - a.pts).slice(0, 2).map((p) => p.why),
      });
    }
    return out.sort((a, b) => b.score - a.score || a.e.id - b.e.id);
  }

  /* ---------- wybór na stronie głównej ---------- */
  let kept = null; // seria na ekranie nie podmienia się po „+1”; nowy wybór przy następnym wejściu
  const today = () => new Date().toDateString();
  function skipped() {
    try { const x = JSON.parse(localStorage.getItem(SKIP_KEY)); return x && x.d === today() ? x.ids : []; } catch { return []; }
  }
  function store(ids) { try { localStorage.setItem(SKIP_KEY, JSON.stringify({ d: today(), ids })); } catch { /* bez pamięci: działa do odświeżenia */ } }

  function pick() {
    const all = rank({ entries: S.entries, history: S.history });
    let best = kept != null && all.find((x) => x.e.id === kept);
    if (!best) {
      const off = new Set(skipped());
      best = all.find((x) => !off.has(x.e.id)) || all[0] || null;
    }
    kept = best ? best.e.id : null;
    return best && { ...best, more: all.length > 1 };
  }
  function skip() {
    if (kept == null) return;
    const all = rank({ entries: S.entries, history: S.history });
    const ids = [...new Set([...skipped(), kept])];
    // pominięte już wszystkie: zaczynamy od nowa, ale nie od tej, która jest na ekranie
    store(all.every((x) => ids.includes(x.e.id)) ? [kept] : ids);
    kept = null;
  }
  const reset = () => { kept = null; };

  return { rank, taste, pick, skip, reset };
})();
