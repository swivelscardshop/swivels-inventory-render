-- Run once in Supabase SQL Editor AFTER deploying the updated submission-emails Edge Function.
-- Uses the existing Vault secret: bulk_email_webhook_secret
-- Sends one email on status changes only, not on notes/count edits.
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

CREATE OR REPLACE FUNCTION public.notify_bulk_status_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  webhook_secret text;
BEGIN
  IF NEW.type IS DISTINCT FROM 'bulk' OR NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;

  SELECT decrypted_secret INTO webhook_secret
  FROM vault.decrypted_secrets
  WHERE name = 'bulk_email_webhook_secret'
  LIMIT 1;

  IF webhook_secret IS NULL THEN
    RAISE WARNING 'bulk_email_webhook_secret missing from Vault';
    RETURN NEW;
  END IF;

  PERFORM net.http_post(
    url := 'https://stlwgaexjbiavsxeneqj.supabase.co/functions/v1/submission-emails',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-webhook-secret', webhook_secret
    ),
    body := jsonb_build_object(
      'type', 'UPDATE',
      'table', 'submissions',
      'schema', 'public',
      'record', to_jsonb(NEW),
      'old_record', to_jsonb(OLD)
    ),
    timeout_milliseconds := 10000
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS bulk_submission_status_email_trigger ON public.submissions;
CREATE TRIGGER bulk_submission_status_email_trigger
AFTER UPDATE OF status ON public.submissions
FOR EACH ROW
WHEN (OLD.status IS DISTINCT FROM NEW.status)
EXECUTE FUNCTION public.notify_bulk_status_change();
