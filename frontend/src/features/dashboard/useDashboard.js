import { useQuery } from "@tanstack/react-query";
import { dashboardApi } from "./dashboardApi.js";

export const dashboardMoneyKey = (workspaceId) => {
  return ["workspaces", workspaceId, "dashboard", "money"];
};

// Re-read every time the Overview opens, so the figures are never stale after paying or
// sending an invoice.
export const useDashboardMoney = (workspaceId, enabled = true) => {
  return useQuery({
    queryKey: dashboardMoneyKey(workspaceId),
    queryFn: () => {
      return dashboardApi.money(workspaceId);
    },
    enabled: Boolean(workspaceId) && enabled,
    refetchOnMount: "always",
  });
};
