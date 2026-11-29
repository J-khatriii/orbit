import { api } from "../../lib/api.js";

export const workspacesApi = {
  update: (workspaceId, changes) => {
    return api.patch(`/workspaces/${workspaceId}`, changes);
  },
  uploadLogo: (workspaceId, file) => {
    const form = new FormData();

    form.append("file", file);

    return api.put(`/workspaces/${workspaceId}/logo`, form);
  },
  removeLogo: (workspaceId) => {
    return api.delete(`/workspaces/${workspaceId}/logo`);
  },
};
