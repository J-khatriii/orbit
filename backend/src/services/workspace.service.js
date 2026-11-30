import { randomBytes, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { rm } from "node:fs/promises";
import { fileTypeFromFile } from "file-type";
import { db } from "../db/knex.js";
import { AppError } from "../utils/AppError.js";
import { slugify } from "../utils/slugify.js";
import * as membershipsRepository from "../repositories/memberships.repository.js";
import * as workspacesRepository from "../repositories/workspaces.repository.js";
import { toMember, toWorkspace } from "./serializers.js";
import { storage } from "../lib/storage.js";

const randomSuffix = () => {
  return randomBytes(3).toString("hex");
};

export const generateUniqueSlug = async (executor, name) => {
  const base = slugify(name);
  let candidate = base;

  for (let attempt = 0; attempt < 5; attempt += 1) {
    if (!(await workspacesRepository.slugExists(executor, candidate))) {
      return candidate;
    }
    candidate = `${base}-${randomSuffix()}`;
  }

  throw new AppError(500, "SLUG_GENERATION_FAILED", "Could not create a workspace address");
};

const COLUMN_NAMES = {
  name: "name",
  brandColor: "brand_color",
  defaultCurrency: "default_currency",
  timezone: "timezone",
};

const ensureKnownTimezone = async (timezone) => {
  const known = await db("pg_timezone_names")
    .whereRaw("lower(name) = lower(?)", [timezone])
    .first("name");

  if (!known) {
    throw new AppError(400, "VALIDATION_ERROR", "Check the highlighted fields", {
      fields: { timezone: "Unknown timezone" },
    });
  }
};

export const updateWorkspace = async (workspaceId, changes, role) => {
  if (changes.timezone !== undefined) {
    await ensureKnownTimezone(changes.timezone);
  }

  const columns = {};

  for (const [key, value] of Object.entries(changes)) {
    if (key === "onboarded") {
      // Keep the original time if it was already marked done.
      columns.onboarded_at = db.raw("COALESCE(onboarded_at, now())");
    } else {
      columns[COLUMN_NAMES[key]] = value;
    }
  }

  const row = await workspacesRepository.update(db, workspaceId, columns);

  return toWorkspace(row, role);
};

export const listMembers = async (workspaceId) => {
  const rows = await membershipsRepository.listForWorkspace(db, workspaceId);

  return rows.map((row) => {
    return toMember(row);
  });
};

const MAX_LOGO_BYTES = 1024 * 1024;

// Read from the file's bytes, never its name. SVG is left out on purpose: it can carry scripts.
const LOGO_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

// `upload` is what the upload middleware left on the request. The temporary copy is always
// removed at the end. A replaced logo's old file is deleted once the new one is saved.
export const setLogo = async (workspaceId, upload, role) => {
  if (!upload) {
    throw new AppError(400, "FILE_REQUIRED", "Choose an image to upload");
  }

  try {
    if (upload.size > MAX_LOGO_BYTES) {
      throw new AppError(413, "FILE_TOO_LARGE", "A logo can be at most 1 MB");
    }

    const found = await fileTypeFromFile(upload.path);

    if (!found || !LOGO_TYPES.has(found.mime)) {
      throw new AppError(415, "UNSUPPORTED_FILE_TYPE", "Use a PNG, JPEG or WebP image");
    }

    const key = `${workspaceId}/${randomUUID()}`;
    const previous = await workspacesRepository.findLogo(db, workspaceId);

    await storage.put(key, createReadStream(upload.path));

    let row;

    try {
      row = await workspacesRepository.update(db, workspaceId, {
        logo_key: key,
        logo_type: found.mime,
      });
    } catch (error) {
      // No row points at the new file, so it would be orphaned.
      await storage.remove(key);
      throw error;
    }

    if (previous?.logo_key) {
      await storage.remove(previous.logo_key);
    }

    return toWorkspace(row, role);
  } finally {
    await rm(upload.path, { force: true });
  }
};

export const removeLogo = async (workspaceId, role) => {
  const previous = await workspacesRepository.findLogo(db, workspaceId);
  const row = await workspacesRepository.update(db, workspaceId, {
    logo_key: null,
    logo_type: null,
  });

  if (previous?.logo_key) {
    await storage.remove(previous.logo_key);
  }

  return toWorkspace(row, role);
};
