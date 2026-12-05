import { formatMoney } from "../../lib/money.js";

const DECISION_WORDS = {
  approved: "approved",
  changes_requested: "asked for changes on",
};

// Why a payment needs a look, finishing the sentence "... arrived for INV-0001, ...".
const PAYMENT_REASONS = {
  paid: "which was already paid",
  void: "which was voided",
  draft: "which isn't open",
  overpaid: "which now has more than its total paid",
};

// What to say, and where to go. The words depend on who's reading: a client or the team.
export const describeNotification = (notification, role) => {
  const { kind, clientId, projectId, taskId, data } = notification;
  const isClient = role === "client";
  const actor = data.actorName ?? "Someone";

  if (kind === "message") {
    return {
      text: isClient
        ? `${actor} sent you a message`
        : `${actor} wrote in ${data.clientName}'s conversation`,
      to: isClient ? "/portal/messages" : `/clients/${clientId}?tab=messages`,
    };
  }

  if (kind === "review_requested") {
    return {
      text: `Your review is needed: ${data.taskTitle} (${data.projectName})`,
      to: isClient
        ? `/portal/projects/${projectId}`
        : `/projects/${projectId}?tab=tasks&task=${taskId}`,
    };
  }

  if (kind === "review_decided") {
    return {
      text: `${actor} ${DECISION_WORDS[data.decision] ?? "reviewed"} ${data.taskTitle} (${data.projectName})`,
      to: isClient
        ? `/portal/projects/${projectId}`
        : `/projects/${projectId}?tab=tasks&task=${taskId}`,
    };
  }

  if (kind === "payment_attention") {
    const reason = PAYMENT_REASONS[data.reason] ?? "which needs a look";

    return {
      text: `${formatMoney(data.amountMinor, data.currency)} arrived online for ${data.label}, ${reason}. Check whether it needs a refund.`,
      to: `/invoices/${data.invoiceId}`,
    };
  }

  if (kind === "refund_recorded") {
    const owing = data.reopened ? " The invoice is owing again." : "";

    return {
      text: `${formatMoney(data.amountMinor, data.currency)} was refunded for ${data.label}.${owing}`,
      to: `/invoices/${data.invoiceId}`,
    };
  }

  return { text: "Something new happened", to: "/" };
};
