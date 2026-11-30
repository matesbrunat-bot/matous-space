# Upload service for matous.space

Cloudflare Worker for append-only public photo uploads. Images are stored in R2, while a single Durable Object keeps atomic daily and total quota counters. No public update or delete route exists.

## Resources

- R2 buckets: `matous-space-photos` and `matous-space-photos-preview`
- SQLite-backed Durable Object: `UploadQuota`
- Worker secrets: `TURNSTILE_SECRET`, `IP_HASH_SALT`, `ADMIN_TOKEN`

## Local setup

From the root of a clean checkout, run these commands with Node.js and pnpm installed.

```powershell
cd upload-worker
Copy-Item .dev.vars.example .dev.vars
pnpm install --frozen-lockfile
pnpm test
pnpm dev
```

`TURNSTILE_BYPASS=1` is intended only for local development. Do not set it in production.

## Atlas regression tests

From the repository root, run the following commands to check the atlas, Worker and browser interface. The browser tests serve the site and forecast data locally inside Playwright.

```powershell
cd test
pnpm install --frozen-lockfile
pnpm test
pnpm exec playwright install chromium
pnpm run test:browser
```

## Deploy

Run from `upload-worker` using the Cloudflare account that owns the service. Create the two private R2 buckets on first deployment.

```powershell
pnpm exec wrangler login
pnpm exec wrangler r2 bucket create matous-space-photos
pnpm exec wrangler r2 bucket create matous-space-photos-preview
pnpm exec wrangler secret put TURNSTILE_SECRET
pnpm exec wrangler secret put IP_HASH_SALT
pnpm exec wrangler secret put ADMIN_TOKEN
pnpm run deploy
```

GitHub Pages serves the static files in `docs/`. Set `apiBase` to the Worker URL and `turnstileSiteKey` to the **public** site key in `docs/assets/upload-config.js`. Match the site domain in the Turnstile widget settings and in `ALLOWED_ORIGINS` and `TURNSTILE_HOSTNAMES` in `wrangler.jsonc`. Update the configuration script's version in `docs/index.html` when its contents change. Commit the web changes to `main` and configure GitHub Pages to deploy from the `/docs` folder on that branch.

To preview the static atlas from the repository root, run `python -m http.server 8033 --directory docs` and open `http://localhost:8033`. For a local upload test, point the local copy of `upload-config.js` at the URL printed by `pnpm dev` and use a Turnstile test site key.

New uploads default to `pending`. The public list, images and thumbnails require approval. Moderators can view pending media using the same bearer token as the review API.

Set `UPLOAD_API_URL` and `ADMIN_TOKEN` in the local process environment, then run the review helper from `upload-worker`.

```powershell
pnpm run review list
pnpm run review update <photo-id> objectId "NGC 6503"
pnpm run review update <photo-id> additionalCatalogTargetIds NGC4406,NGC4435
pnpm run review approve <photo-id>
pnpm run review delete <photo-id>
```
