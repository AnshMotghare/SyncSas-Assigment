import { createHmac, timingSafeEqual } from 'node:crypto';
import { parseCookie } from 'cookie';
import jwt from 'jsonwebtoken';
import { User } from '../models/User.js';
import { sendError } from './errors.js';

export const unauthorized = res => sendError(res, 401, 'UNAUTHORIZED', 'Authentication required.');

export function security({ clientOrigin, jwtSecret, production }) {
  const options = { httpOnly: true, secure: production, sameSite: production ? 'none' : 'lax', path: '/' };
  const prefix = production ? '__Host-' : '';
  const session = `${prefix}sprout_session`;
  const csrf = `${prefix}sprout_csrf`;
  const csrfToken = nonce => createHmac('sha256', jwtSecret).update(`csrf:${nonce}`).digest('hex');

  function protect(req, res, next) {
    res.set('Cache-Control', 'no-store');
    const origin = req.get('origin');
    const denied = () => sendError(res, 403, 'FORBIDDEN', 'Request forbidden.');
    if (origin !== undefined && origin !== clientOrigin) return denied();
    req.cookies = parseCookie(req.headers.cookie ?? '');
    // Login and registration have no authenticated session yet; origin checks
    // still apply, while authenticated mutations remain CSRF-protected.
    const csrfRequired = ['POST', 'PATCH', 'DELETE'].includes(req.method) &&
      !((req.path === '/login' || req.path === '/register') && req.method === 'POST');
    if (csrfRequired) {
      const nonce = req.cookies[csrf];
      const header = req.get('x-csrf-token');
      if (!origin || !nonce || !header || !/^[a-f0-9]{64}$/.test(header) ||
          !timingSafeEqual(Buffer.from(header), Buffer.from(csrfToken(nonce)))) return denied();
    }
    next();
  }

  function verifyToken(req, res, next) {
    let claims;
    try {
      claims = jwt.verify(req.cookies[session], jwtSecret, { algorithms: ['HS256'] });
    } catch {
      return unauthorized(res);
    }
    if (!Number.isInteger(claims.exp) || !Number.isSafeInteger(claims.version) ||
        typeof claims.sub !== 'string' || !/^[a-f0-9]{24}$/.test(claims.sub)) return unauthorized(res);
    req.sessionFilter = { _id: claims.sub, sessionVersion: claims.version };
    next();
  }

  async function loadUser(req, res, next) {
    req.user = await User.findOne(req.sessionFilter);
    if (!req.user) return unauthorized(res);
    next();
  }

  return { protect, verifyToken, authenticate: [verifyToken, loadUser], options, session, csrf, csrfToken, jwtSecret };
}
