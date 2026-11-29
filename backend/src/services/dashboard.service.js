import { db } from "../db/knex.js";
import * as dashboardRepository from "../repositories/dashboard.repository.js";
import * as invoicesRepository from "../repositories/invoices.repository.js";
import { toInvoice } from "./serializers.js";

const MOST_OVERDUE_LIMIT = 5;

// Money is never added across currencies: every figure is per currency, sorted by code.
export const getMoney = async ({ workspaceId }) => {
  const [open, collected, overdueIds] = await Promise.all([
    dashboardRepository.openByCurrency(db, { workspaceId }),
    dashboardRepository.collectedThisMonthByCurrency(db, { workspaceId }),
    dashboardRepository.mostOverdueIds(db, { workspaceId, limit: MOST_OVERDUE_LIMIT }),
  ]);

  const byCurrency = new Map();
  const entryFor = (currency) => {
    if (!byCurrency.has(currency)) {
      byCurrency.set(currency, {
        currency,
        outstandingMinor: 0,
        overdueMinor: 0,
        openCount: 0,
        overdueCount: 0,
        collectedThisMonthMinor: 0,
        paymentsThisMonth: 0,
      });
    }

    return byCurrency.get(currency);
  };

  open.forEach((row) => {
    const entry = entryFor(row.currency);

    entry.outstandingMinor = row.outstanding_minor;
    entry.overdueMinor = row.overdue_minor;
    entry.openCount = row.open_count;
    entry.overdueCount = row.overdue_count;
  });
  collected.forEach((row) => {
    const entry = entryFor(row.currency);

    entry.collectedThisMonthMinor = row.collected_minor;
    entry.paymentsThisMonth = row.payment_count;
  });

  const overdueRows = await Promise.all(
    overdueIds.map((id) => {
      return invoicesRepository.findById(db, { workspaceId, id });
    }),
  );

  return {
    money: {
      currencies: [...byCurrency.values()].sort((a, b) => {
        return a.currency.localeCompare(b.currency);
      }),
      mostOverdue: overdueRows.filter(Boolean).map((row) => {
        return {
          ...toInvoice(row),
          amountPaidMinor: row.amount_paid_minor,
          balanceMinor: Math.max(0, row.total_minor - row.amount_paid_minor),
        };
      }),
    },
  };
};
