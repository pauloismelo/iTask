-- Faster read policies. No access rule changes.
--
-- A function given a column of the row runs once for every row read. A sub-select with no such
-- argument runs once per query, so each question about the person is now asked that way: the
-- function answers with the whole set, and the row is looked up in it.
-- Write policies are unchanged: they run only for the few rows being written.

-- The companies a person who is not an Administrator can read. Same rule as can_access_workspace.
CREATE FUNCTION app.member_workspaces() RETURNS text[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(array_agg(w.id), '{}')
  FROM public.workspace_member m
  JOIN public."user" u ON u.id = m.user_id
  JOIN public.workspace w ON w.id = m.workspace_id
  WHERE m.user_id = app.current_user_id() AND u.deactivated_at IS NULL AND w.archived_at IS NULL
$$;
-- The role half of is_staff.
CREATE FUNCTION app.is_staff_person() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public."user" u
    WHERE u.id = app.current_user_id() AND u.role IN ('TECHNICAL', 'ADMIN') AND u.deactivated_at IS NULL)
$$;
-- The boards of those companies that were not deleted.
CREATE FUNCTION app.live_boards() RETURNS text[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(array_agg(b.id), '{}') FROM public.board b
  WHERE b.deleted_at IS NULL AND b.workspace_id = ANY (app.member_workspaces())
$$;
-- Everyone who shares one of those companies. Same rule as shares_workspace_with.
CREATE FUNCTION app.colleagues() RETURNS SETOF text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT m.user_id FROM public.workspace_member m WHERE m.workspace_id = ANY (app.member_workspaces())
$$;
REVOKE ALL ON FUNCTION app.member_workspaces(), app.is_staff_person(), app.live_boards(), app.colleagues()
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.member_workspaces(), app.is_staff_person(), app.live_boards(), app.colleagues()
  TO itask_app;

ALTER POLICY workspace_read ON workspace USING (
  (SELECT app.is_admin()) OR id = ANY ((SELECT app.member_workspaces())::text[]));
ALTER POLICY member_read ON workspace_member USING (
  (SELECT app.is_admin()) OR workspace_id = ANY ((SELECT app.member_workspaces())::text[]));
ALTER POLICY user_read ON "user" USING (
  id = (SELECT app.current_user_id()) OR (SELECT app.is_admin()) OR id IN (SELECT app.colleagues()));

ALTER POLICY folder_read ON folder USING (
  (SELECT app.is_admin()) OR workspace_id = ANY ((SELECT app.member_workspaces())::text[]));
ALTER POLICY board_read ON board USING (
  (SELECT app.is_admin())
  OR (workspace_id = ANY ((SELECT app.member_workspaces())::text[]) AND deleted_at IS NULL));
ALTER POLICY group_read ON board_group USING (
  (SELECT app.is_admin()) OR (
    workspace_id = ANY ((SELECT app.member_workspaces())::text[]) AND deleted_at IS NULL
    AND board_id = ANY ((SELECT app.live_boards())::text[])
    AND ((SELECT app.is_staff_person()) OR EXISTS (SELECT 1 FROM ticket t WHERE t.group_id = board_group.id))));
ALTER POLICY status_read ON board_status USING (
  (SELECT app.is_admin()) OR (
    workspace_id = ANY ((SELECT app.member_workspaces())::text[])
    AND board_id = ANY ((SELECT app.live_boards())::text[])));
ALTER POLICY column_read ON board_column USING (
  (SELECT app.is_admin()) OR (
    workspace_id = ANY ((SELECT app.member_workspaces())::text[]) AND deleted_at IS NULL
    AND board_id = ANY ((SELECT app.live_boards())::text[])));
-- A subitem still asks about its ticket one at a time.
ALTER POLICY ticket_read ON ticket USING (
  (SELECT app.is_admin()) OR (
    workspace_id = ANY ((SELECT app.member_workspaces())::text[]) AND deleted_at IS NULL
    AND board_id = ANY ((SELECT app.live_boards())::text[])
    AND CASE
      WHEN parent_id IS NULL
        THEN (SELECT app.is_staff_person()) OR requester_id = (SELECT app.current_user_id())
      ELSE app.ticket_is_live(parent_id) AND ((SELECT app.is_staff_person()) OR app.requested_by_me(parent_id))
    END));

ALTER POLICY audit_admin_read ON audit_event USING ((SELECT app.is_admin()));
ALTER POLICY activity_admin_read ON activity_event USING ((SELECT app.is_admin()));
ALTER POLICY invitation_admin ON invitation USING ((SELECT app.is_admin()));
ALTER POLICY invitation_workspace_admin ON invitation_workspace USING ((SELECT app.is_admin()));
