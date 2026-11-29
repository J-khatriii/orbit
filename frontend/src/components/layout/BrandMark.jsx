import { cn } from "../../lib/cn.js";
import { useAuth } from "../../features/auth/authContext.js";
import OrbitLogo from "./OrbitLogo.jsx";

// The mark at the top of the app. The team sees Orbit's own. Clients see the agency's logo,
// or its name if it hasn't uploaded one.
const BrandMark = ({ className }) => {
  const { activeWorkspace } = useAuth();

  if (activeWorkspace?.role !== "client") {
    return <OrbitLogo className={className} />;
  }

  return (
    <span className={cn("inline-flex min-w-0 items-center", className)}>
      {activeWorkspace.logoUrl ? (
        <img
          src={activeWorkspace.logoUrl}
          alt={activeWorkspace.name}
          className="h-9 w-auto max-w-44 object-contain"
        />
      ) : (
        <span className="truncate font-display text-3xl leading-none text-ink">
          {activeWorkspace.name}
        </span>
      )}
    </span>
  );
};

export default BrandMark;
