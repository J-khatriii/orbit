import { describe, expect, it } from "vitest";
import { db } from "../src/db/knex.js";
import * as dashboardRepository from "../src/repositories/dashboard.repository.js";
import { createWorkspace } from "./helpers.js";

const WS = "/api/v1/workspaces";

// A sent invoice of 118.00 USD.
const setup = async (name) => {
  const { owner, workspaceId } = await createWorkspace(name);
  const client = await owner.agent
    .post(`${WS}/${workspaceId}/clients`)
    .send({ companyName: "Alpha Co" });
  const created = await owner.agent.post(`${WS}/${workspaceId}/invoices`).send({
    clientId: client.body.client.id,
    currency: "USD",
    issueDate: "2026-11-01",
    dueDate: "2036-12-31",
    taxRateBps: 1800,
    items: [{ description: "Design", quantity: "2", unitPriceMinor: 5000 }],
  });
  const id = created.body.invoice.id;

  await owner.agent.post(`${WS}/${workspaceId}/invoices/${id}/send`);

  const today = (await db.raw("SELECT workspace_today(?::uuid)::text AS day", [workspaceId]))
    .rows[0].day;

  return { owner, workspaceId, id, today };
};

const payByHand = async ({ owner, workspaceId, id, today }, amountMinor) => {
  const res = await owner.agent
    .post(`${WS}/${workspaceId}/invoices/${id}/payments`)
    .send({ amountMinor, paidOn: today, method: "bank_transfer" });

  expect(res.status).toBeLessThan(300);
};

// Stands in for the Stripe webhook, which comes in the next part.
const refund = async ({ workspaceId, id, today }, amountMinor, externalId) => {
  const payment = await db("invoice_payments").where({ invoice_id: id }).first("id");

  await db("invoice_refunds").insert({
    workspace_id: workspaceId,
    invoice_id: id,
    payment_id: payment.id,
    amount_minor: amountMinor,
    refunded_on: today,
    external_id: externalId,
  });
};

describe("refunds reduce what an invoice has received", () => {
  it("shows the amount received and the balance after a refund", async () => {
    const context = await setup("Refund Amounts Studio");

    await payByHand(context, 11800);
    await refund(context, 3000, "re_amounts_1");

    const res = await context.owner.agent.get(
      `${WS}/${context.workspaceId}/invoices/${context.id}`,
    );

    expect(res.body.invoice.amountPaidMinor).toBe(8800);
    expect(res.body.invoice.balanceMinor).toBe(3000);
  });

  it("counts a refund in what is owed and in what was collected this month", async () => {
    const context = await setup("Refund Dashboard Studio");

    await payByHand(context, 5000);
    await refund(context, 2000, "re_dashboard_1");

    const [open] = await dashboardRepository.openByCurrency(db, {
      workspaceId: context.workspaceId,
    });
    const [collected] = await dashboardRepository.collectedThisMonthByCurrency(db, {
      workspaceId: context.workspaceId,
    });

    expect(open.outstanding_minor).toBe(8800);
    expect(collected.collected_minor).toBe(3000);
    expect(collected.payment_count).toBe(1);
  });

  it("refuses the same Stripe refund twice and a refund of nothing", async () => {
    const context = await setup("Refund Rules Studio");

    await payByHand(context, 5000);
    await refund(context, 1000, "re_rules_1");

    await expect(refund(context, 1000, "re_rules_1")).rejects.toThrow();
    await expect(refund(context, 0, "re_rules_2")).rejects.toThrow();
  });
});
