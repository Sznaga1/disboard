'use strict';
/* ==========================================================================
   Disboard — ekrany: strona główna
   (dawny js/pages.js; wspólne funkcje w js/pages/common.js)
   ========================================================================== */

/* ==========================================================================
   STRONA GŁÓWNA
   ========================================================================== */
Pages.home = (ctx) => {
  ctx.title('Strona główna');
  ctx.el.innerHTML = `<div class="home">
    <div id="h-turn"></div>
    <div id="h-watching"></div>
    <div id="h-ngnl">${ngnlHeroHtml(null)}</div>
    <div id="h-year"></div>
    <div id="h-stats"></div>
    <div id="h-radar"></div>
    <div id="h-upcoming"></div>
    <div class="home-duo">
      <div id="h-recent"></div>
      <div id="h-updates"></div>
    </div>
    <div class="home-trio"><div id="h-added"></div><div id="h-finished"></div><div id="h-rewatch"></div></div>
  </div>`;

  const renderRadar = () => { const h = $('#h-radar'); if (h) h.innerHTML = Radar.homeHtml(); };
  renderRadar();
  ctx.on('radar', renderRadar);
  ctx.onLibrary(renderRadar);

  // podmiana sekcji bez gubienia miejsca w rzędach przewijanych palcem (telefon)
  const ROWS = '.shelf, .grid-cards';
  const fill = (host, html) => {
    const at = $$(ROWS, host).map((x) => x.scrollLeft);
    host.innerHTML = html;
    $$(ROWS, host).forEach((x, i) => { if (at[i]) x.scrollLeft = at[i]; });
  };

  // „Twój ruch”: seria wybrana przez js/next-move.js i najbliższe odcinki
  NextMove.reset();
  const renderTurn = () => {
    const p = NextMove.pick();
    const next = upcomingEpisodes().slice(0, 4);
    const list = next.length ? `<div class="mv-next"><h3>Następne odcinki <a href="#/premiery">Harmonogram</a></h3><ul>${next.map((x) => `
      <li><a href="${animeHref(x.e.id)}">${UI.cover(x.e.media, 'xs')}<span class="mv-n"><b>${esc(titleOf(x.e.media))}</b><small>odc. ${x.n.episode} · ${esc(DF.wdTime.format(new Date(x.n.airingAt * 1000)))}</small></span><span class="num">${UI.countdownTo(x.n.airingAt, { short: true })}</span></a></li>`).join('')}</ul></div>` : '';
    if (!p) {
      $('#h-turn').innerHTML = `<section class="mv"><div class="mv-in">${UI.empty('Twój ruch: wybierz coś nowego', 'Gdy ustawisz anime status „Oglądam”, tutaj zobaczysz, co warto teraz włączyć.', `<a class="btn" href="#/szukaj">${ICON.search}Szukaj anime</a>`)}${list}</div></section>`;
      return;
    }
    const e = p.e, m = e.media, ep = Lib.lastEp(e) + 1, total = Lib.epTotal(e);
    const img = m.bannerImage || m.coverImage.extraLarge || m.coverImage.large;
    const why = p.why.join(' · ');
    $('#h-turn').innerHTML = `<section class="mv" aria-labelledby="mv-h">
      ${img ? `<div class="mv-bg${m.bannerImage ? '' : ' soft'}" aria-hidden="true"><img src="${esc(img)}" alt=""></div>` : ''}
      <div class="mv-in">
        <div class="mv-now">
          <a class="ecard-cover" href="${animeHref(e.id)}" tabindex="-1" aria-hidden="true">${UI.bigCover(m)}</a>
          <div class="mv-b">
            <div class="mv-tx"><p class="mv-k">Twój ruch</p>
              <h2 id="mv-h"${titleOf(m).length > 32 ? ' class="long"' : ''}><a href="${animeHref(e.id)}">${esc(titleOf(m))}</a></h2>
              <p class="mv-s">Odcinek ${ep}${total ? ` z ${total}` : ''}</p>
              ${why ? `<p class="mv-why">${esc(why[0].toUpperCase() + why.slice(1))}</p>` : ''}</div>
            <div class="mv-act">${UI.epTrack(e, 30)}
              <div class="btn-row"><button class="btn" type="button" data-inc="${e.id}">${ICON.plus}Obejrzałem odcinek ${ep}</button>${p.more ? '<button class="btn ghost" type="button" id="mv-skip" title="Pokaż inną serię. Ta wróci jutro.">Inny ruch</button>' : ''}</div></div>
          </div>
        </div>
        ${list}
      </div></section>`;
    return e.id;
  };

  const renderWatching = () => {
    const top = renderTurn();
    const list = entriesAll().filter((e) => e.status === 'watching').sort((a, b) => b.updatedAt - a.updatedAt);
    const rest = list.filter((e) => e.id !== top);
    fill($('#h-watching'), rest.length ? UI.section('Oglądam', `<div class="shelf">${rest.slice(0, 12).map(UI.shelfCard).join('')}</div>`,
      { more: rest.length > 12 ? '#/lista/watching' : '', sub: nUnit(list.length, 'title') }) : '');
    UI.movePawns(ctx.el);
  };
  $('#h-turn').addEventListener('click', (ev) => {
    if (!ev.target.closest('#mv-skip')) return;
    NextMove.skip();
    renderWatching();
    const mv = $('#h-turn .mv');
    if (mv) mv.classList.add('swap'); // nowa seria wjeżdża tylko po kliknięciu, nie przy każdym odświeżeniu listy
    const b = $('#mv-skip');
    if (b) b.focus({ preventScroll: true });
  });

  const renderStats = () => {
    const st = Lib.stats();
    const month = Lib.thisMonthMinutes();
    // od doby w górę bez minut: „150 d 10 godz.” mieści się w jednej linii
    const time = (min) => fmtDuration(min >= 1440 ? Math.floor(min / 60) * 60 : min, { short: true });
    const tiles = [
      ['Łączny czas oglądania', time(st.minutes), `${NF.format(Math.round(st.minutes))} min · ${NF1.format(st.minutes / 60)} godz.`, true],
      ['W tym miesiącu', time(month), monthLabel(monthKey(Date.now()))],
      ['Obejrzane odcinki', NF.format(st.eps), st.missingDur.length ? `${st.missingDur.length} bez długości odcinka` : 'wszystkie z czasem'],
      ['Rewatche', NF.format(st.rewatches), `${NF.format(st.rewatchesDone)} ukończone`],
      ['Na liście', NF.format(st.total), `${st.byStatus.watching} oglądam · ${st.byStatus.completed} obejrzane`],
    ];
    $('#h-stats').innerHTML = UI.section('Twoje oglądanie', `<div class="tiles">${tiles.map(([l, v, s, hero]) => `
      <div class="tile${hero ? ' hero' : ''}"><span class="tile-l">${esc(l)}</span><b class="tile-v num">${esc(v)}</b><span class="tile-s">${esc(s)}</span></div>`).join('')}</div>`,
    { more: '#/statystyki', moreLabel: 'Statystyki' });
    // w grudniu i do połowy stycznia: zaproszenie do „Twój rok w anime”
    const yr = $('#h-year');
    if (yr) yr.innerHTML = YearRecap.teaserHtml();
  };

  const nextS = shiftSeason(seasonOf(new Date()), 1);
  const renderUpcoming = (seasonItems, err, r) => {
    const planned = entriesAll().filter((e) => !e.media.isAdult && (e.media.status === 'NOT_YET_RELEASED' || (e.status === 'planning' && e.media.nextAiringEpisode && e.media.nextAiringEpisode.episode === 1)))
      .sort((a, b) => (fuzzyTs(a.media.startDate) || 9e15) - (fuzzyTs(b.media.startDate) || 9e15));
    const mine = planned.length ? `<h3 class="sub-h">Z Twojej listy</h3><div class="grid-cards">${planned.slice(0, 6).map((e) => UI.animeCard(e.media, { extra: UI.premiereLine(e.media) })).join('')}</div>` : '';
    let pop;
    if (err) pop = UI.errorBox(err);
    else if (!seasonItems) pop = UI.skeletonCards(6);
    else pop = `<div class="grid-cards">${seasonItems.slice(0, 12).map((m) => UI.animeCard(m, { extra: seasonExtra(m) })).join('')}</div>`;
    fill($('#h-upcoming'), UI.section('Nadchodzące premiery', `${mine}<h3 class="sub-h">Najpopularniejsze: ${esc(seasonLabel(nextS.season, nextS.year))}</h3>${UI.staleNote(r)}${pop}`,
      { more: '#/premiery/sezon', moreLabel: 'Wszystkie premiery' }));
  };
  let seasonCache = null, seasonErr = null, seasonR = null;
  const loadSeason = () => Ani.season(nextS.season, nextS.year).then((r) => { seasonCache = r.items; seasonErr = null; seasonR = r; if (ctx.alive()) renderUpcoming(seasonCache, null, r); })
    .catch((err) => { seasonErr = err; if (ctx.alive()) { renderUpcoming(null, err); retryLater(ctx, loadSeason); } });
  loadSeason();

  const renderRecent = () => {
    const evs = S.history.filter((h) => h.k === 'ep').slice(-300).reverse();
    const groups = recentSeries(evs).slice(0, 6);
    $('#h-recent').innerHTML = UI.section('Ostatnio obejrzane odcinki', groups.length ? `<ul class="feed">${groups.map((g) => `
      <li><a href="${animeHref(g.m)}">${esc(titleForEvent(g))}</a><span>${esc(historyText(g))}</span><time>${esc(relTime(g.t))}</time></li>`).join('')}</ul>`
      : UI.empty('Historia jest pusta', 'Każde kliknięcie „+1” zapisuje datę obejrzenia odcinka.'), { more: '#/historia', moreLabel: 'Historia' });
  };

  const renderUpdates = () => {
    const list = S.notifs.filter((n) => S.settings.notifyKinds[n.kind] !== false).slice(0, 6);
    $('#h-updates').innerHTML = UI.section('Najważniejsze aktualizacje', list.length ? `<ul class="feed updates">${list.map((n) => `
      <li class="${n.read ? '' : 'unread'}"><a href="${escUrl(n.link || '#/')}">${esc(n.title)}</a><span>${esc(n.body)}</span><time>${esc(relTime(n.t))}</time></li>`).join('')}</ul>`
      : UI.empty('Na razie spokojnie', 'Tu trafią nowe odcinki, premiery, zmiany dat i nowe informacje o No Game No Life.'));
  };

  const renderTrio = () => {
    const all = entriesAll();
    const added = all.slice().sort((a, b) => b.addedAt - a.addedAt).slice(0, 5);
    const finished = [];
    all.forEach((e) => e.sessions.forEach((s) => { if (s.finishedAt) finished.push({ e, s }); }));
    finished.sort((a, b) => b.s.finishedAt - a.s.finishedAt);
    const rewatch = all.filter((e) => e.sessions.length > 1)
      .sort((a, b) => (Lib.isRewatch(b) && b.status === 'watching') - (Lib.isRewatch(a) && a.status === 'watching') || b.updatedAt - a.updatedAt).slice(0, 5);
    const mini = (e, right) => `<li><a class="mini-cover" href="${animeHref(e.id)}" tabindex="-1" aria-hidden="true">${UI.cover(e.media, 'xs')}</a><a href="${animeHref(e.id)}" class="mini-t">${esc(titleOf(e.media))}</a><span class="mini-r">${right}</span></li>`;
    $('#h-added').innerHTML = UI.section('Ostatnio dodane', added.length ? `<ul class="mini">${added.map((e) => mini(e, esc(relTime(e.addedAt)))).join('')}</ul>` : UI.empty('Pusto', 'Dodane anime pojawią się tutaj.'));
    $('#h-finished').innerHTML = UI.section('Ostatnio zakończone', finished.length ? `<ul class="mini">${finished.slice(0, 5).map(({ e, s }) => mini(e, `${s.n ? `rewatch #${s.n} · ` : ''}${esc(fmtDateShort(s.finishedAt))}`)).join('')}</ul>` : UI.empty('Jeszcze nic', 'Ukończone serie i rewatche trafią tutaj.'));
    $('#h-rewatch').innerHTML = UI.section('Rewatche', rewatch.length ? `<ul class="mini">${rewatch.map((e) => mini(e, Lib.isRewatch(e) && e.status === 'watching' ? `<b>w trakcie #${Lib.cur(e).n}</b> ${UI.progressText(e)}` : `${nUnit(Lib.finishedCount(e), 'time')}`)).join('')}</ul>` : UI.empty('Brak rewatchy', 'Przy obejrzanym anime kliknij „Rozpocznij rewatch”.'));
  };

  const renderLib = () => { renderWatching(); renderStats(); renderRecent(); renderTrio(); renderUpcoming(seasonCache, seasonErr, seasonR); };
  renderLib();
  renderUpdates();
  ctx.onLibrary(renderLib);
  ctx.on('notifs', renderUpdates);
  loadNgnlModule(ctx, $('#h-ngnl'));
};
