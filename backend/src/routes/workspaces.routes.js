import { Router } from "express";
import { requireAuth } from "../middleware/requireAuth.js";
import { requireRole } from "../middleware/requireRole.js";
import { validate } from "../middleware/validate.js";
import { workspaceContext } from "../middleware/workspaceContext.js";
import { createInvitationSchema } from "../schemas/invitations.schemas.js";
import { updateWorkspaceSchema } from "../schemas/workspaces.schemas.js";
import * as invitationsController from "../controllers/invitations.controller.js";
import * as workspacesController from "../controllers/workspaces.controller.js";
import { changeMemberRoleSchema } from "../schemas/members.schemas.js";
import * as membersController from "../controllers/members.controller.js";
import clientsRoutes from "./clients.routes.js";
import { listActivitySchema } from "../schemas/activity.schemas.js";
import * as activityController from "../controllers/activity.controller.js";
import projectsRoutes from "./projects.routes.js";
import { listMyTasksSchema } from "../schemas/tasks.schemas.js";
import * as tasksController from "../controllers/tasks.controller.js";
import templatesRoutes from "./templates.routes.js";
import clientAccessRoutes from "./clientAccess.routes.js";
import messagesRoutes from "./messages.routes.js";
import portalRoutes from "./portal.routes.js";
import notificationsRoutes from "./notifications.routes.js";
import filesRoutes from "./files.routes.js";
import invoicesRoutes from "./invoices.routes.js";
import paymentsRoutes from "./payments.routes.js";
import dashboardRoutes from "./dashboard.routes.js";
import { searchSchema } from "../schemas/search.schemas.js";
import * as searchController from "../controllers/search.controller.js";
import { uploadFile } from "../middleware/upload.js";

const router = Router();

router.use(requireAuth);

// Any member, including clients, can see the workspace they belong to.
router.get("/:workspaceId", workspaceContext, workspacesController.getWorkspace);

// Only owners and admins can change settings.
router.patch(
  "/:workspaceId",
  workspaceContext,
  requireRole("owner", "admin"),
  validate(updateWorkspaceSchema),
  workspacesController.updateWorkspace,
);

// The workspace logo. Every member can see it (the client portal shows it); only owners and
// admins can change it. The role is checked before the upload is read.
router.get("/:workspaceId/logo", workspaceContext, workspacesController.getLogo);

router.put(
  "/:workspaceId/logo",
  workspaceContext,
  requireRole("owner", "admin"),
  uploadFile,
  workspacesController.setLogo,
);

router.delete(
  "/:workspaceId/logo",
  workspaceContext,
  requireRole("owner", "admin"),
  workspacesController.removeLogo,
);

// The team list is internal: clients can't see it.
router.get(
  "/:workspaceId/members",
  workspaceContext,
  requireRole("owner", "admin", "member"),
  workspacesController.listMembers,
);

// Invitations: owners and admins only. The service adds one more rule:
// admins can't invite other admins.
router.post(
  "/:workspaceId/invitations",
  workspaceContext,
  requireRole("owner", "admin"),
  validate(createInvitationSchema),
  invitationsController.createInvitation,
);

router.get(
  "/:workspaceId/invitations",
  workspaceContext,
  requireRole("owner", "admin"),
  invitationsController.listInvitations,
);

router.delete(
  "/:workspaceId/invitations/:invitationId",
  workspaceContext,
  requireRole("owner", "admin"),
  invitationsController.revokeInvitation,
);

// Changing or removing people: owners and admins only. The service adds the finer rules
// (admins can only manage team members and clients, the owner is untouchable).
router.patch(
  "/:workspaceId/members/:userId",
  workspaceContext,
  requireRole("owner", "admin"),
  validate(changeMemberRoleSchema),
  membersController.changeMemberRole,
);

router.delete(
  "/:workspaceId/members/:userId",
  workspaceContext,
  requireRole("owner", "admin"),
  membersController.removeMember,
);

// Who can open a client's portal: owners and admins only. Mounted before the clients
// router so this stricter rule applies to these paths.
router.use(
  "/:workspaceId/clients/:clientId/access",
  workspaceContext,
  requireRole("owner", "admin"),
  clientAccessRoutes,
);

// A client's conversation. Team only: clients (the role) use the portal instead.
router.use(
  "/:workspaceId/clients/:clientId/messages",
  workspaceContext,
  requireRole("owner", "admin", "member"),
  messagesRoutes,
);

// A client's files. Team only: clients (the role) get theirs through the portal.
router.use(
  "/:workspaceId/clients/:clientId/files",
  workspaceContext,
  requireRole("owner", "admin", "member"),
  filesRoutes,
);

// Invoices. Owners and admins only.
router.use(
  "/:workspaceId/invoices",
  workspaceContext,
  requireRole("owner", "admin"),
  invoicesRoutes,
);

// Where online payments go. Owners only.
router.use("/:workspaceId/payments", workspaceContext, requireRole("owner"), paymentsRoutes);

// The money figures on the Overview page. Owners and admins only, like invoices.
router.use(
  "/:workspaceId/dashboard",
  workspaceContext,
  requireRole("owner", "admin"),
  dashboardRoutes,
);

// Search across clients, projects, tasks, files, messages and (for owners and admins)
// invoices. Internal, like the lists it searches.
router.get(
  "/:workspaceId/search",
  workspaceContext,
  requireRole("owner", "admin", "member"),
  validate(searchSchema, "query"),
  searchController.search,
);

// The client list is internal: clients (the role) never see it.
router.use(
  "/:workspaceId/clients",
  workspaceContext,
  requireRole("owner", "admin", "member"),
  clientsRoutes,
);

// The workspace-wide history. Internal, like the client list.
router.get(
  "/:workspaceId/activity",
  workspaceContext,
  requireRole("owner", "admin", "member"),
  validate(listActivitySchema, "query"),
  activityController.listWorkspaceActivity,
);

// Everything assigned to me, across projects. Internal, like the other lists.
router.get(
  "/:workspaceId/my-tasks",
  workspaceContext,
  requireRole("owner", "admin", "member"),
  validate(listMyTasksSchema, "query"),
  tasksController.listMyTasks,
);

// Projects are internal, like clients.
router.use(
  "/:workspaceId/projects",
  workspaceContext,
  requireRole("owner", "admin", "member"),
  projectsRoutes,
);

// Starter task lists. Internal, like projects.
router.use(
  "/:workspaceId/templates",
  workspaceContext,
  requireRole("owner", "admin", "member"),
  templatesRoutes,
);

// The client portal. Clients only: the team uses the routes above.
router.use("/:workspaceId/portal", workspaceContext, requireRole("client"), portalRoutes);

// A person's own notifications. Every role, clients included.
router.use("/:workspaceId/notifications", workspaceContext, notificationsRoutes);

export default router;
