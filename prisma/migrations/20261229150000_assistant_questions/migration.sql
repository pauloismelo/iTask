-- CreateTable
CREATE TABLE "assistant_question" (
    "id" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "role" "Role" NOT NULL,
    "question" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "sources" TEXT[],
    "model" TEXT NOT NULL,
    "answered" BOOLEAN NOT NULL,
    "useful" BOOLEAN,

    CONSTRAINT "assistant_question_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "assistant_question_day_idx" ON "assistant_question"("day");

-- ---------- The assistant's log ----------
-- Nothing says who asked: no person, no company, no time, and an id that holds no time.
-- Administrators read it. Everyone else only adds to it and marks, through the functions below.
GRANT SELECT ON assistant_question TO itask_app;
ALTER TABLE assistant_question ENABLE ROW LEVEL SECURITY;
CREATE POLICY assistant_question_admin ON assistant_question FOR SELECT TO itask_app
  USING ((SELECT app.is_admin()));

-- Adds an entry, and removes what is older than 90 days.
CREATE FUNCTION app.record_assistant_question(
  asked text, said text, cited text[], answered_by text, was_answered boolean) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  today date := (now() AT TIME ZONE 'UTC')::date;
  entry text := gen_random_uuid()::text;
  -- From the database, not from the caller.
  asker public."Role" := (SELECT u.role FROM public."user" u WHERE u.id = app.current_user_id());
BEGIN
  IF asker IS NULL THEN
    RAISE EXCEPTION 'No signed-in person';
  END IF;
  DELETE FROM public.assistant_question q WHERE q.day < today - 90;
  INSERT INTO public.assistant_question (id, day, role, question, answer, sources, model, answered)
  VALUES (entry, today, asker, asked, said, cited, answered_by, was_answered);
  RETURN entry;
END $$;

-- The id is known only to who asked, and nothing is read back.
CREATE FUNCTION app.mark_assistant_question(target text, was_useful boolean) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  UPDATE public.assistant_question SET useful = was_useful
  WHERE id = target AND app.current_user_id() IS NOT NULL
$$;

REVOKE ALL ON FUNCTION app.record_assistant_question(text, text, text[], text, boolean),
  app.mark_assistant_question(text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.record_assistant_question(text, text, text[], text, boolean),
  app.mark_assistant_question(text, boolean) TO itask_app;
