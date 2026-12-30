'use strict';
/* ==========================================================================
   Disboard — odcinki: kadry, tytuły i daty (ani.zip, dane TheTVDB), fillery,
   recapy i oceny odcinków (MyAnimeList przez Jikan), sekcja „Odcinki” na
   stronie anime z zaznaczaniem dowolnych zakresów oraz skan fillerów do
   statystyk i trybu pomijania.
   ========================================================================== */

const Episodes = (() => {
  const FLAGS_KEY = 'epflags:v1';
  // własna baza fillerów (tools/build-fillers.mjs w GitHub Actions czyta strony odcinków
  // MyAnimeList): podstawowe źródło, bo Jikan potrafi leżeć tygodniami
  const DB_URL = 'data/fillers.json';
  const DB_TTL = 3 * 3600e3;
  // na telefonie krótsze strony, żeby lista nie ciągnęła się bez końca
  const pageSize = () => (window.innerWidth < 600 ? 25 : 50);
  let flags = null; // z Jikan: malId → { t, n, f: [[od, do]], r: [[od, do]] }
  let db = null;    // z naszej bazy: malId → { t, n, f, r, db: true }
  let dbInfo = null; // { built, total, count, stale, error }
  let persistTimer = null;
  let scanning = null;

  /* ---------- pomocnicze ---------- */
  function toRanges(nums) {
    const s = [...new Set(nums)].sort((a, b) => a - b);
    const out = [];
    for (const n of s) { const l = out[out.length - 1]; if (l && n === l[1] + 1) l[1] = n; else out.push([n, n]); }
    return out;
  }
  const inR = (r, n) => r.some(([a, b]) => n >= a && n <= b);
  const countR = (r) => r.reduce((x, [a, b]) => x + b - a + 1, 0);
  const rText = (r) => r.map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(', ');

  let dbLoading = null;
  function fetchDb() {
    return cached('fillers:db', DB_TTL, async () => {
      let res;
      try { res = await fetch(DB_URL, { cache: 'no-cache' }); } catch { throw new ApiError('network', 'Nie udało się pobrać bazy fillerów.'); }
      if (!res.ok) throw new ApiError('http', `Baza fillerów: HTTP ${res.status}`);
      let j;
      try { j = await res.json(); } catch { throw new ApiError('parse', 'Baza fillerów ma nieczytelny format.'); }
      if (!j || !j.s) throw new ApiError('parse', 'Baza fillerów ma nieprawidłowy format.');
      return j;
    }, { src: 'fillers' });
  }
  async function loadDb() {
    if (db) return db;
    if (!dbLoading) {
      dbLoading = fetchDb().then((r) => {
        const out = {};
        for (const [id, x] of Object.entries(r.data.s)) out[id] = { t: x.d * 864e5, n: x.n || 0, f: x.f || [], r: x.r || [], db: true };
        db = out;
        dbInfo = { built: r.data.built ? Date.parse(r.data.built) : null, total: r.data.total || 0, count: Object.keys(out).length, stale: !!r.stale };
        emit('epflags', { db: true });
        return db;
      }).catch((err) => {
        // bez bazy (np. plik otwarty z dysku) działamy na Jikan; ponowna próba najwcześniej za minutę
        dbInfo = { error: err.message };
        setTimeout(() => { dbLoading = null; }, 60e3);
        return null;
      });
    }
    return dbLoading;
  }
  async function init() {
    if (!flags) {
      const hit = await IDB.get('cache', FLAGS_KEY);
      flags = flags || (hit && hit.data) || {};
    }
    await loadDb();
    return flags;
  }
  function persist() {
    clearTimeout(persistTimer);
    persistTimer = setTimeout(() => IDB.set('cache', FLAGS_KEY, { t: Date.now(), data: flags }), 300);
  }
  const dbOf = (malId) => (db && malId ? db[malId] || null : null);
  // nowsze z dwóch źródeł: nasza baza albo dawne/świeże dane z Jikan
  function flagsOf(e) {
    if (!e || !e.idMal) return null;
    const a = dbOf(e.idMal), b = flags ? flags[e.idMal] || null : null;
    if (a && b) return b.t > a.t ? b : a;
    return a || b;
  }
  function all() {
    const out = { ...(flags || {}) };
    for (const [id, x] of Object.entries(db || {})) if (!out[id] || out[id].t < x.t) out[id] = x;
    return out;
  }
  // oceny odcinków z naszej bazy: data/eps/NN.json, NN = malId % 100
  async function dbScores(malId) {
    const k = String(malId % 100).padStart(2, '0');
    try {
      const r = await cached('fillers:eps:' + k, DB_TTL, async () => {
        const res = await fetch(`data/eps/${k}.json`, { cache: 'no-cache' });
        if (res.status === 404) return {};
        if (!res.ok) throw new ApiError('http', `Oceny odcinków: HTTP ${res.status}`);
        return res.json();
      }, { src: 'fillers' });
      return (r.data && r.data[malId]) || null;
    } catch { return null; }
  }
  // zbiór odcinków do pominięcia (fillery + recapy) albo null, gdy brak danych
  function skipSet(e) {
    const f = flagsOf(e);
    if (!f) return null;
    const set = new Set();
    for (const [a, b] of [...f.f, ...f.r]) for (let i = a; i <= b; i++) set.add(i);
    return set;
  }
  function updateFlags(malId, list, total) {
    if (!flags || !malId || !list) return;
    const maxEp = Math.max(0, ...list.map((x) => x.mal_id || 0));
    flags[malId] = {
      t: Date.now(),
      n: Math.max(total || 0, maxEp),
      f: toRanges(list.filter((x) => x.filler).map((x) => x.mal_id)),
      r: toRanges(list.filter((x) => x.recap).map((x) => x.mal_id)),
    };
    persist();
    emit('epflags', { malId });
  }

  /* ---------- źródła ---------- */
  // Jikan: lista odcinków po 100 na stronę (numer, tytuły, data, ocena, filler, recap)
  async function jikanEpisodes(malId, { ttl, onPage, alive } = {}) {
    const out = [];
    let page = 1, last = 1;
    do {
      const r = await Jikan.get(`/anime/${malId}/episodes?page=${page}`, ttl);
      const d = r.data || {};
      out.push(...(d.data || []));
      last = (d.pagination && d.pagination.last_visible_page) || page;
      if (onPage) onPage(out.slice(), page, last);
      page++;
      if (alive && !alive()) break;
    } while (page <= last && page <= 30);
    return out;
  }
  // ani.zip: kadry, tytuły, daty emisji i długości odcinków po identyfikatorze AniList
  function anizip(anilistId, ttl) {
    return cached('anizip:' + anilistId, ttl, async () => {
      let res;
      try { res = await fetch(`https://api.ani.zip/mappings?anilist_id=${anilistId}`, { headers: { Accept: 'application/json' } }); }
      catch { throw new ApiError('network', 'Brak połączenia z ani.zip.'); }
      if (res.status === 404) throw new ApiError('notfound', 'ani.zip nie zna tej serii.');
      if (!res.ok) throw new ApiError('http', `ani.zip: HTTP ${res.status}`);
      let j;
      try { j = await res.json(); } catch { throw new ApiError('parse', 'ani.zip zwrócił nieczytelną odpowiedź.'); }
      const eps = {};
      for (const [k, v] of Object.entries(j.episodes || {})) {
        if (!/^\d+$/.test(k) || !v) continue;
        const t = v.title || {};
        eps[k] = { t: t.en || t['x-jat'] || null, ja: t.ja || null, d: v.airDate || v.airdate || null, img: v.image || null, len: v.runtime || v.length || null };
      }
      return eps;
    }, { src: 'anizip' });
  }
  // AniList: miniatury odcinków z serwisów streamingowych (zapas, gdy ani.zip milczy)
  function streamMap(m) {
    const map = new Map();
    for (const s of (m.streamingEpisodes || [])) {
      const n = Number((String(s.title || '').match(/(?:episode|odcinek|ep\.?)\s*(\d+)/i) || [])[1]);
      if (n && !map.has(n)) map.set(n, { img: s.thumbnail || null, title: String(s.title).replace(/^.*?(?:episode|odcinek|ep\.?)\s*\d+\s*[-–:]\s*/i, '') || null });
    }
    return map;
  }

  function build(m, st) {
    const jk = new Map((st.jk || []).map((x) => [x.mal_id, x]));
    const az = st.az || {};
    const sm = streamMap(m);
    const aired = Lib.airedEpisodes(m);
    // nasza baza: fillery i recapy w zakresach, oceny z data/eps; Jikan (gdy odpowie) ma pierwszeństwo
    const bf = !st.jk && st.db ? st.db : null;
    const bs = (bf && st.dbScores) || [];
    const n = Math.max(m.episodes || 0, aired || 0, ...[...jk.keys()], ...Object.keys(az).map(Number), (bf && bf.n) || 0, 0);
    const list = [];
    for (let i = 1; i <= n; i++) {
      const j = jk.get(i), a = az[i], s = sm.get(i);
      list.push({
        n: i,
        title: (a && a.t) || (j && (j.title || j.title_romanji)) || (s && s.title) || null,
        ja: (j && j.title_japanese) || (a && a.ja) || null,
        date: (a && a.d) || (j && j.aired ? String(j.aired).slice(0, 10) : null),
        img: (a && a.img) || (s && s.img) || null,
        score: j && j.score != null ? Number(j.score) : bs[i - 1] != null ? Number(bs[i - 1]) : null,
        filler: j ? !!j.filler : !!(bf && inR(bf.f, i)),
        recap: j ? !!j.recap : !!(bf && inR(bf.r, i)),
      });
    }
    return { list, n, hasFlags: !!st.jk || !!bf, src: st.jk ? 'jikan' : bf ? 'db' : null, dbDay: bf ? bf.t : null, errors: st.err };
  }

  // wszystko o odcinkach jednej serii; onUpdate dostaje kolejne, coraz pełniejsze wersje
  async function detail(m, { alive, onUpdate } = {}) {
    await init();
    const ttl = m.status === 'RELEASING' ? 86400e3 : 30 * 86400e3;
    const st = { az: null, jk: null, db: dbOf(m.idMal), dbScores: null, err: [] };
    const push = () => { if (onUpdate && (!alive || alive())) onUpdate(build(m, st)); };
    const p1 = anizip(m.id, ttl).then((r) => { st.az = r.data; push(); }).catch((err) => { if (err.kind !== 'notfound') st.err.push(['ani.zip', err]); });
    let p2;
    if (st.db) {
      // seria jest w naszej bazie: Jikan niepotrzebny (oceny odcinków też mamy)
      push();
      p2 = dbScores(m.idMal).then((sc) => { st.dbScores = sc; push(); });
    } else if (m.idMal) {
      p2 = jikanEpisodes(m.idMal, { ttl, alive, onPage: (list) => { st.jk = list; push(); } })
        .then((list) => { st.jk = list; updateFlags(m.idMal, list, m.episodes); })
        .catch((err) => { if (err.kind !== 'notfound') st.err.push(['MyAnimeList', err]); });
    } else p2 = Promise.resolve();
    await Promise.all([p1, p2]);
    return build(m, st);
  }

  /* ---------- skan fillerów w tle (statystyki, tryb pomijania) ---------- */
  // Serie z naszej bazy odświeża GitHub Actions, więc ich nie skanujemy. Jikan pytamy
  // tylko o te, których w bazie jeszcze nie ma (baza dopiero się zapełnia albo seria
  // jest spoza listy AniList), i tylko gdy dawne dane z Jikan są nieświeże.
  const longEnough = (e) => (e.media.episodes || Lib.lastEp(e) || 0) >= 20;
  const staleFlags = (e) => {
    if (dbOf(e.idMal)) return false;
    const f = flags && flags[e.idMal];
    if (!f) return true;
    return Date.now() - f.t > (e.media.status === 'RELEASING' ? 7 : 30) * 86400e3;
  };
  function needScan(entries) { return entries.filter((e) => e.idMal && longEnough(e) && staleFlags(e)); }
  async function scan(entries, { onProgress, alive } = {}) {
    await init();
    if (scanning) { await scanning.catch(() => {}); return scan(entries, { onProgress, alive }); }
    scanning = (async () => {
      const todo = needScan(entries);
      // pojedynczy nieudany tytuł nie przerywa skanu; dopiero kilka porażek z rzędu
      // (Jikan leży) albo brak internetu. Pobrane serie zapisują się od razu, więc
      // „Spróbuj ponownie” zaczyna od miejsca, w którym skan stanął.
      let done = 0, got = 0, failed = false, streak = 0, reason = null;
      for (const e of todo) {
        if (alive && !alive()) break;
        try {
          const list = await jikanEpisodes(e.idMal, { ttl: e.media.status === 'RELEASING' ? 7 * 86400e3 : 30 * 86400e3 });
          updateFlags(e.idMal, list, e.media.episodes);
          got++;
          streak = 0;
        } catch (err) {
          if (err.kind === 'notfound') { flags[e.idMal] = { t: Date.now(), n: e.media.episodes || 0, f: [], r: [] }; persist(); streak = 0; }
          else {
            failed = true;
            reason = err.kind || 'error';
            streak++;
            // Jikan w ogóle nie odpowiada: nie męczymy reszty listy
            if (err.kind === 'network' || err.kind === 'unreachable' || streak >= 3) { done++; if (onProgress) onProgress(done, todo.length); break; }
          }
        }
        done++;
        if (onProgress) onProgress(done, todo.length);
      }
      persist();
      return { done, got, total: todo.length, failed, reason, db: !!db };
    })();
    try { return await scanning; } finally { scanning = null; }
  }

  /* ==========================================================================
     SEKCJA „ODCINKI” NA STRONIE ANIME
     ========================================================================== */
  const EFILTERS = [['all', 'Wszystkie'], ['todo', 'Nieobejrzane'], ['filler', 'Fillery'], ['canon', 'Fabularne'], ['again', 'Powtarzane']];
  let datedPref = false; // „z dzisiejszą datą” — domyślnie wyłączone (zaznaczanie to zwykle dawne oglądanie)

  // powtórka odcinków z dymkiem i cofnięciem (lista odcinków i panel „Twój wpis”)
  function repeat(id, ranges, opts) {
    const r = Lib.repeatEpisodes(id, ranges, opts);
    if (!r) return 0;
    const total = Lib.epTotal(Lib.get(id));
    if (!r.eps.length && total && r.skipped[0][0] > total) { toast(`Ta seria ma ${nUnit(total, 'episode')}.`, { kind: 'warn' }); return 0; }
    if (!r.eps.length) { toast(`Odc. ${rText(r.skipped)}: najpierw zaznacz jako obejrzane, potem możesz dopisać powtórkę.`, { kind: 'warn' }); return 0; }
    const n = r.eps.length;
    toast(`Powtórka: odc. ${rText(r.done)} (${n > 1 ? nUnit(n, 'episode') : `widziany ${Lib.views(Lib.get(id), r.eps[0])}×`})${r.nodate ? ' · bez daty' : ''}${r.skipped.length ? ` · pominięte, bo nieobejrzane: ${rText(r.skipped)}` : ''}`,
      { kind: 'ok', action: { label: 'Cofnij', fn: () => Lib.undoRepeat(r) } });
    return n;
  }

  function section(ctx, host, m) {
    if (!host) return;
    const st = { data: null, open: false, page: null, filter: 'all', lastClick: null, loading: true, edit: null };
    const entry = () => Lib.get(m.id);
    const watched = (n) => { const e = entry(); return !!e && Lib.hasEp(Lib.cur(e), n); };
    const views = (n) => { const e = entry(); return e ? Lib.views(e, n) : 0; };
    const kind = (x) => (x.filler ? 'f' : x.recap ? 'r' : 'c');

    function summary(d) {
      const e = entry();
      const nf = d.list.filter((x) => x.filler).length, nr = d.list.filter((x) => x.recap).length;
      const bits = [nUnit(d.n, 'episode')];
      if (d.hasFlags) bits.push(nf ? `${nf} ${plural(nf, 'filler', 'fillery', 'fillerów')} (${Math.round((nf / d.n) * 100)}%)` : 'bez fillerów');
      if (nr) bits.push(`${nr} ${plural(nr, 'recap', 'recapy', 'recapów')}`);
      if (e) bits.push(`obejrzane ${Lib.cur(e).progress}`);
      const rp = e ? Lib.repeatCount(e) : 0;
      if (rp) bits.push(`${rp} ${plural(rp, 'powtórka', 'powtórki', 'powtórek')}`);
      return bits.join(' · ');
    }
    function mapHtml(d) {
      if (!d.n) return '';
      return `<div class="eps-map${d.n > 160 ? ' dense' : ''}" style="--n:${d.n}" role="img" aria-label="Mapa odcinków: ${esc(summary(d))}">${d.list.map((x) => `<i class="${kind(x)}${watched(x.n) ? ' w' : ''}" data-epjump="${x.n}" title="Odc. ${x.n}${x.filler ? ' · filler' : x.recap ? ' · recap' : ''}${watched(x.n) ? ' · obejrzany' : ''}"></i>`).join('')}</div>`;
    }
    const filtered = (d) => d.list.filter((x) => st.filter === 'all' || (st.filter === 'todo' ? !watched(x.n) : st.filter === 'again' ? views(x.n) > 1 : st.filter === 'filler' ? (x.filler || x.recap) : !(x.filler || x.recap)));
    function defaultPage(d) {
      const e = entry();
      const next = e ? Lib.lastEp(e) + 1 : 1;
      const list = filtered(d);
      const i = Math.max(0, list.findIndex((x) => x.n >= next));
      return Math.floor((i < 0 ? 0 : i) / pageSize());
    }
    // ↻ dolicza obejrzenie z dzisiejszą datą, a kliknięty licznik rozwija − / + do poprawek bez daty
    function repeatHtml(n) {
      const v = views(n);
      if (!v || (st.data.n === 1 && v === 1)) return ''; // film: do tego jest rewatch
      const again = Lib.get(m.id).again;
      const open = st.edit === n;
      return `<span class="ep-rep${v > 1 ? ' on' : ''}${open ? ' open' : ''}">${open
        ? `<button type="button" data-epsub="${n}" ${again && again[n] ? '' : 'disabled'} aria-label="Odc. ${n}: jedno obejrzenie mniej" title="Jedno obejrzenie mniej">${ICON.minus}</button>`
        : `<button type="button" data-eprep="${n}" aria-label="Odc. ${n}: obejrzany jeszcze raz" title="Obejrzany jeszcze raz${S.settings.backfill ? ' (bez daty)' : ' (dziś)'}">${ICON.repeat}</button>`}
        <button type="button" class="ep-cnt num" data-epcnt="${n}" aria-expanded="${open}" aria-label="Odc. ${n}: widziany ${nUnit(v, 'time')}, popraw liczbę" title="Widziany ${nUnit(v, 'time')} · kliknij, żeby poprawić">${v}×</button>
        ${open ? `<button type="button" data-epadd="${n}" aria-label="Odc. ${n}: jedno obejrzenie więcej, bez daty" title="Jedno obejrzenie więcej (bez daty)">${ICON.plus}</button>` : ''}</span>`;
    }
    function row(x) {
      const w = watched(x.n);
      const onList = !!entry();
      return `<li class="ep ${kind(x)}${w ? ' w' : ''}" data-ep="${x.n}">
        <button class="ep-chk" type="button" data-epchk="${x.n}" aria-pressed="${w}" ${onList ? '' : 'disabled'} title="${onList ? (w ? 'Odznacz odcinek' : 'Oznacz jako obejrzany · Shift+klik zaznacza zakres') : 'Dodaj anime do listy, żeby zaznaczać odcinki'}">${ICON.check}</button>
        <div class="ep-img">${x.img ? `<img src="${esc(x.img)}" alt="" loading="lazy" decoding="async" onerror="this.remove()">` : ''}<span class="num">${x.n}</span></div>
        <div class="ep-t"><b><span class="num">${x.n}.</span> ${esc(x.title || `Odcinek ${x.n}`)}</b>${x.ja ? `<small lang="ja">${esc(x.ja)}</small>` : ''}</div>
        <div class="ep-meta">${x.date ? `<time class="num">${esc(fmtDateShort(new Date(`${x.date}T12:00:00`).getTime()))}</time>` : ''}${x.score != null ? `<span class="ep-score num">★${NF1.format(x.score)}</span>` : ''}${x.filler ? '<span class="ep-tag f">Filler</span>' : ''}${x.recap ? '<span class="ep-tag r">Recap</span>' : ''}${MyLinks.forEpisode(m, x.n).map((l) => `<a class="ep-link" href="${escUrl(l.url)}" target="_blank" rel="noopener noreferrer" title="${esc(l.name)} · odc. ${x.n}">${esc(l.name)}${ICON.ext}</a>`).join('')}${repeatHtml(x.n)}</div>
      </li>`;
    }
    function panelHtml(d) {
      const list = filtered(d);
      const pages = Math.max(1, Math.ceil(list.length / pageSize()));
      if (st.page == null || st.page >= pages) st.page = defaultPage(d);
      const slice = list.slice(st.page * pageSize(), st.page * pageSize() + pageSize());
      const e = entry();
      const label = (p) => { const a = list[p * pageSize()], b = list[Math.min(list.length, p * pageSize() + pageSize()) - 1]; return a && b ? `${a.n}–${b.n}` : '—'; };
      const pager = (id) => (pages > 1 ? `<div class="eps-pages">
          <button class="icon-btn sm" type="button" data-eppage="${st.page - 1}" ${st.page ? '' : 'disabled'} aria-label="Poprzednia strona">${ICON.chevron}</button>
          <select${id ? ` id="${id}"` : ''} class="eps-pgsel" aria-label="Strona odcinków">${Array.from({ length: pages }, (_, p) => `<option value="${p}"${p === st.page ? ' selected' : ''}>Odcinki ${label(p)}</option>`).join('')}</select>
          <button class="icon-btn sm" type="button" data-eppage="${st.page + 1}" ${st.page < pages - 1 ? '' : 'disabled'} aria-label="Następna strona">${ICON.chevron}</button>
        </div>` : '');
      return `<div class="eps-tools">
          <div class="seg" role="group" aria-label="Filtr odcinków">${EFILTERS.map(([k, l]) => `<button type="button" data-epf="${k}" class="${st.filter === k ? 'on' : ''}">${l}</button>`).join('')}</div>
          <label class="eps-go"><span>Idź do</span><input type="number" id="eps-go" min="1" max="${d.n}" inputmode="numeric" placeholder="nr"></label>
          ${pager('eps-page')}
        </div>
        ${e ? `<div class="eps-range">
          <span class="lbl">Zaznacz zakres</span>
          <label><span class="sr">Od odcinka</span><input type="number" id="eps-from" min="1" max="${d.n}" inputmode="numeric" placeholder="od"></label>
          <span aria-hidden="true">–</span>
          <label><span class="sr">Do odcinka</span><input type="number" id="eps-to" min="1" max="${d.n}" inputmode="numeric" placeholder="do"></label>
          <button class="btn sm" type="button" data-eprange="1">${ICON.check}Obejrzane</button>
          <button class="btn ghost sm" type="button" data-eprange="0">Nieobejrzane</button>
          <button class="btn ghost sm" type="button" data-eprange="again" title="Dolicza po jednym obejrzeniu, bez zaczynania rewatcha">${ICON.repeat}${S.settings.backfill ? 'Powtórka' : 'Powtórka dziś'}</button>
          <label class="switch sm"><input type="checkbox" id="eps-dated"${datedPref ? ' checked' : ''}><span>obejrzane z dzisiejszą datą</span></label>
          ${Lib.isRewatch(e) ? `<small class="muted">Zaznaczasz w: rewatch #${Lib.cur(e).n}</small>` : ''}
        </div>` : '<p class="eps-hint">Dodaj anime do listy, żeby zaznaczać obejrzane odcinki.</p>'}
        ${slice.length ? `<ol class="eps-list">${slice.map(row).join('')}</ol>` : st.filter === 'again' ? UI.empty('Nic jeszcze nie powtarzasz', 'Kliknij ↻ przy odcinku, który obejrzałeś jeszcze raz.') : UI.empty('Brak odcinków w tym filtrze')}
        ${pages > 1 ? `<div class="eps-foot">${pager('')}</div>` : ''}
        <p class="src-note">Kadry, tytuły i daty: ani.zip (TheTVDB) i AniList. Fillery, recapy i oceny odcinków (skala 1–5): MyAnimeList${d.src === 'db' ? `, z bazy Disboard odświeżanej automatycznie${d.dbDay ? ` (ta seria sprawdzona ${esc(fmtDateShort(d.dbDay))})` : ''}` : ' przez Jikan'}. Oznaczenia fillerów dodają użytkownicy MAL, więc przy mniej znanych seriach bywają niepełne.${d.errors && d.errors.length ? ` Nie odpowiedziało: ${esc(d.errors.map((x) => x[0]).join(', '))}.` : ''}</p>`;
    }

    function render() {
      if (!ctx.alive() || !host.isConnected) return;
      const d = st.data;
      if (!d || !d.n) {
        host.innerHTML = st.loading ? `<section class="eps"><div class="eps-bar"><span class="eps-title">Odcinki</span><span class="eps-sum muted">wczytuję…</span></div></section>` : '';
        return;
      }
      const e = entry();
      const skip = S.settings.skipFiller && e && d.hasFlags;
      host.innerHTML = `<section class="eps${st.open ? ' open' : ''}" aria-label="Odcinki">
        <div class="eps-bar">
          <button class="eps-toggle" type="button" id="eps-toggle" aria-expanded="${st.open}" aria-controls="eps-panel"><span class="eps-title">Odcinki</span>${ICON.chevron}</button>
          <span class="eps-sum">${esc(summary(d))}${st.loading ? ' <span class="muted">· wczytuję…</span>' : ''}</span>
          ${skip ? '<span class="sf-chip" title="Plusik przeskakuje fillery i recapy (Alt+P)">pomijam fillery</span>' : ''}
        </div>
        ${mapHtml(d)}
        ${d.hasFlags ? `<div class="eps-legend" aria-hidden="true"><span><i class="c w"></i>fabularny</span><span><i class="f w"></i>filler</span><span><i class="r w"></i>recap</span><span><i class="c"></i>nieobejrzany</span>${d.list.some((x) => x.filler) ? `<span class="eps-fl">Fillery: ${esc(rText(toRanges(d.list.filter((x) => x.filler).map((x) => x.n))))}</span>` : ''}</div>` : ''}
        <div class="eps-panel" id="eps-panel"${st.open ? '' : ' hidden'}>${st.open ? panelHtml(d) : ''}</div>
      </section>`;
    }
    const rerenderPanel = () => {
      const p = host.querySelector('#eps-panel');
      if (!p || !st.open) { render(); return; }
      const y = window.scrollY;
      // fokus wraca na ten sam przycisk odcinka (obsługa klawiaturą)
      const a = document.activeElement;
      const key = a && p.contains(a) && ['epchk', 'eprep', 'epcnt', 'epsub', 'epadd'].find((k) => a.dataset[k]);
      const n = key && a.dataset[key];
      render();
      if (key) {
        const el = host.querySelector(`[data-${key}="${n}"]:not(:disabled)`) || host.querySelector(`[data-epcnt="${n}"]`);
        if (el) el.focus({ preventScroll: true });
      }
      window.scrollTo(0, y);
    };

    host.addEventListener('click', (ev) => {
      const d = st.data;
      if (!d) return;
      if (ev.target.closest('#eps-toggle')) { st.open = !st.open; if (st.open) st.page = null; render(); return; }
      const j = ev.target.closest('[data-epjump]');
      if (j) {
        const n = Number(j.dataset.epjump);
        st.open = true; st.filter = 'all';
        st.page = Math.floor((n - 1) / pageSize());
        render();
        const r = host.querySelector(`.ep[data-ep="${n}"]`);
        if (r) { r.scrollIntoView({ block: 'center', behavior: 'smooth' }); r.classList.add('flash'); }
        return;
      }
      const f = ev.target.closest('[data-epf]');
      if (f) { st.filter = f.dataset.epf; st.page = null; rerenderPanel(); return; }
      const pg = ev.target.closest('[data-eppage]');
      if (pg && !pg.disabled) { st.page = Number(pg.dataset.eppage); rerenderPanel(); host.querySelector('.eps-list') && host.querySelector('.eps').scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
      const c = ev.target.closest('[data-epchk]');
      if (c && !c.disabled) {
        const n = Number(c.dataset.epchk);
        const want = !watched(n);
        if (ev.shiftKey && st.lastClick != null && st.lastClick !== n) {
          const a = Math.min(st.lastClick, n), b = Math.max(st.lastClick, n);
          const k = Lib.setEpisodes(m.id, a, b, want, { nodate: !datedPref });
          toast(`${want ? 'Obejrzane' : 'Odznaczone'}: odc. ${a}–${b}${k ? ` (${nUnit(k, 'episode')})` : ''}`, { kind: 'ok', ms: 2500 });
        } else {
          Lib.setEpisodes(m.id, n, n, want, { nodate: !datedPref });
        }
        st.lastClick = n;
        return;
      }
      const rp = ev.target.closest('.ep-rep button');
      if (rp && !rp.disabled) {
        const { eprep, epcnt, epsub, epadd } = rp.dataset;
        if (eprep) repeat(m.id, [[Number(eprep), Number(eprep)]]);
        else if (epcnt) { st.edit = st.edit === Number(epcnt) ? null : Number(epcnt); rerenderPanel(); }
        else Lib.adjustRepeat(m.id, Number(epsub || epadd), epsub ? -1 : 1);
        return;
      }
      const rg = ev.target.closest('[data-eprange]');
      if (rg) {
        const a = Number(host.querySelector('#eps-from').value), b = Number(host.querySelector('#eps-to').value) || a;
        if (!a) { toast('Wpisz numer pierwszego odcinka.', { kind: 'warn' }); return; }
        if (rg.dataset.eprange === 'again') { repeat(m.id, [[Math.min(a, b), Math.max(a, b)]]); return; }
        const want = rg.dataset.eprange === '1';
        const k = Lib.setEpisodes(m.id, Math.min(a, b), Math.max(a, b), want, { nodate: !datedPref });
        toast(k ? `${want ? 'Oznaczono jako obejrzane' : 'Odznaczono'}: odc. ${Math.min(a, b)}–${Math.max(a, b)} (${nUnit(k, 'episode')})${want && !datedPref ? ' · bez daty' : ''}` : 'Nic się nie zmieniło.', { kind: k ? 'ok' : 'warn' });
      }
    });
    host.addEventListener('change', (ev) => {
      if (ev.target.classList.contains('eps-pgsel')) { st.page = Number(ev.target.value); rerenderPanel(); }
      if (ev.target.id === 'eps-dated') datedPref = ev.target.checked;
    });
    host.addEventListener('keydown', (ev) => {
      if (ev.target.id === 'eps-go' && ev.key === 'Enter') {
        const n = Number(ev.target.value);
        if (!n || !st.data) return;
        st.filter = 'all';
        st.page = Math.floor((Math.min(n, st.data.n) - 1) / pageSize());
        rerenderPanel();
        const r = host.querySelector(`.ep[data-ep="${n}"]`);
        if (r) { r.scrollIntoView({ block: 'center', behavior: 'smooth' }); r.classList.add('flash'); }
      }
      if ((ev.target.id === 'eps-from' || ev.target.id === 'eps-to') && ev.key === 'Enter') host.querySelector('[data-eprange="1"]').click();
    });

    render();
    detail(m, { alive: ctx.alive, onUpdate: (d) => { st.data = d; render(); } })
      .then((d) => { st.loading = false; st.data = d; render(); })
      .catch(() => { st.loading = false; render(); });
    ctx.onLibrary((d) => {
      if (d && d.id && d.id !== m.id && !d.kind) return;
      // nie gubimy wpisywanych zakresów
      const a = document.activeElement;
      const keep = a && host.contains(a) && a.matches('input') ? { id: a.id, v: a.value } : null;
      const from = host.querySelector('#eps-from'), to = host.querySelector('#eps-to');
      const fv = from && from.value, tv = to && to.value;
      rerenderPanel();
      if (fv) { const x = host.querySelector('#eps-from'); if (x) x.value = fv; }
      if (tv) { const x = host.querySelector('#eps-to'); if (x) x.value = tv; }
      if (keep) { const x = host.querySelector(`#${keep.id}`); if (x) { x.value = keep.v; x.focus(); } }
    });
    ctx.on('settings', render);
  }

  return { init, detail, section, repeat, skipSet, flagsOf, scan, needScan, toRanges, inR, countR, rText, all, dbInfo: () => dbInfo };
})();
