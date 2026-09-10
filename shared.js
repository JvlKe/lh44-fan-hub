// Shared, pure helpers: no DOM or runtime dependencies.
export async function fetchWithTimeout(url, options = {}, timeout = 15000, fetcher = fetch) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try { return await fetcher(url, { ...options, signal: controller.signal }); }
  finally { clearTimeout(timer); }
}
export function raceState(race, now = Date.now()) {
  if (!race.hasTime) return race.date < new Date(now).toISOString().slice(0, 10) ? 'past' : 'unconfirmed';
  const start = Date.parse(race.start);
  if (now < start) return 'upcoming';
  // This is time-based, never a claim that a race has officially finished.
  return now < start + 3 * 60 * 60 * 1000 ? 'race-window' : 'past';
}
export function countdownParts(start, now = Date.now()) {
  const total = Math.max(0, Math.floor((Date.parse(start) - now) / 1000));
  return [Math.floor(total / 86400), Math.floor(total % 86400 / 3600), Math.floor(total % 3600 / 60), total % 60];
}
export function validItem(item) {
  if (!item || !['youtube','news'].includes(item.type) || typeof item.title !== 'string' || typeof item.id !== 'string' || !Number.isFinite(Date.parse(item.publishedAt))) return false;
  try {
    const url = new URL(item.url);
    const domains = item.type === 'youtube' ? ['www.youtube.com'] : ['www.bbc.com','www.bbc.co.uk','bbc.com','bbc.co.uk'];
    return url.protocol === 'https:' && domains.includes(url.hostname);
  } catch { return false; }
}
