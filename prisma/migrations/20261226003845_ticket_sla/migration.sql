-- CreateTable
CREATE TABLE "ticket_sla" (
    "ticket_id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "responded_at" TIMESTAMPTZ(3),
    "resolved_at" TIMESTAMPTZ(3),
    "response_rule" JSONB,
    "resolution_rule" JSONB,

    CONSTRAINT "ticket_sla_pkey" PRIMARY KEY ("ticket_id")
);

-- CreateTable
CREATE TABLE "sla_pause" (
    "id" BIGSERIAL NOT NULL,
    "ticket_id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "from_at" TIMESTAMPTZ(3) NOT NULL,
    "to_at" TIMESTAMPTZ(3),

    CONSTRAINT "sla_pause_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ticket_sla_ticket_id_workspace_id_key" ON "ticket_sla"("ticket_id", "workspace_id");

-- CreateIndex
CREATE INDEX "sla_pause_ticket_id_idx" ON "sla_pause"("ticket_id");

-- AddForeignKey
ALTER TABLE "ticket_sla" ADD CONSTRAINT "ticket_sla_ticket_id_workspace_id_fkey" FOREIGN KEY ("ticket_id", "workspace_id") REFERENCES "ticket"("id", "workspace_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sla_pause" ADD CONSTRAINT "sla_pause_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "ticket_sla"("ticket_id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ---------- Clocks: kept by the database ----------
-- Standard Postgres only. Every way a ticket changes goes through here, whoever makes the change.

ALTER TABLE sla_pause ADD CONSTRAINT sla_pause_reason CHECK (reason IN ('WAITING', 'RESOLVED'));
-- One stretch at a time.
CREATE UNIQUE INDEX sla_pause_open ON sla_pause (ticket_id) WHERE to_at IS NULL;

-- What counts now for one of a company's clocks, in the shape the application computes with.
CREATE FUNCTION app.sla_rule(ws text, level public."Priority", kind text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object(
    'timeZone', w.time_zone,
    'aroundClock', t.around_clock,
    'target', jsonb_build_object(
      'value', CASE kind WHEN 'response' THEN t.response_value ELSE t.resolution_value END,
      'unit', CASE kind WHEN 'response' THEN t.response_unit ELSE t.resolution_unit END),
    'hours', jsonb_build_object(
      'days', to_jsonb(s.working_days), 'start', s.day_start, 'end', s.day_end,
      'holidays', coalesce((SELECT jsonb_agg(to_char(h.day, 'YYYY-MM-DD') ORDER BY h.day)
                            FROM public.sla_holiday h WHERE h.workspace_id = ws), '[]'::jsonb)))
  FROM public.workspace w
  JOIN public.sla_settings s ON s.workspace_id = w.id
  JOIN public.sla_target t ON t.workspace_id = w.id AND t.priority = level
  WHERE w.id = ws
$$;

-- The first response is in: its clock stops, once.
CREATE FUNCTION app.sla_respond(target text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  UPDATE public.ticket_sla x
  SET responded_at = now(), response_rule = app.sla_rule(t.workspace_id, t.priority, 'response')
  FROM public.ticket t
  WHERE x.ticket_id = target AND t.id = target AND x.responded_at IS NULL
$$;

-- Brings a ticket's clocks into line with the meaning of its status.
CREATE FUNCTION app.sla_follow(target text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  item record;
  wanted text;
BEGIN
  SELECT t.workspace_id, t.priority, s.meaning INTO item
  FROM public.ticket t
  JOIN public.board_status s ON s.id = t.status_id
  JOIN public.ticket_sla x ON x.ticket_id = t.id
  WHERE t.id = target;
  IF NOT FOUND THEN
    RETURN;
  END IF;
  wanted := CASE WHEN item.meaning = 'WAITING' THEN 'WAITING'
                 WHEN item.meaning IN ('RESOLVED', 'CLOSED') THEN 'RESOLVED' END;

  UPDATE public.sla_pause SET to_at = now()
  WHERE ticket_id = target AND to_at IS NULL AND reason IS DISTINCT FROM wanted;
  IF wanted IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.sla_pause WHERE ticket_id = target AND to_at IS NULL) THEN
    INSERT INTO public.sla_pause (ticket_id, workspace_id, reason, from_at)
    VALUES (target, item.workspace_id, wanted, now());
  END IF;

  IF wanted = 'RESOLVED' THEN
    UPDATE public.ticket_sla
    SET resolved_at = now(), resolution_rule = app.sla_rule(item.workspace_id, item.priority, 'resolution')
    WHERE ticket_id = target AND resolved_at IS NULL;
    PERFORM app.sla_respond(target);
  ELSE
    -- Reopened, or never resolved. The first response stays.
    UPDATE public.ticket_sla SET resolved_at = NULL, resolution_rule = NULL
    WHERE ticket_id = target AND resolved_at IS NOT NULL;
  END IF;
END $$;

CREATE FUNCTION app.sla_on_ticket() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  -- Subitems have no SLA, nor do tickets of a company that has it off.
  IF TG_OP = 'INSERT' THEN
    IF NEW.parent_id IS NULL AND EXISTS (
      SELECT 1 FROM public.sla_settings WHERE workspace_id = NEW.workspace_id AND enabled) THEN
      INSERT INTO public.ticket_sla (ticket_id, workspace_id) VALUES (NEW.id, NEW.workspace_id);
    END IF;
  END IF;
  PERFORM app.sla_follow(NEW.id);
  RETURN NULL;
END $$;
CREATE TRIGGER ticket_sla_start AFTER INSERT ON ticket
  FOR EACH ROW EXECUTE FUNCTION app.sla_on_ticket();
CREATE TRIGGER ticket_sla_status AFTER UPDATE OF status_id ON ticket
  FOR EACH ROW WHEN (OLD.status_id IS DISTINCT FROM NEW.status_id) EXECUTE FUNCTION app.sla_on_ticket();

-- A status that comes to mean something else moves the clocks of the tickets in it.
CREATE FUNCTION app.sla_on_status() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM app.sla_follow(t.id) FROM public.ticket t WHERE t.status_id = NEW.id;
  RETURN NULL;
END $$;
CREATE TRIGGER board_status_sla AFTER UPDATE OF meaning ON board_status
  FOR EACH ROW WHEN (OLD.meaning IS DISTINCT FROM NEW.meaning) EXECUTE FUNCTION app.sla_on_status();

-- The first public comment by the staff answers the ticket.
CREATE FUNCTION app.sla_on_comment() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NOT NEW.internal AND EXISTS (
    SELECT 1 FROM public."user" u WHERE u.id = NEW.author_id AND u.role IN ('TECHNICAL', 'ADMIN')) THEN
    PERFORM app.sla_respond(NEW.ticket_id);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER comment_sla AFTER INSERT ON comment FOR EACH ROW EXECUTE FUNCTION app.sla_on_comment();

REVOKE ALL ON FUNCTION
  app.sla_rule(text, public."Priority", text), app.sla_respond(text), app.sla_follow(text),
  app.sla_on_ticket(), app.sla_on_status(), app.sla_on_comment()
  FROM PUBLIC;

-- The app reads them, for the staff alone. Nothing it does writes them.
GRANT SELECT ON ticket_sla, sla_pause TO itask_app;
ALTER TABLE ticket_sla ENABLE ROW LEVEL SECURITY;
ALTER TABLE sla_pause ENABLE ROW LEVEL SECURITY;
CREATE POLICY ticket_sla_read ON ticket_sla FOR SELECT TO itask_app
  USING ((SELECT app.is_admin()) OR (
    (SELECT app.is_staff_person()) AND workspace_id = ANY ((SELECT app.member_workspaces())::text[])));
CREATE POLICY sla_pause_read ON sla_pause FOR SELECT TO itask_app
  USING ((SELECT app.is_admin()) OR (
    (SELECT app.is_staff_person()) AND workspace_id = ANY ((SELECT app.member_workspaces())::text[])));
