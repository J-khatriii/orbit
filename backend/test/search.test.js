import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../src/app.js";
import { db } from "../src/db/knex.js";
import { addMemberTo, createWorkspace } from "./helpers.js";

const WS = "/api/v1/workspaces";
const EMPTY = { clients: [], projects: [], invoices: [], tasks: [], files: [], messages: [] };

const searchUrl = (workspaceId) => {
  return `${WS}/${workspaceId}/search`;
};

const searchAs = (caller, workspaceId, q) => {
  return caller.agent.get(searchUrl(workspaceId)).query({ q });
};

const insertClient = async (workspaceId, companyName, archived = false) => {
  const [row] = await db("clients")
    .insert({
      workspace_id: workspaceId,
      company_name: companyName,
      archived_at: archived ? db.fn.now() : null,
    })
    .returning("id");

  return row.id;
};

// One of everything, all containing the word "zephyr".
const seed = async (workspaceId, clientName = "Zephyr Labs", archived = false) => {
  const clientId = await insertClient(workspaceId, clientName, archived);
  const [project] = await db("projects")
    .insert({ workspace_id: workspaceId, client_id: clientId, name: "Zephyr site" })
    .returning("id");

  await db("tasks").insert({
    workspace_id: workspaceId,
    project_id: project.id,
    title: "Zephyr task",
  });
  await db("files").insert({
    workspace_id: workspaceId,
    client_id: clientId,
    name: "zephyr-brief.pdf",
    content_type: "application/pdf",
    size_bytes: 1000,
    storage_key: `test/${clientId}`,
  });
  await db("messages").insert({
    workspace_id: workspaceId,
    client_id: clientId,
    body: "The zephyr launch is ready for review",
    internal: true,
  });

  return { clientId, projectId: project.id };
};

const createSentInvoice = async (owner, workspaceId, clientId) => {
  const created = await owner.agent.post(`${WS}/${workspaceId}/invoices`).send({
    clientId,
    currency: "USD",
    issueDate: "2026-11-16",
    dueDate: "2099-12-16",
    taxRateBps: 1800,
    items: [{ description: "Design", quantity: "2", unitPriceMinor: 5000 }],
  });
  const id = created.body.invoice.id;

  await owner.agent.post(`${WS}/${workspaceId}/invoices/${id}/send`);

  return id;
};

describe("search", () => {
  it("is for the team only", async () => {
    const { owner, workspaceId } = await createWorkspace("Roles Search Studio");
    const admin = await addMemberTo(workspaceId, "admin");
    const member = await addMemberTo(workspaceId, "member");
    const client = await addMemberTo(workspaceId, "client");

    expect((await searchAs(owner, workspaceId, "zephyr")).status).toBe(200);
    expect((await searchAs(admin, workspaceId, "zephyr")).status).toBe(200);
    expect((await searchAs(member, workspaceId, "zephyr")).status).toBe(200);
    expect((await searchAs(client, workspaceId, "zephyr")).status).toBe(403);
    expect((await request(app).get(searchUrl(workspaceId)).query({ q: "zephyr" })).status).toBe(
      401,
    );
  });

  it("returns nothing for a query that is too short or missing, and rejects a huge one", async () => {
    const { owner, workspaceId } = await createWorkspace("Short Search Studio");

    await seed(workspaceId);

    const short = await searchAs(owner, workspaceId, "z");
    const missing = await owner.agent.get(searchUrl(workspaceId));
    const huge = await searchAs(owner, workspaceId, "x".repeat(101));

    expect(short.status).toBe(200);
    expect(short.body.results).toEqual(EMPTY);
    expect(missing.status).toBe(200);
    expect(missing.body.results).toEqual(EMPTY);
    expect(huge.status).toBe(400);
  });

  it("finds every kind of thing, and an invoice by its number", async () => {
    const { owner, workspaceId } = await createWorkspace("Everything Studio");
    const { clientId, projectId } = await seed(workspaceId);

    await createSentInvoice(owner, workspaceId, clientId);

    const res = await searchAs(owner, workspaceId, "ZEPHYR");
    const results = res.body.results;

    expect(res.status).toBe(200);
    expect(results.clients).toEqual([{ id: clientId, name: "Zephyr Labs", status: "lead" }]);
    expect(results.projects).toEqual([
      expect.objectContaining({
        id: projectId,
        name: "Zephyr site",
        clientId,
        clientName: "Zephyr Labs",
      }),
    ]);
    expect(results.tasks).toEqual([
      expect.objectContaining({ title: "Zephyr task", projectName: "Zephyr site" }),
    ]);
    expect(results.files).toEqual([
      expect.objectContaining({ name: "zephyr-brief.pdf", clientName: "Zephyr Labs" }),
    ]);
    expect(results.messages).toEqual([
      expect.objectContaining({ internal: true, clientName: "Zephyr Labs" }),
    ]);
    expect(results.messages[0].snippet).toContain("zephyr launch");
    expect(results.invoices).toHaveLength(1);
    expect(results.invoices[0].label).toMatch(/^INV-\d+$/);
    expect(results.invoices[0].clientName).toBe("Zephyr Labs");

    const byNumber = await searchAs(owner, workspaceId, results.invoices[0].label);

    expect(
      byNumber.body.results.invoices.map((invoice) => {
        return invoice.id;
      }),
    ).toEqual([results.invoices[0].id]);
  });

  it("never shows invoices to a member, but shows them everything else", async () => {
    const { owner, workspaceId } = await createWorkspace("Member Search Studio");
    const { clientId } = await seed(workspaceId);
    const member = await addMemberTo(workspaceId, "member");
    const admin = await addMemberTo(workspaceId, "admin");

    await createSentInvoice(owner, workspaceId, clientId);

    const asMember = (await searchAs(member, workspaceId, "zephyr")).body.results;
    const asAdmin = (await searchAs(admin, workspaceId, "zephyr")).body.results;

    expect(asMember.invoices).toEqual([]);
    expect(asMember.clients).toHaveLength(1);
    expect(asMember.projects).toHaveLength(1);
    expect(asMember.tasks).toHaveLength(1);
    expect(asMember.files).toHaveLength(1);
    expect(asMember.messages).toHaveLength(1);
    expect(asAdmin.invoices).toHaveLength(1);
  });

  it("stays inside the workspace and leaves out archived clients", async () => {
    const { owner, workspaceId } = await createWorkspace("Isolated Search Studio");
    const other = await createWorkspace("Neighbour Search Studio");

    await seed(workspaceId);
    await seed(workspaceId, "Zephyr Old", true);
    await seed(other.workspaceId, "Zephyr Elsewhere");

    const results = (await searchAs(owner, workspaceId, "zephyr")).body.results;

    expect(
      results.clients.map((client) => {
        return client.name;
      }),
    ).toEqual(["Zephyr Labs"]);
    expect(results.projects).toHaveLength(1);
    expect(results.tasks).toHaveLength(1);
    expect(results.files).toHaveLength(1);
    expect(results.messages).toHaveLength(1);
  });

  it("treats % and _ as ordinary characters", async () => {
    const { owner, workspaceId } = await createWorkspace("Wildcard Search Studio");

    await insertClient(workspaceId, "Acme");
    await insertClient(workspaceId, "Ab Club");
    await insertClient(workspaceId, "100% Club");

    expect((await searchAs(owner, workspaceId, "a_")).body.results.clients).toEqual([]);
    expect((await searchAs(owner, workspaceId, "%%")).body.results.clients).toEqual([]);

    const literal = await searchAs(owner, workspaceId, "100%");

    expect(
      literal.body.results.clients.map((client) => {
        return client.name;
      }),
    ).toEqual(["100% Club"]);
  });

  it("returns at most five of a kind, with names that start with the text first", async () => {
    const { owner, workspaceId } = await createWorkspace("Ranking Search Studio");
    const clientId = await insertClient(workspaceId, "Ranking Client");

    for (const name of ["Zeta Alpha", "Alpha Zeta"]) {
      await db("projects").insert({ workspace_id: workspaceId, client_id: clientId, name });
    }

    const ranked = await searchAs(owner, workspaceId, "alpha");

    expect(
      ranked.body.results.projects.map((project) => {
        return project.name;
      }),
    ).toEqual(["Alpha Zeta", "Zeta Alpha"]);

    for (let number = 1; number <= 7; number += 1) {
      await db("projects").insert({
        workspace_id: workspaceId,
        client_id: clientId,
        name: `Cap project ${number}`,
      });
    }

    const capped = await searchAs(owner, workspaceId, "cap project");

    expect(capped.body.results.projects).toHaveLength(5);
  });
});
