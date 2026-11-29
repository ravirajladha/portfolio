---
title: Video streaming (YouTube, Hotstar)
summary: Design a video platform: resumable uploads, a transcoding pipeline that turns one file into many small segments at many qualities, adaptive bitrate playback over HLS or DASH, a CDN that carries almost all the traffic, and surviving a live cricket final.
minutes: 13
level: Advanced
---

## In one line

A video platform **does the expensive work once at upload time** (cut the video into small segments at several qualities) so that playback becomes nothing more than a CDN handing out static files, with the player choosing the quality segment by segment.

## Requirements

I think of it like a newspaper printing press. The writer hands over one article; the press prints it in several editions (city, dak, e-paper), bundles them, and trucks drop them at local depots the night before. Readers never visit the press. In video, the "press" is transcoding, the editions are bitrates, and the depots are CDN edge servers.

Functional:

- Creators upload videos (up to a few GB) from patchy mobile networks.
- Viewers watch on phones, laptops and TVs, on 4G, home Wi-Fi or a crowded train.
- Live streams: one source (a cricket match), millions of viewers.
- Basic metadata: title, thumbnail, view count, search by title.

Non-functional:

- Playback starts in under 2 s and **rarely stalls**. A stall hurts more than a drop in sharpness.
- Uploads may take minutes to become watchable; that is acceptable.
- Live latency of 10 to 30 s behind the stadium is fine for most viewers.
- Cost: bandwidth is the biggest bill, so every design choice is judged against it.

Out of scope: recommendations (see [recommendation system](/learn/hld/05-ai-systems/04-recommendation-system)), comments, ads insertion, DRM details, copyright matching.

## Estimates

Uploads (an Indian platform, not YouTube scale):

- 100,000 uploads a day, 10 minutes each on average: 100,000 / 86,400 = about 1.2 uploads/s.
- Raw size around 1 GB per 10 minutes of 1080p: 100,000 x 1 GB = 100 TB/day of raw input.
- Transcoded renditions together come to roughly half the raw size: about 50 TB/day more, roughly 18 PB a year. That decides storage: object storage like S3, with old raw files moved to a cold tier.

Viewing:

- 500 million views a day, 10 minutes each, average 2 Mbps.
- Per view: 600 s x 2 Mb = 1,200 Mb = 150 MB.
- Per day: 500,000,000 x 150 MB = **75 PB/day of egress**. No single data centre serves that; a CDN must.

Live cricket final:

- 50 million concurrent viewers x 2 Mbps = 100 Tbps.
- With 98% of requests served at the CDN edge, origin still sees 2% = 2 Tbps, so even origin needs its own cache layer.

## API

```text
POST /uploads                     {filename, size, sha256} -> {upload_id, part_urls[]}
PUT  <presigned part_url>         raw bytes of one 8 MB part (straight to object storage)
POST /uploads/{id}/complete       -> {video_id, status: PROCESSING}
GET  /videos/{id}                 -> {title, status, manifest_url, thumbnails}
GET  <cdn>/v/{id}/master.m3u8     HLS master playlist (list of renditions)
GET  <cdn>/v/{id}/720p/seg_0042.ts   one 4 s segment
```

The app server never touches the video bytes. It hands out **presigned URLs** (short-lived signed links) so the phone uploads parts directly to S3 with multipart upload. A dropped part is retried alone, which is what makes uploads resumable on a train.

## Data model

| Store | What |
|-------|------|
| PostgreSQL | `videos(id, owner_id, title, status, duration_s, created_at)`, `renditions(video_id, height, bitrate_kbps, path)` |
| S3 / blob storage | `raw/{video_id}` and `hls/{video_id}/{rendition}/seg_N.ts`, playlists ([blob storage](/learn/hld/02-building-blocks/10-blob-storage-and-search)) |
| Redis / Cassandra | View counters, watch progress per user ("resume at 12:40") |
| Elasticsearch | Title and tag search |

## High-level design

```text
 Creator ──presigned PUT──► S3 raw/ ──event──► Kafka "video.uploaded"
                                                  │
                                                  ▼
                                    Transcode orchestrator (DAG)
                         split ──► [encode 240p..1080p per chunk] x N workers
                                      ──► package HLS/DASH ──► thumbnails
                                                  │
                                                  ▼
                                    S3 hls/ (segments + playlists)
                                                  │
                         origin shield (cache in front of S3)
                                                  │
 Viewer ◄── segments ── CDN edges (Mumbai, Chennai, Delhi, ...) ◄──┘
   │
   └──► API (metadata, auth, signed CDN URLs) ──► PostgreSQL
```

Walkthrough:

1. The creator's app gets presigned part URLs and uploads straight to S3. On `complete`, S3 emits an event onto a queue ([message queues](/learn/hld/02-building-blocks/08-message-queues)).
2. The orchestrator splits the raw file into 10 s chunks and fans out encode jobs, one per chunk per rendition, to a pool of workers (spot or preemptible machines, because they are cheap and jobs can be retried).
3. A packager stitches chunks into 4 s segments and writes playlists. Metadata flips to `READY`.
4. The player asks the API for the video and gets a manifest URL on the CDN. From then on, **every request is a static file from the nearest edge** ([CDN](/learn/hld/02-building-blocks/03-cdn)).

## Deep dives

### 1. The transcoding pipeline

Encoding a 10-minute 1080p video into five renditions on one machine can take longer than the video itself. Chunking turns it into an embarrassingly parallel job: 60 chunks x 5 renditions = 300 small tasks, so the wall clock becomes roughly the time of one chunk plus overhead.

I model it as a DAG (a graph of steps where each step runs once its inputs are ready): `validate -> split -> encode[n] -> package -> thumbnail -> publish`. Each task is idempotent and writes to a deterministic path, so a crashed worker's task can simply run again ([idempotency and retries](/learn/hld/03-architecture-patterns/05-idempotency-retries-timeouts)). Popular creators can get priority queues; a 3-hour lecture upload goes to a low-priority one.

### 2. Adaptive bitrate: HLS and DASH

HLS (Apple's format) and DASH (the open standard) work the same way: a master playlist lists renditions, each rendition is a list of short segments. The **player, not the server, picks the quality** for each next segment based on measured download speed and how much video is already buffered. A sketch of the rule:

```python
LADDER_KBPS = [235, 750, 1750, 3000, 5800]  # 240p ... 1080p renditions


def pick_rendition(throughput_kbps: float, buffer_s: float) -> int:
    """Return the bitrate for the next segment."""
    if buffer_s < 5:  # nearly empty: play it safe, avoid a stall
        return LADDER_KBPS[0]
    budget = throughput_kbps * (0.6 if buffer_s < 15 else 0.85)
    fitting = [rate for rate in LADDER_KBPS if rate <= budget]
    return fitting[-1] if fitting else LADDER_KBPS[0]


if __name__ == "__main__":
    # (measured throughput, seconds of video already buffered)
    for net, buf in [(8000, 30), (8000, 10), (2500, 20), (2500, 3), (300, 20)]:
        print(f"{net:>5} kbps, {buf:>2}s buffer -> {pick_rendition(net, buf)} kbps")
```

With 8 Mbps and a full buffer it streams 5800 kbps; with the same network and a thin buffer it backs off to 3000; with 3 s left it drops to 240p to avoid the spinner. Because segments are just files, the server stays stateless and cacheable. Segment length is the trade-off: 2 s segments switch quality and start faster but mean more requests; 6 to 10 s segments are cheaper to serve.

### 3. Live cricket: the spike

Live changes two things. First, the pipeline runs continuously: the stadium feed goes to a live encoder that emits new 4 s segments every 4 s, and the playlist is rewritten each time. Viewers are about 3 segments behind, so 12 to 30 s of delay.

Second, the load is a wall, not a curve. When Kohli walks in, 10 million extra people open the app in a few minutes. What I do:

- **Request collapsing** at edge and shield: if 50,000 viewers ask an edge for `seg_1201` at once, the edge makes one request upstream and serves everyone from that.
- **Pre-scale before the toss**: CDN capacity, API servers and auth are warmed up from the match schedule, because autoscaling reacts in minutes and the spike arrives in seconds.
- **Degrade gracefully**: cap the top rendition at 720p when total egress nears the contracted CDN capacity, turn off non-essential calls (live comments, recommendations) behind feature flags, and serve the playlist with a short cache TTL (1 to 2 s).
- Multi-CDN: split traffic across two or three CDN providers so one provider's bad day is not my outage.

## Bottlenecks and trade-offs

| Decision | Gain | Cost |
|----------|------|------|
| Transcode every rendition upfront | Instant playback at any quality | Storage for renditions nobody watches; could transcode rare ones lazily |
| Short segments | Faster start, quicker quality switches | More requests, more CDN overhead |
| Lower live latency (LL-HLS, 2 s parts) | Fewer WhatsApp spoilers before you see the six | More load and stalls on bad networks |
| Spot instances for encoding | Much cheaper compute | Jobs get killed; tasks must be retryable |
| Multi-CDN | Resilience, price leverage | Harder routing, logging and cache warming |

View counts are a classic hot key: one viral video gets millions of increments. I count in memory per server and flush every few seconds, or stream view events to Kafka and aggregate. The count on screen can lag; the count used for creator payouts is computed offline from the event log.

## Interview angle

*"I separate upload and playback. Uploads go straight to object storage through presigned multipart URLs, then an event triggers a transcoding DAG that splits the video into chunks, encodes each chunk at five bitrates in parallel on cheap retryable workers, and packages them into HLS or DASH: a master playlist and 4-second segments. Playback is then static files from a CDN, with the player choosing the bitrate for each segment from its measured bandwidth and buffer. The numbers drive this: 500 million views at 150 MB each is 75 petabytes a day, which only a CDN can carry. For a live final I pre-scale from the schedule, rely on request collapsing at the edge and origin shield, use multiple CDNs, and degrade the top quality before anything falls over."*

**Follow-up:** "Why not stream one MP4 file with range requests?"
One file means one quality. On a weak network the player cannot switch down without restarting, so it stalls. Segments at several bitrates let it change quality every few seconds and keep playing.
