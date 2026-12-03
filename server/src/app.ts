import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import mongoose from 'mongoose';
import morgan from 'morgan';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from './config/env.js';
import { requireAuth, requireRoles } from './middleware/auth.js';
import { errorHandler, notFound } from './middleware/error.js';
import { ROLES } from './models/constants.js';
import adminRoutes from './routes/admin.js';
import applicationRoutes from './routes/applications.js';
import authRoutes from './routes/auth.js';
import examRoutes from './routes/exams.js';
import fileRoutes from './routes/files.js';
import profileRoutes from './routes/profile.js';
import gatewayReturnRoutes from './routes/gatewayReturns.js';
import { razorpayWebhook } from './routes/webhooks.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', env.trustProxy);
  app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: false }));
  const allowedOrigins = new Set([...env.clientOrigins, 'http://localhost:5173']);
  app.use(
    cors({
      origin(origin, cb) {
        if (!origin) return cb(null, true);
        const clean = origin.replace(/\/+$/, '');
        return cb(null, allowedOrigins.has('*') || allowedOrigins.has(clean));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    }),
  );
  app.post('/api/webhooks/razorpay', express.raw({ type: '*/*', limit: '1mb' }), razorpayWebhook);
  app.use('/api/payments', gatewayReturnRoutes);
  app.use(express.json({ limit: '1mb' }));
  // Signed download links carry their token in ?t=; keep it out of the logs.
  morgan.token('url', (req: express.Request) => (req.originalUrl || req.url || '').replace(/([?&]t=)[^&]*/g, '$1***'));
  if (env.nodeEnv !== 'test') app.use(morgan('dev'));

  const api = express.Router();
  api.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: env.nodeEnv === 'test' ? 100000 : 3000, standardHeaders: true, legacyHeaders: false }));
  api.get('/health', (_req, res) => res.json({ ok: true }));
  api.get('/health/ready', (_req, res) => {
    const ready = mongoose.connection.readyState === 1;
    res.status(ready ? 200 : 503).json({ ok: ready, mongo: ready ? 'connected' : 'unavailable' });
  });
  api.use('/auth', authRoutes);
  api.use('/public', examRoutes);
  api.use('/profile', requireAuth, requireRoles(ROLES.CANDIDATE), profileRoutes);
  api.use('/applications', requireAuth, requireRoles(ROLES.CANDIDATE), applicationRoutes);
  api.use('/files', requireAuth, fileRoutes);
  api.use('/admin', requireAuth, requireRoles(ROLES.ADMIN), adminRoutes);
  api.use(notFound);
  app.use('/api', api);

  // src/app.ts in dev, dist/src/app.js when compiled.
  const here = path.dirname(fileURLToPath(import.meta.url));
  const clientDist = [path.resolve(here, '../../client/dist'), path.resolve(here, '../../../client/dist')].find((d) => fs.existsSync(path.join(d, 'index.html'))) ?? '';
  if (env.nodeEnv === 'production' && clientDist) {
    app.use(express.static(clientDist));
    app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(clientDist, 'index.html')));
  } else {
    app.get('/', (_req, res) => res.json({ ok: true, service: 'exam-registration-api', health: '/api/health' }));
  }

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
