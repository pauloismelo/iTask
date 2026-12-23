-- A ticket never lands in a deleted group. The shared lock waits for a deletion in progress,
-- and a deletion waits for tickets being created.
CREATE FUNCTION app.lock_ticket_group() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM 1 FROM public.board_group g WHERE g.id = NEW.group_id AND g.deleted_at IS NULL FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'the group was deleted' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION app.lock_ticket_group() FROM PUBLIC;
-- Only new tickets and moves: a deleted ticket may stay in a group deleted after it.
CREATE TRIGGER ticket_live_group BEFORE INSERT ON ticket
  FOR EACH ROW EXECUTE FUNCTION app.lock_ticket_group();
CREATE TRIGGER ticket_live_group_move BEFORE UPDATE OF group_id ON ticket
  FOR EACH ROW WHEN (NEW.group_id IS DISTINCT FROM OLD.group_id) EXECUTE FUNCTION app.lock_ticket_group();

-- Whoever requested or holds a ticket you can see is someone you may name: an Administrator, who
-- belongs to no company, or a person who has since left. The ticket's own policy applies here.
CREATE POLICY user_on_ticket ON "user" FOR SELECT TO itask_app
  USING (EXISTS (SELECT 1 FROM ticket t WHERE t.requester_id = "user".id OR t.assignee_id = "user".id));
