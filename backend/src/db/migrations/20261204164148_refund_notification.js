// A new kind of notification: a refund came back from Stripe.
export const up = async (knex) => {
  await knex.raw("ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check");
  await knex.raw(
    `ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check
       CHECK (kind IN ('message', 'review_requested', 'review_decided', 'payment_attention', 'refund_recorded'))`,
  );
};

export const down = async (knex) => {
  await knex.raw("DELETE FROM notifications WHERE kind = 'refund_recorded'");
  await knex.raw("ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check");
  await knex.raw(
    `ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check
       CHECK (kind IN ('message', 'review_requested', 'review_decided', 'payment_attention'))`,
  );
};
