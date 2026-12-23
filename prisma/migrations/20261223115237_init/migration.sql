-- CreateEnum
CREATE TYPE "Role" AS ENUM ('USER', 'TECHNICAL', 'ADMIN');

-- CreateEnum
CREATE TYPE "AuditActorType" AS ENUM ('USER', 'SYSTEM', 'ANONYMOUS');

-- CreateEnum
CREATE TYPE "EmailStatus" AS ENUM ('PENDING', 'SENT', 'FAILED');

-- CreateTable
CREATE TABLE "user" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "email_verified" BOOLEAN NOT NULL DEFAULT false,
    "image" TEXT,
    "role" "Role" NOT NULL DEFAULT 'USER',
    "deactivated_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "session" (
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "ip_address" TEXT,
    "user_agent" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "account" (
    "id" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "provider_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "access_token" TEXT,
    "refresh_token" TEXT,
    "id_token" TEXT,
    "access_token_expires_at" TIMESTAMPTZ(3),
    "refresh_token_expires_at" TIMESTAMPTZ(3),
    "scope" TEXT,
    "password" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verification" (
    "id" TEXT NOT NULL,
    "identifier" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "verification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rate_limit" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "last_request" BIGINT NOT NULL,

    CONSTRAINT "rate_limit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workspace" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "time_zone" TEXT NOT NULL,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workspace_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workspace_member" (
    "workspace_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workspace_member_pkey" PRIMARY KEY ("workspace_id","user_id")
);

-- CreateTable
CREATE TABLE "invitation" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "token_hash" TEXT NOT NULL,
    "invited_by_id" TEXT,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "accepted_at" TIMESTAMPTZ(3),
    "revoked_at" TIMESTAMPTZ(3),
    "email_status" "EmailStatus" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invitation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invitation_workspace" (
    "invitation_id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,

    CONSTRAINT "invitation_workspace_pkey" PRIMARY KEY ("invitation_id","workspace_id")
);

-- CreateTable
CREATE TABLE "audit_event" (
    "id" TEXT NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actor_type" "AuditActorType" NOT NULL,
    "actor_id" TEXT,
    "workspace_id" TEXT,
    "action" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT,
    "before" JSONB,
    "after" JSONB,
    "metadata" JSONB,
    "ip" TEXT,
    "user_agent" TEXT,
    "request_id" TEXT,

    CONSTRAINT "audit_event_pkey" PRIMARY KEY ("id","occurred_at")
);

-- CreateTable
CREATE TABLE "activity_event" (
    "id" TEXT NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actor_id" TEXT NOT NULL,
    "workspace_id" TEXT,
    "action" TEXT NOT NULL,
    "entity_type" TEXT,
    "entity_id" TEXT,
    "path" TEXT,
    "metadata" JSONB,
    "ip" TEXT,
    "user_agent" TEXT,

    CONSTRAINT "activity_event_pkey" PRIMARY KEY ("id","occurred_at")
);

-- CreateIndex
CREATE UNIQUE INDEX "user_email_key" ON "user"("email");

-- CreateIndex
CREATE UNIQUE INDEX "session_token_key" ON "session"("token");

-- CreateIndex
CREATE INDEX "session_user_id_idx" ON "session"("user_id");

-- CreateIndex
CREATE INDEX "account_user_id_idx" ON "account"("user_id");

-- CreateIndex
CREATE INDEX "verification_identifier_idx" ON "verification"("identifier");

-- CreateIndex
CREATE UNIQUE INDEX "rate_limit_key_key" ON "rate_limit"("key");

-- CreateIndex
CREATE INDEX "workspace_member_user_id_idx" ON "workspace_member"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "invitation_token_hash_key" ON "invitation"("token_hash");

-- CreateIndex
CREATE INDEX "invitation_email_idx" ON "invitation"("email");

-- CreateIndex
CREATE INDEX "audit_event_occurred_at_idx" ON "audit_event"("occurred_at");

-- CreateIndex
CREATE INDEX "audit_event_workspace_id_occurred_at_idx" ON "audit_event"("workspace_id", "occurred_at");

-- CreateIndex
CREATE INDEX "audit_event_actor_id_occurred_at_idx" ON "audit_event"("actor_id", "occurred_at");

-- CreateIndex
CREATE INDEX "audit_event_entity_type_entity_id_occurred_at_idx" ON "audit_event"("entity_type", "entity_id", "occurred_at");

-- CreateIndex
CREATE INDEX "activity_event_occurred_at_idx" ON "activity_event"("occurred_at");

-- CreateIndex
CREATE INDEX "activity_event_workspace_id_occurred_at_idx" ON "activity_event"("workspace_id", "occurred_at");

-- CreateIndex
CREATE INDEX "activity_event_actor_id_occurred_at_idx" ON "activity_event"("actor_id", "occurred_at");

-- AddForeignKey
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_member" ADD CONSTRAINT "workspace_member_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_member" ADD CONSTRAINT "workspace_member_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_invited_by_id_fkey" FOREIGN KEY ("invited_by_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invitation_workspace" ADD CONSTRAINT "invitation_workspace_invitation_id_fkey" FOREIGN KEY ("invitation_id") REFERENCES "invitation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invitation_workspace" ADD CONSTRAINT "invitation_workspace_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ITask, stage 1: database roles, partitions, row-level security.
-- Append to the first migration, AFTER the SQL that Prisma generates.
-- Standard Postgres only: no Supabase functions, roles or extensions.

-- ---------- Roles ----------
-- Created without a password. Set LOGIN + password outside git (docs/06-setup.md).
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'itask_app') THEN
    CREATE ROLE itask_app NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'itask_auth') THEN
    CREATE ROLE itask_auth NOLOGIN;
  END IF;
END $$;

CREATE SCHEMA IF NOT EXISTS app;
CREATE SCHEMA IF NOT EXISTS partitions;
REVOKE ALL ON SCHEMA app, partitions FROM PUBLIC;
GRANT USAGE ON SCHEMA public, app TO itask_app, itask_auth;

-- ---------- Monthly partitions ----------
-- Prisma creates plain tables; they are still empty here, so rebuild them partitioned.
ALTER TABLE audit_event RENAME TO audit_event_plain;
CREATE TABLE audit_event (LIKE audit_event_plain INCLUDING DEFAULTS) PARTITION BY RANGE (occurred_at);
DROP TABLE audit_event_plain;
ALTER TABLE audit_event ADD CONSTRAINT audit_event_pkey PRIMARY KEY (id, occurred_at);
CREATE INDEX audit_event_occurred_at_idx ON audit_event (occurred_at);
CREATE INDEX audit_event_workspace_id_occurred_at_idx ON audit_event (workspace_id, occurred_at);
CREATE INDEX audit_event_actor_id_occurred_at_idx ON audit_event (actor_id, occurred_at);
CREATE INDEX audit_event_entity_type_entity_id_occurred_at_idx ON audit_event (entity_type, entity_id, occurred_at);

ALTER TABLE activity_event RENAME TO activity_event_plain;
CREATE TABLE activity_event (LIKE activity_event_plain INCLUDING DEFAULTS) PARTITION BY RANGE (occurred_at);
DROP TABLE activity_event_plain;
ALTER TABLE activity_event ADD CONSTRAINT activity_event_pkey PRIMARY KEY (id, occurred_at);
CREATE INDEX activity_event_occurred_at_idx ON activity_event (occurred_at);
CREATE INDEX activity_event_workspace_id_occurred_at_idx ON activity_event (workspace_id, occurred_at);
CREATE INDEX activity_event_actor_id_occurred_at_idx ON activity_event (actor_id, occurred_at);

-- Safety net: a missing month must never block a write.
CREATE TABLE partitions.audit_event_default PARTITION OF public.audit_event DEFAULT;
CREATE TABLE partitions.activity_event_default PARTITION OF public.activity_event DEFAULT;

-- Creates the current month and the next three. Safe to run at any time.
CREATE FUNCTION app.ensure_partitions() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  parent text;
  first_day timestamp;
BEGIN
  FOREACH parent IN ARRAY ARRAY['audit_event', 'activity_event'] LOOP
    FOR i IN 0..3 LOOP
      first_day := date_trunc('month', now() AT TIME ZONE 'UTC') + make_interval(months => i);
      EXECUTE format(
        'CREATE TABLE IF NOT EXISTS partitions.%I PARTITION OF public.%I FOR VALUES FROM (%L) TO (%L)',
        parent || '_' || to_char(first_day, 'YYYY_MM'), parent,
        first_day::text || '+00', (first_day + interval '1 month')::text || '+00');
    END LOOP;
  END LOOP;
END $$;
SELECT app.ensure_partitions();

-- Removes views older than 12 months. Takes no argument, so callers cannot purge more.
CREATE FUNCTION app.purge_expired_activity() RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE removed bigint;
BEGIN
  DELETE FROM public.activity_event WHERE occurred_at < now() - interval '12 months';
  GET DIAGNOSTICS removed = ROW_COUNT;
  RETURN removed;
END $$;

-- ---------- Who is asking ----------
-- The server sets app.user_id at the start of each transaction (reference/db.ts).
CREATE FUNCTION app.current_user_id() RETURNS text
LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.user_id', true), '') $$;

CREATE FUNCTION app.is_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public."user" u
    WHERE u.id = app.current_user_id() AND u.role = 'ADMIN' AND u.deactivated_at IS NULL)
$$;

CREATE FUNCTION app.can_access_workspace(target text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT app.is_admin() OR EXISTS (
    SELECT 1 FROM public.workspace_member m
    JOIN public."user" u ON u.id = m.user_id
    JOIN public.workspace w ON w.id = m.workspace_id
    WHERE m.workspace_id = target AND m.user_id = app.current_user_id()
      AND u.deactivated_at IS NULL AND w.archived_at IS NULL)
$$;

CREATE FUNCTION app.shares_workspace_with(target text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.workspace_member m
    WHERE m.user_id = target AND app.can_access_workspace(m.workspace_id))
$$;

-- itask_app cannot touch sessions; this is its only way to end them.
CREATE FUNCTION app.revoke_sessions(target text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NOT app.is_admin() THEN
    RAISE EXCEPTION 'only administrators can revoke sessions' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.session WHERE user_id = target;
END $$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA app TO itask_app;
GRANT EXECUTE ON FUNCTION app.current_user_id() TO itask_auth;

-- ---------- Privileges ----------
-- itask_app: everything done by a signed-in person.
GRANT SELECT, UPDATE ON "user" TO itask_app;
GRANT SELECT, INSERT, UPDATE ON workspace, invitation TO itask_app;
GRANT SELECT, INSERT, DELETE ON workspace_member, invitation_workspace TO itask_app;
GRANT SELECT, INSERT ON audit_event, activity_event TO itask_app;

-- itask_auth: Better Auth and invitation acceptance only.
GRANT SELECT, INSERT, UPDATE, DELETE ON session, account, verification, rate_limit TO itask_auth;
GRANT SELECT, INSERT ON "user" TO itask_auth;
GRANT UPDATE (name, email, email_verified, image, updated_at) ON "user" TO itask_auth;
GRANT SELECT ON invitation, invitation_workspace, workspace TO itask_auth;
GRANT UPDATE (accepted_at) ON invitation TO itask_auth;
GRANT INSERT ON workspace_member, audit_event TO itask_auth;

-- ---------- Row-level security ----------
-- Enabled on every table, so any role without a policy sees nothing.
ALTER TABLE "user" ENABLE ROW LEVEL SECURITY;
ALTER TABLE session ENABLE ROW LEVEL SECURITY;
ALTER TABLE account ENABLE ROW LEVEL SECURITY;
ALTER TABLE verification ENABLE ROW LEVEL SECURITY;
ALTER TABLE rate_limit ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspace ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspace_member ENABLE ROW LEVEL SECURITY;
ALTER TABLE invitation ENABLE ROW LEVEL SECURITY;
ALTER TABLE invitation_workspace ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE activity_event ENABLE ROW LEVEL SECURITY;

CREATE POLICY user_read ON "user" FOR SELECT TO itask_app
  USING (id = app.current_user_id() OR app.is_admin() OR app.shares_workspace_with(id));
CREATE POLICY user_admin_update ON "user" FOR UPDATE TO itask_app
  USING (app.is_admin()) WITH CHECK (app.is_admin());

CREATE POLICY workspace_read ON workspace FOR SELECT TO itask_app
  USING (app.can_access_workspace(id));
CREATE POLICY workspace_admin_insert ON workspace FOR INSERT TO itask_app
  WITH CHECK (app.is_admin());
CREATE POLICY workspace_admin_update ON workspace FOR UPDATE TO itask_app
  USING (app.is_admin()) WITH CHECK (app.is_admin());

CREATE POLICY member_read ON workspace_member FOR SELECT TO itask_app
  USING (app.can_access_workspace(workspace_id));
CREATE POLICY member_admin_insert ON workspace_member FOR INSERT TO itask_app
  WITH CHECK (app.is_admin());
CREATE POLICY member_admin_delete ON workspace_member FOR DELETE TO itask_app
  USING (app.is_admin());

CREATE POLICY invitation_admin ON invitation FOR ALL TO itask_app
  USING (app.is_admin()) WITH CHECK (app.is_admin());
CREATE POLICY invitation_workspace_admin ON invitation_workspace FOR ALL TO itask_app
  USING (app.is_admin()) WITH CHECK (app.is_admin());

-- A person can only write entries in their own name, and only Administrators read them.
CREATE POLICY audit_insert ON audit_event FOR INSERT TO itask_app
  WITH CHECK (actor_type = 'USER' AND actor_id = app.current_user_id());
CREATE POLICY audit_admin_read ON audit_event FOR SELECT TO itask_app
  USING (app.is_admin());
CREATE POLICY activity_insert ON activity_event FOR INSERT TO itask_app
  WITH CHECK (actor_id = app.current_user_id());
CREATE POLICY activity_admin_read ON activity_event FOR SELECT TO itask_app
  USING (app.is_admin());

CREATE POLICY auth_all ON "user" FOR ALL TO itask_auth USING (true) WITH CHECK (true);
CREATE POLICY auth_all ON session FOR ALL TO itask_auth USING (true) WITH CHECK (true);
CREATE POLICY auth_all ON account FOR ALL TO itask_auth USING (true) WITH CHECK (true);
CREATE POLICY auth_all ON verification FOR ALL TO itask_auth USING (true) WITH CHECK (true);
CREATE POLICY auth_all ON rate_limit FOR ALL TO itask_auth USING (true) WITH CHECK (true);
CREATE POLICY auth_read ON workspace FOR SELECT TO itask_auth USING (true);
CREATE POLICY auth_insert ON workspace_member FOR INSERT TO itask_auth WITH CHECK (true);
CREATE POLICY auth_read ON invitation FOR SELECT TO itask_auth USING (true);
CREATE POLICY auth_accept ON invitation FOR UPDATE TO itask_auth USING (true) WITH CHECK (true);
CREATE POLICY auth_read ON invitation_workspace FOR SELECT TO itask_auth USING (true);
CREATE POLICY auth_insert ON audit_event FOR INSERT TO itask_auth WITH CHECK (true);
