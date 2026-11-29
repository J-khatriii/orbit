import { db } from "../db/knex.js";
import * as invoicesRepository from "../repositories/invoices.repository.js";
import * as searchRepository from "../repositories/search.repository.js";
import { toInvoice } from "./serializers.js";

const MIN_QUERY_LENGTH = 2;
const PER_KIND_LIMIT = 5;
const SNIPPET_RADIUS = 60;

const emptyResults = () => {
  return { clients: [], projects: [], invoices: [], tasks: [], files: [], messages: [] };
};

// A short piece of the message around the first match.
const snippetOf = (body, text) => {
  const found = body.toLowerCase().indexOf(text.toLowerCase());
  const at = found < 0 ? 0 : found;
  const start = Math.max(0, at - SNIPPET_RADIUS);
  const end = Math.min(body.length, at + text.length + SNIPPET_RADIUS);

  return `${start > 0 ? "..." : ""}${body.slice(start, end).trim()}${end < body.length ? "..." : ""}`;
};

const findInvoices = async ({ workspaceId, text, contains }) => {
  const ids = await searchRepository.findInvoiceIds(db, {
    workspaceId,
    text,
    contains,
    limit: PER_KIND_LIMIT,
  });
  const rows = await Promise.all(
    ids.map((id) => {
      return invoicesRepository.findById(db, { workspaceId, id });
    }),
  );

  return rows.filter(Boolean).map((row) => {
    const invoice = toInvoice(row);

    return {
      id: invoice.id,
      label: invoice.label,
      status: invoice.status,
      overdue: invoice.overdue,
      clientId: invoice.clientId,
      clientName: invoice.clientName,
      currency: invoice.currency,
      totalMinor: invoice.totalMinor,
      dueDate: invoice.dueDate,
      amountPaidMinor: row.amount_paid_minor,
    };
  });
};

// One search across everything the team can open. Invoices are for owners and admins only,
// like the invoice pages themselves.
export const search = async ({ workspaceId, role, query }) => {
  const text = query.replace(/\s+/g, " ").trim();

  if (text.length < MIN_QUERY_LENGTH) {
    return { query: text, results: emptyResults() };
  }

  const { contains, prefix } = searchRepository.patternsFor(text);
  const args = { workspaceId, contains, prefix, limit: PER_KIND_LIMIT };
  const canSeeInvoices = role === "owner" || role === "admin";

  const [clients, projects, tasks, files, messages, invoices] = await Promise.all([
    searchRepository.findClients(db, args),
    searchRepository.findProjects(db, args),
    searchRepository.findTasks(db, args),
    searchRepository.findFiles(db, args),
    searchRepository.findMessages(db, args),
    canSeeInvoices ? findInvoices({ workspaceId, text, contains }) : [],
  ]);

  return {
    query: text,
    results: {
      clients: clients.map((row) => {
        return { id: row.id, name: row.company_name, status: row.status };
      }),
      projects: projects.map((row) => {
        return {
          id: row.id,
          name: row.name,
          status: row.status,
          clientId: row.client_id,
          clientName: row.client_name,
        };
      }),
      invoices,
      tasks: tasks.map((row) => {
        return {
          id: row.id,
          title: row.title,
          status: row.status,
          projectId: row.project_id,
          projectName: row.project_name,
          clientId: row.client_id,
          clientName: row.client_name,
        };
      }),
      files: files.map((row) => {
        return {
          id: row.id,
          name: row.name,
          contentType: row.content_type,
          sizeBytes: row.size_bytes,
          clientId: row.client_id,
          clientName: row.client_name,
          projectName: row.project_name,
        };
      }),
      messages: messages.map((row) => {
        return {
          id: row.id,
          snippet: snippetOf(row.body, text),
          internal: row.internal,
          createdAt: row.created_at,
          clientId: row.client_id,
          clientName: row.client_name,
          projectName: row.project_name,
        };
      }),
    },
  };
};
