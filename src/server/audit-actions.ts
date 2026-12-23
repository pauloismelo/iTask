// The catalog in docs/05-audit-log.md. A test keeps the two equal: add to both in the same commit.
export const AUDIT_ACTIONS = [
  "auth.signed_in",
  "auth.signed_out",
  "auth.sign_in_failed",
  "auth.password_reset",
  "auth.password_changed",
  "invitation.created",
  "invitation.resent",
  "invitation.revoked",
  "invitation.accepted",
  "workspace.created",
  "workspace.updated",
  "workspace.archived",
  "workspace.restored",
  "member.added",
  "member.removed",
  "user.role_changed",
  "user.deactivated",
  "user.reactivated",
  "access.denied",
  "system.maintenance_ran",
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];
