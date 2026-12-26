-- AlterTable
ALTER TABLE "notification" ADD COLUMN     "email_claimed_at" TIMESTAMPTZ(3),
ADD COLUMN     "email_tries" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "emailed_at" TIMESTAMPTZ(3);


-- ---------- Emails of unread notifications ----------
-- Those from before this existed are not emailed.
UPDATE notification SET emailed_at = now();
CREATE INDEX notification_to_email ON notification (created_at)
  WHERE emailed_at IS NULL AND read_at IS NULL;

-- For the scheduled check, which acts for nobody: it takes what is due, so that another check running
-- at the same time takes something else. What a check took and never finished is free after 4 minutes.
CREATE FUNCTION app.claim_notification_emails(most int)
RETURNS TABLE (user_id text, email text, ids bigint[])
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
BEGIN
  -- One check chooses at a time.
  PERFORM pg_advisory_xact_lock(hashtext('notification_emails'));
  -- Turned off or deactivated by the time it is due: it is never sent, also if that changes later.
  UPDATE public.notification n SET emailed_at = now()
  FROM public."user" u
  WHERE u.id = n.user_id AND n.emailed_at IS NULL AND n.read_at IS NULL
    AND n.created_at <= now() - interval '10 minutes'
    AND (u.deactivated_at IS NOT NULL OR EXISTS (
      SELECT 1 FROM public.notification_settings s WHERE s.user_id = u.id AND NOT s.email));

  RETURN QUERY
  WITH due AS (
    SELECT n.user_id, n.ticket_id FROM public.notification n
    WHERE n.emailed_at IS NULL AND n.read_at IS NULL AND n.email_tries < 3
      AND n.created_at <= now() - interval '10 minutes'
      AND (n.email_claimed_at IS NULL OR n.email_claimed_at < now() - interval '4 minutes')
    GROUP BY n.user_id, n.ticket_id
    ORDER BY min(n.id)
    LIMIT most
  ), taken AS (
    UPDATE public.notification n SET email_claimed_at = now(), email_tries = n.email_tries + 1
    FROM due d
    WHERE n.user_id = d.user_id AND n.ticket_id = d.ticket_id
      AND n.emailed_at IS NULL AND n.read_at IS NULL AND n.email_tries < 3
      AND n.created_at <= now() - interval '10 minutes'
      AND (n.email_claimed_at IS NULL OR n.email_claimed_at < now() - interval '4 minutes')
    RETURNING n.id, n.user_id, n.ticket_id
  )
  SELECT t.user_id, u.email, array_agg(t.id ORDER BY t.id)
  FROM taken t JOIN public."user" u ON u.id = t.user_id
  GROUP BY t.user_id, u.email, t.ticket_id;
END $$;

-- A failed one stays taken until the claim lapses, so that it is the next check that tries again.
CREATE FUNCTION app.finish_notification_email(targets bigint[], done boolean) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  UPDATE public.notification
  SET emailed_at = CASE WHEN done THEN now() END
  WHERE id = ANY (targets)
$$;

REVOKE ALL ON FUNCTION
  app.claim_notification_emails(int), app.finish_notification_email(bigint[], boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION
  app.claim_notification_emails(int), app.finish_notification_email(bigint[], boolean) TO itask_app;
