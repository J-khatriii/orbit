import * as searchService from "../services/search.service.js";

export const search = async (req, res) => {
  const result = await searchService.search({
    workspaceId: req.workspace.id,
    role: req.membership.role,
    query: req.validated.query.q,
  });

  res.json(result);
};
