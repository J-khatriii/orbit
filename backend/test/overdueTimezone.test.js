import { describe, expect, it } from "vitest";
import { createWorkspace } from "./helpers.js";

const WS = "/api/v1/workspaces";
const ZONES = ["Pacific/Kiritimati", "Pacific/Pago_Pago", "UTC"];

// "2026-11-29" for the given time zone, right now.
const todayIn = (timeZone) => {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date());
};

const addDays = (day, count) => {
  const [year, month, date] = day.split("-").map(Number);

  return new Date(Date.UTC(year, month - 1, date + count)).toISOString().slice(0, 10);
};

// A failed request should say what the server answered, not just "undefined".
const must = (res, label) => {
  if (res.status >= 400) {
    throw new Error(`${label} failed: ${res.status} ${JSON.stringify(res.body)}`);
  }

  return res;
};

const setup = async (name, timeZone) => {
  const { owner, workspaceId } = await createWorkspace(name);
  const patched = await owner.agent.patch(`${WS}/${workspaceId}`).send({ timezone: timeZone });

  expect(patched.status).toBe(200);

  const client = await owner.agent
    .post(`${WS}/${workspaceId}/clients`)
    .send({ companyName: "Alpha Co" });

  return { owner, workspaceId, clientId: client.body.client.id };
};

// A sent invoice of 118.00 USD.
const sendInvoice = async ({ owner, workspaceId, clientId }, dueDate) => {
  const created = await owner.agent.post(`${WS}/${workspaceId}/invoices`).send({
    clientId,
    currency: "USD",
    issueDate: "2020-01-01",
    dueDate,
    taxRateBps: 1800,
    items: [{ description: "Design", quantity: "2", unitPriceMinor: 5000 }],
  });
  const id = must(created, "create invoice").body.invoice.id;

  must(await owner.agent.post(`${WS}/${workspaceId}/invoices/${id}/send`), "send invoice");

  return id;
};

const overdueOf = async ({ owner, workspaceId }, id) => {
  const res = await owner.agent.get(`${WS}/${workspaceId}/invoices/${id}`);

  return res.body.invoice.overdue;
};

describe("overdue follows the workspace's time zone", () => {
  it("is overdue from the day after the due date, wherever the workspace is", async () => {
    for (const zone of ZONES) {
      const context = await setup(`Zone ${zone} Studio`, zone);
      const today = todayIn(zone);
      const yesterday = await sendInvoice(context, addDays(today, -1));
      const dueToday = await sendInvoice(context, today);
      const tomorrow = await sendInvoice(context, addDays(today, 1));

      expect(await overdueOf(context, yesterday), `${zone}: due yesterday`).toBe(true);
      expect(await overdueOf(context, dueToday), `${zone}: due today`).toBe(false);
      expect(await overdueOf(context, tomorrow), `${zone}: due tomorrow`).toBe(false);
    }
  });

  it("gives the invoice list filter and the dashboard the same answer", async () => {
    const context = await setup("Consistent Zone Studio", "Pacific/Kiritimati");
    const today = todayIn("Pacific/Kiritimati");
    const yesterday = await sendInvoice(context, addDays(today, -1));

    await sendInvoice(context, today);

    const list = await context.owner.agent.get(
      `${WS}/${context.workspaceId}/invoices?status=overdue`,
    );
    const money = await context.owner.agent.get(`${WS}/${context.workspaceId}/dashboard/money`);

    must(list, "list overdue");
    must(money, "dashboard money");

    expect(
      list.body.invoices.map((invoice) => {
        return invoice.id;
      }),
    ).toEqual([yesterday]);
    expect(money.body.money.currencies).toEqual([
      expect.objectContaining({
        currency: "USD",
        openCount: 2,
        overdueCount: 1,
        overdueMinor: 11800,
      }),
    ]);
    expect(
      money.body.money.mostOverdue.map((invoice) => {
        return invoice.id;
      }),
    ).toEqual([yesterday]);
  });

  it("refuses a time zone that doesn't exist and accepts one in any letter case", async () => {
    const { owner, workspaceId } = await createWorkspace("Zone Names Studio");

    const unknown = await owner.agent
      .patch(`${WS}/${workspaceId}`)
      .send({ timezone: "Mars/Phobos" });
    const lower = await owner.agent
      .patch(`${WS}/${workspaceId}`)
      .send({ timezone: "asia/kolkata" });

    expect(unknown.status).toBe(400);
    expect(unknown.body.error.details.fields.timezone).toBeTruthy();
    expect(lower.status).toBe(200);
  });
});
