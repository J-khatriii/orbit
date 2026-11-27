import "../db/typeParsers.js";

// What is still owed on sent invoices, and how much of it is past its due date, per currency.
// A sent invoice with a balance is by definition open; paid and void ones are left out.
export const openByCurrency = async (executor, { workspaceId }) => {
  const result = await executor.raw(
    `SELECT i.currency,
            COALESCE(SUM(GREATEST(i.total_minor - COALESCE(p.paid, 0), 0)), 0)::bigint
              AS outstanding_minor,
            COALESCE(SUM(CASE WHEN i.due_date < CURRENT_DATE
                              THEN GREATEST(i.total_minor - COALESCE(p.paid, 0), 0)
                              ELSE 0 END), 0)::bigint AS overdue_minor,
            COUNT(*)::int AS open_count,
            (COUNT(*) FILTER (WHERE i.due_date < CURRENT_DATE))::int AS overdue_count
       FROM invoices i
       LEFT JOIN (
         SELECT invoice_id, SUM(amount_minor) AS paid
           FROM invoice_payments
          WHERE workspace_id = ?
          GROUP BY invoice_id
       ) p ON p.invoice_id = i.id
      WHERE i.workspace_id = ? AND i.status = 'sent'
      GROUP BY i.currency`,
    [workspaceId, workspaceId],
  );

  return result.rows;
};

// Payments dated in the current calendar month, per currency.
export const collectedThisMonthByCurrency = async (executor, { workspaceId }) => {
  const result = await executor.raw(
    `SELECT i.currency,
            COALESCE(SUM(p.amount_minor), 0)::bigint AS collected_minor,
            COUNT(*)::int AS payment_count
       FROM invoice_payments p
       JOIN invoices i ON i.id = p.invoice_id AND i.workspace_id = p.workspace_id
      WHERE p.workspace_id = ?
        AND p.paid_on >= date_trunc('month', CURRENT_DATE)::date
        AND p.paid_on < (date_trunc('month', CURRENT_DATE) + interval '1 month')::date
      GROUP BY i.currency`,
    [workspaceId],
  );

  return result.rows;
};

// The sent invoices that have been past due the longest.
export const mostOverdueIds = async (executor, { workspaceId, limit }) => {
  const rows = await executor("invoices")
    .where({ workspace_id: workspaceId, status: "sent" })
    .whereRaw("due_date < CURRENT_DATE")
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
