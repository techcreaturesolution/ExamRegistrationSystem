import 'dotenv/config';

const list = (v) =>
  (v || '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);

const bool = (v, def = false) => (v === undefined || v === '' ? def : ['1', 'true', 'yes'].includes(String(v).toLowerCase()));
const num = (v, def) => (v === undefined || v === '' || Number.isNaN(Number(v)) ? def : Number(v));

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: num(process.env.PORT, 5000),
  trustProxy: /^\d+$/.test(process.env.TRUST_PROXY || '') ? Number(process.env.TRUST_PROXY) : bool(process.env.TRUST_PROXY, false),
  mongoUri: process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/exam_registration',
  jwtSecret: process.env.JWT_SECRET || 'change-me-in-production',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '1d',
  clientOrigins: list(process.env.CLIENT_ORIGIN || 'http://localhost:5173'),
  publicUrl: (process.env.PUBLIC_URL || 'http://localhost:5173').replace(/\/+$/, ''),
  orgName: process.env.ORG_NAME || 'Examination Board',
  // Upload limits in KB, OJAS-style small JPEGs for photo/signature/thumb.
  limits: {
    photoKb: num(process.env.PHOTO_MAX_KB, 50),
    signatureKb: num(process.env.SIGNATURE_MAX_KB, 30),
    thumbKb: num(process.env.THUMB_MAX_KB, 50),
    marksheetKb: num(process.env.MARKSHEET_MAX_KB, 500),
  },
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: num(process.env.SMTP_PORT, 587),
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.SMTP_FROM || 'Exam Registration <no-reply@example.com>',
  },
};

export function assertSecureConfig() {
  const devLike = ['development', 'test'].includes(process.env.NODE_ENV);
  if (!devLike && env.jwtSecret === 'change-me-in-production') {
    throw new Error('Set JWT_SECRET to a long random value (or NODE_ENV=development for local use)');
  }
}
