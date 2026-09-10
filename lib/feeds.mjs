import { XMLParser, XMLValidator } from 'fast-xml-parser';

export const SOURCES = Object.freeze({
  youtube: 'https://www.youtube.com/feeds/videos.xml?channel_id=UCHl4MB8UalGLUydbWdBzG1Q',
  news: 'https://feeds.bbci.co.uk/sport/formula1/rss.xml',
  schedule: 'https://api.jolpi.ca/ergast/f1/current.json?limit=100',
  results: 'https://api.jolpi.ca/ergast/f1/current/drivers/hamilton/results.json?limit=100',
});
const TTL = 15 * 60 * 1000;
const MAX_STALE = 24 * 60 * 60 * 1000;
const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_', processEntities: true, parseTagValue: false });
const list = value => value == null ? [] : Array.isArray(value) ? value : [value];
const text = value => typeof value === 'string' ? value.trim().slice(0, 500) : '';
const iso = value => Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null;
const safeUrl = (value, domains) => {
  try { const u = new URL(value); return u.protocol === 'https:' && domains.some(d => u.hostname === d || u.hostname.endsWith(`.${d}`)) ? u.href : ''; } catch { return ''; }
};

export function parseFeed(xml, type) {
  if (!['youtube', 'news'].includes(type)) throw new Error('Unknown feed');
  if (xml.length > 2_000_000 || /<!DOCTYPE|<!ENTITY/i.test(xml) || XMLValidator.validate(xml) !== true) throw new Error('Invalid feed');
  const data = parser.parse(xml);
  if (type === 'youtube') {
    if (!data.feed) throw new Error('Missing Atom feed');
    return list(data.feed.entry).map(entry => {
      const videoId = text(entry['yt:videoId']);
      if (!/^[\w-]{11}$/.test(videoId)) return null;
      return { id: `youtube:${videoId}`, type, title: text(entry.title), publishedAt: iso(entry.published), source: 'Lewis Hamilton', url: `https://www.youtube.com/watch?v=${videoId}`, image: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` };
    }).filter(item => item?.title && item.publishedAt).slice(0, 6);
  }
  if (!data.rss?.channel) throw new Error('Missing RSS channel');
  return list(data.rss.channel.item).map(item => {
    const url = safeUrl(item.link, ['bbc.com', 'bbc.co.uk']);
    return { id: `news:${url}`, type, title: text(item.title), publishedAt: iso(item.pubDate), source: 'BBC Sport', url, image: '' };
  }).filter(item => item.url && item.title && item.publishedAt).slice(0, 9);
}

export function parseSchedule(data) {
  const table = data?.MRData?.RaceTable;
  if (!table || !Array.isArray(table.Races) || !/^\d{4}$/.test(String(table.season))) throw new Error('Invalid calendar');
  const races = table.Races.map(race => {
    const hasTime = /^\d{2}:\d{2}:\d{2}Z$/.test(race.time || '');
    const start = iso(`${race.date}T${hasTime ? race.time : '00:00:00Z'}`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(race.date) || !start || !race.raceName) return null;
    return { round: String(race.round), name: text(race.raceName), circuit: text(race.Circuit?.circuitName), country: text(race.Circuit?.Location?.country), date: race.date, start, hasTime };
  }).filter(Boolean).sort((a,b) => a.start.localeCompare(b.start));
  if (table.Races.length && !races.length) throw new Error('No valid races');
  return { season: String(table.season), races };
}

// Only fixed public sources are fetchable. This endpoint cannot act as an open proxy.
export function parseResults(data) {
  const table = data?.MRData?.RaceTable;
  if (!table || !Array.isArray(table.Races) || !/^\d{4}$/.test(String(table.season))) throw new Error('Invalid results');
  const results = {};
  for (const race of table.Races) {
    const result = race.Results?.find(item => item.Driver?.driverId === 'hamilton');
    if (!result || typeof result.status !== 'string') continue;
    const status = result.status;
    let label;
    if (status === 'Finished' || /^\+\d+ Laps?$/.test(status)) {
      if (!/^[1-9]\d*$/.test(String(result.position))) continue;
      label = `Finished P${result.position}`;
    } else if (/disqualified|excluded/i.test(status) || result.positionText === 'D') label = 'DSQ';
    else if (/did not start|did not qualify|did not prequalify|withdrawn|not started/i.test(status) || ['W','F'].includes(result.positionText)) label = 'DNS';
    else label = 'DNF';
    results[String(race.round)] = { label, status };
  }
  return { season: String(table.season), results };
}

export function createFeedService(fetcher = fetch, now = Date.now) {
  const memory = new Map();
  const pending = new Map();
  async function get(source) {
    const previous = memory.get(source);
    if (previous && now() - previous.time < TTL) return { ...previous.value, stale: false };
    if (pending.has(source)) return pending.get(source);
    const request = (async () => {
      try {
        const jsonSource = source === 'schedule' || source === 'results';
        const response = await fetcher(SOURCES[source], { signal: AbortSignal.timeout(10000), headers: { Accept: jsonSource ? 'application/json' : 'application/atom+xml, application/rss+xml, text/xml', 'User-Agent': 'LH44FanHub/1.0 (public fan project)' } });
        if (!response.ok) throw new Error(`Source returned ${response.status}`);
        const body = await response.text();
        if (body.length > 2_000_000) throw new Error('Feed too large');
        const parsed = source === 'schedule' ? parseSchedule(JSON.parse(body)) : source === 'results' ? parseResults(JSON.parse(body)) : parseFeed(body, source);
        const value = { ...(jsonSource ? parsed : { items: parsed }), fetchedAt: new Date(now()).toISOString() };
        memory.set(source, { time: now(), value });
        return { ...value, stale: false };
      } catch {
        if (previous && now() - previous.time < MAX_STALE) return { ...previous.value, stale: true };
        throw new Error(`${source} is unavailable`);
      }
    })();
    pending.set(source, request);
    try { return await request; } finally { pending.delete(source); }
  }
  return async function handle(request) {
    const path = new URL(request.url).pathname;
    if (!['/api/updates', '/api/schedule'].includes(path)) return Response.json({ error: 'Not found' }, { status: 404 });
    if (request.method !== 'GET') return Response.json({ error: 'Method not allowed' }, { status: 405, headers: { Allow: 'GET' } });
    const headers = { 'Cache-Control': 'public, max-age=60', 'X-Content-Type-Options': 'nosniff' };
    if (path === '/api/schedule') {
      try {
        const [calendar, results] = await Promise.allSettled([get('schedule'), get('results')]);
        if (calendar.status === 'rejected') throw new Error('Calendar unavailable');
        const data = calendar.value;
        const matching = results.status === 'fulfilled' && results.value.season === data.season;
        return Response.json({ ...data, races: data.races.map(race => ({ ...race, result: matching ? results.value.results[race.round] ?? null : null })), resultsAvailable: matching, resultsStale: matching && results.value.stale, resultsFetchedAt: matching ? results.value.fetchedAt : null }, { headers });
      }
      catch { return Response.json({ error: 'Race calendar temporarily unavailable' }, { status: 503, headers: { 'Cache-Control': 'no-store' } }); }
    }
    const sources = ['youtube', 'news'];
    const results = await Promise.allSettled(sources.map(get));
    const items = results.flatMap(result => result.status === 'fulfilled' ? result.value.items : []);
    const status = Object.fromEntries(results.map((result,i) => [sources[i], result.status === 'fulfilled' ? { available: true, stale: result.value.stale, fetchedAt: result.value.fetchedAt } : { available: false, stale: false }]));
    return Response.json({ items, sources: status, checkedAt: new Date(now()).toISOString() }, { status: results.every(r => r.status === 'rejected') ? 503 : 200, headers: items.length ? headers : { 'Cache-Control': 'no-store' } });
  };
}
export const handleApi = createFeedService();
