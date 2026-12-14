export function sendError(res, status, code, message) {
  return res.status(status).json({ success: false, error: { code, message } });
}

export function handleError(err, req, res, next) {
  if (res.headersSent) return next(err);
  switch (err.status) {
    case 400: return sendError(res, 400, 'BAD_REQUEST', 'Invalid request body.');
    case 413: return sendError(res, 413, 'PAYLOAD_TOO_LARGE', 'Request body too large.');
    case 415: return sendError(res, 415, 'UNSUPPORTED_MEDIA_TYPE', 'Unsupported body encoding.');
    default: return sendError(res, 500, 'INTERNAL_ERROR', 'Internal server error.');
  }
}
