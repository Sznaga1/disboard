/* „Twój ruch”: którą oglądaną serię strona główna poleca (js/next-move.js). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp, media } from './harness.mjs';

const DAY = 864e5;
async function app() {
  const a = await loadApp();
  const N = a.run('NextMove');
  const add = (id, { at = 3, days = null, status = 'watching', next = null, ...m } = {}) => {
    a.Lib.add({ ...media(id, m), genres: m.genres || [], averageScore: m.avg ?? 70, isAdult: !!m.adult, nextAiringEpisode: next }, status);
    if (at) a.Lib.setProgress(id, at);
    a.S.history.forEach((h) => { if (h.m === id && h.k === 'ep') { if (days == null) h.past = true; else h.t = Date.now() - days * DAY; } });
    return a.Lib.get(id);
  };
  const rank = () => N.rank({ entries: a.S.entries, history: a.S.history });
  const ids = () => rank().map((x) => x.e.id);
  const why = (id) => rank().find((x) => x.e.id === id).why.join(' · ');
  return { ...a, get S() { return a.S; }, N, add, rank, ids, why };
}
const soon = (h) => Math.floor(Date.now() / 1000) + h * 3600;

test('tylko „Oglądam” i tylko gdy jest co włączyć', async () => {
  const a = await app();
  a.add(1);
  a.add(2, { status: 'planning', at: 0 });
  a.add(3, { adult: true });
  a.add(4, { at: 5, status: 'watching' });
  Object.assign(a.Lib.get(4).media, { status: 'RELEASING', nextAiringEpisode: { episode: 6, airingAt: soon(20) } }); // na bieżąco
  assert.deepEqual([...a.ids()], [1]);
});

test('oglądane przed chwilą ustępuje, po przerwie wraca', async () => {
  const a = await app();
  a.add(1, { days: 0.5 }); a.add(2, { days: 24 });
  assert.deepEqual([...a.ids()], [2, 1]);
  assert.match(a.why(2), /przerwa od 24 dni/);
});

test('blisko końca wygrywa z ledwo zaczętą', async () => {
  const a = await app();
  a.add(1, { at: 1 }); a.add(2, { at: 11 }); a.add(3, { at: 10 });
  assert.equal(a.ids()[2], 1);
  assert.match(a.why(2), /został ostatni odcinek/);
  assert.match(a.why(3), /zostały 2 odcinki do końca/);
});

test('nowy odcinek emitowanej serii jest wysoko, ogromne zaległości nisko', async () => {
  const a = await app();
  a.add(1, { at: 5 }); a.add(2, { at: 5 }); a.add(3, { at: 5 });
  Object.assign(a.Lib.get(2).media, { status: 'RELEASING', nextAiringEpisode: { episode: 8, airingAt: soon(20) } });
  Object.assign(a.Lib.get(3).media, { status: 'RELEASING', episodes: null, nextAiringEpisode: { episode: 1100, airingAt: soon(20) } });
  assert.deepEqual([...a.ids()], [2, 1, 3]);
  assert.match(a.why(2), /2 nowe odcinki czekają/);
});

test('gust: gatunki ulubionych tytułów podnoszą wynik', async () => {
  const a = await app();
  for (let i = 10; i < 16; i++) { a.add(i, { at: 12, genres: ['Adventure'], status: 'completed' }); a.Lib.get(i).favorite = true; }
  for (let i = 20; i < 30; i++) a.add(i, { at: 12, genres: ['Mecha'], status: 'completed' });
  a.add(1, { genres: ['Mecha'] }); a.add(2, { genres: ['Adventure'] });
  assert.deepEqual([...a.ids()], [2, 1]);
  assert.match(a.why(2), /Twoje klimaty: Adventure/);
  assert.doesNotMatch(a.why(1), /klimaty/);
});

test('„Inny ruch” przechodzi po wszystkich i zaczyna od nowa; „+1” nie podmienia serii', async () => {
  const a = await app();
  a.add(1); a.add(2); a.add(3);
  const first = a.N.pick().e.id;
  a.Lib.increment(first, 1);
  assert.equal(a.N.pick().e.id, first);
  a.N.reset(); // nowe wejście na stronę główną: właśnie oglądana ustępuje
  assert.notEqual(a.N.pick().e.id, first);
  const seen = [a.N.pick().e.id];
  for (let i = 0; i < 2; i++) { a.N.skip(); seen.push(a.N.pick().e.id); }
  assert.equal(new Set(seen).size, 3);
  a.N.skip();
  assert.notEqual(a.N.pick().e.id, seen[2]);
});

test('pusta lista: brak propozycji, bez błędu', async () => {
  const a = await app();
  assert.equal(a.N.pick(), null);
  a.N.skip();
});
