import { api } from "../../lib/api.js";

export const searchApi = {
  search: (workspaceId, text) => {
    return api.get(`/workspaces/${workspaceId}/search?q=${encodeURIComponent(text)}`);
  },
};
