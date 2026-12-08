export async function api(path, options) {
  const headers = new Headers(options?.headers);
  if (options?.method && options.method !== 'GET') {
    const account = await api('/api/auth/me');
    headers.set('X-CSRF-Token', account.csrf_token);
  }
  const response = await fetch(path, { cache: 'no-store', ...options, headers });
  const result = await response.json().catch(() => null);
  if (response.status === 401) window.location.replace('/login?next=admin' + window.location.hash);
  if (!response.ok || !result) {
    throw new Error(typeof result?.detail === 'string' ? result.detail : 'Не удалось выполнить действие. Проверь заполненные поля.');
  }
  return result;
}
