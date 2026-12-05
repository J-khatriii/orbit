// Money given back for an online payment. One row per Stripe refund; the refund's Stripe id is
// unique, so Stripe sending the same event twice can only ever count it once.
//
// What an invoice has received is its payments minus these rows. It is never stored.
export const up = async (knex) => {
  await knex.raw(`
    CREATE TABLE invoice_refunds (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      workspace_id uuid NOT NULL,
      invoice_id uuid NOT NULL,
      payment_id uuid NOT NULL REFERENCES invoice_payments (id) ON DELETE CASCADE,
      amount_minor bigint NOT NULL,
      refunded_on date NOT NULL,
      external_id text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT invoice_refunds_invoice_fk
        FOREIGN KEY (invoice_id, workspace_id) REFERENCES invoices (id, workspace_id)
        ON DELETE CASCADE,
      CONSTRAINT invoice_refunds_amount_check CHECK (amount_minor BETWEEN 1 AND 1000000000000),
      CONSTRAINT invoice_refunds_external_unique UNIQUE (external_id)
    )
  `);
  await knex.raw("CREATE INDEX invoice_refunds_invoice_idx ON invoice_refunds (invoice_id)");
};

export const down = async (knex) => {
  await knex.raw("DROP TABLE invoice_refunds");
};
