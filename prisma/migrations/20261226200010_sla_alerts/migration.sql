-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationKind" ADD VALUE 'SLA_RISK';
ALTER TYPE "NotificationKind" ADD VALUE 'SLA_BREACH';

-- AlterTable
ALTER TABLE "notification" ADD COLUMN     "clock" TEXT;

-- AlterTable
ALTER TABLE "ticket_sla" ADD COLUMN     "resolution_breach_at" TIMESTAMPTZ(3),
ADD COLUMN     "resolution_risk_at" TIMESTAMPTZ(3),
ADD COLUMN     "response_breach_at" TIMESTAMPTZ(3),
ADD COLUMN     "response_risk_at" TIMESTAMPTZ(3);


-- ---------- SLA alerts ----------
-- The new kinds are only named inside functions that run later: a value added to a type cannot be
-- used in the transaction that adds it.

-- The clocks that are counting: not stopped, not paused, of a live ticket of a company with SLA on.
CREATE FUNCTION app.running_clocks()
RETURNS TABLE (
  ticket_id text, clock text, created_at timestamptz, rule jsonb, pauses jsonb,
  risk_warned boolean, breach_warned boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT t.id, c.clock, t.created_at, app.sla_rule(t.workspace_id, t.priority, c.clock),
    coalesce((SELECT jsonb_agg(jsonb_build_object(
        'from', (extract(epoch FROM p.from_at) * 1000)::bigint,
        'to', (extract(epoch FROM p.to_at) * 1000)::bigint))
      FROM public.sla_pause p WHERE p.ticket_id = t.id), '[]'::jsonb),
    c.risk_at IS NOT NULL, c.breach_at IS NOT NULL
  FROM public.ticket_sla x
  JOIN public.ticket t ON t.id = x.ticket_id
  JOIN public.board b ON b.id = t.board_id AND b.deleted_at IS NULL
  JOIN public.workspace w ON w.id = t.workspace_id AND w.archived_at IS NULL
  JOIN public.sla_settings s ON s.workspace_id = t.workspace_id AND s.enabled
  CROSS JOIN LATERAL (VALUES
    ('response', x.responded_at, x.response_risk_at, x.response_breach_at),
    ('resolution', x.resolved_at, x.resolution_risk_at, x.resolution_breach_at)
  ) c (clock, stopped_at, risk_at, breach_at)
  WHERE t.deleted_at IS NULL AND c.stopped_at IS NULL AND c.breach_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM public.sla_pause p WHERE p.ticket_id = t.id AND p.to_at IS NULL)
$$;

-- Marks the clock as warned and tells whom it concerns, once however many checks ask.
CREATE FUNCTION app.sla_alert(target text, which text, breach boolean) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  item record;
BEGIN
  -- A breach also closes the warning before it, which would come too late.
  UPDATE public.ticket_sla SET
    response_risk_at = CASE WHEN which = 'response' THEN coalesce(response_risk_at, now()) ELSE response_risk_at END,
    response_breach_at = CASE WHEN which = 'response' AND breach THEN now() ELSE response_breach_at END,
    resolution_risk_at = CASE WHEN which = 'resolution' THEN coalesce(resolution_risk_at, now()) ELSE resolution_risk_at END,
    resolution_breach_at = CASE WHEN which = 'resolution' AND breach THEN now() ELSE resolution_breach_at END
  WHERE ticket_id = target AND CASE
    WHEN which = 'response' THEN responded_at IS NULL AND response_breach_at IS NULL
      AND (breach OR response_risk_at IS NULL)
    WHEN which = 'resolution' THEN resolved_at IS NULL AND resolution_breach_at IS NULL
      AND (breach OR resolution_risk_at IS NULL)
    ELSE false END;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  SELECT t.workspace_id, t.assignee_id INTO item FROM public.ticket t WHERE t.id = target;
  -- The assignee, and the Administrators once it is missed. Without an assignee, the whole staff.
  INSERT INTO public.notification (user_id, ticket_id, workspace_id, kind, clock, txid)
  SELECT u.id, target, item.workspace_id,
    (CASE WHEN breach THEN 'SLA_BREACH' ELSE 'SLA_RISK' END)::public."NotificationKind",
    which, pg_current_xact_id()::text::bigint
  FROM public."user" u
  WHERE u.deactivated_at IS NULL AND u.role <> 'USER' AND CASE
    WHEN item.assignee_id IS NOT NULL THEN u.id = item.assignee_id OR (breach AND u.role = 'ADMIN')
    ELSE u.role = 'ADMIN' OR EXISTS (
      SELECT 1 FROM public.workspace_member m WHERE m.user_id = u.id AND m.workspace_id = item.workspace_id)
    END;
  RETURN true;
END $$;

-- An alert is emailed at once, and to who turned notification emails off.
CREATE OR REPLACE FUNCTION app.claim_notification_emails(most int)
RETURNS TABLE (user_id text, email text, ids bigint[])
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('notification_emails'));
  UPDATE public.notification n SET emailed_at = now()
  FROM public."user" u
  WHERE u.id = n.user_id AND n.emailed_at IS NULL AND n.read_at IS NULL
    AND (n.clock IS NOT NULL OR n.created_at <= now() - interval '10 minutes')
    AND (u.deactivated_at IS NOT NULL OR (n.clock IS NULL AND EXISTS (
      SELECT 1 FROM public.notification_settings s WHERE s.user_id = u.id AND NOT s.email)));

  RETURN QUERY
  WITH due AS (
    SELECT n.user_id, n.ticket_id FROM public.notification n
    WHERE n.emailed_at IS NULL AND n.read_at IS NULL AND n.email_tries < 3
      AND (n.clock IS NOT NULL OR n.created_at <= now() - interval '10 minutes')
      AND (n.email_claimed_at IS NULL OR n.email_claimed_at < now() - interval '4 minutes')
    GROUP BY n.user_id, n.ticket_id
    ORDER BY min(n.id)
    LIMIT most
  ), taken AS (
    UPDATE public.notification n SET email_claimed_at = now(), email_tries = n.email_tries + 1
    FROM due d
    WHERE n.user_id = d.user_id AND n.ticket_id = d.ticket_id
      AND n.emailed_at IS NULL AND n.read_at IS NULL AND n.email_tries < 3
      AND (n.clock IS NOT NULL OR n.created_at <= now() - interval '10 minutes')
      AND (n.email_claimed_at IS NULL OR n.email_claimed_at < now() - interval '4 minutes')
    RETURNING n.id, n.user_id, n.ticket_id
  )
  SELECT t.user_id, u.email, array_agg(t.id ORDER BY t.id)
  FROM taken t JOIN public."user" u ON u.id = t.user_id
  GROUP BY t.user_id, u.email, t.ticket_id;
END $$;

REVOKE ALL ON FUNCTION app.running_clocks(), app.sla_alert(text, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.running_clocks(), app.sla_alert(text, text, boolean) TO itask_app;
