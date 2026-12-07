export type AccountState = {
  user: { name: string; email: string; email_verified: boolean };
  registration: { status: 'pending_email' | 'confirmed' | 'cancelled'; created_at: string; confirmed_at: string | null } | null;
  csrf_token: string;
};

export type ActionResult = { message: string; debug_link?: string | null };

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

async function request<T>(path: string, options: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...options,
    credentials: 'same-origin',
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = result.detail;
    throw new ApiError(response.status, typeof detail === 'string' ? detail : 'Не удалось выполнить действие. Попробуйте ещё раз.');
  }
  return result as T;
}

export function api<T>(path: string, method = 'GET', body?: unknown, csrfToken?: string): Promise<T> {
  return request<T>(path, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export type Application = {
  given_name: string;
  family_name: string;
  patronymic: string;
  telegram: string;
  essay_name: string;
};

export function uploadApplication(file: File, details: { givenName: string; familyName: string; patronymic: string; telegram: string }, csrfToken: string) {
  return request<{ application: Application }>('/application', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/octet-stream',
      'X-CSRF-Token': csrfToken,
      'X-Application-Details': encodeURIComponent(JSON.stringify({ ...details, filename: file.name })),
    },
    body: file,
  });
}
