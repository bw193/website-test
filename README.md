<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://github.com/user-attachments/assets/0aa67016-6eaf-458a-adb2-6e31a0763ed6" />
</div>

# BOLEN website

Vite/React storefront with a Cloudflare Workers AI receptionist and Supabase-backed content/RFQs.

## Run locally

Prerequisites: Node.js 22+.

1. Install dependencies: `npm install`
2. Copy `.env.example` to `.env` and add the Supabase public configuration.
3. Run the Vite/Express development server: `npm run dev`

The regular development server renders the website, but the AI binding only exists in the Cloudflare Workers runtime. To test the AI route locally, authenticate Wrangler once with `npx wrangler login`, then run:

Add `SUPABASE_SECRET_KEY` to an ignored `.env.local` file before starting the Worker preview. It is a server-only Supabase secret: never add a `VITE_` prefix, put it in `wrangler.jsonc`, or commit it.

```sh
npm run preview:cloudflare
```

## Cloudflare Workers AI

`wrangler.jsonc` configures the static `dist` assets, the `AI` binding, and the rate limiter. The browser calls the same-origin `POST /api/ai-receptionist` endpoint; no model API key is shipped to the browser.

Deploy after authenticating Wrangler:

```sh
npx wrangler secret put SUPABASE_SECRET_KEY
npm run deploy:cloudflare
```

The default model is selected in `worker/index.ts`. Cloudflare's daily free Workers AI allocation applies at the account level. When the allocation or request limit is reached, the chat keeps the existing RFQ path available for a human follow-up.

Edit `buildSystemPrompt()` in `worker/index.ts` to change the assistant's verified company background, answer scope, RFQ handoff, and response style. Keep personal contact details in the structured RFQ flow rather than the saved chat transcript.

Automatically redacted conversations are retained for up to 90 days. Administrators and approved employees can review the same transcripts and separately submitted follow-up emails at `/admin?tab=ai-chats`; anonymous visitors, pending accounts, and rejected accounts cannot read the chat tables. Browser access to transcripts and contact emails is read-only.

The first deployment receives a `workers.dev` address. Attach the production domain in the Cloudflare Workers dashboard after confirming that the domain's DNS zone is managed by the intended Cloudflare account.

`GEMINI_API_KEY` is optional and is used only by `npm run translate`; it is not used by the public AI receptionist.

## Media URLs

Product photos, factory images, logos and video posters live in Supabase Storage, which sends `X-Robots-Tag: none` (noindex) with every file. The site therefore references them as `/media/<bucket>/<path>` on its own domain; `worker/media.ts` serves those paths without the header and caches them at the edge. Build image URLs with `optimizeImage`, `toMediaPath` or `toMediaUrl` (`src/utils/`) rather than hardcoding Supabase URLs. Video files are not proxied, and each `/media/` request counts as a Worker request.

## Pages kept out of search

`src/data/noindexPages.json` lists 230 page URLs that had no impressions in Google Search Console up to 24 December 2026, by language. Pages published since November 2026 and the main catalog, solutions, videos and quote pages were left out on purpose. The listed pages stay online and linked, but carry `noindex, follow`, are left out of `sitemap.xml`, and are not referenced by hreflang. To let a page back into search, delete its language from the list (products are listed by id) and redeploy. The page itself won't show up in Search Console again until then, so the list can't correct itself.
