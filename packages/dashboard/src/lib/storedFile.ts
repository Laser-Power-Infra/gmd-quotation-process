/**
 * The bucket can sit on a Docker-only host such as http://minio:9000, which the
 * app server reaches and a browser does not. Such a host has no dot in its name.
 */
export function isInternalStorageUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return /^https?:$/.test(u.protocol) && !/[.:]/.test(u.hostname);
  } catch {
    return false;
  }
}

/** The address a browser can open a stored file at: internal ones go through the app's /api/stored-files route. */
export function browserFileUrl(url: string): string {
  if (!isInternalStorageUrl(url)) return url;
  // Path-style URL: /<bucket>/<key>
  const key = new URL(url).pathname.split("/").slice(2).join("/");
  return key ? `/api/stored-files/${key}` : url;
}
