export function readConfig({ PORT = '5000', MONGODB_URI, CLIENT_ORIGIN, JWT_SECRET, NODE_ENV }) {
  if (!/^\d+$/.test(PORT) || Number(PORT) < 1 || Number(PORT) > 65535) {
    throw new Error('PORT must be an integer from 1 to 65535');
  }
  if (!/^mongodb(?:\+srv)?:\/\/[^/?#\s]+(?:[/?][^\s#]*)?$/.test(MONGODB_URI)) {
    throw new Error('MONGODB_URI must be a MongoDB connection string');
  }
  const url = URL.parse(CLIENT_ORIGIN);
  if (!url || !['http:', 'https:'].includes(url.protocol) ||
      url.origin !== CLIENT_ORIGIN || /[*,]/.test(url.hostname)) {
    throw new Error('CLIENT_ORIGIN must be one HTTP(S) origin without a path');
  }
  const config = { port: Number(PORT), mongoUri: MONGODB_URI, clientOrigin: url.origin };
  if (JWT_SECRET !== undefined) {
    if (typeof JWT_SECRET !== 'string' || JWT_SECRET.trim().length < 32) {
      throw new Error('JWT_SECRET must contain at least 32 characters');
    }
    config.jwtSecret = JWT_SECRET;
    config.production = NODE_ENV === 'production';
  }
  return config;
}
