  // ----- The team picker -----
  // The Sharks' data files are the dashboard's own. Each other team's tables are in one file, team<ABBREV>, built
  // each morning with the Sharks' files and loaded only once that team is picked. While one is, every calculation
  // that reads a Sharks file reads that team's table instead: this file records each calculation as the page
  // declares it and declares it again with its inputs swapped (pickedGames for games, and so on), and a drawing that
  // reads a Sharks file directly gets the same swap. The parts built from both teams' NHL shift charts (line
  // matchups, each line's games, on-ice shot maps by skater) are the Sharks' only for now, and so are past seasons.
  // It loads before calcs.js, so that every calculation is declared through it.
  const HOME = 'SJS';
  // Abbreviation, place and name as the NHL gives them, and the time zone of the team's home games.
  const TEAMS = [
    ['ANA', 'Anaheim', 'Ducks', 'America/Los_Angeles'], ['BOS', 'Boston', 'Bruins', 'America/New_York'],
    ['BUF', 'Buffalo', 'Sabres', 'America/New_York'], ['CGY', 'Calgary', 'Flames', 'America/Edmonton'],
    ['CAR', 'Carolina', 'Hurricanes', 'America/New_York'], ['CHI', 'Chicago', 'Blackhawks', 'America/Chicago'],
    ['COL', 'Colorado', 'Avalanche', 'America/Denver'], ['CBJ', 'Columbus', 'Blue Jackets', 'America/New_York'],
    ['DAL', 'Dallas', 'Stars', 'America/Chicago'], ['DET', 'Detroit', 'Red Wings', 'America/Detroit'],
    ['EDM', 'Edmonton', 'Oilers', 'America/Edmonton'], ['FLA', 'Florida', 'Panthers', 'America/New_York'],
    ['LAK', 'Los Angeles', 'Kings', 'America/Los_Angeles'], ['MIN', 'Minnesota', 'Wild', 'America/Chicago'],
    ['MTL', 'Montréal', 'Canadiens', 'America/Toronto'], ['NSH', 'Nashville', 'Predators', 'America/Chicago'],
    ['NJD', 'New Jersey', 'Devils', 'America/New_York'], ['NYI', 'New York', 'Islanders', 'America/New_York'],
    ['NYR', 'New York', 'Rangers', 'America/New_York'], ['OTT', 'Ottawa', 'Senators', 'America/Toronto'],
    ['PHI', 'Philadelphia', 'Flyers', 'America/New_York'], ['PIT', 'Pittsburgh', 'Penguins', 'America/New_York'],
    ['SJS', 'San Jose', 'Sharks', 'America/Los_Angeles'], ['SEA', 'Seattle', 'Kraken', 'America/Los_Angeles'],
    ['STL', 'St. Louis', 'Blues', 'America/Chicago'], ['TBL', 'Tampa Bay', 'Lightning', 'America/New_York'],
    ['TOR', 'Toronto', 'Maple Leafs', 'America/Toronto'], ['UTA', 'Utah', 'Mammoth', 'America/Denver'],
    ['VAN', 'Vancouver', 'Canucks', 'America/Vancouver'], ['VGK', 'Vegas', 'Golden Knights', 'America/Los_Angeles'],
    ['WSH', 'Washington', 'Capitals', 'America/New_York'], ['WPG', 'Winnipeg', 'Jets', 'America/Winnipeg'],
  ];
  const BY = Object.fromEntries(TEAMS.map(([code, place, name, zone]) => [code, {
    code, place, name, zone, full: `${place} ${name}`, possessive: name.endsWith('s') ? `${name}'` : `${name}'s`,
  }]));
  // The Sharks files each team's file has a table for, and the ones built from shift charts, which it lacks.
  const TABLES = ['games', 'skaters', 'goalies', 'lines', 'skaterGames', 'goalieGames', 'edge', 'shots', 'shotGames',
    'shotSkaters', 'specialGames', 'schedule'];
  const SHIFT_ONLY = ['competition', 'lineGames'];
  const pickedId = (id) => `picked${id[0].toUpperCase()}${id.slice(1)}`;
  const SWAP = new Map([...TABLES, ...SHIFT_ONLY].map((id) => [id, pickedId(id)]));
  const UNSWAP = new Map([...SWAP].map(([a, b]) => [b, a]));

  const realCalc = dash.calc, realData = dash.data, realDraw = dash.draw;
  const picked = () => {
    const t = String(dash.params().team || '').toUpperCase();
    return BY[t] ? t : HOME;
  };
  let shown = picked(); // the team the calculations are declared for now

  // A Sharks text in another team's words, for calculations' titles and descriptions.
  const rename = (text, team = shown) => {
    if (typeof text !== 'string' || team === HOME) return text;
    const t = BY[team];
    return text.replace(/San Jose Sharks/g, t.full).replace(/San Jose/g, t.place).replace(/\bSharks'/g, t.possessive)
      .replace(/\bSharks\b/g, t.name).replace(/\bShark\b/g, `${t.name} player`);
  };
  const swap = (id) => (shown !== HOME && SWAP.has(id) ? SWAP.get(id) : id);
  // Past seasons' versions are the Sharks' only: the page reads them only while the Sharks are picked.
  const forShown = (id, spec) => (shown === HOME || /Past$/.test(id) || !spec || !Array.isArray(spec.inputs) ? spec : {
    ...spec, title: rename(spec.title), description: rename(spec.description), inputs: spec.inputs.map(swap),
  });
  const declared = new Map();
  dash.calc = (id, spec) => {
    declared.set(id, spec);
    realCalc(id, forShown(id, spec));
  };
  dash.data = (id) => realData(swap(id));

  // Each team's file: its tables, each as column names and then one list of values per row.
  for (const [code] of TEAMS) {
    if (code === HOME) continue;
    dash.loader(`team${code}`, {
      description: "Turns the team's file (for each table, its column names, then one list of values per row) back into rows, one list per table. No value changes.",
      fn: ({ answer }) => ({
        data: Object.fromEntries(Object.entries(answer.tables).map(([name, t]) => [name, t.rows.map((r) => Object.fromEntries(t.columns.map((c, i) => [c, r[i]])))])),
        meta: answer.meta,
      }),
    });
  }
  // The picked team's tables, one calculation each, declared for the team picked.
  const declarePicked = (team) => {
    const t = BY[team];
    for (const id of TABLES) {
      realCalc(pickedId(id), {
        title: `${t.full}: ${id}`,
        description: `The ${id} table of the ${t.full}' file (team${team}), read in place of the Sharks' ${id} file while the ${t.name} are picked. Built the same way, from the same sources.`.replace(`${t.full}' file`, t.full.endsWith('s') ? `${t.full}' file` : `${t.full}'s file`),
        inputs: [`team${team}`],
        fn: (file) => file[id] || [],
      });
    }
    for (const id of SHIFT_ONLY) {
      realCalc(pickedId(id), {
        title: `${t.full}: ${id} (Sharks only for now)`,
        description: `No rows. The ${id} file is built from both teams' NHL shift charts in every game, which this dashboard reads for the Sharks only for now.`,
        inputs: [],
        fn: () => [],
      });
    }
  };
  if (shown !== HOME) declarePicked(shown);
  // Declare every calculation again for the team picked now.
  const retarget = (team) => {
    if (team === shown) return;
    shown = team;
    if (team !== HOME) declarePicked(team);
    for (const [id, spec] of declared) if (!/Past$/.test(id)) realCalc(id, forShown(id, spec));
  };

  // A drawing whose element names a Sharks file in data-source names the picked team's table instead, and back.
  const markTeam = (el) => {
    const src = el && el.dataset ? el.dataset.source : '';
    if (!src || el.hasAttribute('data-team-fixed')) return;
    const next = src.split(' ').map((s) => swap(UNSWAP.get(s) || s)).join(' ');
    if (next !== src) el.dataset.source = next;
  };
  const wrap = (fn) => (el, ...rest) => { markTeam(el); return fn(el, ...rest); };
  dash.draw = (name, spec) => {
    if (spec === undefined || spec === null) return realDraw(name, spec);
    if (typeof spec === 'function') return realDraw(name, wrap(spec));
    return realDraw(name, { ...spec, ...(spec.mount ? { mount: wrap(spec.mount) } : {}), ...(spec.update ? { update: wrap(spec.update) } : {}) });
  };

  // Before each round of drawings: declare for the team picked, mark the page while another team is picked (its
  // style sheet then shows a note in place of each part marked data-shift), and keep the season on this one.
  dash.onData(() => {
    const team = picked();
    retarget(team);
    const home = team === HOME;
    for (const el of document.querySelectorAll('.sj')) el.classList.toggle('sj-away', !home);
    for (const el of document.querySelectorAll('#season-pick')) {
      el.disabled = !home;
      el.title = home ? '' : 'Past seasons are for the Sharks only.';
    }
    if (!home && dash.params().season) dash.setParams({ season: '' });
  });

  window.sjTeam = {
    HOME,
    code: picked,
    isHome: () => picked() === HOME,
    info: (code) => BY[code || picked()] || BY[HOME],
    text: (s) => rename(s, picked()),
    // The Sharks' own file, whichever team is picked (for when the files were built, which only it records).
    homeData: realData,
  };

  dash.draw('teamPick', (sel) => {
    const team = picked();
    if (!sel.options.length) {
      const others = document.createElement('optgroup');
      others.label = 'Other teams';
      others.append(...TEAMS.filter(([c]) => c !== HOME).sort((a, b) => `${a[1]} ${a[2]}`.localeCompare(`${b[1]} ${b[2]}`))
        .map(([c]) => new Option(BY[c].full, c)));
      sel.replaceChildren(new Option(BY[HOME].full, HOME), others);
    }
    sel.value = team;
    sel.onchange = () => dash.setParams({ team: sel.value === HOME ? '' : sel.value, season: '' });
  });
  // The picked team's name, place or full name (data-part "name", "place", "full" or "possessive").
  dash.draw('teamName', (el) => {
    el.textContent = BY[picked()][el.dataset.part || 'name'] || BY[picked()].name;
  });
