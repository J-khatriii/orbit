import { access } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../src/app.js";
import { db } from "../src/db/knex.js";
import { addMemberTo, createWorkspace } from "./helpers.js";

const WS = "/api/v1/workspaces";

// A real 1x1 PNG.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

const logoUrl = (workspaceId) => {
  return `${WS}/${workspaceId}/logo`;
};

const putLogo = (caller, workspaceId, buffer, filename = "logo.png", contentType = "image/png") => {
  return caller.agent.put(logoUrl(workspaceId)).attach("file", buffer, { filename, contentType });
};

const storedKey = async (workspaceId) => {
  const row = await db("workspaces").where({ id: workspaceId }).first(["logo_key"]);

  return row.logo_key;
};

const fileExists = async (key) => {
  try {
    await access(path.join(os.tmpdir(), "orbit-test-storage", key));

    return true;
  } catch {
    return false;
  }
};

describe("workspace logo", () => {
  it("is uploaded by an owner, shown in the workspace and served back unchanged", async () => {
    const { owner, workspaceId } = await createWorkspace("Logo Studio");

    expect((await owner.agent.get(logoUrl(workspaceId))).status).toBe(404);

    const uploaded = await putLogo(owner, workspaceId, PNG);

    expect(uploaded.status).toBe(200);
    expect(uploaded.body.workspace.logoUrl).toMatch(
      new RegExp(`^/api/v1/workspaces/${workspaceId}/logo\\?v=[0-9a-f-]{36}$`),
    );

    const fetched = await owner.agent.get(logoUrl(workspaceId));

    expect(fetched.status).toBe(200);
    expect(fetched.headers["content-type"]).toBe("image/png");
    expect(fetched.headers["x-content-type-options"]).toBe("nosniff");
    expect(Buffer.compare(fetched.body, PNG)).toBe(0);

    const workspace = await owner.agent.get(`${WS}/${workspaceId}`);

    expect(workspace.body.workspace.logoUrl).toBe(uploaded.body.workspace.logoUrl);
  });

  it("can be seen by every member but changed only by owners and admins", async () => {
    const { owner, workspaceId } = await createWorkspace("Logo Roles Studio");
    const admin = await addMemberTo(workspaceId, "admin");
    const member = await addMemberTo(workspaceId, "member");
    const client = await addMemberTo(workspaceId, "client");

    await putLogo(owner, workspaceId, PNG);

    for (const person of [owner, admin, member, client]) {
      expect((await person.agent.get(logoUrl(workspaceId))).status).toBe(200);
    }
    for (const person of [member, client]) {
      expect((await putLogo(person, workspaceId, PNG)).status).toBe(403);
      expect((await person.agent.delete(logoUrl(workspaceId))).status).toBe(403);
    }

    expect((await putLogo(admin, workspaceId, PNG)).status).toBe(200);
    expect((await request(app).get(logoUrl(workspaceId))).status).toBe(401);
  });

  it("is not visible to people outside the workspace", async () => {
    const { owner, workspaceId } = await createWorkspace("Private Logo Studio");
    const outsider = await createWorkspace("Outsider Logo Studio");

    await putLogo(owner, workspaceId, PNG);

    const res = await outsider.owner.agent.get(logoUrl(workspaceId));

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("WORKSPACE_NOT_FOUND");
  });

  it("refuses anything that is not a small PNG, JPEG or WebP image", async () => {
    const { owner, workspaceId } = await createWorkspace("Refusing Logo Studio");
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    const pretend = Buffer.from("this is not an image");
    const tooBig = Buffer.concat([PNG, Buffer.alloc(1024 * 1024)]);

    const asSvg = await putLogo(owner, workspaceId, svg, "logo.svg", "image/svg+xml");
    const disguised = await putLogo(owner, workspaceId, pretend);
    const large = await putLogo(owner, workspaceId, tooBig);
    const none = await owner.agent.put(logoUrl(workspaceId));

    expect(asSvg.status).toBe(415);
    expect(asSvg.body.error.code).toBe("UNSUPPORTED_FILE_TYPE");
    expect(disguised.status).toBe(415);
    expect(large.status).toBe(413);
    expect(large.body.error.code).toBe("FILE_TOO_LARGE");
    expect(none.status).toBe(400);
    expect(none.body.error.code).toBe("FILE_REQUIRED");
    expect(await storedKey(workspaceId)).toBeNull();
  });

  it("replaces the old file when a new logo is uploaded", async () => {
    const { owner, workspaceId } = await createWorkspace("Replace Logo Studio");

    const first = await putLogo(owner, workspaceId, PNG);
    const firstKey = await storedKey(workspaceId);
    const second = await putLogo(owner, workspaceId, PNG);
    const secondKey = await storedKey(workspaceId);

    expect(second.body.workspace.logoUrl).not.toBe(first.body.workspace.logoUrl);
    expect(secondKey).not.toBe(firstKey);
    expect(await fileExists(firstKey)).toBe(false);
    expect(await fileExists(secondKey)).toBe(true);
  });

  it("can be removed, which deletes the stored file", async () => {
    const { owner, workspaceId } = await createWorkspace("Remove Logo Studio");

    await putLogo(owner, workspaceId, PNG);

    const key = await storedKey(workspaceId);
    const removed = await owner.agent.delete(logoUrl(workspaceId));

    expect(removed.status).toBe(200);
    expect(removed.body.workspace.logoUrl).toBeNull();
    expect(await fileExists(key)).toBe(false);
    expect((await owner.agent.get(logoUrl(workspaceId))).status).toBe(404);
    expect((await owner.agent.delete(logoUrl(workspaceId))).status).toBe(200);
  });
});
