---
title: Blob storage and search: files in S3, words in an index
summary: Why files belong in object storage and not in your database or app server, how presigned URLs let clients upload directly, and how an inverted index makes Elasticsearch fast.
minutes: 10
level: Intermediate
---

## In one line

Big files go in **object storage addressed by key** and are fetched directly by clients, while text you want to search goes into an inverted index that maps every word to the documents containing it.

## A real-world picture

A courier company keeps parcels in a big warehouse by tracking number; the front desk only keeps the number, and hands you a slip valid for one hour to collect from the warehouse gate yourself. That is object storage with presigned URLs. A library catalogue that says "monsoon: books 12, 87, 403" saves you reading every book. That is an inverted index.

Words I will use:

- Blob (binary large object): any file, like an image, PDF, video or model checkpoint.
- Object storage: a service that stores blobs by key in buckets, like S3, Google Cloud Storage or MinIO.
- Presigned URL: a temporary URL, signed with the server's credentials, that allows one specific upload or download until it expires.
- Inverted index: a map from each term (word) to the list of documents that contain it.

## The problem

### Files

A real estate app lets users upload 10 photos of 3 MB each per listing, with 20,000 new listings a day. That is 20,000 x 10 x 3 MB = 600 GB a day, about 220 TB a year.

- In the database as `BLOB` columns: backups, replicas and every `SELECT *` drag gigabytes around. A 220 TB Postgres is not something I want to run.
- On the app server's disk: with 10 servers behind a load balancer, a photo uploaded to `app-3` does not exist on `app-7`. And when `app-3` is replaced, its disk goes with it.
- Uploading through the app: a 3 MB upload on a slow mobile connection can take 10 seconds, holding a PHP worker the whole time. With 50 workers per server, a few hundred concurrent uploads exhaust the fleet.

### Search

The same app needs "2BHK near Indiranagar with balcony". With 5 million listings, `WHERE description LIKE '%balcony%'` cannot use a normal B-tree index, because the pattern starts with a wildcard, so the database scans every row. Reading 5 million descriptions of about 1 KB each is 5 GB per query; even at 1 GB/s from cache that is 5 seconds, and it cannot rank results by relevance or handle "balconies".

## How it works

### Object storage and presigned uploads

```text
  1. "I want to upload photo.jpg"         +---------+
  phone ------------------------------->  |  API    |  creates key listings/91/ab12.jpg
        <-------------------------------  |         |  signs PUT URL, valid 10 min
  2. presigned URL                        +---------+
                                               |
  3. PUT bytes directly                        | 5. save key in Postgres
  phone ------------------------------->  +---------+
                                          |   S3    | -- 4. event: object created --> thumbnail worker
                                          +---------+
                                               |
  6. reads via CDN:  phone <-- CloudFront <----+
```

The app server never touches the bytes; it only signs permission. S3 stores the object with very high durability (it is designed for eleven nines, by keeping copies across several facilities), scales without capacity planning, and costs a fraction of database storage per GB. The database row stores only the key, a few dozen bytes. Reads go through a [CDN](/learn/hld/02-building-blocks/03-cdn) with S3 as the origin, and private files get short-lived presigned GET URLs instead.

Object storage is for whole objects (you replace a file, not edit byte 500), each request takes tens of milliseconds, and listing millions of keys is slow, so the database is your index of what exists.

### Inverted index

```text
  doc 1: "sunny 2BHK with balcony"         term       -> postings (doc ids)
  doc 2: "2BHK near metro"                 "2bhk"     -> [1, 2, 3]
  doc 3: "3 balconies, 2BHK, metro"        "balcony"  -> [1, 3]     ("balconies" stemmed)
                                           "metro"    -> [2, 3]
                                           "sunny"    -> [1]

  query "2bhk balcony" -> [1,2,3] AND [1,3] = [1, 3] -> rank by score
```

When a document is indexed, text is analysed: lowercased, split into tokens, stop words like "with" dropped, and words reduced to a stem ("balconies" to "balcony"). Each term points to a sorted list of document IDs. A query looks up a handful of terms and intersects short lists, which is milliseconds instead of a 5 GB scan. Results are ranked with BM25, a formula that scores a document higher when the query term is frequent in it but rare overall.

Elasticsearch (and OpenSearch) wraps this index, built on the Lucene library, in a distributed cluster: an index is split into shards spread across nodes, each with replicas, exactly the ideas from [sharding](/learn/hld/02-building-blocks/06-sharding) and [replication](/learn/hld/02-building-blocks/05-replication). It also handles filters (price under 50 lakh), geo queries, and facets (counts per locality).

The rule I follow is that **the search index is a copy, not the source of truth**. Postgres holds listings; a change event goes through a queue to an indexer that updates Elasticsearch, usually within a second or two (see [message queues](/learn/hld/02-building-blocks/08-message-queues)). If the index breaks, I rebuild it from the database.

## When not to use it

- For search over 50,000 rows, Postgres full-text search (`tsvector` with a GIN index) is often enough and saves running a cluster.
- Elasticsearch is not a primary database: no transactions, eventual visibility after writes, and a cluster that needs memory and care.
- Presigned URLs leak access to whoever has the link until it expires. Keep expiry short and never presign the whole bucket.

## Where you've seen it

| Idea | Web world version |
|---|---|
| Object storage | Laravel `Storage::disk('s3')`, Django `django-storages`, MinIO locally |
| Presigned upload | `Storage::temporaryUploadUrl()`, AWS SDK `createPresignedPost` |
| Search index | Laravel Scout with Meilisearch, Algolia or Elasticsearch |
| Built-in full-text search | Postgres `to_tsvector`, MySQL `FULLTEXT` index |
| Index kept in sync | Scout's `searchable()` on model save, often queued |

The [video streaming](/learn/hld/04-interview-case-studies/07-video-streaming) and [search autocomplete](/learn/hld/04-interview-case-studies/09-search-autocomplete) case studies build on these two blocks, and the [RAG system](/learn/hld/05-ai-systems/01-rag-system) lesson adds vector search next to keyword search.

## Try it

Sketch a resume upload flow: who creates the key, how long the presigned URL lives, what row is saved, and what a worker does after upload (virus scan, text extraction). Then build an inverted index by hand for five job titles and run "senior python developer" against it with AND, then with OR. Which gives better results?

## Interview angle

*"Files go to object storage like S3, not the database or app servers. The client asks my API for a presigned URL, uploads straight to S3, and I store only the object key in Postgres; an S3 event triggers processing such as thumbnails, and reads are served through a CDN. For search I use Elasticsearch, which builds an inverted index from each analysed term to the documents containing it, so a query intersects a few posting lists instead of scanning every row, and ranks with BM25. The index is a derived copy fed from the database through a queue, so I can always rebuild it."*

**Follow-up:** "How do you stop someone uploading a 2 GB file through the presigned URL?"

Sign the upload with conditions: a presigned POST policy can fix the content type and a maximum content length, and the URL expires in minutes. After upload, a worker validates the file and deletes anything that does not pass, and the database row is only marked ready after that check.
