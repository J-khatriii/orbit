import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { Modal, Spinner } from "../ui/index.js";
import { useAuth } from "../../features/auth/authContext.js";
import { MIN_QUERY_LENGTH, useDebouncedValue, useSearch } from "../../features/search/useSearch.js";
import { formatMoney } from "../../lib/money.js";

// The tab names on the client page.
const CLIENT_TABS = { files: "files", messages: "messages" };

const plain = (text) => {
  const spaced = String(text).replace(/_/g, " ");

  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
};

// How each kind of result looks and where it goes.
const GROUPS = [
  {
    key: "clients",
    label: "Clients",
    describe: (client) => {
      return { title: client.name, subtitle: plain(client.status), to: `/clients/${client.id}` };
    },
  },
  {
    key: "projects",
    label: "Projects",
    describe: (project) => {
      return {
        title: project.name,
        subtitle: project.clientName,
        to: `/projects/${project.id}`,
      };
    },
  },
  {
    key: "tasks",
    label: "Tasks",
    describe: (task) => {
      return {
        title: task.title,
        subtitle: `${task.projectName}, ${task.clientName}`,
        to: `/projects/${task.projectId}`,
      };
    },
  },
  {
    key: "invoices",
    label: "Invoices",
    describe: (invoice) => {
      const amount = formatMoney(invoice.totalMinor, invoice.currency);

      return {
        title: invoice.label ?? "Draft invoice",
        subtitle: `${invoice.clientName}, ${amount}${invoice.overdue ? ", overdue" : ""}`,
        to: `/invoices/${invoice.id}`,
      };
    },
  },
  {
    key: "files",
    label: "Files",
    describe: (file) => {
      return {
        title: file.name,
        subtitle: file.clientName,
        to: `/clients/${file.clientId}?tab=${CLIENT_TABS.files}`,
      };
    },
  },
  {
    key: "messages",
    label: "Messages",
    describe: (message) => {
      return {
        title: message.snippet,
        subtitle: `${message.clientName}${message.internal ? ", internal note" : ""}`,
        to: `/clients/${message.clientId}?tab=${CLIENT_TABS.messages}`,
      };
    },
  },
];

const buildItems = (results) => {
  return GROUPS.flatMap((group) => {
    return results[group.key].map((entry) => {
      return { group: group.key, ...group.describe(entry), id: `${group.key}-${entry.id}` };
    });
  }).map((item, index) => {
    return { ...item, index };
  });
};

const SearchDialog = ({ onClose }) => {
  const navigate = useNavigate();
  const { activeWorkspace } = useAuth();
  const [typed, setTyped] = useState("");
  const [active, setActive] = useState(0);
  const text = useDebouncedValue(typed.trim());
  const ready = text.length >= MIN_QUERY_LENGTH;
  const search = useSearch(activeWorkspace?.id, text);

  const items = ready && search.data ? buildItems(search.data.results) : [];
  const current = items.length === 0 ? 0 : Math.min(active, items.length - 1);

  useEffect(() => {
    document.getElementById(`search-option-${current}`)?.scrollIntoView({ block: "nearest" });
  }, [current]);

  const choose = (item) => {
    onClose();
    navigate(item.to);
  };

  const handleKeyDown = (event) => {
    if (items.length === 0) {
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((current + 1) % items.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((current - 1 + items.length) % items.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      choose(items[current]);
    }
  };

  let message = null;

  if (typed.trim().length < MIN_QUERY_LENGTH) {
    message = "Type at least 2 characters.";
  } else if (search.isError) {
    message = search.error.message;
  } else if (ready && search.isSuccess && items.length === 0 && !search.isFetching) {
    message = `Nothing found for "${text}".`;
  }

  return (
    <Modal open onClose={onClose} title="Search">
      <div className="space-y-4">
        <div className="relative">
          <input
            type="text"
            role="combobox"
            aria-label="Search"
            aria-expanded={items.length > 0}
            aria-controls="search-results"
            aria-activedescendant={items.length > 0 ? `search-option-${current}` : undefined}
            autoComplete="off"
            autoFocus
            value={typed}
            onChange={(event) => {
              setTyped(event.target.value);
              setActive(0);
            }}
            onKeyDown={handleKeyDown}
            placeholder="Clients, projects, tasks, invoices, files, messages"
            className="h-11 w-full rounded-control border border-line bg-surface px-4 text-sm text-ink outline-none placeholder:text-ink-muted focus-visible:outline-2 focus-visible:outline-brand-600"
          />
          {search.isFetching && ready && (
            <span className="absolute top-1/2 right-3 -translate-y-1/2 text-ink-muted">
              <Spinner />
            </span>
          )}
        </div>

        {message && <p className="text-sm text-ink-soft">{message}</p>}

        {items.length > 0 && (
          <div id="search-results" role="listbox" className="max-h-96 space-y-4 overflow-y-auto">
            {GROUPS.map((group) => {
              const rows = items.filter((item) => {
                return item.group === group.key;
              });

              if (rows.length === 0) {
                return null;
              }

              return (
                <div key={group.key}>
                  <p className="mb-1 text-xs font-medium tracking-wider text-ink-muted uppercase">
                    {group.label}
                  </p>
                  <ul>
                    {rows.map((item) => {
                      const isActive = item.index === current;

                      return (
                        <li
                          key={item.id}
                          id={`search-option-${item.index}`}
                          role="option"
                          aria-selected={isActive}
                          onMouseMove={() => {
                            setActive(item.index);
                          }}
                          onClick={() => {
                            choose(item);
                          }}
                          className={`cursor-pointer rounded-control px-3 py-2 ${
                            isActive ? "bg-brand-50" : ""
                          }`}
                        >
                          <p className="truncate text-sm font-medium text-ink">{item.title}</p>
                          <p className="truncate text-xs text-ink-soft">{item.subtitle}</p>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
};

export default SearchDialog;
