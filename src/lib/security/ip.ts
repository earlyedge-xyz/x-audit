import "server-only";
import { createHash } from "node:crypto";

export function getClientIp(headers: Headers): string {
  const fwd = headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0]!.trim();
  return headers.get("x-real-ip")?.trim() || "unknown";
}

/** IPs are stored only as salted hashes. */
export function hashIp(ip: string): string {
  const salt = process.env.IP_HASH_SALT || "earlyedge-dev-salt";
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 32);
}
