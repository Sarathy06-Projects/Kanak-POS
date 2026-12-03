import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { withTenantTx } from '../db/rls.js';
import { restaurants } from '../db/schema.js';
import { type AppEnv, requireOwner } from '../lib/auth.js';
import {
  fetchTenantLogo,
  isObjectStorageConfigured,
  uploadTenantLogo,
} from '../lib/storage.js';

export const assetPublicRoutes = new Hono();
export const assetProtectedRoutes = new Hono<AppEnv>();

assetPublicRoutes.get('/assets/logo/:tenantId/:filename', async (c) => {
  const tenantId = c.req.param('tenantId') || '';
  const filename = c.req.param('filename') || '';
  if (!tenantId || !filename) {
    return c.json({ error: 'Logo not found' }, 404);
  }
  const file = await fetchTenantLogo(tenantId, filename);
  if (!file) {
    return c.json({ error: 'Logo not found' }, 404);
  }

  return new Response(file.body, {
    status: 200,
    headers: {
      'Content-Type': file.contentType,
      'Cache-Control': 'public, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'",
    },
  });
});

assetProtectedRoutes.post('/assets/logo', requireOwner, async (c) => {
  const ctx = c.get('tenantCtx')!;
  if (!isObjectStorageConfigured()) {
    return c.json({ error: 'Object storage is not configured on the server' }, 503);
  }

  const body = await c.req.parseBody();
  const file = body.file;
  if (!(file instanceof File)) {
    return c.json({ error: 'Upload a PNG, JPEG, or WebP logo file under field "file"' }, 400);
  }

  try {
    const buffer = new Uint8Array(await file.arrayBuffer());
    const uploaded = await uploadTenantLogo(ctx.tenantId, file.type, buffer);

    const updated = await withTenantTx(ctx, async (tx) => {
      const [row] = await tx
        .update(restaurants)
        .set({
          logoKey: uploaded.key,
          logoUrl: uploaded.publicPath,
          updatedAt: new Date(),
        })
        .where(eq(restaurants.id, ctx.tenantId))
        .returning();
      return row;
    });

    return c.json({ logoUrl: uploaded.publicPath, restaurant: updated });
  } catch (err) {
    return c.json(
      { error: err instanceof Error ? err.message : 'Logo upload failed' },
      400
    );
  }
});
