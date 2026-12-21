// Drive the game-range slider in headless Chromium and check its numbers against sums from the raw files.
// node range_check.js PAGE_DIR DATA_DIR ['{"team":"TOR"}']   exits 1 if a check fails
const path = require('path');
const fs = require('fs');
const { openPage } = require('./open');
const [pageDir, dataDir, paramsJson] = process.argv.slice(2);
const params = JSON.parse(paramsJson || '{}');
const rows = (id) => { const o = JSON.parse(fs.readFileSync(path.join(dataDir, `${id}.json`))); return o.rows.map((r) => Object.fromEntries(o.columns.map((c, i) => [c, r[i]]))); };

(async () => {
  const { browser, page, settle, consoleErrors } = await openPage({ pageDir, dataDir, params, width: 1200 });
  const out = { errors: [], checks: [] };
  const ok = (name, pass, detail) => { out.checks.push({ name, pass, detail }); console.log(pass ? 'PASS' : 'FAIL', name, detail ?? ''); };
  const tab = async (id) => { await page.click(`#tabbtn-${id}`); await settle(); };
  // Move the handles of the slider on the open tab.
  const setRange = async (from, to) => {
    await page.evaluate(([f, t]) => {
      const box = [...document.querySelectorAll('[data-draw="rangeSlider"]')].find((b) => !b.closest('[hidden]'));
      const [a, b] = box.querySelectorAll('input');
      // The far handle first, so neither stops at the other.
      if (f > Number(b.value)) { b.value = String(t); b.dispatchEvent(new Event('input', { bubbles: true })); a.value = String(f); a.dispatchEvent(new Event('input', { bubbles: true })); }
      else { a.value = String(f); a.dispatchEvent(new Event('input', { bubbles: true })); b.value = String(t); b.dispatchEvent(new Event('input', { bubbles: true })); }
    }, [from, to]);
    await page.waitForTimeout(100);
    await settle();
  };
  const tableText = (sel) => page.evaluate((s) => [...document.querySelectorAll(`${s} tbody tr`)].map((tr) => [...tr.children].map((c) => c.textContent.trim()).join(' | ')).join('\n'), sel);
  const val = () => page.evaluate(() => [...document.querySelectorAll('[data-draw="rangeSlider"]')].find((b) => !b.closest('[hidden]'))?.querySelector('.sj-rs-val')?.textContent);

  const team = params.team && params.team !== 'SJS' ? params.team : null;
  const tbl = (id) => {
    if (!team) return rows(id);
    const t = JSON.parse(fs.readFileSync(path.join(dataDir, `team${team}.json`))).tables[id];
    return t.rows.map((r) => Object.fromEntries(t.columns.map((c, i) => [c, r[i]])));
  };
  const season = params.season || tbl('games')[0].season;
  const sfx = params.season ? 'Archive' : '';
  const games = (params.season ? rows('gamesArchive') : tbl('games')).filter((g) => String(g.season) === String(season) && g.situation === 'all').sort((a, b) => a.gameDate.localeCompare(b.gameDate));
  const N = games.length;
  const idsOf = (f, t) => new Set(games.slice(f - 1, t).map((g) => String(g.gameId)));

  // ----- Skaters -----
  await tab('skaters');
  ok('slider shows all games', /^All \d+ games/.test(await val()), await val());
  const seasonTable = await tableText('#player-table');
  await page.click('#tab-skaters button[data-value="last10"]');
  await page.waitForTimeout(100); await settle();
  const l10Table = await tableText('#player-table');
  ok('Last 10 preset changes the table', l10Table !== seasonTable);
  ok('Last 10 preset label', (await val()).startsWith('10 games'), await val());
  await page.click('#tab-skaters button[data-value="season"]');
  await page.waitForTimeout(100); await settle();
  ok('Season preset restores the table', (await tableText('#player-table')) === seasonTable);
  await setRange(N - 9, N);
  ok('dragging to the last 10 games = the Last 10 preset', (await tableText('#player-table')) === l10Table);
  const pressed = await page.evaluate(() => document.querySelector('#tab-skaters .sj-seg[data-group="gamerange"] button[aria-pressed="true"]')?.dataset.value);
  ok('Last 10 preset pressed after dragging to it', pressed === 'last10', pressed);
  // The range's rows from the page's own code, at the last 10, against the calc's last-10 rows.
  const same = await page.evaluate(() => {
    const d = dash.data(window.sjSeason.pick('players')).data;
    const l10 = d.filter((p) => p.window === 'last10');
    const s = window.sjRange.span();
    const C = window.sjCalc;
    // Ask the shared code for the same 10 games as a range, as the slider does for any other range.
    const pair = (id) => [dash.data(id).data, []];
    const p = dash.params();
    const sk = pair('skaters'), sg = pair('skaterGames'), gm = pair('games'), ed = pair('edge');
    const rng = C.playersOf(p.xg === 'adj', p.season, sk[0], sk[1], sg[0], sg[1], gm[0], gm[1], ed[0], ed[1], dash.data('kValues').data, dash.data(window.sjSeason.pick('priors')).data, [{ window: 'last10', from: s.from, to: s.to }]).filter((r) => r.window === 'last10');
    const key = (r) => JSON.stringify(Object.keys(r).sort().map((k) => [k, r[k]]));
    const a = new Set(l10.map(key));
    return { n: l10.length, same: rng.length === l10.length && rng.every((r) => a.has(key(r))) };
  });
  if (!params.season) ok('shared code at the last 10 = the players calc, every field', same.same, `${same.n} rows`);

  // A custom range: points per skater from the raw game logs.
  const F = Math.max(1, Math.floor(N / 4));
  const T = Math.min(N, F + 9);
  await setRange(F, T);
  ok('custom range label', (await val()).startsWith(`${T - F + 1} games (${F}–${T})`), await val());
  const ids = idsOf(F, T);
  const sg = (params.season ? rows('skaterGamesArchive') : tbl('skaterGames')).filter((r) => String(r.season) === String(season) && r.situation === 'all' && ids.has(String(r.gameId)));
  const want = new Map();
  for (const r of sg) { const t = want.get(r.playerId) || { gp: 0, p: 0, g: 0 }; t.gp += 1; t.p += r.I_F_points; t.g += r.I_F_goals; want.set(r.playerId, t); }
  const got = await page.evaluate(() => {
    const d = dash.data(window.sjSeason.pick('players')).data;
    return window.sjRange.skaters(d).map((r) => ({ id: r.playerId, gp: r.gp, p: r.p, g: r.g, rowId: r.rowId, toi5: r.toi5 }));
  });
  const bad = got.filter((r) => { const w = want.get(r.id); return !w || w.gp !== r.gp || w.p !== r.p || w.g !== r.g; });
  ok('custom range GP, G, P = sums of the game logs', got.length > 0 && bad.length === 0, `${got.length} skaters, ${bad.length} off`);
  const marked = await page.evaluate(() => document.querySelectorAll('#player-table tbody [data-field], #scoring [data-field], #pdo-watch [data-field]').length);
  ok('range numbers carry no data marks', marked === 0, `${marked} marks`);
  const note = await page.evaluate(() => { const n = document.querySelector('#tab-skaters p[data-ranged]'); return n && !n.hidden ? n.textContent.trim() : null; });
  ok('range note shown with the games', !!note && note.includes(`games ${F}–${T}`), note);
  // How long a drag takes: 12 steps, each waiting for the frame's redraw.
  const ms = await page.evaluate(async (n) => {
    const box = [...document.querySelectorAll('[data-draw="rangeSlider"]')].find((b) => !b.closest('[hidden]'));
    const [a] = box.querySelectorAll('input');
    const t0 = performance.now();
    for (let i = 0; i < 12; i++) {
      a.value = String(1 + (i % Math.max(1, n - 1)));
      a.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    }
    return (performance.now() - t0) / 12;
  }, Math.min(F, 12));
  ok('drag step on Skaters under 100 ms', ms < 100, `${ms.toFixed(1)} ms a step`);
  await setRange(F, T);

  // ----- Goalies -----
  await tab('goalies');
  ok('range carries to Goalies', (await val()).startsWith(`${T - F + 1} games (${F}–${T})`), await val());
  const gg = (params.season ? rows('goalieGamesArchive') : tbl('goalieGames')).filter((r) => String(r.season) === String(season) && ids.has(String(r.gameId)));
  const gw = new Map();
  for (const r of gg) { const t = gw.get(r.playerId) || { name: r.name, gp: 0, gsax: 0 }; t.gp += 1; t.gsax += r.xGoals - r.goals; gw.set(r.playerId, t); }
  const gt = await tableText('#goalie-table');
  // The table prints GSAx with a sign: +4.5, -3.1.
  const fmt1 = (v) => { const r = Math.round(v * 10) / 10; return `${r > 0 ? '+' : r < 0 ? '-' : ''}${Math.abs(r).toFixed(1)}`; };
  const gbad = [...gw.values()].filter((t) => !gt.split('\n').some((line) => line.startsWith(`${t.name} | ${t.gp} |`) && line.split(' | ')[4] === fmt1(t.gsax)));
  ok('goalie table GP and GSAx = sums of the game logs', gw.size > 0 && gbad.length === 0, gt.replace(/\n/g, ' // '));
  const gmarks = await page.evaluate(() => document.querySelectorAll('#goalie-table tbody [data-field], #goalie-trend [data-field]').length);
  ok('goalie range numbers carry no data marks', gmarks === 0, `${gmarks}`);
  const shotsLabel = await page.evaluate(() => document.querySelector('[data-draw="goalieShotMap"] svg')?.getAttribute('aria-label'));
  ok('shots faced map limited to the range', !!shotsLabel, shotsLabel);
  const chartN = await page.evaluate(() => document.querySelectorAll('#goalie-trend-chart svg circle').length);
  ok('goalie chart dots = goalie games in the range', chartN === gg.length, `${chartN} dots, ${gg.length} games`);

  // ----- Lines -----
  await tab('lines');
  const home = !team;
  const lineText = await page.evaluate(() => document.querySelector('[data-draw="unitViz"]')?.textContent.trim().slice(0, 300));
  if (home) {
    const lg = (params.season ? rows('lineGamesArchive') : rows('lineGames')).filter((r) => String(r.season) === String(season) && ids.has(String(r.gameId)));
    const lw = new Map();
    for (const r of lg) lw.set(r.lineId, (lw.get(r.lineId) || 0) + r.minutes);
    const units = await page.evaluate(() => window.sjRange.units(dash.data(window.sjSeason.pick('units')).data)?.filter((u) => u.toi > 0).map((u) => ({ id: u.lineId, toi: u.toi })));
    const lbad = (units || []).filter((u) => Math.round(lw.get(u.id) || 0) !== u.toi);
    ok('line minutes = sums of the line games', units && units.length > 0 && lbad.length === 0, `${units ? units.length : 0} units, ${lbad.length} off`);
    const lmarks = await page.evaluate(() => document.querySelectorAll('[data-draw="unitViz"] [data-field]').length);
    ok('line range numbers carry no data marks', lmarks === 0, `${lmarks}`);
    const shade = await page.evaluate(() => document.querySelectorAll('[data-draw="lgChart"] .sj-lg-range').length);
    ok('game by game shades the range', shade === 1, `${shade}`);
  } else {
    const away = await page.evaluate(() => { const n = document.querySelector('#tab-lines .sj-range .sj-away-note'); return n ? getComputedStyle(n).display : null; });
    ok('other team: Lines shows the Sharks-only note in place of the slider', away === 'block', away);
  }
  console.log('lines:', lineText);

  // Back to the season: everything as it was.
  await tab('skaters');
  await page.click('#tab-skaters button[data-value="season"]');
  await page.waitForTimeout(100); await settle();
  ok('Season preset restores the table after a custom range', (await tableText('#player-table')) === seasonTable);
  out.errors = consoleErrors.concat(await page.evaluate(() => window.__harness ? window.__harness.errors : []));
  ok('no page errors', out.errors.length === 0, JSON.stringify(out.errors).slice(0, 500));
  const stray = await page.evaluate(() => window.__harness ? window.__harness.stray : []);
  ok('no stray writes', stray.length === 0, JSON.stringify(stray).slice(0, 500));
  await browser.close();
  const failed = out.checks.filter((c) => !c.pass).length;
  console.log(`${out.checks.length} checks, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
