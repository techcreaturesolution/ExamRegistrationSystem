import 'dotenv/config';

const list = (v: string | undefined): string[] =>
  (v || '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);

const bool = (v: string | undefined, def = false): boolean => (v === undefined || v === '' ? def : ['1', 'true', 'yes'].includes(String(v).toLowerCase()));
const num = (v: string | undefined, def: number): number => (v === undefined || v === '' || Number.isNaN(Number(v)) ? def : Number(v));

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: num(process.env.PORT, 5000),
  trustProxy: (/^\d+$/.test(process.env.TRUST_PROXY || '') ? Number(process.env.TRUST_PROXY) : bool(process.env.TRUST_PROXY, false)) as number | boolean,
  mongoUri: process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/exam_registration',
  jwtSecret: process.env.JWT_SECRET || 'change-me-in-production',
  jwtExpiresIn: (process.env.JWT_EXPIRES_IN || '1d') as `${number}${'s' | 'm' | 'h' | 'd'}` | number,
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
  // smtp (SMTP_HOST) | brevo | sendgrid; empty = auto (smtp when SMTP_HOST is set, else console log).
  mail: {
    provider: (process.env.MAIL_PROVIDER || '').toLowerCase(),
    from: process.env.MAIL_FROM || process.env.SMTP_FROM || 'Exam Registration <no-reply@example.com>',
    brevoApiKey: process.env.BREVO_API_KEY || '',
    sendgridApiKey: process.env.SENDGRID_API_KEY || '',
  },
  // msg91 | twilio; empty = console log.
  sms: {
    provider: (process.env.SMS_PROVIDER || '').toLowerCase(),
    msg91AuthKey: process.env.MSG91_AUTH_KEY || '',
    msg91OtpTemplateId: process.env.MSG91_OTP_TEMPLATE_ID || '',
    msg91NotifyTemplateId: process.env.MSG91_NOTIFY_TEMPLATE_ID || '',
    twilioSid: process.env.TWILIO_ACCOUNT_SID || '',
    twilioToken: process.env.TWILIO_AUTH_TOKEN || '',
    twilioFrom: process.env.TWILIO_FROM || '',
  },
  otp: {
    // Channels verified at registration; empty disables OTP.
    channels: list(process.env.OTP_CHANNELS ?? 'sms,email').filter((c): c is 'sms' | 'email' => ['sms', 'email'].includes(c)),
    ttlMinutes: num(process.env.OTP_TTL_MINUTES, 10),
    resendSeconds: num(process.env.OTP_RESEND_SECONDS, 30),
    maxAttempts: num(process.env.OTP_MAX_ATTEMPTS, 5),
    // OTPs sent to one mobile / email per hour (per purpose).
    maxPerHour: num(process.env.OTP_MAX_PER_HOUR, 5),
  },
  login: {
    maxFailures: num(process.env.LOGIN_MAX_FAILURES, 5),
    lockMinutes: num(process.env.LOGIN_LOCK_MINUTES, 15),
  },
  razorpay: {
    keyId: process.env.RAZORPAY_KEY_ID || '',
    keySecret: process.env.RAZORPAY_KEY_SECRET || '',
    webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || '',
  },
  payu: {
    key: process.env.PAYU_KEY || '',
    salt: process.env.PAYU_SALT || '',
    test: bool(process.env.PAYU_TEST_MODE, true),
  },
  ccavenue: {
    merchantId: process.env.CCAVENUE_MERCHANT_ID || '',
    accessCode: process.env.CCAVENUE_ACCESS_CODE || '',
    workingKey: process.env.CCAVENUE_WORKING_KEY || '',
    test: bool(process.env.CCAVENUE_TEST_MODE, true),
  },
  // Public base URL of the API (gateway return URLs). Defaults to PUBLIC_URL, which proxies /api in dev and production.
  apiPublicUrl: (process.env.API_PUBLIC_URL || process.env.PUBLIC_URL || 'http://localhost:5173').replace(/\/+$/, ''),
  captcha: { enabled: bool(process.env.CAPTCHA_ENABLED, (process.env.NODE_ENV || 'development') !== 'test') },
  // Demo payments/OTP codes are shown on screen when no provider keys are set (never in production).
  demoMode: (process.env.NODE_ENV || 'development') !== 'production' && bool(process.env.DEMO_MODE, true),
};

export function assertSecureConfig() {
  const devLike = ['development', 'test'].includes(process.env.NODE_ENV ?? '');
  if (!devLike && env.jwtSecret === 'change-me-in-production') {
    throw new Error('Set JWT_SECRET to a long random value (or NODE_ENV=development for local use)');
  }
}
