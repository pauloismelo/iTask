-- CreateEnum
CREATE TYPE "StatusMeaning" AS ENUM ('NEW', 'IN_PROGRESS', 'WAITING', 'RESOLVED', 'CLOSED');

-- CreateEnum
CREATE TYPE "Priority" AS ENUM ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW');

-- CreateEnum
CREATE TYPE "ColumnType" AS ENUM ('TEXT', 'NUMBER', 'DATE', 'PERSON', 'TIMELINE');

-- CreateTable
CREATE TABLE "folder" (
    "id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "folder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "board" (
    "id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "folder_id" TEXT,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "board_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "board_group" (
    "id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "board_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "color" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "board_group_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "board_status" (
    "id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "board_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "color" TEXT NOT NULL,
    "meaning" "StatusMeaning" NOT NULL,
    "position" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "board_status_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "board_column" (
    "id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "board_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "ColumnType" NOT NULL,
    "position" INTEGER NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "board_column_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ticket" (
    "id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "board_id" TEXT NOT NULL,
    "group_id" TEXT NOT NULL,
    "status_id" TEXT NOT NULL,
    "parent_id" TEXT,
    "number" INTEGER NOT NULL DEFAULT 0,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "priority" "Priority" NOT NULL DEFAULT 'MEDIUM',
    "requester_id" TEXT NOT NULL,
    "assignee_id" TEXT,
    "deleted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ticket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ticket_value" (
    "ticket_id" TEXT NOT NULL,
    "column_id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "board_id" TEXT NOT NULL,
    "text_value" TEXT,
    "number_value" DECIMAL(65,30),
    "date_value" DATE,
    "end_date" DATE,
    "person_id" TEXT,

    CONSTRAINT "ticket_value_pkey" PRIMARY KEY ("ticket_id","column_id")
);

-- CreateTable
CREATE TABLE "ticket_counter" (
    "workspace_id" TEXT NOT NULL,
    "last" INTEGER NOT NULL,

    CONSTRAINT "ticket_counter_pkey" PRIMARY KEY ("workspace_id")
);

-- CreateIndex
CREATE INDEX "folder_workspace_id_idx" ON "folder"("workspace_id");

-- CreateIndex
CREATE UNIQUE INDEX "folder_id_workspace_id_key" ON "folder"("id", "workspace_id");

-- CreateIndex
CREATE INDEX "board_workspace_id_idx" ON "board"("workspace_id");

-- CreateIndex
CREATE UNIQUE INDEX "board_id_workspace_id_key" ON "board"("id", "workspace_id");

-- CreateIndex
CREATE INDEX "board_group_board_id_idx" ON "board_group"("board_id");

-- CreateIndex
CREATE UNIQUE INDEX "board_group_id_board_id_key" ON "board_group"("id", "board_id");

-- CreateIndex
CREATE INDEX "board_status_board_id_idx" ON "board_status"("board_id");

-- CreateIndex
CREATE UNIQUE INDEX "board_status_id_board_id_key" ON "board_status"("id", "board_id");

-- CreateIndex
CREATE INDEX "board_column_board_id_idx" ON "board_column"("board_id");

-- CreateIndex
CREATE UNIQUE INDEX "board_column_id_board_id_key" ON "board_column"("id", "board_id");

-- CreateIndex
CREATE INDEX "ticket_board_id_idx" ON "ticket"("board_id");

-- CreateIndex
CREATE INDEX "ticket_group_id_idx" ON "ticket"("group_id");

-- CreateIndex
CREATE INDEX "ticket_parent_id_idx" ON "ticket"("parent_id");

-- CreateIndex
CREATE INDEX "ticket_requester_id_idx" ON "ticket"("requester_id");

-- CreateIndex
CREATE INDEX "ticket_assignee_id_idx" ON "ticket"("assignee_id");

-- CreateIndex
CREATE UNIQUE INDEX "ticket_workspace_id_number_key" ON "ticket"("workspace_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "ticket_id_board_id_group_id_key" ON "ticket"("id", "board_id", "group_id");

-- CreateIndex
CREATE UNIQUE INDEX "ticket_id_board_id_workspace_id_key" ON "ticket"("id", "board_id", "workspace_id");

-- CreateIndex
CREATE INDEX "ticket_value_column_id_idx" ON "ticket_value"("column_id");

-- AddForeignKey
ALTER TABLE "folder" ADD CONSTRAINT "folder_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "board" ADD CONSTRAINT "board_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "board" ADD CONSTRAINT "board_folder_id_workspace_id_fkey" FOREIGN KEY ("folder_id", "workspace_id") REFERENCES "folder"("id", "workspace_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "board_group" ADD CONSTRAINT "board_group_board_id_workspace_id_fkey" FOREIGN KEY ("board_id", "workspace_id") REFERENCES "board"("id", "workspace_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "board_status" ADD CONSTRAINT "board_status_board_id_workspace_id_fkey" FOREIGN KEY ("board_id", "workspace_id") REFERENCES "board"("id", "workspace_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "board_column" ADD CONSTRAINT "board_column_board_id_workspace_id_fkey" FOREIGN KEY ("board_id", "workspace_id") REFERENCES "board"("id", "workspace_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket" ADD CONSTRAINT "ticket_board_id_workspace_id_fkey" FOREIGN KEY ("board_id", "workspace_id") REFERENCES "board"("id", "workspace_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket" ADD CONSTRAINT "ticket_group_id_board_id_fkey" FOREIGN KEY ("group_id", "board_id") REFERENCES "board_group"("id", "board_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket" ADD CONSTRAINT "ticket_status_id_board_id_fkey" FOREIGN KEY ("status_id", "board_id") REFERENCES "board_status"("id", "board_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket" ADD CONSTRAINT "ticket_parent_id_board_id_group_id_fkey" FOREIGN KEY ("parent_id", "board_id", "group_id") REFERENCES "ticket"("id", "board_id", "group_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket" ADD CONSTRAINT "ticket_requester_id_fkey" FOREIGN KEY ("requester_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket" ADD CONSTRAINT "ticket_assignee_id_fkey" FOREIGN KEY ("assignee_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_value" ADD CONSTRAINT "ticket_value_ticket_id_board_id_workspace_id_fkey" FOREIGN KEY ("ticket_id", "board_id", "workspace_id") REFERENCES "ticket"("id", "board_id", "workspace_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_value" ADD CONSTRAINT "ticket_value_column_id_board_id_fkey" FOREIGN KEY ("column_id", "board_id") REFERENCES "board_column"("id", "board_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_value" ADD CONSTRAINT "ticket_value_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------- Boards and tickets: checks, numbering and row-level security ----------
-- Standard Postgres only.

-- A board name is unique in its company, ignoring case. A deleted board frees its name.
CREATE UNIQUE INDEX board_workspace_name_key ON board (workspace_id, lower(name)) WHERE deleted_at IS NULL;

-- ---------- Who is asking, about boards ----------
CREATE FUNCTION app.is_staff(target text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT app.can_access_workspace(target) AND EXISTS (
    SELECT 1 FROM public."user" u
    WHERE u.id = app.current_user_id() AND u.role IN ('TECHNICAL', 'ADMIN') AND u.deactivated_at IS NULL)
$$;
-- Writing: an archived company is read-only for everyone, Administrators included.
CREATE FUNCTION app.can_change_workspace(target text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT app.can_access_workspace(target) AND EXISTS (
    SELECT 1 FROM public.workspace w WHERE w.id = target AND w.archived_at IS NULL)
$$;
CREATE FUNCTION app.board_is_live(target text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM public.board b WHERE b.id = target AND b.deleted_at IS NULL)
$$;
CREATE FUNCTION app.group_is_live(target text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM public.board_group g WHERE g.id = target AND g.deleted_at IS NULL)
$$;
CREATE FUNCTION app.ticket_is_live(target text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM public.ticket t WHERE t.id = target AND t.deleted_at IS NULL)
$$;
CREATE FUNCTION app.requested_by_me(target text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.ticket t WHERE t.id = target AND t.requester_id = app.current_user_id())
$$;
-- Where a User's ticket goes. They cannot read an empty group, so they ask for it here.
CREATE FUNCTION app.intake_group(target_board text) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT g.id FROM public.board_group g
  JOIN public.board b ON b.id = g.board_id
  WHERE g.board_id = target_board AND g.deleted_at IS NULL AND app.can_access_workspace(b.workspace_id)
  ORDER BY g.position, g.id LIMIT 1
$$;
CREATE FUNCTION app.first_status(target_board text, wanted public."StatusMeaning") RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT s.id FROM public.board_status s
  WHERE s.board_id = target_board AND s.meaning = wanted AND app.can_access_workspace(s.workspace_id)
  ORDER BY s.position, s.id LIMIT 1
$$;

-- ---------- Ticket rules ----------
-- The row lock on the counter makes simultaneous tickets wait, so numbers never repeat or skip.
CREATE FUNCTION app.number_ticket() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  INSERT INTO public.ticket_counter AS c (workspace_id, last) VALUES (NEW.workspace_id, 1)
  ON CONFLICT (workspace_id) DO UPDATE SET last = c.last + 1
  RETURNING c.last INTO NEW.number;
  RETURN NEW;
END $$;
CREATE TRIGGER ticket_number BEFORE INSERT ON ticket FOR EACH ROW EXECUTE FUNCTION app.number_ticket();

CREATE FUNCTION app.check_subitem() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.ticket t WHERE t.id = NEW.parent_id AND t.parent_id IS NOT NULL) THEN
    RAISE EXCEPTION 'subitems have one level' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ticket_one_level BEFORE INSERT ON ticket
  FOR EACH ROW WHEN (NEW.parent_id IS NOT NULL) EXECUTE FUNCTION app.check_subitem();

-- Not SECURITY DEFINER: current_user must stay the role that made the change.
CREATE FUNCTION app.guard_ticket_update() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF (NEW.id, NEW.workspace_id, NEW.board_id, NEW.parent_id, NEW.requester_id, NEW.number, NEW.created_at)
     IS DISTINCT FROM
     (OLD.id, OLD.workspace_id, OLD.board_id, OLD.parent_id, OLD.requester_id, OLD.number, OLD.created_at) THEN
    RAISE EXCEPTION 'this part of a ticket never changes' USING ERRCODE = '23514';
  END IF;
  IF NEW.group_id IS DISTINCT FROM OLD.group_id AND NOT app.group_is_live(NEW.group_id) THEN
    RAISE EXCEPTION 'the group was deleted' USING ERRCODE = '23514';
  END IF;
  IF current_user = 'itask_app' AND NOT app.is_admin() THEN
    IF NEW.deleted_at IS DISTINCT FROM OLD.deleted_at THEN
      RAISE EXCEPTION 'only administrators delete and restore tickets' USING ERRCODE = '42501';
    END IF;
    -- A Technical may only take a ticket nobody has.
    IF NEW.assignee_id IS DISTINCT FROM OLD.assignee_id
       AND (OLD.assignee_id IS NOT NULL OR NEW.assignee_id IS DISTINCT FROM app.current_user_id()) THEN
      RAISE EXCEPTION 'only administrators assign tickets' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ticket_guard BEFORE UPDATE ON ticket FOR EACH ROW EXECUTE FUNCTION app.guard_ticket_update();

-- A person named on a ticket must be able to see its company.
CREATE FUNCTION app.works_in(person text, target text, staff_only boolean) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public."user" u
    WHERE u.id = person AND u.deactivated_at IS NULL
      AND (NOT staff_only OR u.role IN ('TECHNICAL', 'ADMIN'))
      AND (u.role = 'ADMIN' OR EXISTS (
        SELECT 1 FROM public.workspace_member m WHERE m.user_id = u.id AND m.workspace_id = target)))
$$;
CREATE FUNCTION app.check_assignee() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  -- An assignee who later loses access stays on the ticket, so only a new one is checked.
  IF NEW.assignee_id IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.assignee_id IS DISTINCT FROM OLD.assignee_id)
     AND NOT app.works_in(NEW.assignee_id, NEW.workspace_id, true) THEN
    RAISE EXCEPTION 'the assignee must be a Technical or Administrator of the company' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ticket_assignee BEFORE INSERT OR UPDATE ON ticket FOR EACH ROW EXECUTE FUNCTION app.check_assignee();

CREATE FUNCTION app.check_value_person() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NEW.person_id IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.person_id IS DISTINCT FROM OLD.person_id)
     AND NOT app.works_in(NEW.person_id, NEW.workspace_id, false) THEN
    RAISE EXCEPTION 'the person must have access to the company' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ticket_value_person BEFORE INSERT OR UPDATE ON ticket_value
  FOR EACH ROW EXECUTE FUNCTION app.check_value_person();

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC;
GRANT EXECUTE ON FUNCTION
  app.is_staff(text), app.can_change_workspace(text), app.board_is_live(text), app.group_is_live(text),
  app.ticket_is_live(text), app.requested_by_me(text), app.intake_group(text),
  app.first_status(text, public."StatusMeaning")
  TO itask_app;

-- ---------- Privileges ----------
-- No DELETE where content is only hidden. ticket_counter belongs to the trigger alone.
GRANT SELECT, INSERT, UPDATE ON folder, board, board_group, board_status, board_column, ticket, ticket_value
  TO itask_app;
GRANT DELETE ON folder, board_status, ticket_value TO itask_app;

ALTER TABLE folder ENABLE ROW LEVEL SECURITY;
ALTER TABLE board ENABLE ROW LEVEL SECURITY;
ALTER TABLE board_group ENABLE ROW LEVEL SECURITY;
ALTER TABLE board_status ENABLE ROW LEVEL SECURITY;
ALTER TABLE board_column ENABLE ROW LEVEL SECURITY;
ALTER TABLE ticket ENABLE ROW LEVEL SECURITY;
ALTER TABLE ticket_value ENABLE ROW LEVEL SECURITY;
ALTER TABLE ticket_counter ENABLE ROW LEVEL SECURITY;

-- ---------- Board setup: members read, Administrators change ----------
CREATE POLICY folder_read ON folder FOR SELECT TO itask_app
  USING (app.can_access_workspace(workspace_id));
CREATE POLICY folder_insert ON folder FOR INSERT TO itask_app
  WITH CHECK (app.is_admin() AND app.can_change_workspace(workspace_id));
CREATE POLICY folder_update ON folder FOR UPDATE TO itask_app
  USING (app.is_admin() AND app.can_change_workspace(workspace_id))
  WITH CHECK (app.is_admin() AND app.can_change_workspace(workspace_id));
CREATE POLICY folder_delete ON folder FOR DELETE TO itask_app
  USING (app.is_admin() AND app.can_change_workspace(workspace_id));

CREATE POLICY board_read ON board FOR SELECT TO itask_app
  USING (app.is_admin() OR (app.can_access_workspace(workspace_id) AND deleted_at IS NULL));
CREATE POLICY board_insert ON board FOR INSERT TO itask_app
  WITH CHECK (app.is_admin() AND app.can_change_workspace(workspace_id));
CREATE POLICY board_update ON board FOR UPDATE TO itask_app
  USING (app.is_admin() AND app.can_change_workspace(workspace_id))
  WITH CHECK (app.is_admin() AND app.can_change_workspace(workspace_id));

-- A User reads only the groups that hold tickets they can see.
CREATE POLICY group_read ON board_group FOR SELECT TO itask_app
  USING (app.is_admin() OR (
    app.can_access_workspace(workspace_id) AND deleted_at IS NULL AND app.board_is_live(board_id)
    AND (app.is_staff(workspace_id) OR EXISTS (SELECT 1 FROM ticket t WHERE t.group_id = board_group.id))));
CREATE POLICY group_insert ON board_group FOR INSERT TO itask_app
  WITH CHECK (app.is_admin() AND app.can_change_workspace(workspace_id));
CREATE POLICY group_update ON board_group FOR UPDATE TO itask_app
  USING (app.is_admin() AND app.can_change_workspace(workspace_id))
  WITH CHECK (app.is_admin() AND app.can_change_workspace(workspace_id));

CREATE POLICY status_read ON board_status FOR SELECT TO itask_app
  USING (app.is_admin() OR (app.can_access_workspace(workspace_id) AND app.board_is_live(board_id)));
CREATE POLICY status_insert ON board_status FOR INSERT TO itask_app
  WITH CHECK (app.is_admin() AND app.can_change_workspace(workspace_id));
CREATE POLICY status_update ON board_status FOR UPDATE TO itask_app
  USING (app.is_admin() AND app.can_change_workspace(workspace_id))
  WITH CHECK (app.is_admin() AND app.can_change_workspace(workspace_id));
CREATE POLICY status_delete ON board_status FOR DELETE TO itask_app
  USING (app.is_admin() AND app.can_change_workspace(workspace_id));

CREATE POLICY column_read ON board_column FOR SELECT TO itask_app
  USING (app.is_admin() OR (
    app.can_access_workspace(workspace_id) AND deleted_at IS NULL AND app.board_is_live(board_id)));
CREATE POLICY column_insert ON board_column FOR INSERT TO itask_app
  WITH CHECK (app.is_admin() AND app.can_change_workspace(workspace_id));
CREATE POLICY column_update ON board_column FOR UPDATE TO itask_app
  USING (app.is_admin() AND app.can_change_workspace(workspace_id))
  WITH CHECK (app.is_admin() AND app.can_change_workspace(workspace_id));

-- ---------- Tickets ----------
CREATE POLICY ticket_read ON ticket FOR SELECT TO itask_app
  USING (app.is_admin() OR (
    app.can_access_workspace(workspace_id) AND deleted_at IS NULL AND app.board_is_live(board_id)
    AND CASE
      WHEN parent_id IS NULL THEN app.is_staff(workspace_id) OR requester_id = app.current_user_id()
      ELSE app.ticket_is_live(parent_id) AND (app.is_staff(workspace_id) OR app.requested_by_me(parent_id))
    END));
CREATE POLICY ticket_insert ON ticket FOR INSERT TO itask_app
  WITH CHECK (
    app.can_change_workspace(workspace_id) AND app.board_is_live(board_id) AND app.group_is_live(group_id)
    AND requester_id = app.current_user_id() AND deleted_at IS NULL
    AND (assignee_id IS NULL OR app.is_admin())
    AND (app.is_staff(workspace_id) OR (
      parent_id IS NULL
      AND group_id = app.intake_group(board_id)
      AND status_id = app.first_status(board_id, 'NEW'))));
CREATE POLICY ticket_update ON ticket FOR UPDATE TO itask_app
  USING (app.is_staff(workspace_id) AND app.can_change_workspace(workspace_id))
  WITH CHECK (app.is_staff(workspace_id) AND app.can_change_workspace(workspace_id));

-- A value is visible when its ticket and column are. Those tables apply their own policies here.
CREATE POLICY value_read ON ticket_value FOR SELECT TO itask_app
  USING (EXISTS (SELECT 1 FROM ticket t WHERE t.id = ticket_id)
    AND EXISTS (SELECT 1 FROM board_column c WHERE c.id = column_id));
CREATE POLICY value_insert ON ticket_value FOR INSERT TO itask_app
  WITH CHECK (app.is_staff(workspace_id) AND app.can_change_workspace(workspace_id)
    AND EXISTS (SELECT 1 FROM ticket t WHERE t.id = ticket_id));
CREATE POLICY value_update ON ticket_value FOR UPDATE TO itask_app
  USING (app.is_staff(workspace_id) AND app.can_change_workspace(workspace_id)
    AND EXISTS (SELECT 1 FROM ticket t WHERE t.id = ticket_id))
  WITH CHECK (app.is_staff(workspace_id) AND app.can_change_workspace(workspace_id));
CREATE POLICY value_delete ON ticket_value FOR DELETE TO itask_app
  USING (app.is_staff(workspace_id) AND app.can_change_workspace(workspace_id)
    AND EXISTS (SELECT 1 FROM ticket t WHERE t.id = ticket_id));
