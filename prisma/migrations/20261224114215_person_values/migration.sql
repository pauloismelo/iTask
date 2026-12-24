-- CreateIndex
CREATE INDEX "ticket_value_person_id_idx" ON "ticket_value"("person_id");

-- Person columns take anyone with access to the company.

-- Technicals pick from every Administrator, who belongs to no company, so they may name them.
CREATE POLICY user_admins_for_staff ON "user" FOR SELECT TO itask_app
  USING ((SELECT app.is_staff_person()) AND role = 'ADMIN');

-- Whoever is named in a value you can see may be named. The value's own policy applies here,
-- so this covers only visible tickets and columns that were not removed.
CREATE POLICY user_in_value ON "user" FOR SELECT TO itask_app
  USING (EXISTS (SELECT 1 FROM ticket_value v WHERE v.person_id = "user".id));
