/** Handle parsing shared by client and server. */
export const HANDLE_RE = /^[A-Za-z0-9_]{1,15}$/;

/** Strip @, whitespace, and x.com / twitter.com URL prefixes. Returns the cleaned handle (case preserved). */
export function cleanHandle(raw: string): string {
  let h = (raw ?? "").trim();
  h = h.replace(/^https?:\/\/(www\.)?(x|twitter)\.com\//i, "");
  h = h.split(/[/?#]/)[0] ?? "";
  h = h.replace(/^@+/, "").trim();
  return h;
}

export function isValidHandle(handle: string): boolean {
  return HANDLE_RE.test(handle);
}

/** Cache / analytics key: cleaned + lowercase. */
export function normalizeHandle(raw: string): string {
  return cleanHandle(raw).toLowerCase();
}

export function validateHandle(raw: string): { ok: true; handle: string } | { ok: false; error: string } {
  const handle = cleanHandle(raw);
  if (!handle) return { ok: false, error: "Enter a handle." };
  if (!isValidHandle(handle)) {
    return { ok: false, error: "Handles are 1–15 characters: letters, numbers and underscores only." };
  }
  return { ok: true, handle };
}
