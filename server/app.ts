import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { type AppEnv, authMiddleware } from './lib/auth.js';
import { assetProtectedRoutes, assetPublicRoutes } from './routes/assets.js';
import { billRoutes } from './routes/bills.js';
import { menuRoutes } from './routes/menu.js';
import { onboardingRoutes } from './routes/onboarding.js';
import { paymentRoutes } from './routes/payments.js';
import { printRoutes } from './routes/prints.js';
import { subscriptionRoutes } from './routes/subscriptions.js';
import { whatsappProtectedRoutes, whatsappPublicRoutes } from './routes/whatsapp.js';

export function createApp() {
  const app = new Hono<AppEnv>().basePath('/api');

  app.use(
    '/*',
    cors({
      origin: (origin) => origin || '*',
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowHeaders: ['Content-Type', 'Authorization', 'X-Tenant-Id'],
    })
  );

  app.get('/health', (c) => {
    return c.json({ ok: true, service: 'restaurantos-api', timestamp: new Date().toISOString() });
  });

  // Public asset serving and WhatsApp public receipt/webhook routes
  app.route('/', assetPublicRoutes);
  app.route('/', whatsappPublicRoutes);

  // All business routes require verified Neon Auth JWT
  app.use('/*', authMiddleware);
  app.route('/', onboardingRoutes);
  app.route('/', menuRoutes);
  app.route('/', billRoutes);
  app.route('/', printRoutes);
  app.route('/', subscriptionRoutes);
  app.route('/', paymentRoutes);
  app.route('/', whatsappProtectedRoutes);
  app.route('/', assetProtectedRoutes);

  app.notFound((c) => c.json({ error: 'API route not found' }, 404));

  app.onError((err, c) => {
    console.error('Unhandled API error:', err);
    return c.json({ error: 'Internal server error' }, 500);
  });

  return app;
}

export const app = createApp();
