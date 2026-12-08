#!/usr/bin/env node
/* ==========================================================================
   Disboard — indeks do quizu openingów (data/themes.json)
   Uruchamiane przez GitHub Actions raz w tygodniu (lub ręcznie: node tools/build-themes.mjs).
   1. AnimeThemes.moe (GraphQL): wszystkie anime z ich openingami: numer OP, piosenka,
      wykonawca, plik audio (a.animethemes.moe) i wideo (v.animethemes.moe).
      REST api.animethemes.moe bywa wyłączone, a GraphQL działa niezależnie.
   2. AniList: popularność (z niej poziomy trudności), okładka, tytuły, synonimy,
      gatunki, rok i format. Pozycje 18+ odpadają.
   Aplikacja nie pyta w trakcie gry żadnego API: pobiera z sieci tylko same pliki audio.
   Plik zapisujemy tylko, gdy coś się zmieniło.
   ========================================================================== */
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(ROOT, 'data/themes.json');
const UA = 'Disboard-themes/1.0 (+https://github.com/sznaga1/disboard)';
const TYPES = ['OP']; // endingi dojdą jako osobny tryb
const SEASON_N = { WINTER: 0, SPRING: 1, SUMMER: 2, FALL: 3 };
const COVER_PREFIX = 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function post(url, query, variables, { tries = 6, label = url } = {}) {
  for (let attempt = 0; ; attempt++) {
    let res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': UA },
        body: JSON.stringify({ query, variables }),
        signal: AbortSignal.timeout(60000),
      });
    } catch (e) {
      if (attempt < tries) { await sleep(5000 * (attempt + 1)); continue; }
      throw e;
    }
    if (res.status === 429 || res.status >= 500) {
      if (attempt < tries) { await sleep(((Number(res.headers.get('retry-after')) || 20 * (attempt + 1)) + 1) * 1000); continue; }
      throw new Error(`${label}: HTTP ${res.status}`);
    }
    const j = await res.json();
    if (j.errors) throw new Error(`${label}: ${j.errors.map((x) => x.message).join('; ')}`);
    return j.data;
  }
}

/* ---------- AnimeThemes ---------- */
const AT_Q = `query($page:Int){ animePagination(first:100,page:$page){ paginatorInfo{ hasMorePages lastPage }
 data{ id slug synonyms{text} resources(site:ANILIST){ nodes{ externalId } }
  animethemes(type_in:[${TYPES.join(',')}]){ id type sequence group{name}
   song{ id title{romaji native} performances{ alias as relevance artist{ name{ main } } } }
   animethemeentries{ version nsfw spoiler videos{ nodes{ basename priority nc overlap audio{ basename } } } } } } } }`;

async function fetchAnimeThemes() {
  const out = [];
  for (let page = 1; ; page++) {
    const d = await post('https://graphql.animethemes.moe/', AT_Q, { page }, { label: 'AnimeThemes' });
    const p = d.animePagination;
    out.push(...p.data);
    if (page % 10 === 0 || !p.paginatorInfo.hasMorePages) console.log(`AnimeThemes: strona ${page}/${p.paginatorInfo.lastPage}`);
    if (!p.paginatorInfo.hasMorePages) break;
    await sleep(800); // limit 90 zapytań na minutę
  }
  return out;
}

// wykonawca: główni wykonawcy po kolei („as” = jako postać, pomijamy)
export function artistOf(song) {
  const perf = (song && song.performances) || [];
  const names = [];
  for (const p of [...perf].sort((a, b) => (b.relevance || 0) - (a.relevance || 0))) {
    const n = (p.alias || (p.artist && p.artist.name && p.artist.name.main) || '').trim();
    if (n && !names.includes(n)) names.push(n);
  }
  return names.slice(0, 3).join(', ') + (names.length > 3 ? ' i inni' : '');
}

// najlepszy plik: wersja 1 (poza nsfw), najwyższy priorytet, bez nakładających się napisów
export function pickMedia(theme) {
  const entries = [...(theme.animethemeentries || [])].sort((a, b) => (a.version || 1) - (b.version || 1));
  const ok = entries.filter((e) => !e.nsfw);
  for (const e of ok.length ? ok : []) {
    const vids = [...((e.videos && e.videos.nodes) || [])]
      .filter((v) => v.audio && v.audio.basename)
      .sort((a, b) => (b.priority || 0) - (a.priority || 0) || (a.overlap === 'NONE' ? -1 : 0) - (b.overlap === 'NONE' ? -1 : 0));
    if (vids.length) return { audio: vids[0].audio.basename, video: vids[0].basename, spoiler: !!e.spoiler };
  }
  return null;
}

// openingi jednego anime: bez wersji w innym języku (grupa „English Version” itp.), gdy jest oryginał
export function themesOf(anime) {
  const all = (anime.animethemes || []).filter((t) => TYPES.includes(t.type));
  const orig = all.filter((t) => !t.group);
  const list = orig.length ? orig : all;
  const out = [];
  for (const t of list) {
    const media = pickMedia(t);
    if (!media) continue;
    const song = t.song || {};
    out.push({
      seq: t.sequence || 0,
      song: (song.title && (song.title.romaji || song.title.native)) || '',
      by: artistOf(song),
      sid: song.id || 0,
      a: media.audio.replace(/\.ogg$/i, ''),
      ...(media.video.replace(/\.webm$/i, '') !== media.audio.replace(/\.ogg$/i, '') ? { v: media.video.replace(/\.webm$/i, '') } : {}),
    });
  }
  // dwa wpisy o tym samym numerze (np. OP1 i OP1 w innej grupie): zostaje pierwszy
  const seen = new Set();
  return out.filter((t) => (seen.has(t.seq) ? false : (seen.add(t.seq), true))).sort((a, b) => a.seq - b.seq);
}

/* ---------- AniList ---------- */
const AL_Q = `query($ids:[Int]){ Page(page:1,perPage:50){ media(id_in:$ids,type:ANIME){
  id idMal isAdult popularity format season seasonYear startDate{year} genres synonyms
  title{romaji english native} coverImage{medium} } } }`;

async function fetchAniList(ids) {
  const map = new Map();
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    const d = await post('https://graphql.anilist.co', AL_Q, { ids: chunk }, { label: 'AniList' });
    d.Page.media.forEach((m) => map.set(m.id, m));
    if ((i / 50) % 20 === 0) console.log(`AniList: ${Math.min(i + 50, ids.length)}/${ids.length}`);
    await sleep(2200); // AniList: ok. 30 zapytań na minutę w trybie ograniczonym
  }
  return map;
}

// synonimy bez duplikatów i bez wariantów różniących się tylko wielkością liter
export function uniqTitles(main, extra) {
  const seen = new Set(main.filter(Boolean).map((s) => s.toLowerCase()));
  const out = [];
  for (const s of extra) {
    const t = String(s || '').trim();
    if (!t || t.length > 120 || seen.has(t.toLowerCase())) continue;
    seen.add(t.toLowerCase());
    out.push(t);
  }
  return out.slice(0, 12);
}

export function buildIndex(atAnime, alMap) {
  const anime = [];
  for (const a of atAnime) {
    const aid = a.resources && a.resources.nodes && a.resources.nodes[0] && a.resources.nodes[0].externalId;
    const m = aid && alMap.get(aid);
    if (!m || m.isAdult) continue;
    const ops = themesOf(a);
    if (!ops.length) continue;
    const t = m.title || {};
    const cover = (m.coverImage && m.coverImage.medium) || '';
    anime.push({
      id: m.id,
      r: t.romaji || '',
      ...(t.english && t.english !== t.romaji ? { e: t.english } : {}),
      ...(t.native ? { n: t.native } : {}),
      ...(() => { const s = uniqTitles([t.romaji, t.english, t.native], [...(m.synonyms || []), ...(a.synonyms || []).map((x) => x.text)]); return s.length ? { s } : {}; })(),
      y: m.seasonYear || (m.startDate && m.startDate.year) || null,
      ...(m.season ? { q: SEASON_N[m.season] } : {}),
      f: m.format || null,
      p: m.popularity || 0,
      g: (m.genres || []).slice(0, 4),
      c: cover.startsWith(COVER_PREFIX) ? cover.slice(COVER_PREFIX.length) : cover,
      op: ops,
    });
  }
  // jedno AniList ID może mieć kilka wpisów w AnimeThemes (np. części sezonu): łączymy openingi
  const byId = new Map();
  for (const x of anime) {
    const prev = byId.get(x.id);
    if (!prev) { byId.set(x.id, x); continue; }
    const have = new Set(prev.op.map((o) => o.seq));
    prev.op.push(...x.op.filter((o) => !have.has(o.seq)));
    prev.op.sort((a, b) => a.seq - b.seq);
  }
  return [...byId.values()].sort((a, b) => b.p - a.p);
}

async function main() {
  console.log('AnimeThemes: pobieram anime z openingami…');
  const at = await fetchAnimeThemes();
  const ids = [...new Set(at.map((a) => a.resources && a.resources.nodes && a.resources.nodes[0] && a.resources.nodes[0].externalId).filter(Boolean))];
  console.log(`AnimeThemes: ${at.length} anime, z numerem AniList: ${ids.length}`);
  const al = await fetchAniList(ids);
  const anime = buildIndex(at, al);
  const ops = anime.reduce((n, a) => n + a.op.length, 0);
  if (anime.length < 1000) throw new Error(`Podejrzanie mało anime (${anime.length}), nie nadpisuję indeksu.`);

  let prev = null;
  try { prev = JSON.parse(await readFile(OUT, 'utf8')); } catch { /* pierwszy przebieg */ }
  const body = { cover: COVER_PREFIX, audio: 'https://a.animethemes.moe/', video: 'https://v.animethemes.moe/', anime };
  const same = (x) => JSON.stringify([x.cover, x.audio, x.video, x.anime]);
  if (prev && same(prev) === same(body)) {
    console.log('Bez zmian.');
    return;
  }
  const out = { v: 1, at: new Date().toISOString(), ...body };
  await writeFile(OUT, JSON.stringify(out));
  console.log(`Zapisano ${anime.length} anime, ${ops} openingów.`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
