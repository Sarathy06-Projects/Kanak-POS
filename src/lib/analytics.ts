import { track as trackVercelEvent } from '@vercel/analytics';

declare global {
  interface Window {
    dataLayer?: Array<Record<string, unknown>>;
    gtag?: (...args: unknown[]) => void;
  }
}

let initialized = false;

export function getAnalyticsIds() {
  const ga4Id = import.meta.env.VITE_GA4_MEASUREMENT_ID?.trim() || '';
  const gtmId = import.meta.env.VITE_GTM_ID?.trim() || '';
  return { ga4Id, gtmId };
}

export function initAnalytics() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  const { ga4Id, gtmId } = getAnalyticsIds();
  window.dataLayer = window.dataLayer || [];

  if (gtmId) {
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(gtmId)}`;
    document.head.appendChild(script);
    window.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
  }

  if (ga4Id) {
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ga4Id)}`;
    document.head.appendChild(script);

    window.gtag = function gtag(...args: unknown[]) {
      window.dataLayer?.push(args as unknown as Record<string, unknown>);
    };
    window.gtag('js', new Date());
    window.gtag('config', ga4Id, { send_page_view: false });
  }
}

export function trackPageView(path: string, title: string) {
  if (typeof window === 'undefined') return;
  const { ga4Id } = getAnalyticsIds();

  if (typeof window.gtag === 'function' && ga4Id) {
    window.gtag('event', 'page_view', {
      page_path: path,
      page_title: title,
    });
  }

  if (Array.isArray(window.dataLayer)) {
    window.dataLayer.push({
      event: 'virtual_pageview',
      page_path: path,
      page_title: title,
    });
  }
}

export type KanakConversionEvent =
  | 'cta_click'
  | 'view_pricing'
  | 'select_plan'
  | 'begin_checkout'
  | 'purchase'
  | 'sign_up'
  | 'login';

export function trackEvent(
  eventName: KanakConversionEvent,
  params: Record<string, string | number | boolean> = {}
) {
  if (typeof window === 'undefined') return;

  if (typeof window.gtag === 'function') {
    window.gtag('event', eventName, params);
  }

  if (Array.isArray(window.dataLayer)) {
    window.dataLayer.push({
      event: eventName,
      ...params,
    });
  }

  try {
    trackVercelEvent(eventName, params);
  } catch {
    // Ignore analytics errors when script is blocked or in SSR/test environments
  }
}
