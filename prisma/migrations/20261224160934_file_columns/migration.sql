-- AlterEnum
ALTER TYPE "ColumnType" ADD VALUE 'FILE';

-- ---------- File columns ----------
-- The new value cannot be used as an enum in the transaction that adds it, hence the text comparisons.

-- As before, and a column value goes on a live File column of a ticket, not of a subitem.
CREATE OR REPLACE FUNCTION app.guard_file_update() RETURNS trigger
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
         OR (NEW.column_id IS NOT NULL AND NOT (
              app.is_staff_person() AND NEW.comment_id IS NULL
              AND EXISTS (SELECT 1 FROM public.board_column b WHERE b.id = NEW.column_id
                AND b.board_id = NEW.board_id AND b.type::text = 'FILE' AND b.deleted_at IS NULL)
              AND EXISTS (SELECT 1 FROM public.ticket t WHERE t.id = NEW.ticket_id AND t.parent_id IS NULL)))
         OR (NOT app.is_staff_person() AND app.ticket_is_closed(NEW.ticket_id)) THEN
        RAISE EXCEPTION 'the file cannot be attached there' USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END $$;

-- Staff take a file out of a column as they change any value. A plain UPDATE cannot do it: they may
-- not read a deleted file, so the row they would leave behind is refused. Restoring stays with
-- Administrators.
CREATE FUNCTION app.remove_column_file(target text) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH removed AS (
    UPDATE public.file f SET deleted_at = now()
    WHERE f.id = target AND f.deleted_at IS NULL AND f.ready_at IS NOT NULL
      AND app.is_staff_person() AND app.can_change_workspace(f.workspace_id)
      AND app.ticket_takes_comments(f.ticket_id)
      AND EXISTS (SELECT 1 FROM public.board_column b WHERE b.id = f.column_id AND b.deleted_at IS NULL)
    RETURNING 1)
  SELECT EXISTS (SELECT 1 FROM removed)
$$;
REVOKE ALL ON FUNCTION app.remove_column_file(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.remove_column_file(text) TO itask_app;
