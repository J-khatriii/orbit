import * as dashboardService from "../services/dashboard.service.js";

export const getMoney = async (req, res) => {
  const result = await dashboardService.getMoney({ workspaceId: req.workspace.id });

  res.json(result);
};
