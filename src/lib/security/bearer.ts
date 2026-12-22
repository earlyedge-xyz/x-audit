import { timingSafeEqual } from "node:crypto";

/** Whether an Authorization header is exactly `Bearer <secret>`. False when the secret is unset. */
export function bearerMatches(header: string | null, secret: string | undefined): boolean {
  if (!secret) return false;
  const given = Buffer.from(header ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
