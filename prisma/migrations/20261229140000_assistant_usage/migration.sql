-- CreateTable
CREATE TABLE "assistant_usage" (
    "user_id" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "questions" INTEGER NOT NULL,

    CONSTRAINT "assistant_usage_pkey" PRIMARY KEY ("user_id","day")
);

-- CreateIndex
CREATE INDEX "assistant_usage_day_idx" ON "assistant_usage"("day");

-- AddForeignKey
ALTER TABLE "assistant_usage" ADD CONSTRAINT "assistant_usage_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------- The assistant's daily limits ----------
-- No grant and no policy: only the function below reads and writes the counts.
ALTER TABLE assistant_usage ENABLE ROW LEVEL SECURITY;

-- Counts one question of the signed-in person, unless they or everyone together have had enough today.
CREATE FUNCTION app.take_assistant_question(per_person int, everyone int) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  person text := app.current_user_id();
  today date := (now() AT TIME ZONE 'UTC')::date;
BEGIN
  IF person IS NULL THEN
    RAISE EXCEPTION 'No signed-in person';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('assistant_usage'));
  IF coalesce((SELECT u.questions FROM public.assistant_usage u WHERE u.user_id = person AND u.day = today), 0)
      >= per_person THEN
    RETURN 'PERSON';
  END IF;
  IF coalesce((SELECT sum(u.questions) FROM public.assistant_usage u WHERE u.day = today), 0) >= everyone THEN
    RETURN 'TOTAL';
  END IF;
  INSERT INTO public.assistant_usage AS u (user_id, day, questions) VALUES (person, today, 1)
  ON CONFLICT (user_id, day) DO UPDATE SET questions = u.questions + 1;
  RETURN 'OK';
END $$;

REVOKE ALL ON FUNCTION app.take_assistant_question(int, int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.take_assistant_question(int, int) TO itask_app;
