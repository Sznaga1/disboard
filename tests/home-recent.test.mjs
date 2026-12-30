/* Strona główna: „Ostatnio obejrzane” to jeden wiersz na serię (recentSeries w js/pages/common.js). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../js/pages/common.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const body = src.match(/function recentSeries\(evs\) \{\n[\s\S]*?\n\}\n/)[0];
const recentSeries = new Function(`${body}; return recentSeries;`)();

const DAY = 864e5, NOW = 1e12;
const ev = (m, ep, days, x = {}) => ({ k: 'ep', m, ep, s: 0, t: NOW - days * DAY, ...x });
const rows = (evs) => recentSeries(evs).map((g) => `${g.m}: ${g.list}`);

test('kolejne dni tej samej serii dają jeden wiersz z zakresem i najnowszą datą', () => {
  const r = recentSeries([ev(1, 5, 0), ev(2, 9, 1), ev(1, 4, 1), ev(1, 3, 2)]);
  assert.deepEqual(r.map((g) => [g.m, g.list, g.t]), [[1, '3–5', NOW], [2, '9', NOW - DAY]]);
});

test('przerwy w numerach są widoczne, a powtórzony odcinek liczy się raz', () => {
  assert.deepEqual(rows([ev(1, 8, 0), ev(1, 7, 0), ev(1, 7, 1), ev(1, 3, 1)]), ['1: 3, 7–8']);
});

test('odcinki sprzed ponad tygodnia nie wydłużają zakresu, a rewatch ma własny wiersz', () => {
  assert.deepEqual(rows([ev(1, 2, 0, { s: 1 }), ev(1, 12, 1), ev(1, 11, 20)]), ['1: 2', '1: 12']);
});

test('powtórka odcinka ma własny wiersz', () => {
  assert.deepEqual(rows([ev(1, 5, 0, { s: undefined, x: 1 }), ev(1, 12, 1), ev(1, 11, 1)]), ['1: 5', '1: 11–12']);
});
