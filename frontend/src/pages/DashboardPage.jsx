import { Link, useNavigate } from "react-router";
import { Plus } from "lucide-react";
import { Badge, Button, Card, PageHeader, Spinner } from "../components/ui/index.js";
import { useDashboardMoney } from "../features/dashboard/useDashboard.js";
import { useDatabaseHealth, useServerHealth } from "../features/health/useHealth.js";
import { useAuth } from "../features/auth/authContext.js";
import { formatDay } from "../lib/dates.js";
import { formatMoney } from "../lib/money.js";

const greeting = () => {
  const hour = new Date().getHours();

  if (hour < 12) {
    return "Good morning";
  }
  if (hour < 18) {
    return "Good afternoon";
  }

  return "Good evening";
};

const today = () => {
  return new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
};

const statusOf = (query) => {
  if (query.isError) {
    return { tone: "clay", text: "Offline" };
  }
  if (query.isSuccess) {
    return { tone: "sage", text: "Online" };
  }

  return { tone: "neutral", text: "Checking" };
};

const StatusRow = ({ label, query }) => {
  const { tone, text } = statusOf(query);

  return (
    <li className="flex items-center justify-between text-sm">
      <span className="text-ink-soft">{label}</span>
      <Badge tone={tone}>{text}</Badge>
    </li>
  );
};

const counted = (count, word) => {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
};

const hintClasses = {
  muted: "text-ink-muted",
  sage: "text-sage-700",
  clay: "text-clay-600",
};

// Like a stat card, but sized for amounts, which can be long.
const MoneyTile = ({ label, value, hint, hintTone = "muted" }) => {
  return (
    <div className="rounded-card bg-surface p-5 shadow-card ring-1 ring-line">
      <p className="text-sm text-ink-soft">{label}</p>
      <p className="mt-2 font-display text-3xl leading-tight wrap-break-word text-ink tabular-nums">
        {value}
      </p>
      <p className={`mt-3 text-xs ${hintClasses[hintTone]}`}>{hint}</p>
    </div>
  );
};

const CurrencyBlock = ({ entry, showCode }) => {
  const money = (minor) => {
    return formatMoney(minor, entry.currency);
  };

  return (
    <section aria-label={`Money in ${entry.currency}`} className="space-y-3">
      {showCode && (
        <h3 className="text-xs font-medium tracking-wider text-ink-muted uppercase">
          {entry.currency}
        </h3>
      )}
      <div className="grid gap-4 sm:grid-cols-3">
        <MoneyTile
          label="Outstanding"
          value={money(entry.outstandingMinor)}
          hint={`${counted(entry.openCount, "open invoice")}`}
        />
        <MoneyTile
          label="Overdue"
          value={money(entry.overdueMinor)}
          hint={
            entry.overdueCount > 0 ? `${counted(entry.overdueCount, "invoice")} past due` : "None"
          }
          hintTone={entry.overdueCount > 0 ? "clay" : "muted"}
        />
        <MoneyTile
          label="Collected this month"
          value={money(entry.collectedThisMonthMinor)}
          hint={
            entry.paymentsThisMonth > 0
              ? counted(entry.paymentsThisMonth, "payment")
              : "No payments yet"
          }
          hintTone={entry.paymentsThisMonth > 0 ? "sage" : "muted"}
        />
      </div>
    </section>
  );
};

const MostOverdue = ({ invoices }) => {
  return (
    <Card title="Most overdue">
      {invoices.length === 0 ? (
        <p className="text-sm text-ink-soft">Nothing is overdue. Nice.</p>
      ) : (
        <ul className="divide-y divide-line">
          {invoices.map((invoice) => {
            return (
              <li key={invoice.id}>
                <Link
                  to={`/invoices/${invoice.id}`}
                  className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3 hover:bg-sunken/60"
                >
                  <div className="min-w-40 flex-1">
                    <p className="text-sm font-medium text-ink">
                      {invoice.label} <span className="text-ink-soft">{invoice.clientName}</span>
                    </p>
                    <p className="text-xs text-clay-600">Was due {formatDay(invoice.dueDate)}</p>
                  </div>
                  <p className="text-sm font-medium text-ink tabular-nums">
                    {formatMoney(invoice.balanceMinor, invoice.currency)}
                  </p>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
};

const MoneySection = ({ query }) => {
  if (query.isPending) {
    return (
      <div role="status" className="flex justify-center py-10 text-ink-muted">
        <Spinner className="size-6" />
        <span className="sr-only">Loading</span>
      </div>
    );
  }
  if (query.isError) {
    return (
      <Card title="Money">
        <p className="text-sm text-ink-soft">{query.error.message}</p>
        <Button
          className="mt-4"
          variant="secondary"
          onClick={() => {
            query.refetch();
          }}
        >
          Try again
        </Button>
      </Card>
    );
  }

  const { currencies, mostOverdue } = query.data.money;

  if (currencies.length === 0) {
    return (
      <Card title="Money">
        <p className="text-sm text-ink-soft">
          Nothing is owed yet. Once you send an invoice, what is outstanding, overdue and collected
          shows up here.
        </p>
        <Link
          to="/invoices"
          className="mt-3 inline-block text-sm font-medium text-brand-700 hover:underline"
        >
          Go to invoices
        </Link>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {currencies.map((entry) => {
        return (
          <CurrencyBlock key={entry.currency} entry={entry} showCode={currencies.length > 1} />
        );
      })}
      <MostOverdue invoices={mostOverdue} />
    </div>
  );
};

const TeamShortcuts = () => {
  const links = [
    { to: "/my-tasks", label: "My tasks" },
    { to: "/projects", label: "Projects" },
    { to: "/clients", label: "Clients" },
  ];

  return (
    <Card title="Pick up where you left off">
      <ul className="flex flex-wrap gap-3">
        {links.map((link) => {
          return (
            <li key={link.to}>
              <Link
                to={link.to}
                className="inline-flex h-10 items-center rounded-control border border-line bg-surface px-4 text-sm font-medium text-ink transition-colors hover:bg-sunken"
              >
                {link.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </Card>
  );
};

const DashboardPage = () => {
  const navigate = useNavigate();
  const server = useServerHealth();
  const database = useDatabaseHealth();
  const { user, activeWorkspace } = useAuth();
  const role = activeWorkspace?.role;
  const canSeeMoney = role === "owner" || role === "admin";
  const money = useDashboardMoney(activeWorkspace?.id, canSeeMoney);

  const firstName = user?.name?.split(" ")[0];
  const hello = firstName ? `${greeting()}, ${firstName}.` : `${greeting()}.`;

  return (
    <div className="space-y-10">
      <PageHeader
        eyebrow={today()}
        title="A little space to do great work."
        subtitle={`${hello} Everything in its orbit.`}
        actions={
          <Button
            icon={Plus}
            onClick={() => {
              navigate("/projects");
            }}
          >
            New project
          </Button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {canSeeMoney ? <MoneySection query={money} /> : <TeamShortcuts />}
        </div>

        <div className="space-y-6">
          <Card eyebrow="A little focus" tone="brand">
            <p className="font-display text-3xl leading-tight text-ink">
              Make room for what matters today.
            </p>
          </Card>

          <Card title="System status">
            <ul className="space-y-3">
              <StatusRow label="API server" query={server} />
              <StatusRow label="Database" query={database} />
            </ul>
          </Card>
        </div>
      </div>
    </div>
  );
};

export default DashboardPage;
