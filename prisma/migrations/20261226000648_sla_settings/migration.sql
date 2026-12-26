-- CreateEnum
CREATE TYPE "SlaUnit" AS ENUM ('HOURS', 'DAYS');

-- CreateTable
CREATE TABLE "sla_settings" (
    "workspace_id" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "working_days" INTEGER[],
    "day_start" INTEGER NOT NULL,
    "day_end" INTEGER NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sla_settings_pkey" PRIMARY KEY ("workspace_id")
);

-- CreateTable
CREATE TABLE "sla_target" (
    "workspace_id" TEXT NOT NULL,
    "priority" "Priority" NOT NULL,
    "response_value" INTEGER NOT NULL,
    "response_unit" "SlaUnit" NOT NULL,
    "resolution_value" INTEGER NOT NULL,
    "resolution_unit" "SlaUnit" NOT NULL,
    "around_clock" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "sla_target_pkey" PRIMARY KEY ("workspace_id","priority")
);

-- CreateTable
CREATE TABLE "sla_holiday" (
    "workspace_id" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "sla_holiday_pkey" PRIMARY KEY ("workspace_id","day")
);

-- AddForeignKey
ALTER TABLE "sla_settings" ADD CONSTRAINT "sla_settings_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sla_target" ADD CONSTRAINT "sla_target_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sla_holiday" ADD CONSTRAINT "sla_holiday_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ---------- SLA settings: rules and row-level security ----------
-- Standard Postgres only.

ALTER TABLE sla_settings
  ADD CONSTRAINT sla_settings_days CHECK (cardinality(working_days) > 0 AND working_days <@ ARRAY[1, 2, 3, 4, 5, 6, 7]),
  ADD CONSTRAINT sla_settings_hours CHECK (day_start >= 0 AND day_end <= 1440 AND day_start < day_end);
ALTER TABLE sla_target
  ADD CONSTRAINT sla_target_values CHECK (response_value BETWEEN 1 AND 999 AND resolution_value BETWEEN 1 AND 999);
ALTER TABLE sla_holiday
  ADD CONSTRAINT sla_holiday_name CHECK (char_length(name) BETWEEN 1 AND 100);

GRANT SELECT, INSERT, UPDATE ON sla_settings, sla_target TO itask_app;
GRANT SELECT, INSERT, DELETE ON sla_holiday TO itask_app;
ALTER TABLE sla_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE sla_target ENABLE ROW LEVEL SECURITY;
ALTER TABLE sla_holiday ENABLE ROW LEVEL SECURITY;

-- The staff of a company reads them, to tell when a ticket is due. Users see nothing of SLA. Only
-- an Administrator writes, and not in an archived company.
CREATE POLICY sla_settings_read ON sla_settings FOR SELECT TO itask_app
  USING ((SELECT app.is_admin()) OR (
    (SELECT app.is_staff_person()) AND workspace_id = ANY ((SELECT app.member_workspaces())::text[])));
CREATE POLICY sla_settings_insert ON sla_settings FOR INSERT TO itask_app
  WITH CHECK (app.is_admin() AND app.can_change_workspace(workspace_id));
CREATE POLICY sla_settings_update ON sla_settings FOR UPDATE TO itask_app
  USING (app.is_admin() AND app.can_change_workspace(workspace_id))
  WITH CHECK (app.is_admin() AND app.can_change_workspace(workspace_id));

CREATE POLICY sla_target_read ON sla_target FOR SELECT TO itask_app
  USING ((SELECT app.is_admin()) OR (
    (SELECT app.is_staff_person()) AND workspace_id = ANY ((SELECT app.member_workspaces())::text[])));
CREATE POLICY sla_target_insert ON sla_target FOR INSERT TO itask_app
  WITH CHECK (app.is_admin() AND app.can_change_workspace(workspace_id));
CREATE POLICY sla_target_update ON sla_target FOR UPDATE TO itask_app
  USING (app.is_admin() AND app.can_change_workspace(workspace_id))
  WITH CHECK (app.is_admin() AND app.can_change_workspace(workspace_id));

CREATE POLICY sla_holiday_read ON sla_holiday FOR SELECT TO itask_app
  USING ((SELECT app.is_admin()) OR (
    (SELECT app.is_staff_person()) AND workspace_id = ANY ((SELECT app.member_workspaces())::text[])));
CREATE POLICY sla_holiday_insert ON sla_holiday FOR INSERT TO itask_app
  WITH CHECK (app.is_admin() AND app.can_change_workspace(workspace_id));
CREATE POLICY sla_holiday_delete ON sla_holiday FOR DELETE TO itask_app
  USING (app.is_admin() AND app.can_change_workspace(workspace_id));
