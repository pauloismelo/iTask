-- AlterTable
ALTER TABLE "notification" ADD COLUMN     "actor_name" TEXT;

-- The name is kept as it was: a User cannot read every colleague's, and is told who acted.
CREATE OR REPLACE FUNCTION app.notify(
  person text, target text, what public."NotificationKind", moved_to text DEFAULT NULL
) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  INSERT INTO public.notification
    (user_id, ticket_id, workspace_id, actor_id, actor_name, kind, status_id, txid)
  SELECT person, t.id, t.workspace_id, u.id, u.name, what, moved_to, pg_current_xact_id()::text::bigint
  FROM public.ticket t
  JOIN public."user" u ON u.id = app.current_user_id()
  WHERE t.id = target AND person <> u.id
  -- One action, one notification: the most specific kind stays.
  ON CONFLICT (user_id, ticket_id, txid) DO UPDATE
  SET kind = excluded.kind, status_id = excluded.status_id
  WHERE excluded.kind > notification.kind
$$;
