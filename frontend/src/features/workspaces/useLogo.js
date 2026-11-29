import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ME_QUERY_KEY } from "../auth/queryKeys.js";
import { workspacesApi } from "./workspacesApi.js";

// Swaps the updated workspace into the cached "who am I", exactly like useUpdateWorkspace, so
// the sidebar and the portal show the new logo straight away.
const useSwapWorkspace = () => {
  const queryClient = useQueryClient();

  return ({ workspace }) => {
    queryClient.setQueryData(ME_QUERY_KEY, (current) => {
      if (!current) {
        return current;
      }

      return {
        ...current,
        workspaces: current.workspaces.map((item) => {
          return item.id === workspace.id ? workspace : item;
        }),
      };
    });
  };
};

export const useUploadLogo = () => {
  const swap = useSwapWorkspace();

  return useMutation({
    mutationFn: ({ workspaceId, file }) => {
      return workspacesApi.uploadLogo(workspaceId, file);
    },
    onSuccess: swap,
  });
};

export const useRemoveLogo = () => {
  const swap = useSwapWorkspace();

  return useMutation({
    mutationFn: ({ workspaceId }) => {
      return workspacesApi.removeLogo(workspaceId);
    },
    onSuccess: swap,
  });
};
