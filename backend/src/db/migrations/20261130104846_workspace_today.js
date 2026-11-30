// "Today" for a workspace is today in the workspace's own time zone, not the database
// server's. Everything that decides what is overdue asks this one function, so they agree.
// A time zone Postgres doesn't know would make this fail, so the app refuses to save one.
export const up = async (knex) => {
  await knex.raw(
    `CREATE FUNCTION workspace_today(ws uuid) RETURNS date
     LANGUAGE sql STABLE AS $$
       SELECT (now() AT TIME ZONE timezone)::date FROM workspaces WHERE id = ws
     $$`,
  );
};

export const down = async (knex) => {
  await knex.raw("DROP FUNCTION workspace_today(uuid)");
};
