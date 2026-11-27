import "../db/typeParsers.js";

// Users type % and _ as normal characters. Neutralise them so they aren't wildcards.
const escapeLike = (value) => {
  return value.replace(/[\\%_]/g, "\\$&");
};

export const patternsFor = (text) => {
  const escaped = escapeLike(text);

  return { contains: `%${escaped}%`, prefix: `${escaped}%` };
};

export const findClients = async (executor, { workspaceId, contains, prefix, limit }) => {
  return executor("clients")
    .where("clients.workspace_id", workspaceId)
    .whereNull("clients.archived_at")
    .where((group) => {
      group
        .whereILike("clients.company_name", contains)
        .orWhereILike("clients.billing_email", contains)
        .orWhereExists((sub) => {
          sub
            .select(executor.raw("1"))
            .from("contacts")
            .whereRaw("contacts.client_id = clients.id")
            .where((who) => {
              who.whereILike("contacts.name", contains).orWhereILike("contacts.email", contains);
            });
        });
    })
    .orderByRaw("CASE WHEN clients.company_name ILIKE ? THEN 0 ELSE 1 END", [prefix])
    .orderBy([{ column: "clients.company_name" }, { column: "clients.id" }])
    .limit(limit)
    .select(["clients.id", "clients.company_name", "clients.status"]);
};

export const findProjects = async (executor, { workspaceId, contains, prefix, limit }) => {
  return executor("projects")
    .join("clients", "clients.id", "projects.client_id")
    .where("projects.workspace_id", workspaceId)
    .whereNull("projects.archived_at")
    .whereNull("clients.archived_at")
    .where((group) => {
      group.whereILike("projects.name", contains).orWhereILike("clients.company_name", contains);
    })
    .orderByRaw("CASE WHEN projects.name ILIKE ? THEN 0 ELSE 1 END", [prefix])
    .orderBy([{ column: "projects.name" }, { column: "projects.id" }])
    .limit(limit)
    .select([
      "projects.id",
      "projects.name",
      "projects.status",
      "projects.client_id",
      "clients.company_name as client_name",
    ]);
};

export const findTasks = async (executor, { workspaceId, contains, prefix, limit }) => {
  return executor("tasks")
    .join("projects", "projects.id", "tasks.project_id")
    .join("clients", "clients.id", "projects.client_id")
    .where("tasks.workspace_id", workspaceId)
    .whereNull("projects.archived_at")
    .whereNull("clients.archived_at")
    .whereILike("tasks.title", contains)
    .orderByRaw("CASE WHEN tasks.title ILIKE ? THEN 0 ELSE 1 END", [prefix])
    .orderBy([{ column: "tasks.created_at", order: "desc" }, { column: "tasks.id" }])
    .limit(limit)
    .select([
      "tasks.id",
      "tasks.title",
      "tasks.status",
      "tasks.project_id",
      "projects.name as project_name",
      "projects.client_id",
      "clients.company_name as client_name",
    ]);
};

export const findFiles = async (executor, { workspaceId, contains, prefix, limit }) => {
  return executor("files")
    .join("clients", "clients.id", "files.client_id")
    .leftJoin("projects", "projects.id", "files.project_id")
    .where("files.workspace_id", workspaceId)
    .whereNull("clients.archived_at")
    .whereILike("files.name", contains)
    .orderByRaw("CASE WHEN files.name ILIKE ? THEN 0 ELSE 1 END", [prefix])
    .orderBy([{ column: "files.created_at", order: "desc" }, { column: "files.id" }])
    .limit(limit)
    .select([
      "files.id",
      "files.name",
      "files.content_type",
      "files.size_bytes",
      "files.client_id",
      "clients.company_name as client_name",
      "projects.name as project_name",
    ]);
};

// The team sees internal notes too.
export const findMessages = async (executor, { workspaceId, contains, limit }) => {
  return executor("messages")
    .join("clients", "clients.id", "messages.client_id")
    .leftJoin("projects", "projects.id", "messages.project_id")
    .where("messages.workspace_id", workspaceId)
    .whereNull("clients.archived_at")
    .whereILike("messages.body", contains)
    .orderBy([
      { column: "messages.created_at", order: "desc" },
      { column: "messages.id", order: "desc" },
    ])
    .limit(limit)
    .select([
      "messages.id",
      "messages.body",
      "messages.internal",
      "messages.created_at",
      "messages.client_id",
      "clients.company_name as client_name",
      "projects.name as project_name",
    ]);
};

// "INV-0012", "inv 12" and "12" all mean invoice number 12. Anything else isn't a number.
const invoiceNumberOf = (text) => {
  const digits = text.replace(/^inv[-\s]?/i, "");

  return /^\d{1,9}$/.test(digits) ? String(Number(digits)) : null;
};

// Matches an invoice by number or by its client's name. Returns ids only: the service reads
// each one the same way the invoice pages do.
export const findInvoiceIds = async (executor, { workspaceId, text, contains, limit }) => {
  const number = invoiceNumberOf(text);
  const rows = await executor("invoices")
    .join("clients", "clients.id", "invoices.client_id")
    .where("invoices.workspace_id", workspaceId)
    .whereNull("clients.archived_at")
    .where((group) => {
      group.whereILike("clients.company_name", contains);

      if (number !== null) {
        group.orWhereRaw("invoices.number::text = ?", [number]);
      }
    })
    .orderBy([
      { column: "invoices.created_at", order: "desc" },
      { column: "invoices.id", order: "desc" },
    ])
    .limit(limit)
    .select("invoices.id");

  return rows.map((row) => {
    return row.id;
  });
};
