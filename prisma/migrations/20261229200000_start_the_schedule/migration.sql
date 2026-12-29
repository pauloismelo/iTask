-- The schedule that sends alerts and emails starts here, with what happens from now on: not with
-- everything that piled up while nothing ran it.

-- Notifications that were waiting are not emailed.
UPDATE notification SET emailed_at = now() WHERE emailed_at IS NULL;

-- AlterTable
ALTER TABLE "ticket_sla" ADD COLUMN     "alerts_since" TIMESTAMPTZ(3);

-- Working hours are counted by the application, so only the moment is kept here: the check says nothing
-- of a clock that was already at risk or missed then.
UPDATE ticket_sla SET alerts_since = now();

-- Dropped first, as what it returns changes.
DROP FUNCTION app.running_clocks();
CREATE FUNCTION app.running_clocks()
RETURNS TABLE (
  ticket_id text, clock text, created_at timestamptz, rule jsonb, pauses jsonb,
  risk_warned boolean, breach_warned boolean, alerts_since timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT t.id, c.clock, t.created_at, app.sla_rule(t.workspace_id, t.priority, c.clock),
    coalesce((SELECT jsonb_agg(jsonb_build_object(
        'from', (extract(epoch FROM p.from_at) * 1000)::bigint,
        'to', (extract(epoch FROM p.to_at) * 1000)::bigint))
      FROM public.sla_pause p WHERE p.ticket_id = t.id), '[]'::jsonb),
    c.risk_at IS NOT NULL, c.breach_at IS NOT NULL, x.alerts_since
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

-- Marks a clock as warned without telling anyone.
CREATE FUNCTION app.sla_silence(target text, which text, breach boolean) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  UPDATE public.ticket_sla SET
    response_risk_at = CASE WHEN which = 'response' THEN coalesce(response_risk_at, now()) ELSE response_risk_at END,
    response_breach_at = CASE WHEN which = 'response' AND breach THEN coalesce(response_breach_at, now()) ELSE response_breach_at END,
    resolution_risk_at = CASE WHEN which = 'resolution' THEN coalesce(resolution_risk_at, now()) ELSE resolution_risk_at END,
    resolution_breach_at = CASE WHEN which = 'resolution' AND breach THEN coalesce(resolution_breach_at, now()) ELSE resolution_breach_at END
  WHERE ticket_id = target
$$;

REVOKE ALL ON FUNCTION app.running_clocks(), app.sla_silence(text, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.running_clocks(), app.sla_silence(text, text, boolean) TO itask_app;
