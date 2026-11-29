import { describe, expect, it } from "vitest";
import { invoiceEmail } from "../src/emails/templates.js";
import { usableBrandColor } from "../src/lib/brand.js";
import { getBrand } from "../src/services/branding.service.js";
import { createWorkspace } from "./helpers.js";

const WS = "/api/v1/workspaces";

// A real 1x1 PNG.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

// Just enough of a WebP file to be recognised as one.
const WEBP = Buffer.concat([
  Buffer.from("RIFF"),
  Buffer.from([0x1a, 0, 0, 0]),
  Buffer.from("WEBPVP8 "),
  Buffer.alloc(18),
]);

const binary = (res, callback) => {
  const chunks = [];

  res.on("data", (chunk) => {
    chunks.push(chunk);
  });
  res.on("end", () => {
    callback(null, Buffer.concat(chunks));
  });
};

const mail = (brand) => {
  return invoiceEmail({
    name: "Sam",
    workspaceName: "Acme Studio",
    label: "INV-0001",
    amount: "$118.00",
    dueDate: "2026-12-16",
    url: "http://localhost:5173/portal/invoices/abc",
    resend: false,
    brand,
  });
};

const putLogo = (owner, workspaceId, buffer, filename, contentType) => {
  return owner.agent
    .put(`${WS}/${workspaceId}/logo`)
    .attach("file", buffer, { filename, contentType });
};

const createDraft = async (owner, workspaceId) => {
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

  return created.body.invoice.id;
};

const fetchPdf = async (owner, workspaceId, invoiceId) => {
  const res = await owner.agent
    .get(`${WS}/${workspaceId}/invoices/${invoiceId}/pdf`)
    .buffer(true)
    .parse(binary);

  return { status: res.status, pdf: res.body };
};

describe("branding", () => {
  it("only accepts colours that white text can be read on", () => {
    expect(usableBrandColor("#0D7A5F")).toBe("#0d7a5f");
    expect(usableBrandColor("#2b4bd3")).toBe("#2b4bd3");
    expect(usableBrandColor("#ffee00")).toBeNull();
    expect(usableBrandColor("nope")).toBeNull();
    expect(usableBrandColor(null)).toBeNull();
  });

  it("puts the agency's logo and colour in the invoice email", () => {
    const branded = mail({
      name: "Acme Studio",
      color: "#0d7a5f",
      logo: { content: PNG, contentType: "image/png" },
    });

    expect(branded.html).toContain('src="cid:brand-logo"');
    expect(branded.html).toContain("background:#0d7a5f;");
    expect(branded.html).not.toContain("Orbit</p>");
    expect(branded.attachments).toEqual([
      { filename: "logo.png", content: PNG, contentType: "image/png", cid: "brand-logo" },
    ]);
  });

  it("falls back to the agency's name, the default colour and Orbit", () => {
    const nameOnly = mail({ name: "Acme <b>Studio", color: null, logo: null });
    const plain = mail(undefined);

    expect(nameOnly.html).toContain("Acme &lt;b&gt;Studio</p>");
    expect(nameOnly.html).toContain("background:#2b4bd3;");
    expect(nameOnly.attachments).toBeUndefined();
    expect(plain.html).toContain("Orbit</p>");
    expect(plain.attachments).toBeUndefined();
  });

  it("reads a workspace's name, usable colour and logo", async () => {
    const { owner, workspaceId } = await createWorkspace("Brand Read Studio");

    const before = await getBrand({ workspaceId });

    expect(before.name).toBe("Brand Read Studio");
    expect(before.logo).toBeNull();

    await putLogo(owner, workspaceId, PNG, "logo.png", "image/png");
    await owner.agent.patch(`${WS}/${workspaceId}`).send({ brandColor: "#0d7a5f" });

    const branded = await getBrand({ workspaceId });

    expect(branded.color).toBe("#0d7a5f");
    expect(branded.logo.contentType).toBe("image/png");
    expect(Buffer.compare(branded.logo.content, PNG)).toBe(0);

    await owner.agent.patch(`${WS}/${workspaceId}`).send({ brandColor: "#ffee00" });

    expect((await getBrand({ workspaceId })).color).toBeNull();
  });

  it("draws the logo on the invoice PDF, and copes with a logo it can't draw", async () => {
    const { owner, workspaceId } = await createWorkspace("Brand Pdf Studio");
    const invoiceId = await createDraft(owner, workspaceId);

    const plain = await fetchPdf(owner, workspaceId, invoiceId);

    expect(plain.status).toBe(200);
    expect(plain.pdf.subarray(0, 4).toString()).toBe("%PDF");
    expect(plain.pdf.toString("latin1")).not.toContain("/Subtype /Image");

    await putLogo(owner, workspaceId, PNG, "logo.png", "image/png");

    const withLogo = await fetchPdf(owner, workspaceId, invoiceId);

    expect(withLogo.status).toBe(200);
    expect(withLogo.pdf.toString("latin1")).toContain("/Subtype /Image");

    await putLogo(owner, workspaceId, WEBP, "logo.webp", "image/webp");

    const withWebp = await fetchPdf(owner, workspaceId, invoiceId);

    expect(withWebp.status).toBe(200);
    expect(withWebp.pdf.toString("latin1")).not.toContain("/Subtype /Image");
  });
});
