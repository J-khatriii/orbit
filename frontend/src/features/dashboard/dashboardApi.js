import { api } from "../../lib/api.js";

export const dashboardApi = {
  money: (workspaceId) => {
    return api.get(`/workspaces/${workspaceId}/dashboard/money`);
  },
};
