---
title: CDN: serve files from near the user
summary: Why a user in Chennai should not download images from a server in Virginia, how edge servers, cache keys and invalidation work, and when a CDN is the wrong tool.
minutes: 8
level: Beginner
---

## In one line

A CDN (content delivery network) is **a set of cache servers spread across cities that serve your static files from close to the user**, so most requests never travel to your origin.

## A real-world picture

A popular biscuit brand does not ship every packet from its one factory in Mumbai. It keeps stock in warehouses in Delhi, Kolkata, Bengaluru and Guwahati. A shop in Guwahati gets biscuits from the nearby warehouse in a day instead of from Mumbai in four. When a warehouse runs out, it refills from the factory once and then serves the whole region.

Words I will use:

- Origin: your own server or bucket where the real files live.
- Edge (or PoP, point of presence): a CDN server in some city that keeps copies.
- Cache key: what the CDN uses to decide two requests want the same file, usually the URL plus a few chosen headers.

## The problem

Say my server is in AWS `us-east-1` (Virginia) and my users are in India. A round trip from Bengaluru to Virginia is about 200 ms. A new HTTPS connection needs roughly 2 round trips for TCP and TLS before the first byte of the request, then 1 more for the request itself. That is 3 x 200 = 600 ms before the first image byte arrives. A product page with 40 images and scripts, even over a few parallel connections, feels sluggish.

Now the bandwidth. A sale day has 2 million page views, each pulling about 2 MB of images and JavaScript. That is 4 TB out of one origin in a day. Averaged over 24 hours, 4 TB / 86,400 s is about 46 MB/s, or roughly 370 Mbit/s, and the peak hour might be five times that. One origin server and its network link would struggle, and cloud egress bills grow with every byte.

With a CDN edge in Mumbai or Chennai, the round trip is about 10 to 20 ms. The same 3 round trips cost under 60 ms, and if 95% of bytes come from the edge, the origin serves only 200 GB that day.

## How it works

```text
  user (Chennai)                user (Delhi)
        |                            |
  +-------------+             +-------------+
  | edge Chennai|             | edge Delhi  |    hit: serve from local copy
  +-------------+             +-------------+
         \                         /
          \   miss: fetch once    /
           v                     v
           +---------------------+
           |  origin shield      |   optional middle tier, one per region
           +---------------------+
                     |
           +---------------------+
           | origin: S3 bucket   |
           | or app server       |
           +---------------------+
```

1. The user's DNS lookup for `cdn.shop.in` returns the nearest edge (CDNs use DNS tricks or anycast, where many servers share one IP and routing picks the closest).
2. The edge looks up the cache key. On a hit it returns the file in a few ms.
3. On a miss it fetches from the origin (or an origin shield, a middle tier that stops 200 edges all missing at once), stores the copy, and returns it.
4. How long the copy lives is set by your `Cache-Control` header, for example `public, max-age=31536000, immutable` for a year.

### Versioned file names beat invalidation

The neat trick is to **put a content hash in the file name**: `app.3f9a1c.js`. When the file changes, the name changes, so old copies just go unused. No purge needed, and you can cache for a year. The HTML page that references these names gets a short TTL (or `no-cache`) so users pick up the new names quickly. Build tools like Vite and Laravel Mix already do this.

When you must remove a file early (a wrong price banner, a leaked image), CDNs offer purge or invalidation by path. It takes seconds to minutes to reach every edge and may be rate-limited or billed, so I treat it as an emergency tool.

### Dynamic content

CDNs can also sit in front of API responses and HTML. Even with a TTL of 5 seconds, a page hit 1,000 times per second reaches the origin once every 5 seconds instead of 5,000 times. They also help uncached traffic: the edge holds a warm, long-lived connection to the origin, so the user's expensive TLS handshake happens only over the short hop.

Be careful with the cache key. If the CDN caches `/account` without varying on the session cookie, one user sees another user's page. Private, per-user responses should be `Cache-Control: private` or not go through the CDN cache at all.

## When not to use it

- An internal admin tool used by 20 people in one office gains almost nothing.
- Highly personal, per-request data (a cart, a bank statement) cannot be shared between users, so the edge cannot cache it.
- If all your users are in one city and your server is in the same city, the latency win is small; the bandwidth win may still matter.
- A CDN adds a layer to debug ("is it my code or a stale edge copy?"). Response headers like `X-Cache: HIT` are the first thing I check.

## Where you've seen it

| Idea | Web world version |
|---|---|
| CDN | CloudFront, Cloudflare, Akamai, Fastly |
| Hashed asset names | Vite or Laravel Mix output `app-[hash].js`, Next.js `/_next/static` |
| Cache rules | `Cache-Control` headers set in Nginx or Laravel middleware |
| Origin | An S3 bucket or the app's `public/` folder |
| Image resizing at the edge | Cloudflare Images, CloudFront with Lambda@Edge |

The CDN is a cache, so everything in [caching](/learn/hld/02-building-blocks/02-caching) applies: TTLs, hit ratio, and stale data. Files usually live in object storage, covered in [blob storage and search](/learn/hld/02-building-blocks/10-blob-storage-and-search).

## Try it

Open any large Indian e-commerce site, open the browser's network tab, and click an image. Look at the response headers: find `Cache-Control`, `Age`, and any `X-Cache` or `CF-Cache-Status` header. Is the file name hashed? Then estimate: if that page has 3 MB of static files and 1 million daily views, how much origin bandwidth does a 95% hit ratio save?

## Interview angle

*"I'd serve all static files, images, JS and CSS, through a CDN like CloudFront with S3 as the origin. Edges near users cut latency from around 200 ms per round trip to 10 to 20 ms, and they take most of the bandwidth off the origin. I use content hashes in asset file names so I can cache them for a year and never purge; the HTML gets a short TTL. For APIs I might add a few seconds of edge caching on public, popular endpoints, but per-user responses are marked private so they are never shared."*

**Follow-up:** "A bad image went out. How do you remove it?"

Issue a purge for that path, which reaches edges within seconds to minutes, and also fix the origin so a re-fetch does not bring it back. Longer term, I would ship it under a new hashed name so the old URL simply stops being referenced.
