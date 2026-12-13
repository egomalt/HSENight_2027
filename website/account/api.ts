export type ApplicationDecision = 'pending' | 'approved' | 'rejected';

export type TicketSong = { quote: string; track: string; artist: string };
export type TicketState = { id: string; started: boolean; song: TicketSong | null; consent: string | null };

export type AccountState = {
  ticket: TicketState | null;
  role: 'admin' | 'lead' | 'participant';
  user: { name: string; email: string | null; username: string | null; email_verified: boolean };
  can_apply: boolean;
  registration: { status: 'pending_email' | 'confirmed' | 'cancelled'; created_at: string; confirmed_at: string | null } | null;
  application_decision: ApplicationDecision | null;
  application_details_required: boolean;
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

export type SavedPersonalDetails = {
  given_name: string;
  family_name: string;
  patronymic: string;
  telegram: string;
};

export type Application = SavedPersonalDetails & {
  essay_name: string;
  decision: ApplicationDecision;
  participation: 'confirmed' | 'cancelled' | null;
  details_required: boolean;
};

export type ApplicationState = { application: Application | null; details: SavedPersonalDetails | null };

export function uploadApplication(file: File, csrfToken: string) {
  return request<{ application: Application }>('/application', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/octet-stream',
      'X-CSRF-Token': csrfToken,
      'X-Application-Details': encodeURIComponent(JSON.stringify({ filename: file.name })),
    },
    body: file,
  });
}

export function saveConsent(ticketId: string, file: File | null, csrf: string) {
  return request<{ consent: string | null }>(`/ticket/${ticketId}/consent`, {
    method: file ? 'PUT' : 'DELETE',
    headers: { 'X-CSRF-Token': csrf, ...(file && { 'X-File-Name': encodeURIComponent(file.name) }) },
    body: file,
  });
}
