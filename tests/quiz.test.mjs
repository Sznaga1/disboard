/* Quiz openingów: dopasowanie tytułów, poziomy, sprawdzanie odpowiedzi (sezon + numer OP),
   podpowiedzi i seria. Logika z js/quiz-core.js oraz składanie indeksu z tools/build-themes.mjs.
   Bez sieci. Uruchomienie: node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { buildIndex, themesOf, artistOf } from '../tools/build-themes.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ctx = vm.createContext({ Intl });
vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/quiz-core.js'), 'utf8') + '\nglobalThis.QuizCore = QuizCore;', ctx);
const C = ctx.QuizCore;

const op = (seq, extra = {}) => ({ seq, song: `Song ${seq}`, by: 'Artist', sid: extra.sid ?? seq * 100, a: extra.a || `X-OP${seq}`, ...extra });
const DATA = {
  cover: 'https://img/', audio: 'https://a/', video: 'https://v/',
  anime: [
    { id: 16498, r: 'Shingeki no Kyojin', e: 'Attack on Titan', n: '進撃の巨人', y: 2013, q: 1, f: 'TV', p: 900000, g: ['Action'], c: 'medium/x.jpg', op: [op(1, { sid: 1, a: 'SnK-OP1' }), op(2, { sid: 2, a: 'SnK-OP2' })] },
    { id: 20958, r: 'Shingeki no Kyojin Season 2', e: 'Attack on Titan Season 2', y: 2017, q: 1, f: 'TV', p: 500000, g: [], c: '', op: [op(3, { sid: 3, a: 'SnK2-OP1' })] },
    { id: 19815, r: 'No Game No Life', s: ['NGNL', 'ノーゲーム・ノーライフ'], y: 2014, q: 1, f: 'TV', p: 400000, g: [], c: '', op: [op(0, { sid: 9, a: 'NGNL-OP1' })] },
    { id: 5, r: 'Kaguya-sama wa Kokurasetai', e: 'Kaguya-sama: Love is War', y: 2019, f: 'TV', p: 300000, g: [], c: '', op: [op(1, { sid: 11 }), op(2, { sid: 12 }), op(3, { sid: 13 })] },
    { id: 6, r: 'Kaguya-sama wa Kokurasetai: Part 2', y: 2020, f: 'TV', p: 200000, g: [], c: '', op: [op(1, { sid: 3, a: 'Same-As-SnK2' })] },
  ],
};
const db = C.prepare(DATA);
const plain = (x) => JSON.parse(JSON.stringify(x));
const q = (id, seq) => db.themes.find((t) => t.a.id === id && t.seq === seq);

test('normalizacja: wielkość liter, makrony, znaki przestankowe', () => {
  assert.equal(C.norm('Kaguya-sama: Love is War'), 'kaguya sama love is war');
  assert.equal(C.norm('Shōjo Kageki Revue Starlight'), 'shojo kageki revue starlight');
  assert.equal(C.norm('Steins;Gate'), 'steins gate');
  assert.equal(C.norm('Hunter × Hunter'), 'hunter x hunter');
});

test('szukanie: angielski, romaji, synonim, japoński, skrót bez spacji', () => {
  assert.equal(C.search(db, 'attack on titan')[0].id, 16498, 'dokładny tytuł przed „Season 2”');
  assert.equal(C.search(db, 'shingeki')[0].id, 16498);
  assert.equal(C.search(db, 'ngnl')[0].id, 19815);
  assert.equal(C.search(db, 'ノーゲーム')[0].id, 19815);
  assert.equal(C.search(db, 'nogame')[0].id, 19815);
  assert.equal(C.norm('ノーゲーム・ノーライフ'), 'ノーゲーム ノーライフ', 'dakuten zostaje przy znaku');
  assert.ok(C.search(db, 'kaguya love').some((a) => a.id === 5), 'słowa w dowolnym miejscu tytułu');
  assert.deepEqual(plain(C.search(db, '')), []);
});

test('poziomy: pula według popularności i numeru OP', () => {
  const small = C.prepare({ ...DATA, anime: DATA.anime.map((a) => ({ ...a, op: [...a.op, op(5, { sid: 500 + a.id })] })) });
  const easy = C.pool(small, 'easy');
  assert.ok(easy.every((t) => (t.seq || 1) <= 2), 'Łatwy: tylko OP1 i OP2');
  assert.ok(easy.some((t) => t.seq === 0), 'opening bez numeru liczy się jak OP1');
  assert.ok(C.pool(small, 'hard').some((t) => t.seq === 5));
  const mine = C.pool(small, 'mine', { 19815: { status: 'completed' }, 5: { status: 'planning' } });
  assert.deepEqual([...new Set(mine.map((t) => t.a.id))], [19815], 'Moja lista bez „Planuję”');
});

test('odpowiedź: dokładny sezon i numer OP', () => {
  assert.equal(C.check(q(16498, 2), { id: 16498, seq: 2 }, db).ok, true);
  const wrongSeq = C.check(q(16498, 2), { id: 16498, seq: 1 }, db);
  assert.equal(wrongSeq.ok, false);
  assert.equal(wrongSeq.wrongSeq, true, 'dobry sezon, inny opening');
  assert.equal(C.check(q(16498, 2), { id: 16498 }, db).ok, false, 'sezon z kilkoma OP wymaga numeru');
  assert.equal(C.check(q(16498, 1), { id: 20958 }, db).ok, false, 'inny sezon tej samej serii to pomyłka');
  assert.equal(C.check(q(19815, 0), { id: 19815 }, db).ok, true, 'sezon z jednym OP nie wymaga numeru');
});

test('odpowiedź: ta sama piosenka w innym wpisie też się liczy', () => {
  const r = C.check(q(20958, 3), { id: 6 }, db);
  assert.equal(r.ok, true);
  assert.equal(r.same, 'song');
});

test('oznaczenie sezonów z kilkoma openingami', () => {
  assert.equal(C.needsSeq(db.byId.get(5)), true);
  assert.equal(C.needsSeq(db.byId.get(19815)), false);
  assert.equal(C.opLabel(0), 'OP');
  assert.equal(C.opLabel(3), 'OP3');
});

test('maska tytułu: pierwsze litery, cyfry i znaki zostają', () => {
  assert.equal(C.mask('No Game No Life'), 'N_ G___ N_ L___');
  assert.equal(C.mask('Mob Psycho 100'), 'M__ P_____ 100');
  assert.equal(C.mask('Re:Zero'), 'R_:Z___');
});

test('podpowiedzi: 3 na podejście, +1 co 10 trafień, najwyżej 3 na pytanie', () => {
  const run = C.newRun('easy');
  assert.equal(run.hints, 3);
  assert.equal(C.useHint(run, 0), true);
  assert.equal(C.useHint(run, 1), true);
  assert.equal(C.useHint(run, 3), false, 'czwartej podpowiedzi do pytania nie ma');
  assert.equal(run.hints, 1);
  assert.equal(run.used, 2);
  let bonus = 0;
  for (let i = 0; i < 20; i++) if (C.scored(run)) bonus++;
  assert.equal(run.streak, 20);
  assert.equal(bonus, 2);
  assert.equal(run.hints, 3);
  assert.equal(C.useHint(run, 0), true);
  const empty = { ...C.newRun('easy'), hints: 0 };
  assert.equal(C.useHint(empty, 0), false, 'pusta pula');
});

test('losowanie: bez powtórek w podejściu, ostatnio grane na końcu kolejki', () => {
  const list = db.themes;
  const seen = new Set();
  const got = [];
  for (let i = 0; i < list.length; i++) { const t = C.pick(list, seen, [], () => 0.5); seen.add(t.key); got.push(t.key); }
  assert.equal(new Set(got).size, list.length);
  assert.equal(C.pick(list, seen), null, 'pula wyczerpana');
  const recent = list.slice(1).map((t) => t.key);
  assert.equal(C.pick(list, new Set(), recent, () => 0.99).key, list[0].key, 'najpierw nieostatnio grane');
});

test('fragment mieści się w piosence; na Łatwym bliżej początku', () => {
  assert.equal(C.clipStart(90, 'hard', () => 1), 79);
  assert.equal(C.clipStart(90, 'easy', () => 1), 45);
  assert.equal(C.clipStart(8, 'hard', () => 1), 0, 'krótszy plik niż fragment');
  assert.equal(C.clipStart(NaN, 'hard', () => 0), 0);
});

test('indeks: openingi z AnimeThemes + AniList, bez 18+, bez wersji w innym języku', () => {
  const vid = (b, extra = {}) => ({ basename: `${b}.webm`, priority: 1, nc: true, overlap: 'NONE', audio: { basename: `${b}.ogg` }, ...extra });
  const at = [
    { id: 1, synonyms: [{ text: 'SnK' }], resources: { nodes: [{ externalId: 16498 }] }, animethemes: [
      { type: 'OP', sequence: 1, group: null, song: { id: 1, title: { romaji: 'Guren no Yumiya' }, performances: [{ artist: { name: { main: 'Linked Horizon' } }, relevance: 1 }] }, animethemeentries: [{ version: 1, nsfw: false, spoiler: false, videos: { nodes: [vid('SnK-OP1')] } }] },
      { type: 'OP', sequence: 1, group: { name: 'English' }, song: { id: 5, title: { romaji: 'Dub' } }, animethemeentries: [{ version: 1, nsfw: false, videos: { nodes: [vid('SnK-OP1-Dub')] } }] },
      { type: 'OP', sequence: 2, group: null, song: { id: 2, title: { romaji: 'Jiyuu no Tsubasa' } }, animethemeentries: [{ version: 1, nsfw: true, videos: { nodes: [vid('SnK-OP2')] } }] },
    ] },
    { id: 2, resources: { nodes: [{ externalId: 999 }] }, animethemes: [{ type: 'OP', sequence: 1, song: null, animethemeentries: [{ version: 1, nsfw: false, videos: { nodes: [vid('H-OP1')] } }] }] },
    { id: 3, resources: { nodes: [] }, animethemes: [] },
  ];
  const al = new Map([
    [16498, { id: 16498, isAdult: false, popularity: 900000, format: 'TV', season: 'SPRING', seasonYear: 2013, genres: ['Action'], synonyms: ['AoT'], title: { romaji: 'Shingeki no Kyojin', english: 'Attack on Titan', native: '進撃の巨人' }, coverImage: { medium: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/x.jpg' } }],
    [999, { id: 999, isAdult: true, popularity: 5, title: { romaji: 'H' }, coverImage: {} }],
  ]);
  const idx = buildIndex(at, al);
  assert.equal(idx.length, 1, 'bez 18+ i bez anime spoza AniList');
  const a = idx[0];
  assert.deepEqual([a.r, a.e, a.y, a.q, a.c], ['Shingeki no Kyojin', 'Attack on Titan', 2013, 1, 'medium/x.jpg']);
  assert.deepEqual(a.s, ['AoT', 'SnK']);
  assert.deepEqual(a.op.map((o) => [o.seq, o.song, o.by, o.a]), [[1, 'Guren no Yumiya', 'Linked Horizon', 'SnK-OP1']], 'bez dubbingu i bez wersji tylko nsfw');
  assert.equal(themesOf({ animethemes: [] }).length, 0);
  assert.equal(artistOf({ performances: [{ alias: 'A', relevance: 1 }, { artist: { name: { main: 'B' } }, relevance: 2 }] }), 'B, A');
});
