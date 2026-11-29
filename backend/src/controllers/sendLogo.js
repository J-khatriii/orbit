import { pipeline } from "node:stream/promises";
import { storage } from "../lib/storage.js";
import { AppError } from "../utils/AppError.js";

const notFound = () => {
  return new AppError(404, "LOGO_NOT_FOUND", "This workspace has no logo");
};

// `workspace` is the row workspaceContext loaded, so only members of it ever get here.
export const sendLogo = async (res, workspace) => {
  if (!workspace.logo_key) {
    throw notFound();
  }

  const stream = storage.get(workspace.logo_key);

  try {
    await new Promise((resolve, reject) => {
      stream.once("open", resolve);
      stream.once("error", reject);
    });
  } catch {
    throw notFound();
  }

  res.set({
    "Content-Type": workspace.logo_type,
    "Content-Disposition": "inline",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
    "Cache-Control": "private, max-age=86400",
  });

  try {
    await pipeline(stream, res);
  } catch {
    // The person went away part-way through. There is nothing left to tell them.
    res.destroy();
  }
};
