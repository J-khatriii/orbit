import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../src/app.js";
import { addMemberTo, createWorkspace } from "./helpers.js";

const WS = "/api/v1/workspaces";

const base = (workspaceId) => {
  return `${WS}/${workspaceId}`;
};

const firstOfThisMonth = () => {
  return `${new Date().toISOString().slice(0, 7)}-01`;
};

const createClient = async (owner, workspaceId, companyName = "Alpha Co") => {
  const res = await owner.agent.post(`${base(workspaceId)}/clients`).send({ companyName });

  return res.body.client.id;
};

// A 118.00 invoice (two lines of 50.00 plus 18% tax), sent unless `draft` is set.
const createInvoice = async (owner, workspaceId, clientId, options = {}) => {
  const created = await owner.agent.post(`${base(workspaceId)}/invoices`).send({
    clientId,
    currency: options.currency ?? "USD",
    issueDate: options.issueDate ?? "2019-01-01",
    dueDate: options.dueDate ?? "2099-12-16",
    taxRateBps: 1800,
    items: [{ description: "Design", quantity: "2", unitPriceMinor: 5000 }],
  });
  const id = created.body.invoice.id;

  if (!options.draft) {
    await owner.agent.post(`${base(workspaceId)}/invoices/${id}/send`);
  }

  return id;
};

const pay = (owner, workspaceId, invoiceId, amountMinor, paidOn) => {
  return owner.agent
    .post(`${base(workspaceId)}/invoices/${invoiceId}/payments`)
    .send({ amountMinor, paidOn, method: "cash" });
};

const setupBooks = async () => {
  const { owner, workspaceId } = await createWorkspace("Books Studio");
  const clientId = await createClient(owner, workspaceId);
  const a = await createInvoice(owner, workspaceId, clientId);
  const b = await createInvoice(owner, workspaceId, clientId, { dueDate: "2020-01-01" });
  const f = await createInvoice(owner, workspaceId, clientId, {
    issueDate: "2019-05-01",
    dueDate: "2019-06-01",
  });
  const c = await createInvoice(owner, workspaceId, clientId, { currency: "EUR" });
  const e = await createInvoice(owner, workspaceId, clientId, { issueDate: "2020-01-01" });

  await createInvoice(owner, workspaceId, clientId, { draft: true });
  await pay(owner, workspaceId, b, 3000, firstOfThisMonth());
  await pay(owner, workspaceId, e, 11800, "2020-01-15");

  return { owner, workspaceId, a, b, f, c, e };
};

const getMoney = async (owner, workspaceId) => {
  const res = await owner.agent.get(`${base(workspaceId)}/dashboard/money`);

  return res;
};

describe("dashboard money", () => {
  it("is for owners and admins only", async () => {
    const { owner, workspaceId } = await createWorkspace("Roles Dash Studio");
    const admin = await addMemberTo(workspaceId, "admin");
    const member = await addMemberTo(workspaceId, "member");
    const client = await addMemberTo(workspaceId, "client");

    expect((await getMoney(owner, workspaceId)).status).toBe(200);
    expect((await getMoney(admin, workspaceId)).status).toBe(200);
    expect((await getMoney(member, workspaceId)).status).toBe(403);
    expect((await getMoney(client, workspaceId)).status).toBe(403);
    expect((await request(app).get(`${base(workspaceId)}/dashboard/money`)).status).toBe(401);
  });

  it("is empty for a new workspace and ignores other workspaces' invoices", async () => {
    const { owner, workspaceId } = await createWorkspace("Empty Dash Studio");
    const other = await createWorkspace("Busy Studio");
    const otherClient = await createClient(other.owner, other.workspaceId);

    await createInvoice(other.owner, other.workspaceId, otherClient);

    const res = await getMoney(owner, workspaceId);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ money: { currencies: [], mostOverdue: [] } });
  });

  it("adds up what is owed, overdue and collected, per currency", async () => {
    const { owner, workspaceId } = await setupBooks();

    const res = await getMoney(owner, workspaceId);

    expect(res.status).toBe(200);
    expect(res.body.money.currencies).toEqual([
      {
        currency: "EUR",
        outstandingMinor: 11800,
        overdueMinor: 0,
        openCount: 1,
        overdueCount: 0,
        collectedThisMonthMinor: 0,
        paymentsThisMonth: 0,
      },
      {
        currency: "USD",
        outstandingMinor: 32400,
        overdueMinor: 20600,
        openCount: 3,
        overdueCount: 2,
        collectedThisMonthMinor: 3000,
        paymentsThisMonth: 1,
      },
    ]);
  });

  it("lists the longest overdue invoices first, with what is still owed", async () => {
    const { owner, workspaceId, b, f } = await setupBooks();

    const res = await getMoney(owner, workspaceId);
    const list = res.body.money.mostOverdue;

    expect(
      list.map((invoice) => {
        return invoice.id;
      }),
    ).toEqual([f, b]);
    expect(list[0]).toMatchObject({
      clientName: "Alpha Co",
      dueDate: "2019-06-01",
      amountPaidMinor: 0,
      balanceMinor: 11800,
    });
    expect(list[0].label).toMatch(/^INV-\d+$/);
    expect(list[1]).toMatchObject({
      dueDate: "2020-01-01",
      amountPaidMinor: 3000,
      balanceMinor: 8800,
    });
  });
});
