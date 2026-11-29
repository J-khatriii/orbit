import { db } from "../db/knex.js";
import { usableBrandColor } from "../lib/brand.js";
import { logger } from "../lib/logger.js";
import { storage } from "../lib/storage.js";
import * as workspacesRepository from "../repositories/workspaces.repository.js";

const readAll = async (stream) => {
  const chunks = [];

  for await (const chunk of stream) {
    chunks.push(chunk);
  }

  return Buffer.concat(chunks);
};

// How a workspace looks in things it sends out: its name, its colour (null if it isn't
// readable with white text) and its logo's bytes (null if it has none or can't be read). A
// missing logo file never stops an email or a PDF.
export const getBrand = async ({ workspaceId }) => {
  const row = await workspacesRepository.findBrand(db, workspaceId);
  let logo = null;

  if (row.logo_key) {
    try {
      logo = {
        content: await readAll(storage.get(row.logo_key)),
        contentType: row.logo_type,
      };
    } catch (error) {
      logger.warn({ err: error, workspaceId }, "workspace logo could not be read");
    }
  }

  return { name: row.name, color: usableBrandColor(row.brand_color), logo };
};
