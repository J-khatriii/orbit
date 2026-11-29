// "Contains" searches (ILIKE '%text%') can't use a normal index. Trigram indexes let
// Postgres find them quickly as the data grows. The extension ships with Postgres.
export const up = async (knex) => {
  await knex.raw("CREATE EXTENSION IF NOT EXISTS pg_trgm");
  await knex.raw("CREATE INDEX projects_name_trgm_idx ON projects USING gin (name gin_trgm_ops)");
  await knex.raw("CREATE INDEX tasks_title_trgm_idx ON tasks USING gin (title gin_trgm_ops)");
  await knex.raw("CREATE INDEX files_name_trgm_idx ON files USING gin (name gin_trgm_ops)");
  await knex.raw("CREATE INDEX messages_body_trgm_idx ON messages USING gin (body gin_trgm_ops)");
};

// The extension is left in place: other things may come to rely on it.
export const down = async (knex) => {
  await knex.raw("DROP INDEX IF EXISTS messages_body_trgm_idx");
  await knex.raw("DROP INDEX IF EXISTS files_name_trgm_idx");
  await knex.raw("DROP INDEX IF EXISTS tasks_title_trgm_idx");
  await knex.raw("DROP INDEX IF EXISTS projects_name_trgm_idx");
};
