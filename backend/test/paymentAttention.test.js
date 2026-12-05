import { describe, expect, it } from "vitest";
import { db } from "../src/db/knex.js";
import * as invoiceService from "../src/services/invoice.service.js";
import { addMemberTo, createWorkspace } from "./helpers.js";

const WS = "/api/v1/workspaces";

// An owner, an admin and a plain member, with a sent invoice of 118.00 USD.
const setup = async (name) => {
  const { owner, workspaceId } = await createWorkspace(name);

  await addMemberTo(workspaceId, "admin");
  await addMemberTo(workspaceId, "member");

  const client = await owner.agent
    .post(`${WS}/${workspaceId}/clients`)
    .send({ companyName: "Alpha Co" });
  const created = await owner.agent.post(`${WS}/${workspaceId}/invoices`).send({
    clientId: client.body.client.id,
    currency: "USD",
    issueDate: "2026-11-01",
    dueDate: "2026-12-31",
    taxRateBps: 1800,
    items: [{ description: "Design", quantity: "2", unitPriceMinor: 5000 }],
  });
  const id = created.body.invoice.id;

  await owner.agent.post(`${WS}/${workspaceId}/invoices/${id}/send`);

  return { owner, workspaceId, id };
};

const payByHand = async ({ owner, workspaceId, id }, amountMinor) => {
  const res = await owner.agent
    .post(`${WS}/${workspaceId}/invoices/${id}/payments`)
    .send({ amountMinor, paidOn: "2026-12-01", method: "bank_transfer" });

  expect(res.status).toBeLessThan(300);
};

const payOnline = ({ workspaceId, id }, amountMinor, externalId) => {
  return invoiceService.recordOnlinePayment({
    workspaceId,
    invoiceId: id,
    amountMinor,
    externalId,
    paidOn: "2026-12-01",
  });
};

const attentionRows = async (workspaceId) => {
  return db("notifications")
    .where({ workspace_id: workspaceId, kind: "payment_attention" })
    .orderBy("created_at");
};

const rolesOf = async (workspaceId, rows) => {
  const memberships = await db("memberships")
    .where({ workspace_id: workspaceId })
    .whereIn(
      "user_id",
      rows.map((row) => {
        return row.user_id;
      }),
    )
    .select("role");

  return memberships
    .map((membership) => {
      return membership.role;
    })
    .sort();
};

const statusOf = async ({ owner, workspaceId, id }) => {
  const res = await owner.agent.get(`${WS}/${workspaceId}/invoices/${id}`);

  return res.body.invoice.status;
};

describe("online payments that need a person to look", () => {
  it("tells the owner and the admin when money arrives for an invoice that is already paid", async () => {
    const context = await setup("Already Paid Studio");

    await payByHand(context, 11800);
    await payOnline(context, 11800, "pi_already_paid");

    const rows = await attentionRows(context.workspaceId);

    expect(rows).toHaveLength(2);
    expect(await rolesOf(context.workspaceId, rows)).toEqual(["admin", "owner"]);
    expect(rows[0].data).toMatchObject({
      invoiceId: context.id,
      clientName: "Alpha Co",
      amountMinor: 11800,
      currency: "USD",
      reason: "paid",
    });
    expect(rows[0].data.label).toMatch(/^INV-/);
    expect(await statusOf(context)).toBe("paid");
  });

  it("tells them once, however many times Stripe sends the same payment", async () => {
    const context = await setup("Repeat Studio");

    await payByHand(context, 11800);
    await payOnline(context, 11800, "pi_repeat");
    await payOnline(context, 11800, "pi_repeat");

    expect(await attentionRows(context.workspaceId)).toHaveLength(2);
  });

  it("says nothing when an open invoice is paid exactly", async () => {
    const context = await setup("Exact Studio");

    await payOnline(context, 11800, "pi_exact");

    expect(await attentionRows(context.workspaceId)).toHaveLength(0);
    expect(await statusOf(context)).toBe("paid");
  });

  it("tells them when money arrives for a voided invoice", async () => {
    const context = await setup("Voided Studio");

    await invoiceService.voidInvoice({ workspaceId: context.workspaceId, invoiceId: context.id });
    await payOnline(context, 11800, "pi_voided");

    const rows = await attentionRows(context.workspaceId);

    expect(rows).toHaveLength(2);
    expect(rows[0].data.reason).toBe("void");
  });

  it("tells them when an online payment pushes an invoice past its total", async () => {
    const context = await setup("Overpaid Studio");

    await payByHand(context, 5000);
    await payOnline(context, 11800, "pi_overpaid");

    const rows = await attentionRows(context.workspaceId);

    expect(rows).toHaveLength(2);
    expect(rows[0].data.reason).toBe("overpaid");
    expect(await statusOf(context)).toBe("paid");
  });
});
