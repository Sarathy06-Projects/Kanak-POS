import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { type AppEnv, authMiddleware } from './lib/auth';
import { assetProtectedRoutes, assetPublicRoutes } from './routes/assets';
import { billRoutes } from './routes/bills';
import { menuRoutes } from './routes/menu';
import { onboardingRoutes } from './routes/onboarding';
import { printRoutes } from './routes/prints';
import { subscriptionRoutes } from './routes/subscriptions';
import { whatsappProtectedRoutes, whatsappPublicRoutes } from './routes/whatsapp';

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
