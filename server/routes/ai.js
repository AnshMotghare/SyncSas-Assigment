import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { sendError } from '../middleware/errors.js';
import { suggest, validText } from '../services/ai.js';

export function aiRouter(options) {
  const router = Router();
  // ponytail: per-process counters; share the store before scaling out.
  const throttle = rateLimit({
    windowMs: 60_000, limit: 10, legacyHeaders: false,
    keyGenerator: req => req.user.id,
    handler: (req, res) => sendError(res, 429, 'RATE_LIMITED', 'Try again later.'),
  });

  for (const kind of ['description', 'breakdown']) {
    router.post(`/${kind}`, throttle, async (req, res) => {
      const { title, description = '' } = req.body ?? {};
      if (!validText(title, 200) || !title.trim() || !validText(description, 2000) ||
          Object.keys(req.body).some(key => key !== 'title' && key !== 'description')) {
        return sendError(res, 400, 'BAD_REQUEST', 'Invalid suggestion fields.');
      }
      try {
        const data = await suggest(kind, { title: title.trim(), description: description.trim() }, options);
        res.json({ success: true, data });
      } catch (error) {
        const status = error?.routerStatus;
        if (status) console.warn('OpenRouter request failed with HTTP', status);
        if (status === 429) return sendError(res, 429, 'AI_RATE_LIMIT', 'AI request limit reached. Please try again later.');
        if (status === 404) return sendError(res, 503, 'AI_MODEL_UNAVAILABLE', 'The configured AI model is unavailable. Check the server model settings.');
        if (status === 401 || status === 403) return sendError(res, 503, 'AI_ACCESS', 'AI access was denied. Check the server API key and model access.');
        sendError(res, 502, 'AI_UNAVAILABLE', 'Try again.');
      }
    });
  }
  return router;
}
