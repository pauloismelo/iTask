export type AuthFailure = { status: number; code?: string };

function commonFailure({ status }: AuthFailure) {
  if (status === 429) return "tooManyAttempts" as const;
  if (status === 0 || status >= 500) return "unavailable" as const;
}

/** Every refused sign-in reads the same, so it never says whether an account exists. */
export function signInFailure(failure: AuthFailure) {
  return commonFailure(failure) ?? ("invalidCredentials" as const);
}

export function passwordFailure(failure: AuthFailure) {
  const common = commonFailure(failure);
  if (common) return common;
  if (failure.code === "INVALID_PASSWORD") return "wrongCurrentPassword" as const;
  if (failure.code === "PASSWORD_TOO_SHORT" || failure.code === "PASSWORD_TOO_LONG") return "passwordLength" as const;
  if (failure.code === "INVALID_TOKEN") return "invalidLink" as const;
  if (failure.status === 401) return "signedOut" as const;
  return "unavailable" as const;
}
