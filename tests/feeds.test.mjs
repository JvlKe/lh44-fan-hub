import test from 'node:test';
import assert from 'node:assert/strict';
import { createFeedService, parseFeed, parseSchedule, parseResults } from '../lib/feeds.mjs';
import { countdownParts, raceState, validItem, fetchWithTimeout } from '../shared.js';

const atom = '<feed><entry><yt:videoId>lgWKWrrXvfc</yt:videoId><title>Lewis &amp; Ferrari</title><published>2026-09-01T14:28:20Z</published></entry></feed>';
const rss = '<rss><channel><item><title><![CDATA[Hamilton <script>alert(1)</script>]]></title><link>https://www.bbc.com/sport/formula1/articles/example</link><pubDate>Wed, 09 Sep 2026 12:00:00 GMT</pubDate></item><item><title>Unsafe</title><link>javascript:alert(1)</link><pubDate>Wed, 09 Sep 2026 12:00:00 GMT</pubDate></item></channel></rss>';
const calendar = { MRData: { RaceTable: { season:'2026', Races:[{round:'1',raceName:'Test GP',date:'2026-09-12',time:'13:00:00Z',Circuit:{circuitName:'Test circuit'}}] } } };

test('Hamilton result labels distinguish finish, lapped finish, retirement, disqualification and DNS',()=>{
  const statuses=['Finished','+1 Lap','Engine','Disqualified','Did not start'];
  const data={MRData:{RaceTable:{season:'2026',Races:statuses.map((status,i)=>({round:String(i+1),Results:[{Driver:{driverId:'hamilton'},position:'3',status}]}))}}};
  assert.deepEqual(Object.values(parseResults(data).results).map(r=>r.label),['Finished P3','Finished P3','DNF','DSQ','DNS']);
});
test('calendar survives unavailable result service without inventing a finish',async()=>{
  const service=createFeedService(async url=>url.includes('/results')?new Response('',{status:503}):Response.json(calendar));
  const response=await service(new Request('https://example.com/api/schedule'));const data=await response.json();
  assert.equal(response.status,200);assert.equal(data.resultsAvailable,false);assert.equal(data.races[0].result,null);
});

test('portable mobile timeout aborts stalled requests without AbortSignal.timeout', async()=>{
  let aborted = false;
  const stalled = (url,options)=>new Promise((resolve,reject)=>options.signal.addEventListener('abort',()=>{aborted=true;reject(new Error('aborted'));}));
  await assert.rejects(fetchWithTimeout('/api/updates',{},5,stalled),/aborted/);
  assert.ok(aborted);
  const result = await fetchWithTimeout('/api/updates',{},100,async()=>new Response('ok'));
  assert.equal(await result.text(),'ok');
});

test('Atom decodes titles and constructs a valid official video URL',()=>{
  const [item] = parseFeed(atom,'youtube');assert.equal(item.title,'Lewis & Ferrari');assert.equal(item.url,'https://www.youtube.com/watch?v=lgWKWrrXvfc');assert.ok(validItem(item));
});
test('RSS rejects unsafe destinations and keeps markup as text, not executable DOM',()=>{
  const items = parseFeed(rss,'news');assert.equal(items.length,1);assert.match(items[0].title,/<script>/);assert.ok(validItem(items[0]));
});
test('XML document types and malformed feeds are rejected',()=>{
  assert.throws(()=>parseFeed('<!DOCTYPE feed [<!ENTITY x SYSTEM "file:///etc/passwd">]><feed/>','youtube'));
  assert.throws(()=>parseFeed('<feed>','youtube'));assert.throws(()=>parseFeed('<html/>','news'));
});
test('one failed source does not erase the working feed',async()=>{
  const service = createFeedService(async url => url.includes('youtube') ? new Response(atom) : new Response('',{status:503}));
  const response = await service(new Request('https://example.com/api/updates'));
  const body = await response.json();assert.equal(response.status,200);assert.equal(body.items.length,1);assert.equal(body.sources.news.available,false);
});
test('cache deduplicates concurrent reads and labels stale data after upstream failure',async()=>{
  let clock = Date.parse('2026-09-09T00:00:00Z');let calls=0;let fail=false;
  const service = createFeedService(async url=>{calls++;if(fail)throw new Error('offline');return new Response(url.includes('youtube') ? atom : rss);},()=>clock);
  const req = ()=>new Request('https://example.com/api/updates');
  await Promise.all([service(req()),service(req())]);assert.equal(calls,2);
  clock+=16*60*1000;fail=true;let response=await service(req());let body=await response.json();assert.ok(body.sources.youtube.stale);assert.equal(body.items.length,2);
  clock+=25*60*60*1000;response=await service(req());assert.equal(response.status,503);
});
test('unknown proxy paths and writes are rejected without upstream requests',async()=>{
  let calls=0;const service=createFeedService(async()=>{calls++;throw new Error();});
  assert.equal((await service(new Request('https://example.com/api/proxy?url=http://internal'))).status,404);
  assert.equal((await service(new Request('https://example.com/api/updates',{method:'POST'}))).status,405);assert.equal(calls,0);
});
test('calendar retains its supplied year, supports missing time and rejects bad shape',()=>{
  const data=parseSchedule(calendar);assert.equal(data.season,'2026');assert.equal(data.races[0].start,'2026-09-12T13:00:00.000Z');
  const missing=structuredClone(calendar);delete missing.MRData.RaceTable.Races[0].time;assert.equal(parseSchedule(missing).races[0].hasTime,false);assert.throws(()=>parseSchedule({}));
});
test('race transitions handle start and three-hour boundary without claiming results',()=>{
  const race=parseSchedule(calendar).races[0];const start=Date.parse(race.start);
  assert.equal(raceState(race,start-1),'upcoming');assert.equal(raceState(race,start),'race-window');assert.equal(raceState(race,start+3*3600000),'past');
  assert.deepEqual(countdownParts(race.start,start-90061000),[1,1,1,1]);assert.deepEqual(countdownParts(race.start,start+1000),[0,0,0,0]);
  assert.equal(raceState({...race,hasTime:false},start-1000),'unconfirmed');
});
test('browser saved data cannot introduce an unsafe link',()=>{
  const [item]=parseFeed(atom,'youtube');assert.equal(validItem({...item,url:'javascript:alert(1)'}),false);assert.equal(validItem({...item,url:'https://www.youtube.com.evil.test/'}),false);assert.equal(validItem({...item,publishedAt:'bad date'}),false);
});
