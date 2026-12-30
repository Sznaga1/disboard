/* Powtórki pojedynczych odcinków (Lib.repeatEpisodes): czas rośnie, a status, postęp
   i rewatche zostają; cofanie, poprawki licznika, przenoszenie do przeszłości, scalanie. */
process.env.TZ = 'Europe/Warsaw';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp, media } from './harness.mjs';

const plain = (x) => JSON.parse(JSON.stringify(x));
async function seen(eps = 12) {
  const app = await loadApp();
  app.Lib.add(media(1, { episodes: 12, duration: 24 }), 'watching');
  app.Lib.setEpisodes(1, 1, eps, true, { nodate: true });
  return app;
}
const epEvents = (app) => plain(app.S.history).filter((h) => h.k === 'ep');

test('powtórka dolicza czas, a status, postęp i liczba rewatchy się nie zmieniają', async () => {
  const app = await seen();
  const { Lib } = app;
  const before = plain(Lib.stats());
  Lib.repeatEpisodes(1, [[5, 5]]);
  Lib.repeatEpisodes(1, [[5, 7]]);
  const e = Lib.get(1), st = Lib.stats();
  assert.equal(e.status, 'completed');
  assert.equal(e.sessions.length, 1);
  assert.equal(Lib.cur(e).progress, 12);
  assert.equal(Lib.finishedCount(e), 1);
  assert.deepEqual([4, 5, 6, 7, 8].map((n) => Lib.views(e, n)), [1, 3, 2, 2, 1]);
  assert.equal(st.eps, before.eps + 4);
  assert.equal(st.minutes, before.minutes + 4 * 24);
  assert.equal(st.rewatches, 0);
  assert.equal(Lib.thisMonthMinutes(), 4 * 24, 'powtórki mają dzisiejszą datę');
  assert.equal(st.undatedMinutes, 12 * 24);
  assert.deepEqual(epEvents(app).map((h) => [h.ep, h.x, h.s, h.bulk]), [[5, 1, undefined, false], [5, 1, undefined, true], [6, 1, undefined, true], [7, 1, undefined, true]]);
});

test('odcinki jeszcze nieobejrzane są pomijane', async () => {
  const { Lib, S } = await seen(6);
  const r = plain(Lib.repeatEpisodes(1, [[5, 9]]));
  assert.deepEqual([r.done, r.skipped], [[[5, 6]], [[7, 9]]]);
  const n = S.history.length;
  assert.deepEqual(plain(Lib.repeatEpisodes(1, [[8, 99999]])).eps, []);
  assert.equal(S.history.length, n);
  assert.equal(Lib.cur(Lib.get(1)).progress, 6);
});

test('cofnięcie powtórki przywraca dokładnie poprzedni stan', async () => {
  const app = await seen();
  const { Lib } = app;
  const strip = () => { const e = plain(Lib.get(1)); delete e.updatedAt; return { e, h: plain(app.S.history) }; };
  const before = strip();
  Lib.undoRepeat(Lib.repeatEpisodes(1, [[2, 4]]));
  assert.deepEqual(strip(), before);
  Lib.undoRepeat(Lib.repeatEpisodes(1, [[2, 4]], { nodate: true }));
  assert.deepEqual(strip(), before);
});

test('tryb uzupełniania i poprawki licznika zapisują powtórki bez daty', async () => {
  const app = await seen();
  const { Lib, S } = app;
  S.settings.backfill = true;
  Lib.repeatEpisodes(1, [[3, 3]]);
  S.settings.backfill = false;
  Lib.adjustRepeat(1, 3, 1);
  assert.equal(Lib.views(Lib.get(1), 3), 3);
  assert.equal(epEvents(app).length, 0);
  Lib.repeatEpisodes(1, [[3, 3]]);
  Lib.adjustRepeat(1, 3, -1); // dzisiejsza pomyłka znika razem z datą
  assert.equal(epEvents(app).length, 0);
  assert.equal(Lib.views(Lib.get(1), 3), 3);
  for (let i = 0; i < 5; i++) Lib.adjustRepeat(1, 3, -1);
  assert.equal(Lib.views(Lib.get(1), 3), 1, 'zwykłego obejrzenia minus nie rusza');
  assert.equal(Lib.get(1).again, undefined);
});

test('minus nie zostawia w historii więcej powtórek, niż pokazuje licznik', async () => {
  const app = await seen();
  const { Lib, S } = app;
  Lib.repeatEpisodes(1, [[3, 3]]);
  S.history.find((h) => h.x).t -= 40 * 864e5; // dawna powtórka z datą
  Lib.adjustRepeat(1, 3, 1);
  Lib.adjustRepeat(1, 3, -1);
  assert.equal(epEvents(app).length, 1, 'najpierw znika ta bez daty');
  Lib.adjustRepeat(1, 3, -1);
  assert.equal(epEvents(app).length, 0);
});

test('rewatch, dopisane obejrzenie i odznaczanie nie ruszają powtórek', async () => {
  const app = await seen();
  const { Lib } = app;
  Lib.repeatEpisodes(1, [[5, 5]]);
  Lib.startRewatch(1);
  Lib.setEpisodes(1, 1, 5, true);
  assert.equal(Lib.views(Lib.get(1), 5), 3);
  Lib.setEpisodes(1, 5, 5, false);
  assert.equal(Lib.views(Lib.get(1), 5), 2);
  Lib.setProgress(1, 0);
  Lib.cancelRewatch(1);
  Lib.addPastWatch(1);
  Lib.removeSession(1, 0);
  assert.equal(Lib.views(Lib.get(1), 5), 2);
  assert.equal(epEvents(app).filter((h) => h.x && h.s === undefined).length, 1);
});

test('przeniesienie do przeszłości zdejmuje datę powtórki, ale jej nie kasuje', async () => {
  const app = await seen();
  const { Lib } = app;
  Lib.repeatEpisodes(1, [[5, 6]]);
  const total = Lib.totalEps(Lib.get(1));
  Lib.resetToPast(0, Date.now() + 1000, [1]);
  assert.equal(epEvents(app).length, 0);
  assert.equal(Lib.totalEps(Lib.get(1)), total);
  Lib.undoReset();
  assert.equal(epEvents(app).length, 2);
});

test('powtórki przechodzą przez kopię JSON i łączenie urządzeń, a śmieci odpadają', async () => {
  const app = await seen();
  const { Lib, S, fn } = app;
  const base = plain(S);
  Lib.repeatEpisodes(1, [[5, 5]]);
  Lib.get(1).updatedAt += 1000;
  const merged = plain(fn('mergeStates')(base, plain(S), base));
  assert.deepEqual(merged.entries[1].again, { 5: 1 });
  assert.equal(merged.history.filter((h) => h.x).length, 1);
  const other = plain(fn('mergeStates')(base, base, plain(S))); // zmiana przyszła z drugiego urządzenia
  assert.deepEqual(other.entries[1].again, { 5: 1 });
  base.entries[1].again = { 3: 2, 4: 0, x: 5, 6: 'abc' };
  assert.deepEqual(plain(fn('normalizeState')(base)).entries[1].again, { 3: 2 });
  base.entries[1].again = [1, 2];
  assert.equal(fn('normalizeState')(base).entries[1].again, undefined);
});

test('powtórka dawno obejrzanego anime nie robi z niego nowego tytułu roku', async () => {
  const { Lib, fn } = await seen();
  Lib.repeatEpisodes(1, [[5, 5]]);
  const R = fn('YearRecap').compute(new Date().getFullYear());
  assert.deepEqual([R.eps, R.titles, R.newTitles], [1, 1, 0]);
});

test('wpisywanie numerów odcinków', async () => {
  const { Lib } = await loadApp();
  const p = (t) => plain(Lib.parseEps(t));
  assert.deepEqual(p('5'), [[5, 5]]);
  assert.deepEqual(p('5-8, 12'), [[5, 8], [12, 12]]);
  assert.deepEqual(p(' 8 – 5;12 13 '), [[5, 8], [12, 13]]);
  for (const bad of ['', 'abc', '5-', '0', '-3', '5,x']) assert.equal(Lib.parseEps(bad), null, bad);
});
