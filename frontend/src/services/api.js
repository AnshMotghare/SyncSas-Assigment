const base = (import.meta.env?.VITE_API_URL || '/api').replace(/\/+$/, '');
let expireSession;

export function onSessionExpired(handler) {
  expireSession = handler;
  return () => { if (expireSession === handler) expireSession = undefined; };
}

export async function request(path, options) {
  // A late 401 from a previous session must not sign out a new user.
  const session = expireSession;
  let response;
  try {
    response = await fetch(`${base}/${path}`, { credentials: 'include', ...options });
  } catch {
    throw new Error('Cannot reach Sprout. Check your connection and try again.');
  }
  if (response.status === 401) {
    if (path === 'auth/me' || path === 'auth/logout') return null;
    if (path !== 'auth/login' && path !== 'auth/register' && session === expireSession) session?.();
  }
  const result = await response.json().catch(() => null);
  if (!response.ok || result?.success !== true) {
    const error = new Error(result?.error?.message || 'Request failed. Please try again.');
    error.status = response.status;
    throw error;
  }
  return result.data;
}

export async function write(path, body, method = 'POST') {
  const session = expireSession;
  const token = await request('auth/csrf-token');
  if (session !== expireSession) throw new Error('Session changed. Please retry.');
  if (!token?.csrfToken) throw new Error('Missing security token. Please retry.');
  const result = await request(path, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token.csrfToken },
    body: JSON.stringify(body),
  });
  if (typeof window !== 'undefined' && /^(tasks|projects|invitations)(\/|$)/.test(path))
    window.dispatchEvent(new Event('sprout:tasks-changed'));
  return result;
}
