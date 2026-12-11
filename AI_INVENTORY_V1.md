# Swivels AI Inventory Agent — Version 1

Built on v1.11.6-business-operations.31. The source is Next.js 16 / React 19 / Node 22, with Render instrumentation workers and Supabase REST. Existing features, sync handlers, matching and Manapool pricing are retained.

## Install
1. Back up your app/database. Run ONLY `supabase/v1.12.0-ai-inventory.sql` in Supabase SQL Editor. Do not run `schema.sql`; that file drops existing tables.
2. Deploy this source using the same existing Render build/start configuration.
3. Set `AI_INVENTORY_ADMIN_TOKEN` to a random secret of at least 32 characters. Generate with `openssl rand -hex 32`. Set server-only `OPENAI_API_KEY`. `OPENAI_INVENTORY_MODEL` defaults to `gpt-5-mini`.
4. Open AI Inventory Center, enter the admin token, and run a check.
5. To enable hourly checks set `AI_INVENTORY_CHECKS_ENABLED=true`, then restart Render. Use an always-running instance. Checks are deterministic and do not call OpenAI.

## Behavior
Scans compare eBay active listings against stored active listings without catalog import. They detect quantity drift, missing available locations, failed/stuck sync events and existing match-key duplicate candidates. Listings absent from the active response require direct verification; they are never assumed to have zero stock. Only completed scans appear as actionable recommendations.

Only explicit per-finding approval can update an app quantity. Before approval the server reads eBay again, checks a 15-minute expiration, and atomically compares the app quantity AND update timestamp under a database lock. Quantity changes and audit events commit together. All physical locations remain unchanged. If inventory changes during review, rerun the scan. An eBay sale can still occur just after the live read; existing synchronization and the next check handle that unavoidable external API race.

Missing locations, duplicate candidates, absent/new listings and failed events are recommendations only; use existing screens to investigate. The agent never writes eBay or Manapool, retries webhook events, fabricates locations, or merges duplicates. Existing automation still performs its usual sync and repair actions independently; agent approval does not gate existing workflows.

Chat and explanations use a capped snapshot (30 findings, 20 recent corrections) and no customer order data. Corrections persist in Supabase and are retrieved as context, not model training or unrestricted executable instructions. This first version provides session chat; chat history is not persisted. It supports 100 requests per UTC day with a shared five-second cooldown and at most 1,000 output tokens per request. Configure provider project spend limits as well. With no API key, rules-based explanations remain available.

The dedicated admin token is required for every agent API request, remains in browser memory, and should be distributed only to the administrator over HTTPS. This does not alter security for older endpoints. Rotate it on Render if exposed.

## Operational limits
A unique database index prevents concurrent scans across workers. A crashed process can leave a running scan: confirm the worker has stopped, mark that run failed in Supabase, then rerun. No automated stale-lock cleanup is attempted. Failed scans retain partial findings for diagnostics but do not offer them for approval. Dashboard displays up to 1,000 findings, prioritizing quantity corrections; run summaries include total counts. Duplicate candidates reuse existing match keys and are advisory; final decisions use the existing Duplicate Center and its exclusion rules. Listings excluded from duplicate detection are respected using the existing processed duplicate-ignore events.

## Verification
Production build and six detector regression tests passed. The migration and approval functions also passed PostgreSQL-compatible PGlite tests for atomic updates/audit, double approval, stale app timestamps, expiration, live quantity mismatch, concurrent scan prevention, chat cooldown, and deletion compatibility. See `tests/ai-inventory.test.mjs` for detector regression tests. Live eBay, Supabase, OpenAI and Render verification require your configured deployment. No live inventory was changed while building this release.
