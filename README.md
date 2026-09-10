# LH44 — The Paddock

A Ferrari-inspired, independent Lewis Hamilton fan hub built with HTML, CSS and JavaScript. A small server reads public feeds without API keys. The design uses racing typography, Ferrari red, documentary photography and an accessible mobile layout.

## Run locally

Requires Node.js 22 or later.

```sh
npm install
npm run dev
```

Open the local URL printed by the server. Opening index.html directly will not run the feed endpoints. The server chooses an available port.

## What works

- Lewis Hamilton's latest YouTube uploads, from his public Atom feed.
- BBC Sport Formula 1 headlines, with original publisher links. These are general F1 stories, not all posts by Lewis.
- Current-season race calendar from Jolpica F1, local timezone dates and countdown.
- Refresh checks every 15 minutes while the page is open; source caching and clearly labelled offline copies.
- Search, source filters and saved updates stored only in this browser.
- X timeline and Facebook Page embeds loaded on request, with permanent direct links.
- Instagram profile link. There is no automatic Instagram feed and no scraping.
- Gallery lightbox with keyboard navigation, attribution and license links.
- Local fan note; no form data is sent anywhere.

## Device support

The layout adapts to small phones, landscape phones, tablets, laptops and wide monitors. Phone calendars become labelled race cards while retaining explicit table semantics for screen readers. Navigation collapses before it becomes cramped, grids shrink to a single column, controls have touch-sized targets, and form inputs stay at 16px to avoid iOS focus zoom. The gallery supports horizontal swipes as well as keyboard arrows; dialogs use the dynamic viewport height and contain scrolling. Reduced-motion preferences are respected. Feed timeouts use AbortController instead of the newer AbortSignal.timeout browser API.

Targets current Chrome, Edge, Firefox and Safari, including iOS Safari and Android Chrome. Physical-device and browser-engine testing is still recommended before public portfolio release; no site can guarantee compatibility with every obsolete browser.

## Free integration limits

No paid API or API key is used. Public feeds may change, be rate limited or become unavailable. Embeds depend on platform availability, cookies, region and login state. X embeds are not a guarantee of an always-current timeline. Refresh is periodic, not an instant cross-platform mirror. Hosting is subject to the selected provider's free limits; this project does not subscribe to a paid service.

The backend permits only three fixed source URLs and never accepts a user-supplied proxy URL. Feed markup is parsed as data, and titles are rendered with textContent. BBC content is limited to linked headlines. Upstream responses are cached for 15 minutes; server stale fallback is capped at 24 hours. Browser offline copies are dated and are not presented as live.

## Build and checks

```sh
npm test
npm run build
```

The build bundles an ES-module Cloudflare Worker at `dist/server/index.js` with its HTML, CSS, JavaScript, favicon and two read-only API endpoints. The Worker exports `fetch(request, env, ctx)` and needs no database, secret or paid API. The same feed service is used locally and in production. `.openai/hosting.json` identifies the Sites project. A plain static host alone cannot serve the feed endpoints.

## Sources

- [Lewis Hamilton YouTube Atom feed](https://www.youtube.com/feeds/videos.xml?channel_id=UCHl4MB8UalGLUydbWdBzG1Q)
- [BBC Sport F1 RSS](https://feeds.bbci.co.uk/sport/formula1/rss.xml)
- [Jolpica F1](https://jolpi.ca/ergast/)
- [X official embed instructions](https://help.x.com/en/using-x/embed-x-feed)
- [Facebook Page plugin](https://developers.facebook.com/docs/plugins/page-plugin/)

Photos are from Wikimedia Commons: the 2025 Suzuka Ferrari portrait and FP1 photograph by Liauzh (CC BY-SA 4.0); the 2014 Chinese Grand Prix podium photo by Drew Bates (CC BY 2.0). The site credits dialog provides original file and license URLs. Displayed crops and the portrait colour treatment are indicated; adaptations of the BY-SA photographs remain under CC BY-SA 4.0. These licenses apply to the photographs, not as an endorsement of the fan site.

## Portfolio talking points

Explain the tradeoff between API polling and platform embeds, concurrent source loading, partial outages, cache timestamps, fixed-source proxy protection, browser-only saved state, date/timezone handling and accessible native dialogs. The race label says “past event” rather than claiming a result from the clock alone. A date-only race never receives an invented start-time countdown.

Independent fan project, not affiliated with Lewis Hamilton, Ferrari or Formula 1.
