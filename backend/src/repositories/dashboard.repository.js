import "../db/typeParsers.js";

// What is still owed on sent invoices, and how much of it is past its due date, per currency.
// A sent invoice with a balance is by definition open; paid and void ones are left out.
// "Past its due date" means before today in the workspace's own time zone. What was received
// is payments minus refunds.
export const openByCurrency = async (executor, { workspaceId }) => {
  const result = await executor.raw(
    `WITH today AS (SELECT workspace_today(?::uuid) AS day)
     SELECT i.currency,
            COALESCE(SUM(GREATEST(i.total_minor - COALESCE(p.paid, 0), 0)), 0)::bigint
              AS outstanding_minor,
            COALESCE(SUM(CASE WHEN i.due_date < today.day
                              THEN GREATEST(i.total_minor - COALESCE(p.paid, 0), 0)
                              ELSE 0 END), 0)::bigint AS overdue_minor,
            COUNT(*)::int AS open_count,
            (COUNT(*) FILTER (WHERE i.due_date < today.day))::int AS overdue_count
       FROM invoices i
       CROSS JOIN today
       LEFT JOIN (
         SELECT m.invoice_id, SUM(m.amount) AS paid
           FROM (
             SELECT invoice_id, amount_minor AS amount
               FROM invoice_payments
              WHERE workspace_id = ?
             UNION ALL
             SELECT invoice_id, -amount_minor
               FROM invoice_refunds
              WHERE workspace_id = ?
           ) m
          GROUP BY m.invoice_id
       ) p ON p.invoice_id = i.id
      WHERE i.workspace_id = ? AND i.status = 'sent'
      GROUP BY i.currency`,
    [workspaceId, workspaceId, workspaceId, workspaceId],
  );

  return result.rows;
};

// Money in minus money back, dated in the current calendar month, per currency. A payment
// counts on its paid date and a refund on the day it was made. "Current" is the workspace's.
export const collectedThisMonthByCurrency = async (executor, { workspaceId }) => {
  const result = await executor.raw(
    `WITH today AS (SELECT workspace_today(?::uuid) AS day),
          movements AS (
            SELECT invoice_id, paid_on AS day, amount_minor AS amount
              FROM invoice_payments
             WHERE workspace_id = ?
            UNION ALL
            SELECT invoice_id, refunded_on, -amount_minor
              FROM invoice_refunds
             WHERE workspace_id = ?
          )
     SELECT i.currency,
            COALESCE(SUM(m.amount), 0)::bigint AS collected_minor,
            (COUNT(*) FILTER (WHERE m.amount > 0))::int AS payment_count
       FROM movements m
       JOIN invoices i ON i.id = m.invoice_id AND i.workspace_id = ?
       CROSS JOIN today
      WHERE m.day >= date_trunc('month', today.day::timestamp)::date
        AND m.day < (date_trunc('month', today.day::timestamp) + interval '1 month')::date
      GROUP BY i.currency`,
    [workspaceId, workspaceId, workspaceId, workspaceId],
  );

  return result.rows;
};

// The sent invoices that have been past due the longest.
export const mostOverdueIds = async (executor, { workspaceId, limit }) => {
  const rows = await executor("invoices")
    .where({ workspace_id: workspaceId, status: "sent" })
    .whereRaw("due_date < workspace_today(?)", [workspaceId])
    .orderBy([
      { column: "due_date", order: "asc" },
      { column: "number", order: "asc" },
    ])
    .limit(limit)
    .select("id");

  return rows.map((row) => {
    return row.id;
  });
};
``;
