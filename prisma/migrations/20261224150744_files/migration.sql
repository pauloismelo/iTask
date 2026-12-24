-- CreateTable
CREATE TABLE "file" (
    "id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "board_id" TEXT NOT NULL,
    "ticket_id" TEXT,
    "comment_id" TEXT,
    "column_id" TEXT,
    "uploader_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "content_type" TEXT NOT NULL,
    "storage_key" TEXT NOT NULL,
    "checked_at" TIMESTAMPTZ(3),
    "ready_at" TIMESTAMPTZ(3),
    "deleted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "file_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "file_storage_key_key" ON "file"("storage_key");

-- CreateIndex
CREATE INDEX "file_ticket_id_idx" ON "file"("ticket_id");

-- CreateIndex
CREATE INDEX "file_comment_id_idx" ON "file"("comment_id");

-- CreateIndex
CREATE INDEX "file_column_id_idx" ON "file"("column_id");

-- CreateIndex
CREATE INDEX "file_uploader_id_idx" ON "file"("uploader_id");

-- AddForeignKey
ALTER TABLE "file" ADD CONSTRAINT "file_board_id_workspace_id_fkey" FOREIGN KEY ("board_id", "workspace_id") REFERENCES "board"("id", "workspace_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "file" ADD CONSTRAINT "file_ticket_id_workspace_id_fkey" FOREIGN KEY ("ticket_id", "workspace_id") REFERENCES "ticket"("id", "workspace_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "file" ADD CONSTRAINT "file_comment_id_workspace_id_fkey" FOREIGN KEY ("comment_id", "workspace_id") REFERENCES "comment"("id", "workspace_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "file" ADD CONSTRAINT "file_column_id_board_id_fkey" FOREIGN KEY ("column_id", "board_id") REFERENCES "board_column"("id", "board_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "file" ADD CONSTRAINT "file_uploader_id_fkey" FOREIGN KEY ("uploader_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ---------- Files: rules and row-level security ----------
-- Standard Postgres only. The bytes are in storage; these rows say who may ask for them.

ALTER TABLE file ADD CONSTRAINT file_size CHECK (size > 0 AND size <= 25 * 1024 * 1024);
-- Attached means checked and on a ticket. A comment or a column value is on a ticket too.
ALTER TABLE file ADD CONSTRAINT file_attached CHECK (
  (ready_at IS NULL OR (ticket_id IS NOT NULL AND checked_at IS NOT NULL))
  AND (ticket_id IS NOT NULL OR (comment_id IS NULL AND column_id IS NULL)));

-- Not SECURITY DEFINER: current_user must stay the role that made the change, and the sub-selects
-- must see only what that person sees.
CREATE FUNCTION app.guard_file_update() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF (NEW.id, NEW.workspace_id, NEW.board_id, NEW.uploader_id, NEW.name, NEW.size, NEW.content_type,
      NEW.storage_key, NEW.created_at)
     IS DISTINCT FROM
     (OLD.id, OLD.workspace_id, OLD.board_id, OLD.uploader_id, OLD.name, OLD.size, OLD.content_type,
      OLD.storage_key, OLD.created_at) THEN
    RAISE EXCEPTION 'this part of a file never changes' USING ERRCODE = '23514';
  END IF;
  IF OLD.ready_at IS NOT NULL
     AND (NEW.ticket_id, NEW.comment_id, NEW.column_id, NEW.ready_at, NEW.checked_at)
     IS DISTINCT FROM (OLD.ticket_id, OLD.comment_id, OLD.column_id, OLD.ready_at, OLD.checked_at) THEN
    RAISE EXCEPTION 'an attached file stays where it is' USING ERRCODE = '23514';
  END IF;
  IF current_user = 'itask_app' THEN
    IF NEW.deleted_at IS DISTINCT FROM OLD.deleted_at AND NOT app.is_admin() THEN
      RAISE EXCEPTION 'only administrators delete and restore files' USING ERRCODE = '42501';
    END IF;
    IF OLD.ready_at IS NULL AND NEW.ready_at IS NOT NULL THEN
      IF OLD.uploader_id IS DISTINCT FROM app.current_user_id()
         OR NOT app.ticket_takes_comments(NEW.ticket_id)
         OR NOT EXISTS (SELECT 1 FROM public.ticket t WHERE t.id = NEW.ticket_id AND t.board_id = NEW.board_id)
         OR (NEW.comment_id IS NOT NULL AND NOT EXISTS (
              SELECT 1 FROM public.comment c WHERE c.id = NEW.comment_id AND c.ticket_id = NEW.ticket_id
                AND c.author_id = app.current_user_id() AND c.deleted_at IS NULL))
         OR (NEW.column_id IS NOT NULL AND NOT app.is_staff_person())
         OR (NOT app.is_staff_person() AND app.ticket_is_closed(NEW.ticket_id)) THEN
        RAISE EXCEPTION 'the file cannot be attached there' USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER file_guard BEFORE UPDATE ON file FOR EACH ROW EXECUTE FUNCTION app.guard_file_update();
REVOKE ALL ON FUNCTION app.guard_file_update() FROM PUBLIC;

-- Records are never erased by the app. The daily job will remove uploads nobody attached.
GRANT SELECT, INSERT, UPDATE ON file TO itask_app;
ALTER TABLE file ENABLE ROW LEVEL SECURITY;

-- Attached: visible with its ticket, its comment and its column, whose policies apply here.
-- Not yet attached: only to whoever is uploading it.
CREATE POLICY file_read ON file FOR SELECT TO itask_app
  USING ((SELECT app.is_admin()) OR (
    workspace_id = ANY ((SELECT app.member_workspaces())::text[]) AND deleted_at IS NULL
    AND CASE
      WHEN ready_at IS NULL THEN uploader_id = (SELECT app.current_user_id())
      ELSE EXISTS (SELECT 1 FROM ticket t WHERE t.id = file.ticket_id)
        AND (comment_id IS NULL OR EXISTS (SELECT 1 FROM comment c WHERE c.id = file.comment_id))
        AND (column_id IS NULL OR EXISTS (SELECT 1 FROM board_column b WHERE b.id = file.column_id))
    END));
-- Every file starts unattached. A User uploads for their own ticket, or for one they are creating.
CREATE POLICY file_insert ON file FOR INSERT TO itask_app
  WITH CHECK (
    app.can_change_workspace(workspace_id) AND uploader_id = app.current_user_id()
    AND checked_at IS NULL AND ready_at IS NULL AND deleted_at IS NULL
    AND comment_id IS NULL AND column_id IS NULL
    AND EXISTS (SELECT 1 FROM board b WHERE b.id = file.board_id AND b.deleted_at IS NULL)
    AND (ticket_id IS NULL OR (
      app.ticket_takes_comments(ticket_id)
      AND EXISTS (SELECT 1 FROM ticket t WHERE t.id = file.ticket_id AND t.board_id = file.board_id))));
CREATE POLICY file_update ON file FOR UPDATE TO itask_app
  USING (app.can_change_workspace(workspace_id) AND (app.is_admin() OR uploader_id = app.current_user_id()))
  WITH CHECK (app.can_change_workspace(workspace_id) AND (app.is_admin() OR uploader_id = app.current_user_id()));
