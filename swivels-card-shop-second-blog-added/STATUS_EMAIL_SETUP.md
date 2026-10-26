# Status-change emails — v2.0.15

1. In Supabase Dashboard → Edge Functions → `submission-emails` → Code, replace code with `supabase/functions/submission-emails/index.ts` and deploy. Keep JWT verification disabled; the function checks the `x-webhook-secret` header.
2. Confirm `WEBHOOK_SECRET` in Edge Function secrets matches the value stored in Vault as `bulk_email_webhook_secret`.
3. In Supabase SQL Editor, run `supabase/status_email_trigger.sql` once. Do not replace the existing INSERT trigger: it sends the initial submission emails.
4. In the website Admin Center, change a test submission from Submitted to Received. Check Resend → Emails and Supabase Edge Functions → submission-emails → Logs.

Emails go to the customer's `email` field (the email they supplied on the submission form), falling back to `paypal_email` if needed. Every actual status change sends one notification. Other record edits do not. A new change to the same status does not send an email. No Netlify rebuild is necessary for this server-side change.

Important: Resend's delivery may fail even if the database update succeeds; check logs. The webhook is asynchronous. Do not create a second UPDATE webhook for the same table or duplicate emails may result.
