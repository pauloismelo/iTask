-- The Administrators, for the choices of a Person column. Asking the table for them would check
-- every person against the read policies. Their names are still read under those policies.
CREATE FUNCTION app.admin_ids() RETURNS SETOF text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT u.id FROM public."user" u WHERE u.role = 'ADMIN' AND app.is_staff_person()
$$;
REVOKE ALL ON FUNCTION app.admin_ids() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.admin_ids() TO itask_app;
