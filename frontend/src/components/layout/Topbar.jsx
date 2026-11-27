import { useEffect, useState } from "react";
import { useMatches } from "react-router";
import { Search } from "lucide-react";
import OrbitLogo from "./OrbitLogo.jsx";
import { useAuth } from "../../features/auth/authContext.js";
import MobileNav from "./MobileNav.jsx";
import NotificationBell from "./NotificationBell.jsx";
import SearchDialog from "../search/SearchDialog.jsx";

const SHORTCUT = /Mac/i.test(globalThis.navigator?.userAgent ?? "") ? "Cmd K" : "Ctrl K";

const Topbar = () => {
  const matches = useMatches();
  const { activeWorkspace } = useAuth();
  const [searchOpen, setSearchOpen] = useState(false);

  // Clients (the portal role) have no team search.
  const canSearch = Boolean(activeWorkspace) && activeWorkspace.role !== "client";

  const title = matches.findLast((match) => {
    return Boolean(match.handle?.title);
  })?.handle.title;

  useEffect(() => {
    if (!canSearch) {
      return undefined;
    }

    const handleKeyDown = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen((open) => {
          return !open;
        });
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [canSearch]);

  return (
    <header className="sticky top-0 z-10 flex h-16 shrink-0 items-center justify-between border-b border-line bg-canvas/80 px-6 backdrop-blur md:px-10">
      <div className="flex items-center gap-4">
        <MobileNav />

        <OrbitLogo className="md:hidden" />
        <nav aria-label="Breadcrumb" className="hidden items-center gap-2 text-sm md:flex">
          <span className="text-ink-muted">{activeWorkspace?.name ?? "Workspace"}</span>
          {title && (
            <>
              <span className="text-ink-muted/60">/</span>
              <span className="font-medium text-ink">{title}</span>
            </>
          )}
        </nav>
      </div>

      <div className="flex items-center gap-2">
        {canSearch && (
          <>
            <button
              type="button"
              onClick={() => {
                setSearchOpen(true);
              }}
              className="hidden h-9 items-center gap-2 rounded-control px-3 text-sm text-ink-muted transition-colors hover:bg-sunken sm:flex"
            >
              <Search className="size-4" aria-hidden="true" />
              Search anything
              <kbd className="rounded-md bg-sunken px-1.5 py-0.5 font-sans text-xs">{SHORTCUT}</kbd>
            </button>
            <button
              type="button"
              aria-label="Search"
              onClick={() => {
                setSearchOpen(true);
              }}
              className="flex size-9 items-center justify-center rounded-control text-ink-muted transition-colors hover:bg-sunken sm:hidden"
            >
              <Search className="size-5" aria-hidden="true" />
            </button>
          </>
        )}
        <NotificationBell />
      </div>

      {searchOpen && (
        <SearchDialog
          onClose={() => {
            setSearchOpen(false);
          }}
        />
      )}
    </header>
  );
};

export default Topbar;
