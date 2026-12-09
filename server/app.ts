import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { type AppEnv, authMiddleware } from './lib/auth.js';
import { rateLimitMiddleware } from './lib/rate-limit.js';
import { isTrustedOrigin } from './lib/security.js';
import { assetProtectedRoutes, assetPublicRoutes } from './routes/assets.js';
import { billRoutes } from './routes/bills.js';
import { menuRoutes } from './routes/menu.js';
import { onboardingRoutes } from './routes/onboarding.js';
import { paymentRoutes } from './routes/payments.js';
import { bridgeAgentRoutes, printerRoutes } from './routes/printers.js';
import { printRoutes } from './routes/prints.js';
import { subscriptionRoutes } from './routes/subscriptions.js';
import { tableRoutes } from './routes/tables.js';
import { whatsappProtectedRoutes, whatsappPublicRoutes } from './routes/whatsapp.js';

export function createApp() {
  const app = new Hono<AppEnv>().basePath('/api');

  const publicCors = cors({
    origin: '*',
    allowMethods: ['GET', 'OPTIONS'],
    allowHeaders: ['Content-Type'],
    credentials: false,
  });

  const protectedCors = cors({
    origin: (origin, c) => {
      if (!origin) return null;
      return isTrustedOrigin(origin, c.req.url) ? origin : null;
    },
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization', 'X-Tenant-Id'],
    credentials: true,
  });

  app.use('/*', async (c, next) => {
    if (c.req.path.startsWith('/api/public/')) {
      return publicCors(c, next);
    }
    return protectedCors(c, next);
  });

  app.use(
    '/public/receipts/*',
    rateLimitMiddleware({
      namespace: 'public-receipt',
      maxRequests: 60,
      windowMs: 60_000,
    })
  );

  app.use(
    '/restaurants/join',
    rateLimitMiddleware({
      namespace: 'join-restaurant',
      maxRequests: 10,
      windowMs: 15 * 60_000,
    })
  );

  app.use(
    '/create-order',
    rateLimitMiddleware({
      namespace: 'razorpay-create-order',
      maxRequests: 15,
      windowMs: 5 * 60_000,
    })
  );

  app.use(
    '/print-bridge-agent/*',
    rateLimitMiddleware({
      namespace: 'print-bridge-agent',
      maxRequests: 180,
      windowMs: 60_000,
    })
  );

  app.get('/health', (c) => {
    return c.json({ ok: true, service: 'kanak-pos-api', timestamp: new Date().toISOString() });
  });

  // Public asset serving, bridge token-authenticated endpoints, and WhatsApp public routes
  app.route('/', assetPublicRoutes);
  app.route('/', whatsappPublicRoutes);
  app.route('/', bridgeAgentRoutes);

  // All business routes require verified Neon Auth JWT
  app.use('/*', authMiddleware);
  app.route('/', onboardingRoutes);
  app.route('/', menuRoutes);
  app.route('/', billRoutes);
  app.route('/', printRoutes);
  app.route('/', printerRoutes);
  app.route('/', tableRoutes);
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
