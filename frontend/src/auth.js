const base = 'http://localhost:5000/api';

export async function request(path, options) {
  let response;
  try {
    response = await fetch(`${base}/${path}`, { credentials: 'include', ...options });
  } catch {
    throw new Error('Cannot reach Sprout. Check your connection and try again.');
  }
  if (response.status === 401 && (path === 'auth/me' || path === 'auth/logout')) return null;
  const result = await response.json().catch(() => null);
  if (!response.ok || result?.success !== true) {
    const error = new Error(result?.error?.message || 'Request failed. Please try again.');
    error.status = response.status;
    throw error;
  }
  return result.data;
}

export async function write(path, body, method = 'POST') {
  const token = await request('auth/csrf-token');
  if (!token?.csrfToken) throw new Error('Missing security token. Please retry.');
  return request(path, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token.csrfToken },
    body: JSON.stringify(body),
  });
}

function readUser(data) {
  const user = data?.user;
  if (typeof user?.name !== 'string' || !user.name.trim() || typeof user.email !== 'string') {
    throw new Error('Unable to read your profile. Please try again.');
  }
  return user;
}

export async function restoreSession() {
  const data = await request('auth/me');
  return data === null ? null : readUser(data);
}

export async function signIn({ confirmPassword, ...credentials }) {
  return readUser(await write(credentials.name === undefined ? 'auth/login' : 'auth/register', credentials));
}

export const logout = () => write('auth/logout');

const loginEmail = /^[^\s@.]+(?:\.[^\s@.]+)*@[^\s@.]+(?:\.[^\s@.]+)+$/;
const signupEmail = /^(?=.{1,64}@)[a-z0-9_%+-]+(?:\.[a-z0-9_%+-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;

export function validateCredentials({ name, email, password, confirmPassword }) {
  const errors = {};
  const register = name !== undefined;
  if (register && (!name || name.length > 80)) errors.name = 'Enter a name of 1–80 characters.';
  if (email.length > 254 || !(register ? signupEmail : loginEmail).test(email)) {
    errors.email = 'Please enter a valid email address.';
  }
  if (!password.trim() || [...password].length < 8) {
    errors.password = 'Enter a password of at least 8 characters, not just spaces.';
  } else if (new TextEncoder().encode(password).length > 72) {
    errors.password = 'Password exceeds 72 bytes. Try a shorter password.';
  }
  if (register && !confirmPassword) errors.confirmPassword = 'Please confirm your password.';
  else if (register && confirmPassword !== password) errors.confirmPassword = 'Passwords do not match.';
  return errors;
}
