import type { AuthFailure } from "./auth-failure";

export type AuthResult = { ok: true } | ({ ok: false } & AuthFailure);

// Sign-in actions go over HTTP on purpose: Better Auth limits repeated attempts only there.
export async function authRequest(path: string, body: object = {}): Promise<AuthResult> {
  try {
    const response = await fetch(`/api/auth${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (response.ok) return { ok: true };

    const data = (await response.json().catch(() => null)) as { code?: string } | null;
    return { ok: false, status: response.status, code: data?.code };
  } catch {
    return { ok: false, status: 0 };
  }
}
