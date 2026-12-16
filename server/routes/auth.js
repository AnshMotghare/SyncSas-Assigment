import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { unauthorized } from '../middleware/security.js';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt';
import { User, emailPattern, signupEmail } from '../models/User.js';
import { sendError } from '../middleware/errors.js';

const lifetime = 3600;
const rounds = 12;
const publicUser = ({ id, email, name }) => ({ id, email, name });

function validateCredentials(req, res, next) {
  const { email, password } = req.body ?? {};
  const normalized = typeof email === 'string' && email.trim().toLowerCase();
  if (!normalized || normalized.length > 254 || !emailPattern.test(normalized) ||
      typeof password !== 'string' || !password.isWellFormed() || Buffer.byteLength(password) > 72 ||
      [...password].length < 8 || !password.trim()) {
    return sendError(res, 400, 'BAD_REQUEST', 'Invalid email or password format.');
  }
  req.body.email = normalized;
  next();
}

export function authRouter({ jwtSecret, options, session, csrf, csrfToken, authenticate, verifyToken, welcome }) {
  const router = Router();

  router.get('/csrf-token', (req, res) => {
    const nonce = randomBytes(32).toString('hex');
    res.cookie(csrf, nonce, options);
    res.json({ success: true, data: { csrfToken: csrfToken(nonce) } });
  });

  // shortcut: per-process IP counters; use a shared store before scaling out.
  const throttle = rateLimit({
    windowMs: 15 * 60 * 1000, limit: 10, legacyHeaders: false,
    handler: (req, res) => sendError(res, 429, 'RATE_LIMITED', 'Try again later.'),
  });

  function signIn(res, user, status) {
    const token = jwt.sign({ sub: user.id, version: user.sessionVersion }, jwtSecret,
      { algorithm: 'HS256', expiresIn: lifetime });
    res.cookie(session, token, { ...options, maxAge: lifetime * 1000 });
    res.status(status).json({ success: true, data: { user: publicUser(user) } });
  }

  router.post('/register', throttle, validateCredentials, async (req, res) => {
    const { name, email, password } = req.body;
    if (!signupEmail.test(email)) return sendError(res, 400, 'BAD_REQUEST', 'Invalid email address.');
    if (typeof name !== 'string' || !name.trim() || name.trim().length > 80) {
      return sendError(res, 400, 'BAD_REQUEST', 'Invalid name.');
    }
    const passwordHash = await bcrypt.hash(password, rounds);
    try {
      const user = await User.create({ name: name.trim(), email, passwordHash });
      await welcome?.({ name: user.name, email: user.email });
      signIn(res, user, 201);
    } catch (err) {
      if (err.code !== 11000) throw err;
      sendError(res, 409, 'CONFLICT', 'An account with this email already exists. Please log in instead.');
    }
  });

  router.post('/login', throttle, validateCredentials, async (req, res) => {
    const { email, password } = req.body;
    const user = await User.findOne({ email }).select('+passwordHash');
    // Spend the same bcrypt work even when there is no matching account.
    const valid = user ? await bcrypt.compare(password, user.passwordHash) : await bcrypt.hash(password, rounds);
    if (!user || !valid) return sendError(res, 401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
    signIn(res, user, 200);
  });

  router.get('/me', authenticate, (req, res) => {
    res.json({ success: true, data: { user: publicUser(req.user) } });
  });

  router.post('/logout', verifyToken, async (req, res) => {
    const result = await User.updateOne(req.sessionFilter, { $inc: { sessionVersion: 1 } });
    res.clearCookie(session, options);
    if (!result.matchedCount) return unauthorized(res);
    res.json({ success: true, data: null });
  });
  return router;
}
