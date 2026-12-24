#!/usr/bin/env python3
"""Build news.json, the News tab's posts and articles.

    python3 -I build_news.py OUT_DIR

Reads Sharks reporters' public Bluesky posts (public.api.bsky.app, no login) and San Jose Hockey Now's RSS feed
(sanjosehockeynow.com), keeps the last DAYS days, and writes one compact file, newest first. It keeps a short excerpt of each
with a link to the original, never the whole article. Replies and reposts are left out, and so is a post that only links to
an article already in the list. `topic` comes from keyword rules (TOPICS); `live` marks posts made during a Sharks game.
A source that fails is skipped and named in the file's meta; if every source fails, nothing is written and it exits 1.
"""
import datetime as dt
import email.utils
import html
import json
import os
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET

DAYS = 10
MAX_ITEMS = 200
EXCERPT = 240
BSKY = 'https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed?filter=posts_no_replies&limit=100&actor='
# Handle, name shown, outlet shown.
ACCOUNTS = [
    ('shengpeng.bsky.social', 'Sheng Peng', 'San Jose Hockey Now'),
    ('real-max-miller.bsky.social', 'Max Miller', 'Sharks Hockey Digest'),
    ('nbcssharks.bsky.social', 'NBC Sports California', 'Sharks broadcaster'),
    ('gosharks.bsky.social', 'LetsGoSharks', 'Fan site'),
]
RSS = 'https://sanjosehockeynow.com/feed/'
SCHEDULE = 'https://api-web.nhle.com/v1/club-schedule-season/SJS/now'
# Puck drop to about the final horn; coaches' post-game quotes come after it.
GAME_LENGTH = dt.timedelta(hours=2, minutes=55)
# The first that matches wins, so an injury that leads to a call-up reads as an injury.
TOPICS = [
    ('Injuries', r"injur|\bIR\b|\bLTIR\b|day-to-day|week-to-week|\bout for\b|upper[- ]body|lower[- ]body|scratch|evaluated|ruled out|return(?:s|ed)? to practice|non-contact|concussion|surgery|timeline"),
    ('Roster moves', r"\btrad(?:e|es|ed|ing)\b|recall|call(?:ed|s)?[- ]up|\bassign|reassign|waiver|\bsign(?:s|ed|ing)?\b|contract|extension|\bloan"),
    ('Lineup', r"\blines (?:in|at|for|from) |line rushes|d-pairs|pairings|preview/lines|lineup|starting goalie|\bstarts? in (?:net|goal)|morning skate|in net\b"),
]


def get(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (compatible; feed-reader)'})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read()


def when(text):
    return dt.datetime.fromisoformat(text.replace('Z', '+00:00')).astimezone(dt.timezone.utc)


def clean(text):
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', text or ''))).strip()


def excerpt(text):
    if len(text) <= EXCERPT:
        return text
    return text[:EXCERPT].rsplit(' ', 1)[0].rstrip(' ,.;:') + '…'


def topic(text):
    return next((name for name, rule in TOPICS if re.search(rule, text, re.I)), '')


def key(url):
    return re.sub(r'^https?://(www\.)?|[?#].*$|/+$', '', url or '')


def articles():
    out = []
    for it in ET.fromstring(get(RSS)).iter('item'):
        link = (it.findtext('link') or '').strip()
        title = clean(it.findtext('title'))
        # The feed's summary ends with a line naming the site; drop it.
        body = re.sub(r'\s*The post .* appeared first on .*$', '', clean(it.findtext('description')))
        if link.startswith('https://') and title:
            out.append({'at': email.utils.parsedate_to_datetime(it.findtext('pubDate')).astimezone(dt.timezone.utc), 'kind': 'article',
                        'source': clean(it.findtext('{http://purl.org/dc/elements/1.1/}creator')) or 'San Jose Hockey Now', 'outlet': 'San Jose Hockey Now',
                        'title': title, 'text': excerpt(body), 'url': link})
    return out


def posts(handle, name, outlet, have):
    out = []
    for x in json.loads(get(BSKY + handle))['feed']:
        if 'reason' in x or 'reply' in x['post']['record']:
            continue
        p = x['post']
        card = ((p.get('embed') or {}).get('external') or (((p.get('embed') or {}).get('media') or {}).get('external')) or {})
        links = [card.get('uri')] + [f.get('uri') for facet in p['record'].get('facets') or [] for f in facet.get('features') or []]
        links = [u for u in links if u and u.startswith('https://')]
        # Bluesky shortens a link's text; the link itself is on the card or the post. Hashtags after the last sentence go too.
        text = re.sub(r'\s*(?:https?://)?(?:www\.)?[\w.-]+\.[a-z]{2,}/\S*(?:\.\.\.|…)?', '', clean(p['record'].get('text')))
        text = re.sub(r'(?<=[.!?…"”’)])(?:\s*#\w+)+$', '', text)
        text = text.replace('#SJSharks', 'Sharks').replace('#SeaKraken', 'Kraken').strip()
        if any(key(u) in have for u in links):
            continue
        # The feed holds only its last ten articles; older ones come from the posts that link to them.
        link = card.get('uri') or ''
        title = re.sub(r'\s*\|\s*San Jose Hockey Now$', '', clean(card.get('title')))
        if title.startswith('http'):  # Bluesky had no title for the page: the post's own words name it
            title = text
        if link.startswith('https://sanjosehockeynow.com/') and title:
            have.add(key(link))
            out.append({'at': when(p['record']['createdAt']), 'kind': 'article', 'source': name, 'outlet': 'San Jose Hockey Now',
                        'title': title, 'text': excerpt(clean(card.get('description'))), 'url': link})
            continue
        if not text:
            continue
        out.append({'at': when(p['record']['createdAt']), 'kind': 'post', 'source': name, 'outlet': outlet, 'title': '', 'text': excerpt(text),
                    'url': f"https://bsky.app/profile/{handle}/post/{p['uri'].rsplit('/', 1)[1]}"})
    return out


def main():
    out_dir = sys.argv[1]
    now = dt.datetime.now(dt.timezone.utc)
    items, failed = [], []

    def take(name, fn):
        try:
            got = fn()
            items.extend(got)
            print(f'{name}: {len(got)} read')
        except Exception as e:  # one source down must not lose the others
            failed.append(name)
            print(f'{name}: skipped ({e})')

    take('San Jose Hockey Now', articles)
    have = {key(a['url']) for a in items}
    for handle, name, outlet in ACCOUNTS:
        take(name, lambda: posts(handle, name, outlet, have))
    if not items:
        sys.exit('No source could be read: nothing written.')
    try:
        starts = [when(g['startTimeUTC']) for g in json.loads(get(SCHEDULE))['games']]
    except Exception as e:
        starts = []
        print(f'schedule: skipped, no post is marked as in-game ({e})')
    items = sorted((i for i in items if now - dt.timedelta(days=DAYS) <= i['at'] <= now), key=lambda i: i['at'], reverse=True)[:MAX_ITEMS]
    columns = ['at', 'kind', 'source', 'outlet', 'topic', 'live', 'title', 'text', 'url']
    rows = []
    for i in items:
        live = i['kind'] == 'post' and any(s <= i['at'] <= s + GAME_LENGTH for s in starts)
        rows.append([i['at'].strftime('%Y-%m-%dT%H:%M:%SZ'), i['kind'], i['source'], i['outlet'], topic(f"{i['title']} {i['text']}"), int(live), i['title'], i['text'], i['url']])
    meta = [{'label': 'Checked', 'value': now.strftime('%Y-%m-%dT%H:%M:%SZ')}, {'label': 'Not reached', 'value': ', '.join(failed)}]
    os.makedirs(out_dir, exist_ok=True)
    with open(os.path.join(out_dir, 'news.json'), 'w', encoding='utf-8') as f:
        json.dump({'columns': columns, 'rows': rows, 'meta': meta}, f, ensure_ascii=False, separators=(',', ':'))
    print(f'news: {len(rows)} rows, {sum(r[5] for r in rows)} during games')


if __name__ == '__main__':
    main()
