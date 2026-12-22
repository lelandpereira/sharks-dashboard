  // ===== The game range: which of the season's games the Skaters, Goalies and Lines tabs add up =====
  // Two handles on one track pick the first and last team game; Season and Last 10 are presets. One range serves all
  // three tabs. It is the page's own, not a link setting: moving it re-runs no calculation, and it goes back to the
  // whole season on reload or when the season or team changes. Season and Last 10 show the calculations' own rows,
  // so their numbers are the same as before the slider. Any other range is added up here from the per-game files
  // the tabs already load, with the calculations' own code (window.sjCalc). Those numbers have no row in a
  // calculation, so they carry no data marks.
  const SJ = window.sj;
  const S = window.sjSeason;
  const C = window.sjCalc;
  const { DASH, node } = SJ;
  const LAST = 10;
  // null: the whole season. { last }: the team's last games. { from, to, toEnd }: picked on the slider.
  let want = null;

  const day = (v) => d3.utcFormat('%b %-d')(new Date(`${v}T00:00:00Z`));
  const gameList = () => {
    const d = S.data('gameList');
    return d.status === 'ok' && Array.isArray(d.data) ? d.data : null;
  };
  // The range now, in team game numbers (both ends included), kept inside the games played so far.
  const span = () => {
    const games = gameList();
    if (!games || !games.length) return null;
    const N = games.length;
    let from = 1;
    let to = N;
    if (want && want.last) from = Math.max(1, N - want.last + 1);
    else if (want) {
      to = want.toEnd ? N : Math.min(Math.max(1, want.to), N);
      from = Math.min(Math.max(1, want.from), to);
    }
    const mode = from === 1 && to === N ? 'season' : to === N && from === N - LAST + 1 ? 'last10' : 'range';
    return { from, to, N, mode, games };
  };
  const modeNow = () => span()?.mode ?? 'season';
  const label = (s) => `games ${s.from}–${s.to} (${day(s.games[s.from - 1].date)} – ${day(s.games[s.to - 1].date)})`;
  // How a note names the range: "season to date", "the team's last 10 games", "games 12–25 (Nov 3 – Dec 1)".
  const words = (s = span()) => (!s || s.mode === 'season' ? 'season to date' : s.mode === 'last10' ? `the team's last ${LAST} games` : label(s));

  // ----- Adding up a range -----
  // Results are kept until the data, the page's settings or the range change: dragging asks for the same range
  // many times over.
  let epoch = 0;
  const memo = new Map();
  const cached = (key, fn) => {
    const k = `${epoch}|${JSON.stringify(dash.params())}|${key}`;
    if (!memo.has(k)) {
      if (memo.size > 60) memo.clear();
      memo.set(k, fn());
    }
    return memo.get(k);
  };
  const pastShown = () => S.pick('players') !== 'players';
  // A file as the calculations take it: [this season's rows, past seasons' rows], one of the two empty.
  const pair = (id) => {
    const past = pastShown();
    const d = dash.data(past ? `${id}Archive` : id);
    if (d.status !== 'ok' || !Array.isArray(d.data)) return null;
    return past ? [[], d.data] : [d.data, []];
  };
  const shownSeason = () => {
    const g = dash.data('games');
    return String(dash.params().season || '') || (g.status === 'ok' && g.data[0] ? String(g.data[0].season) : '');
  };
  // One season's rows of a file.
  const seasonRows = (id) => cached(`rows|${id}`, () => {
    const p = pair(id);
    if (!p) return null;
    const season = shownSeason();
    return p[0].concat(p[1]).filter((r) => String(r.season) === season);
  });
  const idsOf = (s) => new Set(s.games.slice(s.from - 1, s.to).map((g) => String(g.gameId)));
  const round = (x, dp) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 10 ** dp) / 10 ** dp);
  const share = (f, a) => (f + a > 0 ? Math.round((1000 * f) / (f + a)) / 10 : null);

  // Skaters: the players calc's own code over the range (window 'range'), with the same shrinkage, and each stat's
  // change against the rest of the season.
  const skaterRange = (s) => cached(`sk|${s.from}|${s.to}`, () => {
    const sk = pair('skaters');
    const sg = pair('skaterGames');
    const gm = pair('games');
    const ed = pair('edge');
    const kv = dash.data('kValues');
    const pr = S.data('priors');
    if (!sk || !sg || !gm || kv.status !== 'ok' || pr.status !== 'ok') return null;
    const p = dash.params();
    return C.playersOf(p.xg === 'adj', p.season, sk[0], sk[1], sg[0], sg[1], gm[0], gm[1], ed ? ed[0] : [], ed ? ed[1] : [], kv.data, pr.data, [{ window: 'range', from: s.from, to: s.to }])
      .filter((r) => r.window === 'range').map((r) => Object.assign(r, { range: true }));
  });
  const skaters = (rows) => {
    const s = span();
    if (!s || s.mode === 'season') return rows.filter((p) => p.window === 'season');
    if (s.mode === 'last10') return rows.filter((p) => p.window === 'last10');
    return skaterRange(s);
  };
  // PDO watch over the range: the pdoWatch calc's code on the range's skater rows (null for the season: the calc's own).
  const pdo = () => {
    const s = span();
    if (!s || s.mode === 'season') return null;
    return cached(`pdo|${s.from}|${s.to}`, () => {
      const pl = S.data('players');
      const lg = pair('leagueSkaters');
      if (pl.status !== 'ok' || !lg) return null;
      const rows = skaters(pl.data);
      if (!rows) return null;
      const win = s.mode === 'last10' ? 'last10' : 'range';
      return C.pdoWatchOf(dash.params().season, rows, lg[0], lg[1], pastShown() ? [] : (pair('games') || [[]])[0], win)
        .map((r) => Object.assign(r, { range: true }));
    });
  };

  // Goalies: the goalie table's numbers over the range, from each goalie's game log. The 90% luck range comes from the
  // shot file (the same sum of xG × (1 − xG) the season's uses, over the shots faced in these games). The goalie
  // game logs have no 5-on-5 or high-danger split, so those two columns are the season's only.
  const signed = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}`;
  const goalieRange = (s) => cached(`g|${s.from}|${s.to}`, () => {
    const gg = seasonRows('goalieGames');
    if (!gg) return null;
    const ids = idsOf(s);
    const shots = seasonRows('shots');
    const vari = new Map();
    for (const sh of shots || []) {
      if (!sh.goalie || !ids.has(String(sh.gameId))) continue;
      vari.set(sh.goalie, (vari.get(sh.goalie) || 0) + sh.xg * (1 - sh.xg));
    }
    const by = new Map();
    for (const g of gg) {
      if (!ids.has(String(g.gameId))) continue;
      if (!by.has(g.playerId)) by.set(g.playerId, { name: g.name, gp: 0, icetime: 0, xGoals: 0, goals: 0, ongoal: 0 });
      const t = by.get(g.playerId);
      t.gp += 1;
      for (const k of ['icetime', 'xGoals', 'goals', 'ongoal']) t[k] += g[k];
    }
    const out = [];
    for (const [playerId, t] of by) {
      const gsax = t.xGoals - t.goals;
      const half = shots && vari.has(playerId) ? 1.645 * Math.sqrt(vari.get(playerId)) : null;
      out.push({
        playerId,
        rangeKey: `${playerId}-range`,
        range: true,
        name: t.name,
        gp: t.gp,
        sv: t.ongoal > 0 ? round(1 - t.goals / t.ongoal, 3) : null,
        sv5: null,
        gsax: round(gsax, 1),
        gsaxLo: half == null ? null : round(gsax - half, 1),
        gsaxHi: half == null ? null : round(gsax + half, 1),
        gsaxLuck: half == null ? null : round(half, 1),
        gsaxRange: half == null ? '' : `${signed(gsax - half)} to ${signed(gsax + half)}`,
        gsaxVerdict: half == null ? '' : gsax - half > 0 ? 'above average beyond luck' : gsax + half < 0 ? 'below average beyond luck' : 'within luck of average',
        gsax60: t.icetime > 0 ? round((gsax * 3600) / t.icetime, 2) : null,
        hdgsax: null,
      });
    }
    return out.sort((a, b) => b.gp - a.gp);
  });
  // Each goalie's games in the range, the running total starting from zero at the range's first game.
  const goalieTrend = (s) => cached(`gt|${s.from}|${s.to}`, () => {
    const gg = seasonRows('goalieGames');
    if (!gg) return null;
    const num = new Map(s.games.map((g) => [String(g.gameId), g.n]));
    const running = new Map();
    return gg.filter((g) => { const n = num.get(String(g.gameId)); return n >= s.from && n <= s.to; })
      .sort((a, b) => a.gameDate.localeCompare(b.gameDate)).map((g) => {
        const saved = g.xGoals - g.goals;
        const total = (running.get(g.playerId) ?? 0) + saved;
        running.set(g.playerId, total);
        return { rowId: `${g.playerId}-${g.gameId}-range`, range: true, playerId: g.playerId, name: g.name, n: num.get(String(g.gameId)), date: g.gameDate, opponent: g.opponent, gsaxGame: round(saved, 2), gsaxTotal: round(total, 1), shots: g.ongoal, goals: g.goals };
      });
  });
  const custom = () => { const s = span(); return s && s.mode !== 'season' ? s : null; };

  // Lines: each unit's 5-on-5 minutes, shot attempts, expected goals and goals over the range, from its games
  // together (both teams' NHL shift charts, so the Sharks only). The season's rows are MoneyPuck's.
  const unitRange = (s, units) => cached(`u|${s.from}|${s.to}`, () => {
    if (!sjTeam.isHome()) return null;
    const lg = seasonRows('lineGames');
    const kv = dash.data('kValues');
    if (!lg || !lg.length || kv.status !== 'ok') return null;
    const ids = idsOf(s);
    const adj = dash.params().xg === 'adj';
    const sums = new Map();
    for (const r of lg) {
      if (!ids.has(String(r.gameId))) continue;
      if (!sums.has(r.lineId)) sums.set(r.lineId, { min: 0, attF: 0, attA: 0, xgF: 0, xgA: 0, xgRawF: 0, xgRawA: 0, gF: 0, gA: 0 });
      const t = sums.get(r.lineId);
      for (const k of Object.keys(t)) t[k] += k === 'min' ? r.minutes : r[k];
    }
    const kOf = (unit) => kv.data.find((r) => r.metric === 'xgf' && r.xg === (adj ? 'adj' : 'raw') && r.pos === (unit === 'pairing' ? 'D' : 'F'));
    return units.map((u) => {
      const t = sums.get(u.lineId) || { min: 0, attF: 0, attA: 0, xgF: 0, xgA: 0, xgRawF: 0, xgRawA: 0, gF: 0, gA: 0 };
      const xgf = adj ? share(t.xgF, t.xgA) : share(t.xgRawF, t.xgRawA);
      const k = kOf(u.unit);
      const w = k && t.min > 0 ? t.min / (t.min + k.k) : null;
      const shr = adj && w != null && xgf != null ? w * xgf + (1 - w) * 50 : null;
      const half = k ? 1.645 * Math.sqrt(k.sigma2 / (t.min + k.k)) : null;
      return {
        lineId: u.lineId,
        unit: u.unit,
        name: u.name,
        memberIds: u.memberIds,
        range: true,
        toi: Math.round(t.min),
        cf: share(t.attF, t.attA),
        xgf,
        xgfOther: adj ? share(t.xgRawF, t.xgRawA) : share(t.xgF, t.xgA),
        xgfShr: shr == null ? null : round(shr, 1),
        xgfLo: shr == null ? null : round(shr - half, 1),
        xgfHi: shr == null ? null : round(shr + half, 1),
        reliability: w == null ? null : round(w, 2),
        scf: null,
        goalsFor: t.gF,
        goalsAgainst: t.gA,
      };
    });
  });

  // ----- The control -----
  const GOALIE_DRAWS = ['goalieLegend', 'goalieChart', 'goalieRows', 'goalieShotPick', 'goalieShotMap'];
  const draws = () => ['rangeSlider', 'rangeWords'].concat(SJ.playerDraws || [], GOALIE_DRAWS, SJ.lineDraws ? SJ.lineDraws() : []);
  // Presets pressed to match the range, and the notes for a range other than the season shown or hidden.
  const sync = () => {
    const m = modeNow();
    document.querySelectorAll('.sj-seg[data-group="gamerange"] button[data-value]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.value === m)));
    // data-ranged="home": about the games the dashboard has both teams' shift charts for (the Sharks only).
    const home = sjTeam.isHome();
    document.querySelectorAll('[data-ranged]').forEach((n) => { n.hidden = m === 'season' || (n.dataset.ranged === 'home' && !home); });
  };
  let queued = false;
  // Redraw at most once a frame while a handle is dragged. Drawings on hidden tabs wait until shown.
  const redraw = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      sync();
      draws().forEach((n) => S.draw(n));
    });
  };
  window.sjSegDraws = Object.assign(window.sjSegDraws || {}, { gamerange: [] });
  document.querySelectorAll('.sj-seg[data-group="gamerange"]').forEach((seg) => {
    seg.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-value]');
      if (!b) return;
      want = b.dataset.value === 'last10' ? { last: LAST } : null;
      redraw();
    });
  });
  // A new season or team starts from the whole season again.
  let shownKey = null;
  dash.onData(() => {
    epoch += 1;
    const key = `${dash.params().team || ''}|${dash.params().season || ''}`;
    if (shownKey !== null && key !== shownKey && want) want = null;
    shownKey = key;
    sync();
  });

  S.draw('rangeSlider', {
    mount: (host) => {
      const box = node('div', 'sj-rs');
      const track = node('div', 'sj-rs-track');
      const fill = node('div', 'sj-rs-fill');
      track.append(fill);
      const handle = (name) => {
        const i = document.createElement('input');
        i.type = 'range';
        i.className = 'sj-rs-in';
        i.min = '1';
        i.step = '1';
        i.setAttribute('aria-label', name);
        return i;
      };
      const a = handle('First game');
      const b = handle('Last game');
      const val = node('span', 'sj-rs-val');
      box.append(track, a, b);
      host.append(box, val);
      const move = (which) => {
        const s = span();
        if (!s) return;
        let from = Number(a.value);
        let to = Number(b.value);
        // A handle stops at the other one.
        if (from > to) { if (which === 'a') from = to; else to = from; }
        want = { from, to, toEnd: to === s.N };
        redraw();
      };
      a.addEventListener('input', () => move('a'));
      b.addEventListener('input', () => move('b'));
      return { a, b, fill, val };
    },
    update: (host, m) => {
      const d = S.data('gameList');
      if (d.status === 'loading') return;
      host.classList.remove('dash-skeleton');
      const s = span();
      if (!s) {
        for (const i of [m.a, m.b]) i.disabled = true;
        m.val.textContent = d.status === 'ok' ? 'No games yet' : "Games didn't load";
        return;
      }
      for (const i of [m.a, m.b]) { i.max = String(s.N); i.disabled = s.N < 2; }
      m.a.value = String(s.from);
      m.b.value = String(s.to);
      // Both handles on one game: the one that can still move is on top.
      m.a.style.zIndex = s.from === s.to && s.to === s.N ? '3' : '';
      const at = (n) => (s.N > 1 ? ((n - 1) / (s.N - 1)) * 100 : 0);
      m.fill.style.left = `${at(s.from)}%`;
      m.fill.style.width = `${at(s.to) - at(s.from)}%`;
      const g = (n) => s.games[n - 1];
      const game = (n) => `game ${n}, ${day(g(n).date)} ${g(n).homeAway === 'home' ? 'vs' : 'at'} ${g(n).opponent}`;
      m.a.setAttribute('aria-valuetext', game(s.from));
      m.b.setAttribute('aria-valuetext', game(s.to));
      const n = s.to - s.from + 1;
      m.val.textContent = `${s.mode === 'season' ? `All ${n}` : n} ${n === 1 ? 'game' : 'games'}${s.mode === 'season' ? '' : ` (${s.from}–${s.to})`} · ${day(g(s.from).date)} – ${day(g(s.to).date)}`;
    },
  });
  // A note's words for the range. data-season gives its words for the whole season ("season to date" if none).
  S.draw('rangeWords', (el) => {
    const s = span();
    el.textContent = !s || s.mode === 'season' ? el.dataset.season || 'season to date' : `${el.dataset.pre || ''}${words(s)}`;
  });

  window.sjRange = {
    span,
    mode: modeNow,
    words,
    custom,
    // Skater rows for the range: the players calc's season or last-10 rows, or the range's own (null while loading).
    skaters,
    pdo,
    // The goalie table's and chart's rows for a range other than the season (null for the season: the calcs' own).
    goalies: () => { const s = custom(); return s ? goalieRange(s) : null; },
    goalieTrend: () => { const s = custom(); return s ? goalieTrend(s) : null; },
    // The game ids in the range, or null for the whole season.
    gameIds: () => { const s = custom(); return s ? idsOf(s) : null; },
    // Line and pairing rows for the range, or null where the season's rows stand (the season, other teams, no line games).
    units: (units) => { const s = custom(); return s ? unitRange(s, units) : null; },
  };
