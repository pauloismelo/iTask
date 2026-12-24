-- On a subitem, a User may also name whoever is already in its ticket: its assignee, and the authors
-- and the mentioned of the comments the User sees there. Nothing else changes.
CREATE OR REPLACE FUNCTION app.can_mention(person text, target text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.comment c
    JOIN public.ticket t ON t.id = c.ticket_id
    LEFT JOIN public.ticket p ON p.id = t.parent_id
    WHERE c.id = target
      AND (app.works_in(person, c.workspace_id, true) OR (
        NOT c.internal AND app.works_in(person, c.workspace_id, false)
        AND person = coalesce(p.requester_id, t.requester_id)))
      AND (app.is_staff_person() OR (
        NOT app.ticket_is_closed(t.id)
        AND (person = t.assignee_id OR person = p.assignee_id OR EXISTS (
          SELECT 1 FROM public.comment o
          WHERE o.ticket_id IN (t.id, p.id) AND o.id <> c.id AND NOT o.internal AND o.deleted_at IS NULL
            AND (o.author_id = person OR EXISTS (
              SELECT 1 FROM public.comment_mention m WHERE m.comment_id = o.id AND m.user_id = person)))))))
$$;
