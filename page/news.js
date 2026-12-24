  // ===== News: reporters' posts and articles, newest first =====
  // The news file is built by build_news.py, on its own schedule. A page can't read Bluesky itself, so Refresh starts that
  // task and the list redraws when its new file arrives.
  const { node, message, pressed } = window.sj;
  const CONNECTOR = 'Claude Code Remote';
  const TASK = ''; // the news refresh task's id (trig_...), set when the task is created
  const FRESH_MIN = 5; // checked this recently: nothing to refresh
  const GIVE_UP_MIN = 10;

  dash.loader('news', {
    description: 'Turns the file (its column names, then one list of values per row) back into rows. No value changes.',
    fn: ({ answer }) => ({ data: answer.rows.map((r) => Object.fromEntries(answer.columns.map((c, i) => [c, r[i]]))), columns: answer.columns, meta: answer.meta }),
  });
  window.sjSegDraws = Object.assign(window.sjSegDraws || {}, { newstopic: ['newsList'] });

  const metaOf = (label) => (dash.data('news').meta || []).find((m) => m.label === label)?.value || '';
  const checkedAt = () => { const t = Date.parse(metaOf('Checked')); return Number.isFinite(t) ? t : null; };
  const ago = (t) => {
    const m = Math.max(0, Math.round((Date.now() - t) / 60000));
    return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} hr ago` : `${Math.round(m / 1440)} days ago`;
  };

  // ----- Refresh -----
  let run = null; // { from: the check it replaces, started }
  let problem = '';
  let byHand = false; // the page can't start the task: offer its own page, which has a Run now button
  const FIX = {
    needs_reauth: 'Reconnect Claude Code Remote in claude.ai settings, then try again.',
    server_not_connected: "Claude doesn't offer this page the Claude Code Remote connector.",
    no_connectors: "This view can't use connectors.",
    not_in_manifest: 'This page is not allowed to start the refresh task.',
    consent_required: 'Refresh needs your permission. Press it again to allow it.',
    blocked_by_policy: 'Your settings block starting tasks from a page.',
  };
  const syncButton = () => {
    const t = checkedAt();
    const fresh = t !== null && Date.now() - t < FRESH_MIN * 60000;
    document.querySelectorAll('#news-refresh').forEach((b) => {
      b.disabled = !!run || fresh;
    });
  };
  dash.draw('newsStatus', (el) => {
    const d = dash.data('news');
    const t = checkedAt();
    if (run && t !== null && t !== run.from) run = null;
    if (run && Date.now() - run.started > GIVE_UP_MIN * 60000) { run = null; problem = "The refresh hasn't come back. Try again, or wait for the next hourly one."; }
    const missed = metaOf('Not reached');
    el.textContent = run ? 'Checking for new posts. They will show up here in a minute or so.'
      : problem || (d.status === 'ok' && t !== null ? `Checked ${ago(t)}${missed ? `, without ${missed}` : ''}` : '—');
    if (byHand && !run && TASK) {
      const a = node('a', 'sj-news-byhand', 'Open the refresh task');
      a.href = `https://claude.ai/code/routines/${TASK}`; a.target = '_blank'; a.rel = 'noopener noreferrer';
      el.append(' ', a, ' and press Run now.');
    }
    syncButton();
  });
  const tick = () => dash.draw('newsStatus');
  setInterval(tick, 30000);
  const start = async () => {
    if (run) return;
    problem = '';
    byHand = false;
    run = { from: checkedAt(), started: Date.now() };
    tick();
    try {
      const mcp = await claude.use('mcp');
      if (!mcp) throw { code: 'no_connectors' };
      await mcp.callTool(CONNECTOR, 'fire_trigger', { trigger_id: TASK });
    } catch (err) {
      // No answer in time doesn't mean the task didn't start: keep waiting for its file.
      if (err?.code === 'server_unavailable') return;
      run = null;
      problem = FIX[err?.code] || "The refresh didn't start. Try again in a minute.";
      byHand = ['server_not_connected', 'no_connectors', 'not_in_manifest', 'blocked_by_policy'].includes(err?.code);
      tick();
    }
  };
  document.querySelectorAll('#news-refresh').forEach((b) => b.addEventListener('click', start));

  // ----- The list -----
  let from = '';
  dash.draw('newsSource', (sel) => {
    const d = dash.data('news');
    const names = d.status === 'ok' ? [...new Set(d.data.map((r) => r.source))].sort() : [];
    if (!names.includes(from)) from = '';
    sel.replaceChildren(new Option('Everyone', ''), ...names.map((n) => new Option(n, n)));
    sel.value = from;
    sel.onchange = () => { from = sel.value; dash.draw('newsList'); };
  });
  document.querySelectorAll('#news-live').forEach((c) => c.addEventListener('change', () => dash.draw('newsList')));

  const dayKey = (t) => t.toLocaleDateString('en-CA');
  const dayName = (t) => {
    const back = (k) => { const x = new Date(); x.setDate(x.getDate() - k); return dayKey(x); };
    return dayKey(t) === back(0) ? 'Today' : dayKey(t) === back(1) ? 'Yesterday' : t.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
  };
  const item = (r) => {
    const t = new Date(r.at);
    const li = node('li', 'sj-news-item');
    const by = node('div', 'sj-news-by');
    by.append(node('span', 'sj-news-who', r.source));
    by.append(node('span', 'sj-news-outlet', r.outlet));
    if (r.kind === 'article') by.append(node('span', 'sj-news-tag', 'Article'));
    if (r.topic) by.append(node('span', `sj-news-tag${r.topic === 'Injuries' ? ' sj-news-injury' : ''}`, r.topic));
    const body = node('div', 'sj-news-body');
    if (r.title) body.append(node('p', 'sj-news-title', r.title));
    if (r.text) body.append(node('p', r.title ? 'sj-news-sum' : 'sj-news-text', r.text));
    const time = node('time', 'sj-news-time', t.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }));
    time.dateTime = r.at;
    const row = node(/^https:\/\//.test(r.url) ? 'a' : 'div', 'sj-news-link');
    if (row.tagName === 'A') { row.href = r.url; row.target = '_blank'; row.rel = 'noopener noreferrer'; }
    row.append(time, by, body);
    li.append(row);
    return li;
  };
  dash.draw('newsList', (el) => {
    const d = dash.data('news');
    if (d.status === 'loading') return;
    el.classList.remove('dash-skeleton');
    if (d.status !== 'ok') return message(el, "The news didn't load.");
    const topic = pressed('newstopic', 'all');
    const live = document.querySelector('#news-live')?.checked;
    const rows = d.data.filter((r) => (topic === 'all' || (topic === 'articles' ? r.kind === 'article' : r.topic === topic))
      && (!from || r.source === from) && (live || !Number(r.live) || r.topic === 'Injuries'));
    if (!rows.length) return message(el, 'Nothing here in the last 10 days.');
    const days = d3.groups(rows, (r) => dayKey(new Date(r.at)));
    el.replaceChildren(...days.map(([, list]) => {
      const sec = node('div', 'sj-news-day');
      const ul = node('ul', 'sj-news-list');
      ul.append(...list.map(item));
      sec.append(node('h3', '', dayName(new Date(list[0].at))), ul);
      return sec;
    }));
  });
