-- CreateEnum
CREATE TYPE "NotificationKind" AS ENUM ('STATUS', 'NEW_TICKET', 'COMMENT', 'ASSIGNED', 'MENTION');

-- CreateTable
CREATE TABLE "notification" (
    "id" BIGSERIAL NOT NULL,
    "user_id" TEXT NOT NULL,
    "ticket_id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "actor_id" TEXT,
    "kind" "NotificationKind" NOT NULL,
    "status_id" TEXT,
    "txid" BIGINT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "read_at" TIMESTAMPTZ(3),

    CONSTRAINT "notification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "notification_user_id_id_idx" ON "notification"("user_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "notification_user_id_ticket_id_txid_key" ON "notification"("user_id", "ticket_id", "txid");

-- AddForeignKey
ALTER TABLE "notification" ADD CONSTRAINT "notification_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification" ADD CONSTRAINT "notification_ticket_id_workspace_id_fkey" FOREIGN KEY ("ticket_id", "workspace_id") REFERENCES "ticket"("id", "workspace_id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ---------- Notifications: created by the database ----------
-- Every way a ticket or comment changes goes through here. Whoever acted is never told.

CREATE FUNCTION app.notify(
  person text, target text, what public."NotificationKind", moved_to text DEFAULT NULL
) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  INSERT INTO public.notification (user_id, ticket_id, workspace_id, actor_id, kind, status_id, txid)
  SELECT person, t.id, t.workspace_id, app.current_user_id(), what, moved_to,
    pg_current_xact_id()::text::bigint
  FROM public.ticket t
  WHERE t.id = target AND person <> app.current_user_id()
  -- One action, one notification: the most specific kind stays.
  ON CONFLICT (user_id, ticket_id, txid) DO UPDATE
  SET kind = excluded.kind, status_id = excluded.status_id
  WHERE excluded.kind > notification.kind
$$;

-- Whose ticket it is: the requester and the assignee and, on a subitem, the requester of its ticket.
CREATE FUNCTION app.ticket_people(target text) RETURNS SETOF text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT person FROM public.ticket t
  LEFT JOIN public.ticket p ON p.id = t.parent_id
  CROSS JOIN LATERAL (VALUES (t.requester_id), (t.assignee_id), (p.requester_id)) v (person)
  WHERE t.id = target AND person IS NOT NULL
  GROUP BY person
$$;

CREATE FUNCTION app.notify_ticket() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.parent_id IS NULL THEN
      PERFORM app.notify(u.id, NEW.id, 'NEW_TICKET') FROM public."user" u
      WHERE u.deactivated_at IS NULL AND (u.role = 'ADMIN' OR (u.role = 'TECHNICAL' AND EXISTS (
        SELECT 1 FROM public.workspace_member m
        WHERE m.user_id = u.id AND m.workspace_id = NEW.workspace_id)));
    END IF;
    IF NEW.assignee_id IS NOT NULL THEN
      PERFORM app.notify(NEW.assignee_id, NEW.id, 'ASSIGNED');
    END IF;
  ELSE
    IF NEW.assignee_id IS NOT NULL AND NEW.assignee_id IS DISTINCT FROM OLD.assignee_id THEN
      PERFORM app.notify(NEW.assignee_id, NEW.id, 'ASSIGNED');
    END IF;
    IF NEW.status_id IS DISTINCT FROM OLD.status_id THEN
      PERFORM app.notify(person, NEW.id, 'STATUS', NEW.status_id)
      FROM app.ticket_people(NEW.id) AS person;
    END IF;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER ticket_notify AFTER INSERT ON ticket
  FOR EACH ROW EXECUTE FUNCTION app.notify_ticket();
CREATE TRIGGER ticket_notify_change AFTER UPDATE OF status_id, assignee_id ON ticket
  FOR EACH ROW EXECUTE FUNCTION app.notify_ticket();

CREATE FUNCTION app.notify_comment() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  -- An internal note is told to the staff alone.
  PERFORM app.notify(u.id, NEW.ticket_id, 'COMMENT')
  FROM app.ticket_people(NEW.ticket_id) AS person
  JOIN public."user" u ON u.id = person
  WHERE NOT NEW.internal OR u.role <> 'USER';
  RETURN NULL;
END $$;
CREATE TRIGGER comment_notify AFTER INSERT ON comment
  FOR EACH ROW EXECUTE FUNCTION app.notify_comment();

CREATE FUNCTION app.notify_mention() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM app.notify(NEW.user_id, c.ticket_id, 'MENTION')
  FROM public.comment c WHERE c.id = NEW.comment_id;
  RETURN NULL;
END $$;
CREATE TRIGGER mention_notify AFTER INSERT ON comment_mention
  FOR EACH ROW EXECUTE FUNCTION app.notify_mention();

REVOKE ALL ON FUNCTION
  app.notify(text, text, public."NotificationKind", text), app.ticket_people(text),
  app.notify_ticket(), app.notify_comment(), app.notify_mention()
  FROM PUBLIC;

-- Each person reads their own, of tickets they can see, and writes only that they read it.
GRANT SELECT, UPDATE (read_at) ON notification TO itask_app;
ALTER TABLE notification ENABLE ROW LEVEL SECURITY;
CREATE POLICY notification_read ON notification FOR SELECT TO itask_app
  USING (user_id = (SELECT app.current_user_id())
    AND EXISTS (SELECT 1 FROM ticket t WHERE t.id = notification.ticket_id));
CREATE POLICY notification_mark ON notification FOR UPDATE TO itask_app
  USING (user_id = (SELECT app.current_user_id()))
  WITH CHECK (user_id = (SELECT app.current_user_id()));
