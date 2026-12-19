export type AuditErrorCode =
  | "INVALID_INPUT"
  | "SAME_HANDLE"
  | "TURNSTILE_FAILED"
  | "RATE_LIMITED"
  | "ACCOUNT_UNAVAILABLE"
  | "PROVIDER_ERROR"
  | "CONFIG_ERROR";

const STATUS: Record<AuditErrorCode, number> = {
  INVALID_INPUT: 400,
  SAME_HANDLE: 400,
  TURNSTILE_FAILED: 403,
  RATE_LIMITED: 429,
  ACCOUNT_UNAVAILABLE: 422,
  PROVIDER_ERROR: 502,
  CONFIG_ERROR: 500,
};

/** An error whose message is safe to show to end users. */
export class AuditError extends Error {
  readonly code: AuditErrorCode;
  readonly status: number;
  readonly field?: "targetHandle" | "competitorHandle";

  constructor(code: AuditErrorCode, message: string, opts?: { field?: "targetHandle" | "competitorHandle"; cause?: unknown }) {
    super(message, { cause: opts?.cause });
    this.name = "AuditError";
    this.code = code;
    this.status = STATUS[code];
    this.field = opts?.field;
  }
}

export function accountUnavailableError(
  handle: string,
  status: "private" | "suspended" | "not_found",
  field: "targetHandle" | "competitorHandle",
): AuditError {
  const reason =
    status === "private"
      ? "is private, so its posts can't be reviewed"
      : status === "suspended"
        ? "appears to be suspended"
        : "couldn't be found on X";
  return new AuditError("ACCOUNT_UNAVAILABLE", `@${handle} ${reason}. Check the handle and try again.`, { field });
}
