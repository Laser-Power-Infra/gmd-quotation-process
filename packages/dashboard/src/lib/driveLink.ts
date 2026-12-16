/**
 * The file a pasted Google Drive link points at, or null when it is not a link
 * to one Drive file (a folder, another site, a look-alike host).
 */
export function parseDriveFile(url: string): { id: string; resourceKey: string | null } | null {
  let u: URL;
  try {
    u = new URL(url.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.hostname !== "drive.google.com") return null;
  const inPath = /^\/(?:a\/[^/]+\/)?file\/(?:u\/\d+\/)?d\/([^/]+)/.exec(u.pathname)?.[1];
  const inQuery = /^\/(?:u\/\d+\/)?(?:open|uc)$/.test(u.pathname) ? u.searchParams.get("id") : null;
  const id = inPath ?? inQuery ?? "";
  if (!/^[\w-]{10,}$/.test(id)) return null;
  const key = u.searchParams.get("resourcekey");
  return { id, resourceKey: key && /^[\w-]+$/.test(key) ? key : null };
}

function driveUrl(url: string, page: "view" | "preview"): string | null {
  const file = parseDriveFile(url);
  if (!file) return null;
  const key = file.resourceKey ? `?resourcekey=${file.resourceKey}` : "";
  return `https://drive.google.com/file/d/${file.id}/${page}${key}`;
}

/** The link in the one form the app stores. */
export const driveViewUrl = (url: string) => driveUrl(url, "view");

/** The page Drive allows inside an iframe. */
export const drivePreviewUrl = (url: string) => driveUrl(url, "preview");
