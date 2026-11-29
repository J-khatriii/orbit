import { Router } from "express";
import * as dashboardController from "../controllers/dashboard.controller.js";

// Mounted under /workspaces/:workspaceId/dashboard. The mount has already checked the
// workspace and the role (owners and admins).
const router = Router({ mergeParams: true });

router.get("/money", dashboardController.getMoney);

export default router;
