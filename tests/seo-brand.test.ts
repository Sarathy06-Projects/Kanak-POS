import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { BLOG_POSTS } from '../src/lib/blog-data';
import { getSeoForPath, STATIC_ROUTE_SEO } from '../src/lib/seo';

const WORKSPACE = path.resolve(import.meta.dirname, '..');

describe('KANAK POS SEO metadata, structured data & brand hygiene', () => {
  it('assigns unique titles & indexable Schema.org data to all public SEO routes', () => {
    const paths = Object.keys(STATIC_ROUTE_SEO);
    expect(paths).toEqual(
      expect.arrayContaining([
        '/',
        '/restaurant-billing-software-india',
        '/restaurant-pos-software',
        '/cafe-billing-software',
        '/small-restaurant-billing-software',
        '/restaurant-billing-software-with-printer',
        '/restaurant-menu-management',
        '/pricing',
        '/about',
        '/contact',
        '/blog',
      ])
    );

    const seenTitles = new Set<string>();
    for (const routePath of paths) {
      const meta = getSeoForPath(routePath);
      expect(meta).not.toBeNull();
      expect(meta?.noindex).not.toBe(true);
      expect(meta?.title).toContain('KANAK POS');
      expect(seenTitles.has(meta!.title)).toBe(false);
      seenTitles.add(meta!.title);
      expect(meta?.description.length).toBeGreaterThan(50);
      expect(meta?.jsonLd?.length).toBeGreaterThanOrEqual(1);

      const serialized = JSON.stringify(meta?.jsonLd || []);
      expect(serialized).not.toContain('aggregateRating');
      expect(serialized).not.toContain('RestaurantOS');
    }
  });

  it('marks private workspace, auth, and receipt links as noindex', () => {
    for (const privPath of [
      '/auth',
      '/onboarding',
      '/dashboard',
      '/billing',
      '/history',
      '/menu',
      '/whatsapp',
      '/printer',
      '/settings',
      '/r/token-123',
    ]) {
      const meta = getSeoForPath(privPath);
      expect(meta?.noindex).toBe(true);
    }
  });

  it('provides complete Article metadata & JSON-LD for all blog posts', () => {
    for (const post of BLOG_POSTS) {
      const meta = getSeoForPath(`/blog/${post.slug}`);
      expect(meta).not.toBeNull();
      expect(meta?.noindex).not.toBe(true);
      expect(
        meta?.jsonLd?.some((schema) => schema['@type'] === 'Article')
      ).toBe(true);
    }
  });

  it('contains zero user-facing RestaurantOS references in public UI and index files', () => {
    const filesToCheck = [
      'index.html',
      'public/manifest.webmanifest',
      'public/robots.txt',
      'public/sitemap.xml',
      'src/App.tsx',
      'src/components/Layout.tsx',
      'src/components/marketing/SiteLayout.tsx',
      'src/pages/PricingPage.tsx',
    ];

    for (const rel of filesToCheck) {
      const content = fs
        .readFileSync(path.join(WORKSPACE, rel), 'utf8')
        .replace(/restaurantos\.sidebarCollapsed/g, '');
      expect(content.toLowerCase()).not.toContain('restaurantos');
    }

    const robotsTxt = fs.readFileSync(path.join(WORKSPACE, 'public/robots.txt'), 'utf8');
    expect(robotsTxt).not.toContain('Disallow: /whatsapp\n');
    expect(robotsTxt).toContain('Disallow: /whatsapp$');
  });
});
