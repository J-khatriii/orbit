import zlib from "node:zlib";
import { describe, expect, it } from "vitest";
import { renderInvoicePdf } from "../src/lib/invoicePdf.js";

const ISSUER = { name: "Studio North" };
const CLIENT = {
  companyName: "Acme Ltd",
  billingAddress: "1 High Street",
  billingEmail: "ap@acme.test",
  taxId: null,
};
const ITEMS = [
  { description: "Design work", quantity: 2, unitPriceMinor: 5000, lineTotalMinor: 10000 },
];

const makeInvoice = (overrides) => {
  return {
    label: "INV-0001",
    status: "sent",
    currency: "USD",
    issueDate: "2026-11-01",
    dueDate: "2026-11-15",
    taxRateBps: 1800,
    subtotalMinor: 10000,
    taxMinor: 1800,
    totalMinor: 11800,
    notes: null,
    projectName: null,
    amountPaidMinor: 0,
    balanceMinor: 11800,
    ...overrides,
  };
};

// The words in a PDF. pdfkit compresses each page and writes text as hex, so this undoes both.
const textOf = (pdf) => {
  const source = pdf.toString("latin1");
  const parts = [];

  for (const match of source.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    let content;

    try {
      content = zlib.inflateSync(Buffer.from(match[1], "latin1")).toString("latin1");
    } catch {
      continue;
    }

    for (const hex of content.matchAll(/<([0-9a-fA-F]+)>/g)) {
      parts.push(Buffer.from(hex[1], "hex").toString("latin1"));
    }
  }

  return parts.join("");
};

const render = async (overrides) => {
  const pdf = await renderInvoicePdf({
    invoice: makeInvoice(overrides),
    items: ITEMS,
    client: CLIENT,
    issuer: ISSUER,
  });

  expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");

  return textOf(pdf);
};

describe("invoice PDF payment lines", () => {
  it("shows amount paid and balance due on a part-paid invoice", async () => {
    const text = await render({ amountPaidMinor: 5000, balanceMinor: 6800 });

    expect(text).toContain("Amount paid");
    expect(text).toContain("Balance due");
    expect(text).toContain("68.00");
    expect(text).not.toContain("PAID");
  });

  it("stamps a paid invoice and shows a zero balance", async () => {
    const text = await render({ status: "paid", amountPaidMinor: 11800, balanceMinor: 0 });

    expect(text).toContain("PAID");
    expect(text).toContain("Amount paid");
    expect(text).toContain("Balance due");
  });

  it("adds nothing to a sent invoice with no payments", async () => {
    const text = await render({});

    expect(text).not.toContain("Amount paid");
    expect(text).not.toContain("Balance due");
    expect(text).not.toContain("PAID");
  });

  it("keeps drafts and voided invoices free of payment lines", async () => {
    const draft = await render({ status: "draft", label: null });
    const voided = await render({ status: "void" });

    expect(draft).toContain("DRAFT");
    expect(draft).not.toContain("Balance due");
    expect(voided).toContain("VOID");
    expect(voided).not.toContain("Balance due");
  });
});
