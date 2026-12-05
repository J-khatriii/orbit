import request from "supertest";
import Stripe from "stripe";
import { describe, expect, it } from "vitest";
import app from "../src/app.js";
import { db } from "../src/db/knex.js";
import { createWorkspace } from "./helpers.js";

const WS = "/api/v1/workspaces";
const SECRET = "whsec_vitest_placeholder";
const CREATED = 1795000000;

const invoiceUrl = (workspaceId, id) => {
  return `${WS}/${workspaceId}/invoices/${id}`;
};

const send = (event) => {
  const payload = JSON.stringify(event);
  const header = Stripe.webhooks.generateTestHeaderString({ payload, secret: SECRET });

  return request(app)
    .post("/api/v1/webhooks/stripe")
    .set("Content-Type", "application/json")
    .set("Stripe-Signature", header)
    .send(payload);
};

const connectAccount = async (workspaceId) => {
  const accountId = `acct_${Math.random().toString(36).slice(2, 12)}${Date.now().toString(36)}`;

  await db("stripe_accounts").insert({
    workspace_id: workspaceId,
    livemode: false,
    stripe_account_id: accountId,
    charges_enabled: true,
    details_submitted: true,
    country: "IN",
  });

  return accountId;
};

const paymentEvent = ({ workspaceId, invoiceId, account, intent, amount }) => {
  return {
    id: `evt_pay_${intent}`,
    object: "event",
    type: "checkout.session.completed",
    livemode: false,
    account,
    created: CREATED,
    data: {
      object: {
        id: `cs_${intent}`,
        object: "checkout.session",
        payment_status: "paid",
        amount_total: amount,
        currency: "usd",
        payment_intent: intent,
        metadata: { orbit_workspace_id: workspaceId, orbit_invoice_id: invoiceId },
      },
    },
  };
};

const refundEvent = ({
  account,
  refundId,
  intent,
  amount,
  status = "succeeded",
  type = "refund.created",
}) => {
  return {
    id: `evt_${refundId}_${type}`,
    object: "event",
    type,
    livemode: false,
    account,
    created: CREATED + 100,
    data: {
      object: {
        id: refundId,
        object: "refund",
        amount,
        currency: "usd",
        payment_intent: intent,
        status,
      },
    },
  };
};

// A sent invoice of 118.00 USD, with an online payment of `paid` already recorded.
const setup = async (name, { paid }) => {
  const { owner, workspaceId } = await createWorkspace(name);
  const client = await owner.agent
    .post(`${WS}/${workspaceId}/clients`)
    .send({ companyName: "Alpha Co" });
  const created = await owner.agent.post(`${WS}/${workspaceId}/invoices`).send({
    clientId: client.body.client.id,
    currency: "USD",
    issueDate: "2026-11-16",
    dueDate: "2099-12-16",
    taxRateBps: 1800,
    items: [{ description: "Design", quantity: "2", unitPriceMinor: 5000 }],
  });
  const id = created.body.invoice.id;

  await owner.agent.post(`${invoiceUrl(workspaceId, id)}/send`);

  const account = await connectAccount(workspaceId);
  const intent = `pi_${Math.random().toString(36).slice(2, 12)}`;

  expect(
    (await send(paymentEvent({ workspaceId, invoiceId: id, account, intent, amount: paid })))
      .status,
  ).toBe(200);

  return { owner, workspaceId, id, account, intent };
};

const read = async ({ owner, workspaceId, id }) => {
  const res = await owner.agent.get(invoiceUrl(workspaceId, id));

  return res.body.invoice;
};

const noticesFor = async (workspaceId) => {
  return db("notifications").where({ workspace_id: workspaceId, kind: "refund_recorded" });
};

describe("stripe refunds", () => {
  it("reopens a paid invoice that is refunded in full", async () => {
    const context = await setup("Full Refund Studio", { paid: 11800 });
    const res = await send(
      refundEvent({
        account: context.account,
        refundId: "re_full_1",
        intent: context.intent,
        amount: 11800,
      }),
    );
    const invoice = await read(context);
    const notices = await noticesFor(context.workspaceId);

    expect(res.status).toBe(200);
    expect(invoice.status).toBe("sent");
    expect(invoice.paidAt).toBeNull();
    expect(invoice.amountPaidMinor).toBe(0);
    expect(invoice.balanceMinor).toBe(11800);
    expect(invoice.refunds).toEqual([expect.objectContaining({ amountMinor: 11800 })]);
    expect(notices).toHaveLength(1);
    expect(notices[0].data).toMatchObject({
      invoiceId: context.id,
      amountMinor: 11800,
      currency: "USD",
      reopened: true,
    });
  });

  it("reopens a paid invoice that is refunded in part", async () => {
    const context = await setup("Part Refund Studio", { paid: 11800 });

    await send(
      refundEvent({
        account: context.account,
        refundId: "re_part_1",
        intent: context.intent,
        amount: 3000,
      }),
    );

    const invoice = await read(context);

    expect(invoice.status).toBe("sent");
    expect(invoice.amountPaidMinor).toBe(8800);
    expect(invoice.balanceMinor).toBe(3000);
  });

  it("keeps a part-paid invoice open and says it was not reopened", async () => {
    const context = await setup("Open Refund Studio", { paid: 5000 });

    await send(
      refundEvent({
        account: context.account,
        refundId: "re_open_1",
        intent: context.intent,
        amount: 2000,
      }),
    );

    const invoice = await read(context);
    const notices = await noticesFor(context.workspaceId);

    expect(invoice.status).toBe("sent");
    expect(invoice.amountPaidMinor).toBe(3000);
    expect(notices[0].data.reopened).toBe(false);
  });

  it("counts a refund once however many events Stripe sends for it", async () => {
    const context = await setup("Repeat Refund Studio", { paid: 11800 });
    const event = {
      account: context.account,
      refundId: "re_repeat_1",
      intent: context.intent,
      amount: 3000,
    };

    await send(refundEvent(event));
    await send(refundEvent(event));
    await send(refundEvent({ ...event, type: "refund.updated" }));

    const invoice = await read(context);

    expect(invoice.amountPaidMinor).toBe(8800);
    expect(await noticesFor(context.workspaceId)).toHaveLength(1);
  });

  it("waits for a pending refund to succeed", async () => {
    const context = await setup("Pending Refund Studio", { paid: 11800 });
    const event = {
      account: context.account,
      refundId: "re_pending_1",
      intent: context.intent,
      amount: 11800,
    };

    await send(refundEvent({ ...event, status: "pending" }));

    expect((await read(context)).status).toBe("paid");

    await send(refundEvent({ ...event, type: "refund.updated" }));

    expect((await read(context)).status).toBe("sent");
  });

  it("takes a refund back out when Stripe reports it failed", async () => {
    const context = await setup("Failed Refund Studio", { paid: 11800 });
    const event = {
      account: context.account,
      refundId: "re_failed_1",
      intent: context.intent,
      amount: 11800,
    };

    await send(refundEvent(event));

    expect((await read(context)).status).toBe("sent");

    await send(refundEvent({ ...event, status: "failed", type: "refund.failed" }));

    const invoice = await read(context);

    expect(invoice.status).toBe("paid");
    expect(invoice.amountPaidMinor).toBe(11800);
  });

  it("ignores refunds from another account and for payments it never recorded", async () => {
    const context = await setup("Ignored Refund Studio", { paid: 11800 });

    const otherAccount = await send(
      refundEvent({
        account: "acct_someone_else",
        refundId: "re_other_1",
        intent: context.intent,
        amount: 11800,
      }),
    );
    const unknownPayment = await send(
      refundEvent({
        account: context.account,
        refundId: "re_unknown_1",
        intent: "pi_never_recorded",
        amount: 11800,
      }),
    );
    const invoice = await read(context);

    expect(otherAccount.status).toBe(200);
    expect(unknownPayment.status).toBe(200);
    expect(invoice.status).toBe("paid");
    expect(invoice.amountPaidMinor).toBe(11800);
  });
});
``;
