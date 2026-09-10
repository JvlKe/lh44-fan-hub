import { raceState, countdownParts, validItem, fetchWithTimeout } from './shared.js';

const $ = id => document.getElementById(id);
const storage = {
  get(key, fallback) { try { return JSON.parse(localStorage.getItem(`lh44:${key}`)) ?? fallback; } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem(`lh44:${key}`, JSON.stringify(value)); return true; } catch { return false; } }
};
const element = (tag, className, content) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content != null) node.textContent = content;
  return node;
};
const externalLink = (url, className, label) => {
  const node = element('a', className, label);
  node.href = url; node.target = '_blank'; node.rel = 'noopener noreferrer';
  return node;
};
const dateLabel = value => new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const timeLabel = value => new Date(value).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
let updates = [];
let filter = 'all';
const storedSaved = storage.get('saved', []);
let saved = Array.isArray(storedSaved) ? storedSaved.filter(validItem).slice(0, 100) : [];
let schedule = null;
let loading = false;
let calendarLoading = false;

// Navigation remains operable by keyboard, and closes on Escape or selection.
function closeMenu() { $('navMenu').classList.remove('open'); $('menuButton').setAttribute('aria-expanded','false'); $('menuButton').setAttribute('aria-label','Open navigation'); }
$('menuButton').addEventListener('click', () => {
  const open = $('navMenu').classList.toggle('open');
  $('menuButton').setAttribute('aria-expanded', String(open));
  $('menuButton').setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
});
$('navMenu').addEventListener('click', event => { if (event.target.closest('a')) closeMenu(); });
document.addEventListener('click', event => { if (!event.target.closest('.navbar')) closeMenu(); });
const wideScreen = matchMedia('(min-width: 62.01rem)');
if (wideScreen.addEventListener) wideScreen.addEventListener('change', closeMenu);
else wideScreen.addListener(closeMenu);
document.addEventListener('keydown', event => { if (event.key === 'Escape' && $('navMenu').classList.contains('open')) { closeMenu(); $('menuButton').focus(); } });
if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) if (entry.isIntersecting) {
      document.querySelectorAll('#navMenu a').forEach(link => {
        const active = link.hash === `#${entry.target.id}`;
        link.classList.toggle('active',active);
        if (active) link.setAttribute('aria-current','location'); else link.removeAttribute('aria-current');
      });
    }
  }, { rootMargin: '-15% 0px -60% 0px' });
  ['news','social','career','schedule'].forEach(id => observer.observe($(id)));
}

function renderUpdates() {
  $('savedCount').textContent = saved.length;
  let items = filter === 'saved' ? saved : updates;
  if (filter === 'youtube' || filter === 'news') items = items.filter(item => item.type === filter);
  const query = $('searchInput').value.trim().toLowerCase();
  items = items.filter(item => `${item.title} ${item.source}`.toLowerCase().includes(query));
  const grid = $('feedGrid');
  grid.replaceChildren();
  if (!items.length) {
    grid.append(element('p','empty-state', filter === 'saved' ? 'Your saved paddock. Select Save on an update to keep it in this browser.' : query ? 'No matching updates. Try a different search.' : 'No updates available right now. Visit the original channels below, or try Refresh updates.'));
    return;
  }
  for (const item of items) {
    const article = element('article','feed-card');
    const visual = externalLink(item.url, 'card-visual', '');
    visual.setAttribute('aria-label', `Open ${item.title}`);
    if (item.type === 'youtube') {
      const match = new URL(item.url).searchParams.get('v');
      if (/^[\w-]{11}$/.test(match || '')) {
        const image = element('img'); image.src = `https://i.ytimg.com/vi/${match}/hqdefault.jpg`; image.alt = ''; image.loading = 'lazy'; image.width = 480; image.height = 360;
        image.addEventListener('error', () => { image.remove(); }, { once:true });
        visual.append(image);
      }
      visual.append(element('span','play-icon','▶'),element('span','card-source','LEWIS HAMILTON / YOUTUBE'));
    } else {
      visual.classList.add('news-visual');
      visual.append(element('span','','FROM THE GRID.'), element('small','','BBC SPORT / FORMULA 1'));
    }
    const meta = element('div','card-meta');
    const date = element('time','',dateLabel(item.publishedAt)); date.dateTime = item.publishedAt;
    meta.append(element('span','type-label', item.type === 'youtube' ? 'FROM LEWIS' : 'F1 HEADLINES'),date);
    const title = element('h3'); title.append(externalLink(item.url,'',item.title));
    const footer = element('div','card-footer');
    const save = element('button','save-button'); save.type = 'button';
    const isSaved = saved.some(existing => existing.id === item.id);
    save.textContent = isSaved ? '✓ Saved' : '+ Save';
    save.setAttribute('aria-pressed',String(isSaved));
    save.setAttribute('aria-label',`${isSaved ? 'Unsave' : 'Save'}: ${item.title}`);
    save.addEventListener('click', () => {
      saved = isSaved ? saved.filter(existing => existing.id !== item.id) : [item,...saved].slice(0,100);
      const persisted = storage.set('saved',saved);
      if (!persisted) $('feedStatus').textContent = 'Saved for this visit. Browser storage is unavailable, so this selection will not persist.';
      const index = [...grid.querySelectorAll('.save-button')].indexOf(save);
      renderUpdates();
      const buttons = grid.querySelectorAll('.save-button');
      (buttons[Math.min(index,buttons.length-1)] || document.querySelector('[data-filter="saved"]')).focus();
    });
    footer.append(externalLink(item.url,'text-link',item.type === 'youtube' ? 'Watch on YouTube ↗' : 'Read on BBC Sport ↗'),save);
    article.append(visual,meta,title,footer);grid.append(article);
  }
}
document.querySelectorAll('[data-filter]').forEach(button => button.addEventListener('click', () => {
  filter = button.dataset.filter;
  document.querySelectorAll('[data-filter]').forEach(tab => { tab.classList.toggle('active',tab === button); tab.setAttribute('aria-pressed',String(tab === button)); });
  renderUpdates();
}));
$('searchInput').addEventListener('input',renderUpdates);

async function getJson(path) {
  const response = await fetchWithTimeout(path, { cache: 'no-cache' });
  if (!response.ok) throw new Error('Source unavailable');
  return response.json();
}
async function loadUpdates() {
  if (loading) return;
  loading = true; $('refreshButton').disabled = true; $('feedGrid').setAttribute('aria-busy','true');
  try {
    const data = await getJson('/api/updates');
    if (!Array.isArray(data.items)) throw new Error('Invalid response');
    updates = data.items.filter(validItem);
    // Surface both sources: three recent videos, then headlines and remaining uploads.
    const videos = updates.filter(item => item.type === 'youtube');
    const news = updates.filter(item => item.type === 'news');
    updates = [...videos.slice(0,3),...news.slice(0,6),...videos.slice(3)];
    storage.set('updates',{ items:updates, sources:data.sources, checkedAt:data.checkedAt });
    const notes = Object.entries(data.sources || {}).map(([key,value]) => `${key === 'youtube' ? 'YouTube' : 'BBC Sport'}: ${value.available ? value.stale ? `saved copy from ${dateLabel(value.fetchedAt)}` : `checked ${timeLabel(value.fetchedAt)}` : 'temporarily unavailable'}`);
    $('feedStatus').textContent = notes.join(' · ');
  } catch {
    const cache = storage.get('updates',null);
    if (!updates.length && Array.isArray(cache?.items)) updates = cache.items.filter(validItem);
    $('feedStatus').textContent = updates.length ? `Connection unavailable. Showing saved updates${cache?.checkedAt ? ` from ${dateLabel(cache.checkedAt)}` : ''}. Try refreshing later.` : 'Feeds are temporarily unavailable. Use the official channel links, or try again shortly.';
  } finally { loading = false; $('refreshButton').disabled = false; $('feedGrid').setAttribute('aria-busy','false');renderUpdates(); }
}
$('refreshButton').addEventListener('click', () => { loadUpdates();loadSchedule(); });

const validSchedule = data => data && /^\d{4}$/.test(data.season) && Array.isArray(data.races) && data.races.every(race => typeof race.name === 'string' && Number.isFinite(Date.parse(race.start)) && typeof race.date === 'string');
function renderSchedule() {
  if (!schedule) return;
  const now = Date.now();
  $('calendarLabel').textContent = `${schedule.season} SEASON · ${schedule.races.length} GRANDS PRIX`;
  const next = schedule.races.find(race => raceState(race,now) === 'upcoming');
  const body = $('raceBody');body.replaceChildren();
  if (!schedule.races.length) { const row = element('tr');const cell = element('td','','No races have been published for this season yet.');cell.colSpan = 4;row.append(cell);body.append(row); }
  for (const race of schedule.races) {
    const state = raceState(race,now);
    const isNext = race === next;
    const row = element('tr',isNext ? 'next-race' : '');
    const name = element('td','',race.name);name.append(element('small','',race.circuit));
    const date = element('td','',race.hasTime ? dateLabel(race.start) : race.date);
    date.append(element('small','',race.hasTime ? `${timeLabel(race.start)} · ${Intl.DateTimeFormat().resolvedOptions().timeZone}` : 'Start time to be confirmed'));
    const status = element('td');status.append(element('span','race-badge',isNext ? 'UP NEXT' : state === 'past' ? 'PAST EVENT' : state === 'race-window' ? 'RACE WINDOW' : state === 'unconfirmed' ? 'TIME TBC' : 'UPCOMING'));
    row.setAttribute('role','row');
    row.append(element('td','',race.round.padStart(2,'0')),name,date,status);
    [...row.cells].forEach((cell,index) => { cell.dataset.label = ['ROUND','GRAND PRIX','RACE START · LOCAL TIME','STATUS'][index];cell.setAttribute('role','cell'); });
    body.append(row);
  }
  updateCountdown();
}
let previousTarget = '';
function updateCountdown() {
  if (!schedule) return;
  const now = Date.now();
  const current = schedule.races.find(race => raceState(race,now) === 'race-window');
  const next = schedule.races.find(race => raceState(race,now) === 'upcoming');
  const target = current || next;
  const marker = `${target?.start || 'none'}:${current ? 'current' : 'next'}`;
  const changed = marker !== previousTarget;
  previousTarget = marker;
  if (target) {
    $('nextRaceTitle').textContent = target.name;
    $('nextRaceDetail').textContent = current ? 'Scheduled race window · Check Formula 1 for live status.' : `${target.circuit} · ${dateLabel(target.start)}, ${timeLabel(target.start)} local`;
    $('countdown').querySelectorAll('strong').forEach((node,i) => { node.textContent = current ? '00' : String(countdownParts(target.start,now)[i]).padStart(2,'0'); });
  } else {
    const tbc = schedule.races.some(race => raceState(race,now) === 'unconfirmed');
    $('nextRaceTitle').textContent = tbc ? 'Awaiting start times' : 'Awaiting the next chapter';
    $('nextRaceDetail').textContent = tbc ? 'Race start times have not been confirmed.' : 'No upcoming race is listed in the current calendar.';
    $('countdown').querySelectorAll('strong').forEach(node => { node.textContent = '—'; });
  }
  // Reclassify the calendar when the countdown crosses a race boundary.
  if (changed) renderSchedule();
}
async function loadSchedule() {
  if (calendarLoading) return;
  calendarLoading = true;
  try {
    const data = await getJson('/api/schedule');
    if (!validSchedule(data)) throw new Error('Invalid calendar');
    schedule = data;storage.set('schedule',data);
    $('scheduleStatus').textContent = data.stale ? `Saved calendar from ${dateLabel(data.fetchedAt)}. Live source unavailable.` : `Calendar checked ${dateLabel(data.fetchedAt)}, ${timeLabel(data.fetchedAt)} · Your local timezone`;
  } catch {
    const cache = storage.get('schedule',null);
    if (!schedule && validSchedule(cache)) schedule = cache;
    $('scheduleStatus').textContent = schedule ? `Offline calendar saved ${dateLabel(schedule.fetchedAt)}. Confirm dates on Formula 1.` : 'Calendar unavailable. View the official F1 calendar above.';
    if (!schedule) {
      $('nextRaceTitle').textContent = 'The next race awaits';$('nextRaceDetail').textContent = 'Calendar unavailable. Check the official Formula 1 schedule.';
      const row = element('tr');const cell = element('td','','Race dates are temporarily unavailable.');cell.colSpan = 4;row.append(cell);$('raceBody').replaceChildren(row);
    }
  } finally { calendarLoading = false;renderSchedule(); }
}

// Embeds are opt-in. Direct links remain available even when a platform blocks embeds.
document.querySelectorAll('[data-embed]').forEach(button => button.addEventListener('click', () => {
  const type = button.dataset.embed;
  const container = $(`${type}Embed`);
  button.disabled = true;button.textContent = 'Embed requested';
  container.append(element('p','','If the feed is empty or asks you to sign in, open the official channel above.'));
  if (type === 'facebook') {
    const width = Math.max(180,Math.min(500,Math.floor(container.getBoundingClientRect().width)));
    const frame = element('iframe');
    const params = new URLSearchParams({ href:'https://www.facebook.com/LewisHamilton',tabs:'timeline',width:String(width),height:'500',small_header:'true',adapt_container_width:'true',hide_cover:'false',show_facepile:'false' });
    frame.src = `https://www.facebook.com/plugins/page.php?${params}`;frame.title = 'Lewis Hamilton Facebook page';frame.width = width;frame.height = 500;frame.loading = 'lazy';container.append(frame);
  } else {
    const link = externalLink('https://twitter.com/LewisHamilton','twitter-timeline','View Lewis Hamilton’s posts on X');
    link.dataset.theme = 'dark';link.dataset.height = '500';link.dataset.dnt = 'true';container.append(link);
    const script = document.createElement('script');script.src = 'https://platform.twitter.com/widgets.js';script.async = true;
    script.addEventListener('error', () => { button.disabled = false;button.textContent = 'Retry X timeline ↗';container.replaceChildren(element('p','','X could not load. Please try again or use the direct link.')); });
    document.head.append(script);
  }
}));

const photos = [
  { title:'The Ferrari chapter',year:'2025 / SUZUKA',image:'https://upload.wikimedia.org/wikipedia/commons/b/b8/2025_Japan_GP_-_Ferrari_-_Lewis_Hamilton_-_FP1.jpg',source:'https://commons.wikimedia.org/wiki/File:2025_Japan_GP_-_Ferrari_-_Lewis_Hamilton_-_FP1.jpg',author:'Liauzh',license:'CC BY-SA 4.0',licenseUrl:'https://creativecommons.org/licenses/by-sa/4.0/',alt:'Lewis Hamilton driving the Ferrari SF-25 in Japanese Grand Prix practice'},
  { title:'A new shade of 44',year:'2025 / SUZUKA',image:'https://upload.wikimedia.org/wikipedia/commons/9/94/2025_Japan_GP_-_Ferrari_-_Lewis_Hamilton_-_Fanzone_Stage.jpg',source:'https://commons.wikimedia.org/wiki/File:2025_Japan_GP_-_Ferrari_-_Lewis_Hamilton_-_Fanzone_Stage.jpg',author:'Liauzh',license:'CC BY-SA 4.0',licenseUrl:'https://creativecommons.org/licenses/by-sa/4.0/',alt:'Lewis Hamilton on the Japanese Grand Prix fanzone stage in Ferrari clothing'},
  { title:'The winning feeling',year:'2014 / SHANGHAI',image:'https://upload.wikimedia.org/wikipedia/commons/7/7e/2014_Chinese_Grand_Prix_-_Lewis_Hamilton_holding_winners%27_trophy_with_Nico_Rosberg_and_Fernando_Alonso.jpg',source:'https://commons.wikimedia.org/wiki/File:2014_Chinese_Grand_Prix_-_Lewis_Hamilton_holding_winners%27_trophy_with_Nico_Rosberg_and_Fernando_Alonso.jpg',author:'Drew Bates',license:'CC BY 2.0',licenseUrl:'https://creativecommons.org/licenses/by/2.0/',alt:'Hamilton holding the 2014 Chinese Grand Prix winner’s trophy beside Rosberg and Alonso'}
];
let photoIndex = 0;
function displayPhoto(index) {
  photoIndex = (index + photos.length) % photos.length;
  const photo = photos[photoIndex];$('dialogImage').src = photo.image;$('dialogImage').alt = photo.alt;
  $('photoTitle').textContent = photo.title;$('photoCredit').href = photo.source;$('photoCredit').textContent = `${photo.author} · ${photo.license} · View source ↗`;
}
photos.forEach((photo,index) => {
  const button = element('button','gallery-frame');button.type = 'button';button.setAttribute('aria-label',`View ${photo.title}`);
  const image = element('img');image.src = photo.image;image.alt = photo.alt;image.loading = 'lazy';image.width = 600;image.height = 400;
  const caption = element('span');const label = element('span');label.append(element('small','',photo.year),document.createTextNode(photo.title));caption.append(label,element('span','','↗'));
  button.append(image,caption);button.addEventListener('click',()=>{displayPhoto(index);$('photoDialog').showModal();document.body.classList.add('dialog-open');});$('galleryGrid').append(button);
  const credit = element('div','credit-entry');credit.append(externalLink(photo.source,'',`${photo.title} ↗`),element('small','',`Photo: ${photo.author} · cropped for layout`),externalLink(photo.licenseUrl,'',photo.license));$('creditsList').append(credit);
});
$('prevPhoto').addEventListener('click',()=>displayPhoto(photoIndex-1));$('nextPhoto').addEventListener('click',()=>displayPhoto(photoIndex+1));
$('photoDialog').addEventListener('keydown',event=>{if(event.key === 'ArrowLeft'){event.preventDefault();displayPhoto(photoIndex-1);}if(event.key === 'ArrowRight'){event.preventDefault();displayPhoto(photoIndex+1);}});
$('creditsButton').addEventListener('click',()=>{$('creditsDialog').showModal();document.body.classList.add('dialog-open');});
document.querySelectorAll('dialog').forEach(dialog => dialog.addEventListener('close',()=>document.body.classList.remove('dialog-open')));
let swipeStart = null;
$('dialogImage').addEventListener('touchstart',event=>{const touch=event.touches[0];swipeStart={x:touch.clientX,y:touch.clientY};},{passive:true});
$('dialogImage').addEventListener('touchend',event=>{
  if(!swipeStart)return;
  const touch=event.changedTouches[0];const dx=touch.clientX-swipeStart.x;const dy=touch.clientY-swipeStart.y;
  if(Math.abs(dx)>60 && Math.abs(dx)>Math.abs(dy)*1.5)displayPhoto(photoIndex+(dx<0?1:-1));
  swipeStart=null;
},{passive:true});
document.querySelectorAll('dialog').forEach(dialog => { dialog.querySelector('.dialog-close').addEventListener('click',()=>dialog.close());dialog.addEventListener('click',event=>{if(event.target === dialog){const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();}}); });

const draft = storage.get('moment',null);
if (typeof draft?.name === 'string' && typeof draft?.message === 'string') { $('fanName').value = draft.name.slice(0,60);$('fanMessage').value = draft.message.slice(0,1000); }
$('fanForm').addEventListener('submit',event=>{
  event.preventDefault();const name = $('fanName').value.trim();const message = $('fanMessage').value.trim();
  if (!name || !message) { $('formStatus').textContent = 'Please add your name and a favourite moment.';return; }
  $('formStatus').textContent = storage.set('moment',{name,message}) ? 'Your moment is saved in this browser. Come back and make it a new one anytime.' : 'Your browser couldn’t save this note. Keep a copy before closing the page.';
});
loadUpdates();loadSchedule();
setInterval(()=>{if(!document.hidden){loadUpdates();loadSchedule();}},15*60*1000);
setInterval(()=>{if(!document.hidden)updateCountdown();},1000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden){updateCountdown();loadUpdates();loadSchedule();}});
