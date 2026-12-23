// No "server-only" here: tests import this module.
export type DeniedTarget = {
  /** FORBIDDEN: the role does not allow it. NOT_FOUND: missing, or in a company the person cannot access. */
  code: "FORBIDDEN" | "NOT_FOUND";
  entityType: string;
  /** The ID that was asked for. */
  entityId?: string;
  workspaceId?: string;
};

/** Throw inside withActor(): it records access.denied once the refused transaction has rolled back. */
export class AccessDeniedError extends Error {
  readonly code: DeniedTarget["code"];

  constructor(readonly target: DeniedTarget) {
    super(`Access denied: ${target.code} ${target.entityType}`);
    this.name = "AccessDeniedError";
    this.code = target.code;
  }
}
