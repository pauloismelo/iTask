-- CreateTable
CREATE TABLE "comment" (
    "id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "ticket_id" TEXT NOT NULL,
    "author_id" TEXT NOT NULL,
    "body" TEXT NOT NULL DEFAULT '',
    "internal" BOOLEAN NOT NULL DEFAULT false,
    "previous_status_id" TEXT,
    "edited_at" TIMESTAMPTZ(3),
    "deleted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "comment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "comment_mention" (
    "comment_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,

    CONSTRAINT "comment_mention_pkey" PRIMARY KEY ("comment_id","user_id")
);

-- CreateIndex
CREATE INDEX "comment_ticket_id_idx" ON "comment"("ticket_id");

-- CreateIndex
CREATE INDEX "comment_author_id_idx" ON "comment"("author_id");

-- CreateIndex
CREATE UNIQUE INDEX "comment_id_workspace_id_key" ON "comment"("id", "workspace_id");

-- CreateIndex
CREATE INDEX "comment_mention_user_id_idx" ON "comment_mention"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "ticket_id_workspace_id_key" ON "ticket"("id", "workspace_id");

-- AddForeignKey
ALTER TABLE "comment" ADD CONSTRAINT "comment_ticket_id_workspace_id_fkey" FOREIGN KEY ("ticket_id", "workspace_id") REFERENCES "ticket"("id", "workspace_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comment" ADD CONSTRAINT "comment_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comment_mention" ADD CONSTRAINT "comment_mention_comment_id_workspace_id_fkey" FOREIGN KEY ("comment_id", "workspace_id") REFERENCES "comment"("id", "workspace_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comment_mention" ADD CONSTRAINT "comment_mention_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ---------- Comments and mentions: rules and row-level security ----------
-- Standard Postgres only.

ALTER TABLE comment ADD CONSTRAINT comment_body_length CHECK (char_length(body) <= 10000);

-- A ticket or subitem that still takes comments: nothing deleted above it.
CREATE FUNCTION app.ticket_takes_comments(target text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.ticket t
    WHERE t.id = target AND t.deleted_at IS NULL AND app.board_is_live(t.board_id)
      AND (t.parent_id IS NULL OR app.ticket_is_live(t.parent_id)))
$$;
-- Closed itself, or a subitem of a Closed ticket.
CREATE FUNCTION app.ticket_is_closed(target text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.ticket t
    JOIN public.ticket x ON x.id = t.id OR x.id = t.parent_id
    JOIN public.board_status s ON s.id = x.status_id
    WHERE t.id = target AND s.meaning = 'CLOSED')
$$;

-- What a User's comment does to the status. A User cannot change a ticket, so the database does it.
-- previous_status_id tells the service what to record; whatever the caller sent is discarded.
CREATE FUNCTION app.apply_user_comment() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  item public.ticket%ROWTYPE;
  meaning public."StatusMeaning";
BEGIN
  NEW.previous_status_id := NULL;
  IF app.is_staff_person() THEN
    RETURN NEW;
  END IF;
  -- Only for the person's own ticket. Anything else is left for the policy to refuse, silently.
  SELECT t.* INTO item FROM public.ticket t
  WHERE t.id = NEW.ticket_id
    AND app.can_change_workspace(t.workspace_id)
    AND app.ticket_takes_comments(t.id)
    AND app.current_user_id() = coalesce(
      (SELECT p.requester_id FROM public.ticket p WHERE p.id = t.parent_id), t.requester_id);
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;
  -- The parent first, as when a ticket is moved. The locks make a simultaneous change wait.
  PERFORM 1 FROM public.ticket p WHERE p.id = item.parent_id FOR SHARE;
  SELECT t.* INTO item FROM public.ticket t WHERE t.id = NEW.ticket_id FOR UPDATE;
  IF app.ticket_is_closed(item.id) THEN
    RAISE EXCEPTION 'the ticket is closed' USING ERRCODE = '23514';
  END IF;
  SELECT s.meaning INTO meaning FROM public.board_status s WHERE s.id = item.status_id;
  IF meaning IN ('WAITING', 'RESOLVED') THEN
    UPDATE public.ticket
    SET status_id = app.first_status(item.board_id, 'IN_PROGRESS'), updated_at = now()
    WHERE id = item.id;
    NEW.previous_status_id := item.status_id;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER comment_status BEFORE INSERT ON comment FOR EACH ROW EXECUTE FUNCTION app.apply_user_comment();

-- Not SECURITY DEFINER: current_user must stay the role that made the change.
CREATE FUNCTION app.guard_comment_update() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF (NEW.id, NEW.workspace_id, NEW.ticket_id, NEW.author_id, NEW.internal, NEW.previous_status_id, NEW.created_at)
     IS DISTINCT FROM
     (OLD.id, OLD.workspace_id, OLD.ticket_id, OLD.author_id, OLD.internal, OLD.previous_status_id, OLD.created_at) THEN
    RAISE EXCEPTION 'this part of a comment never changes' USING ERRCODE = '23514';
  END IF;
  IF current_user = 'itask_app' THEN
    IF NEW.deleted_at IS DISTINCT FROM OLD.deleted_at AND NOT app.is_admin() THEN
      RAISE EXCEPTION 'only administrators delete and restore comments' USING ERRCODE = '42501';
    END IF;
    IF (NEW.body, NEW.edited_at) IS DISTINCT FROM (OLD.body, OLD.edited_at) THEN
      IF OLD.author_id IS DISTINCT FROM app.current_user_id() THEN
        RAISE EXCEPTION 'only the author edits a comment' USING ERRCODE = '42501';
      END IF;
      IF OLD.deleted_at IS NOT NULL OR NOT app.ticket_takes_comments(OLD.ticket_id)
         OR (NOT app.is_staff_person() AND app.ticket_is_closed(OLD.ticket_id)) THEN
        RAISE EXCEPTION 'the comment can no longer be edited' USING ERRCODE = '23514';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER comment_guard BEFORE UPDATE ON comment FOR EACH ROW EXECUTE FUNCTION app.guard_comment_update();

-- Whether the person asking may mention someone in a comment. The mentioned person must be able to
-- see the comment; a User may only name whoever is already in the ticket.
CREATE FUNCTION app.can_mention(person text, target text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.comment c
    JOIN public.ticket t ON t.id = c.ticket_id
    WHERE c.id = target
      AND (app.works_in(person, c.workspace_id, true) OR (
        NOT c.internal AND app.works_in(person, c.workspace_id, false)
        AND person = coalesce(
          (SELECT p.requester_id FROM public.ticket p WHERE p.id = t.parent_id), t.requester_id)))
      AND (app.is_staff_person() OR (
        NOT app.ticket_is_closed(t.id)
        AND (person = t.assignee_id OR EXISTS (
          SELECT 1 FROM public.comment o
          WHERE o.ticket_id = c.ticket_id AND o.id <> c.id AND NOT o.internal AND o.deleted_at IS NULL
            AND (o.author_id = person OR EXISTS (
              SELECT 1 FROM public.comment_mention m WHERE m.comment_id = o.id AND m.user_id = person)))))))
$$;

REVOKE ALL ON FUNCTION
  app.ticket_takes_comments(text), app.ticket_is_closed(text), app.apply_user_comment(),
  app.guard_comment_update(), app.can_mention(text, text)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION
  app.ticket_takes_comments(text), app.ticket_is_closed(text), app.can_mention(text, text)
  TO itask_app;

-- Comments are only hidden. A mention goes when its author edits it out.
GRANT SELECT, INSERT, UPDATE ON comment TO itask_app;
GRANT SELECT, INSERT, DELETE ON comment_mention TO itask_app;
ALTER TABLE comment ENABLE ROW LEVEL SECURITY;
ALTER TABLE comment_mention ENABLE ROW LEVEL SECURITY;

-- A comment is visible when its ticket is, whose own policy applies here.
CREATE POLICY comment_read ON comment FOR SELECT TO itask_app
  USING ((SELECT app.is_admin()) OR (
    workspace_id = ANY ((SELECT app.member_workspaces())::text[]) AND deleted_at IS NULL
    AND ((SELECT app.is_staff_person()) OR NOT internal)
    AND EXISTS (SELECT 1 FROM ticket t WHERE t.id = comment.ticket_id)));
CREATE POLICY comment_insert ON comment FOR INSERT TO itask_app
  WITH CHECK (
    app.can_change_workspace(workspace_id) AND author_id = app.current_user_id()
    AND deleted_at IS NULL AND edited_at IS NULL
    AND (NOT internal OR app.is_staff(workspace_id))
    AND app.ticket_takes_comments(ticket_id)
    AND EXISTS (SELECT 1 FROM ticket t WHERE t.id = comment.ticket_id));
CREATE POLICY comment_update ON comment FOR UPDATE TO itask_app
  USING (app.can_change_workspace(workspace_id) AND (app.is_admin() OR author_id = app.current_user_id()))
  WITH CHECK (app.can_change_workspace(workspace_id) AND (app.is_admin() OR author_id = app.current_user_id()));

CREATE POLICY mention_read ON comment_mention FOR SELECT TO itask_app
  USING (EXISTS (SELECT 1 FROM comment c WHERE c.id = comment_mention.comment_id));
CREATE POLICY mention_insert ON comment_mention FOR INSERT TO itask_app
  WITH CHECK (
    app.can_change_workspace(workspace_id)
    AND EXISTS (SELECT 1 FROM comment c WHERE c.id = comment_mention.comment_id
      AND c.author_id = app.current_user_id() AND c.deleted_at IS NULL)
    AND app.can_mention(user_id, comment_id));
CREATE POLICY mention_delete ON comment_mention FOR DELETE TO itask_app
  USING (
    app.can_change_workspace(workspace_id)
    AND (app.is_staff_person() OR NOT app.ticket_is_closed(
      (SELECT c.ticket_id FROM comment c WHERE c.id = comment_mention.comment_id)))
    AND EXISTS (SELECT 1 FROM comment c WHERE c.id = comment_mention.comment_id
      AND c.author_id = app.current_user_id() AND c.deleted_at IS NULL));

-- Whoever wrote or is mentioned in a comment you can see may be named. The policies above apply here.
CREATE POLICY user_in_comment ON "user" FOR SELECT TO itask_app
  USING (EXISTS (SELECT 1 FROM comment c WHERE c.author_id = "user".id)
    OR EXISTS (SELECT 1 FROM comment_mention m WHERE m.user_id = "user".id));
