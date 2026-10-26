# Swivels Card Shop Public Website v2.0.0

Redesigned public-facing bulk portal using original Swivels dragon logo and brand palette.

## Setup
1. Unzip and open the project folder.
2. Copy `.env.example` to `.env` and enter your existing Supabase project URL and **publishable/anon** key (never a service role key).
3. Run the SQL in `supabase/v2_migration.sql` ONCE in your existing public website Supabase project. It adds verified counts, final payout, and PayPal reference columns, and restricts the old broad authenticated policies. **Do not rerun `supabase/schema.sql`**.
4. `npm install` then `npm run dev`. For production use `npm run build` and deploy `dist/` on Netlify with the existing SPA redirect.

## Notes
- Existing bulk RPCs and tracking remain unchanged; existing submissions are preserved.
- Payment is manual via PayPal; marking paid records the status but does NOT send money.
- After a customer submits, the site provides a printable packing slip and tracking ID. The shipping address is not automatically generated; supply it separately to customers.
- Social icons for YouTube, Instagram and TikTok are placeholders until actual profile URLs are supplied.
- Trade pages remain reachable by their old URLs but are removed from primary navigation.
- The logo remains the original image. No font assets are redistributed.
- For public launch: review legal copy and packaging requirements; test live RLS, form, and payment workflows.


## v2.0.4 quantity input improvement
Bulk quantities are now wider, show commas while typing, accept digits only, and no longer show number spinners. The displayed comma separators are removed before estimates and Supabase submissions. Maximum remains 1,000,000 cards per category.


## v2.0.8 — First blog post
The user-supplied first article is published as a featured post at `/blog/how-i-started-a-pokemon-card-business`. The blog landing page omits the old eyebrow/subtitle and displays this article even when the Supabase blog table is unavailable. User-provided ZIP did not include the six referenced photos, so image figures are intentionally omitted to avoid broken images. Add your licensed images in a later update. The existing Supabase-powered blog manager remains available for future posts.


## v2.0.9 Blog article update
Replaced the first blog post content with the article from the user-supplied ZIP, preserving the table, text, and affiliate links. Updated the bulk CTA route to `/sell-bulk`. The supplied ZIP contains remotely hosted third-party images whose commercial reuse rights are unverified; these images were omitted rather than published without permission. Replace them with photos you own or are licensed to use. No Supabase migration needed.

## v2.0.11 Netlify route fix
The `public/_redirects` file is copied by Vite into `dist/_redirects` during `npm run build`. It makes deep links such as `/bulk-terms` and `/terms` work on Netlify manual drag-and-drop deployments, including refreshes and opening in new tabs. Upload the complete newly built `dist` folder to the EXISTING Netlify site. Verify `dist/_redirects` is present before uploading.


## Submission notification emails
See `EMAIL_SETUP.md` for setting up Resend, the Supabase Edge Function and INSERT webhook. Uploading this site alone does not activate email notifications.
