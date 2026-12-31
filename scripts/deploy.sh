#!/usr/bin/env bash
# Checks, builds and publishes the site.   bash scripts/deploy.sh [--dry-run]
# Refuses to delete anything on the server except old build files, because public/videos,
# public/daily-files, public/dsa and public/bits-files are not in git and may be missing on the machine you deploy from.
set -euo pipefail
cd "$(dirname "$0")/.."
HOST=attentionisallyouneed LIVE=/var/www/resume REMOTE="/tmp/portfolio-dist-$(date +%s)"

npm run --silent check:digest
node scripts/dsa-sync.mjs
npm run --silent digest:files
npm run build > /tmp/portfolio-build.log 2>&1 || { tail -30 /tmp/portfolio-build.log; exit 1; }
grep '^seo:' /tmp/portfolio-build.log
if grep -q 'no PDF or share image' /tmp/portfolio-build.log; then echo "Some digests have no PDF. Stopping."; exit 1; fi

tar -C dist --exclude=./bits-files -czf - . | ssh "$HOST" "mkdir -p $REMOTE && tar -xzf - -C $REMOTE"
KEEP="--filter='protect bits-files/***'"
changes=$(ssh "$HOST" "sudo rsync -rcn --delete $KEEP --itemize-changes $REMOTE/ $LIVE/")
gone=$(echo "$changes" | grep '^\*deleting' | grep -v ' assets/' || true)
echo "$changes" | grep -v ' assets/' | grep -E '^(<|>|\*)' | head -40 || true
if [ -n "$gone" ]; then echo; echo "STOP: this would delete the files marked *deleting above. Copy them into public/ first."; ssh "$HOST" "rm -rf $REMOTE"; exit 1; fi
if [ "${1:-}" = "--dry-run" ]; then ssh "$HOST" "rm -rf $REMOTE"; echo "Dry run only, nothing published."; exit 0; fi

ssh "$HOST" "set -e; mkdir -p ~/portfolio-backups; sudo tar -C $LIVE --exclude=./videos --exclude=./daily-files --exclude=./bits-files -czf ~/portfolio-backups/site-\$(date +%Y%m%d-%H%M%S).tgz .
  sudo rsync -a --delete $KEEP $REMOTE/ $LIVE/; sudo chown -R www-data:www-data $LIVE; rm -rf $REMOTE; ls -1t ~/portfolio-backups/site-*.tgz | tail -n +15 | xargs -r rm -f"
echo "Published https://attentionisallyouneed.in"
