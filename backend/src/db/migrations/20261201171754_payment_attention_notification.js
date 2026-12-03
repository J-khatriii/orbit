// A new kind of notification: money arrived that a person needs to look at.
export const up = async (knex) => {
  await knex.raw("ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check");
  await knex.raw(
    `ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check
       CHECK (kind IN ('message', 'review_requested', 'review_decided', 'payment_attention'))`,
  );
};

export const down = async (knex) => {
  await knex.raw("DELETE FROM notifications WHERE kind = 'payment_attention'");
  await knex.raw("ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check");
  await knex.raw(
    `ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check
       CHECK (kind IN ('message', 'review_requested', 'review_decided'))`,
  );
};
