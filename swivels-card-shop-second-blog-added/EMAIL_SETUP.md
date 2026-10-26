# Swivels Card Shop — submission emails (v2.0.12)

The original submission form saved data to Supabase but did **not** send email. This release adds a server-side Supabase Edge Function that emails **both the shop owner and the customer** when a new bulk submission is inserted. It also works with manually deployed Netlify sites because email delivery runs in Supabase, not the browser.

## Setup (required; uploading the Netlify website ZIP alone does not enable email)

1. Create a **Resend** account at https://resend.com and verify a domain you control (for example `swivelscardshop.com`). Set up the DNS records Resend requests. Production email to arbitrary customers requires a verified sending domain; Resend's testing sender cannot email everyone.
2. Choose your actual notification inbox (e.g. your business email). In **Supabase → Edge Functions**, deploy the folder `supabase/functions/submission-emails` as function name `submission-emails`. You can deploy with the Supabase CLI from the project root:
   ```sh
   npx supabase login
   npx supabase link --project-ref YOUR_PROJECT_REF
   npx supabase functions deploy submission-emails --no-verify-jwt
   ```
3. In Supabase **Edge Functions → Secrets**, set the following values (never put these in the React `.env` or GitHub):
   - `RESEND_API_KEY` — your Resend API key
   - `EMAIL_FROM` — verified sender such as `Swivels Card Shop <notifications@swivelscardshop.com>`
   - `SHOP_OWNER_EMAIL` — the inbox where you want new submission notifications
   - `WEBHOOK_SECRET` — long randomly generated secret (32+ characters)
4. In Supabase **Database → Webhooks → Create webhook**:
   - Name: `bulk-submission-email`
   - Table: `public.submissions`
   - Events: **INSERT** only
   - Type: HTTP request; method POST
   - URL: `https://YOUR_PROJECT_REF.supabase.co/functions/v1/submission-emails`
   - Header: `x-webhook-secret: YOUR_WEBHOOK_SECRET` (same secret as above)
   - Content-Type: `application/json`
5. Test a NEW bulk submission on your live site, then check **Supabase → Edge Functions → submission-emails → Logs**, the Resend email activity dashboard, and both inboxes (including spam).

## Email content
- **Owner:** Submission ID, customer name, PayPal email, each card count, estimated payout, notes.
- **Customer:** The same submission summary plus packing and payment instructions.
- Emails are triggered by the database INSERT, so a saved submission is not dependent on the customer keeping the browser open.
- If an email fails, the submission still exists in Supabase. Review function logs and Resend delivery events; webhook retries depend on your Supabase configuration. The function uses stable Resend idempotency keys to limit duplicate emails.

## Security / limitations
- The Edge Function requires the `x-webhook-secret` header; do not expose this secret in frontend code.
- The existing `public.submissions` table and RPC are unchanged. **No SQL migration required.**
- Email delivery is asynchronous and cannot be guaranteed merely because a submission was saved; configure monitoring for delivery failures.
- The owner email includes personal information. Protect access to the mailbox.
- Do not add Resend credentials to Netlify/Vite frontend variables.
