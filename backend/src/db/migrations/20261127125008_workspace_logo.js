// The logo is a stored file, like any other upload. The old logo_url column was meant for
// an address, so it is left alone and unused.
export const up = async (knex) => {
  await knex.raw("ALTER TABLE workspaces ADD COLUMN logo_key text, ADD COLUMN logo_type text");
  await knex.raw(
    `ALTER TABLE workspaces ADD CONSTRAINT workspaces_logo_check CHECK (
       (logo_key IS NULL) = (logo_type IS NULL)
       AND (logo_type IS NULL OR logo_type IN ('image/png', 'image/jpeg', 'image/webp'))
     )`,
  );
};

export const down = async (knex) => {
  await knex.raw("ALTER TABLE workspaces DROP CONSTRAINT workspaces_logo_check");
  await knex.raw("ALTER TABLE workspaces DROP COLUMN logo_type, DROP COLUMN logo_key");
};
