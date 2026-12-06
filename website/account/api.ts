export type AccountState = {
  user: { name: string; email: string; email_verified: boolean };
  registration: { status: 'pending_email' | 'confirmed' | 'cancelled'; created_at: string; confirmed_at: string | null } | null;
  csrf_token: string;
};

export type ActionResult = { message: string; debug_link?: string | null };

export async function api<T>(path: string, method = 'GET', body?: unknown, csrfToken?: string): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method,
    credentials: 'same-origin',
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = result.detail;
    throw new Error(typeof detail === 'string' ? detail : 'Не удалось выполнить действие. Попробуйте ещё раз.');
  }
  return result as T;
}
