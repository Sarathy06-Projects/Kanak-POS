import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation, useSearchParams } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ToastProvider } from './contexts/ToastContext';
import { Layout } from './components/Layout';
import { SiteLayout } from './components/marketing/SiteLayout';
import { AuthPage } from './pages/AuthPage';
import { OnboardingPage } from './pages/OnboardingPage';
import { DashboardPage } from './pages/DashboardPage';
import { BillingPage } from './pages/BillingPage';
import { MenuPage } from './pages/MenuPage';
import { HistoryPage } from './pages/HistoryPage';
import { PrinterSettingsPage } from './pages/PrinterSettingsPage';
import { RestaurantSettingsPage } from './pages/RestaurantSettingsPage';
import { PricingPage } from './pages/PricingPage';
import { WhatsappSettingsPage } from './pages/WhatsappSettingsPage';
import { PublicReceiptPage } from './pages/PublicReceiptPage';
import { HomePage } from './pages/marketing/HomePage';
import { FeaturesPage } from './pages/marketing/FeaturesPage';
import { WhatsappPage } from './pages/marketing/WhatsappPage';
import { SecurityPage } from './pages/marketing/SecurityPage';
import { PrivacyPage, TermsPage } from './pages/marketing/LegalPages';
import {
  CafeBillingLandingPage,
  IndiaBillingLandingPage,
  MenuManagementLandingPage,
  PrinterBillingLandingPage,
  RestaurantPosLandingPage,
  SmallRestaurantLandingPage,
} from './pages/marketing/SeoLandingPages';
import { AboutPage } from './pages/marketing/AboutPage';
import { ContactPage } from './pages/marketing/ContactPage';
import { BlogIndexPage, BlogPostPage } from './pages/marketing/BlogPages';
import { NotFoundPage } from './pages/marketing/NotFoundPage';
import { trackPageView } from './lib/analytics';
import { getSeoForPath, SITE_URL } from './lib/seo';

const DEFAULT_APP_TITLE = 'KANAK POS — Simple Restaurant Billing Software';

function upsertMetaTag(attr: 'name' | 'property', key: string, value: string) {
  let tag = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute(attr, key);
    document.head.appendChild(tag);
  }
  tag.setAttribute('content', value);
}

function syncJsonLdScripts(schemas: Record<string, unknown>[] | undefined) {
  document.head.querySelectorAll('script[data-kanak-seo="true"]').forEach((el) => el.remove());
  if (!schemas || schemas.length === 0) return;

  for (const schema of schemas) {
    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.setAttribute('data-kanak-seo', 'true');
    script.textContent = JSON.stringify(schema);
    document.head.appendChild(script);
  }
}

function RouteSeoSync() {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    const meta = getSeoForPath(pathname);

    if (!meta) {
      document.title = `Page Not Found | KANAK POS`;
      upsertMetaTag('name', 'robots', 'noindex, nofollow');
      syncJsonLdScripts(undefined);
      trackPageView(pathname, document.title);
      return;
    }

    if (meta.noindex) {
      document.title = meta.title || DEFAULT_APP_TITLE;
      upsertMetaTag('name', 'robots', 'noindex, nofollow');
      upsertMetaTag('name', 'description', meta.description);
      syncJsonLdScripts(undefined);
      trackPageView(pathname, document.title);
      return;
    }

    const canonicalUrl = `${SITE_URL}${meta.path === '/' ? '/' : meta.path}`;
    document.title = meta.title;
    upsertMetaTag('name', 'robots', 'index, follow');
    upsertMetaTag('name', 'description', meta.description);
    upsertMetaTag('name', 'keywords', meta.keywords);
    upsertMetaTag('property', 'og:title', meta.title);
    upsertMetaTag('property', 'og:description', meta.description);
    upsertMetaTag('property', 'og:url', canonicalUrl);
    upsertMetaTag('name', 'twitter:title', meta.title);
    upsertMetaTag('name', 'twitter:description', meta.description);

    let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.setAttribute('rel', 'canonical');
      document.head.appendChild(canonical);
    }
    canonical.setAttribute('href', canonicalUrl);

    syncJsonLdScripts(meta.jsonLd);
    trackPageView(pathname, meta.title);

    if (hash) {
      const target = document.getElementById(hash.slice(1));
      if (target) {
        target.scrollIntoView({ behavior: 'smooth' });
        return;
      }
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [pathname, hash]);

  return null;
}

function renderMarketingRoutes() {
  return (
    <>
      <Route
        path="/"
        element={
          <SiteLayout>
            <HomePage />
          </SiteLayout>
        }
      />
      <Route
        path="/restaurant-billing-software-india"
        element={
          <SiteLayout>
            <IndiaBillingLandingPage />
          </SiteLayout>
        }
      />
      <Route
        path="/restaurant-pos-software"
        element={
          <SiteLayout>
            <RestaurantPosLandingPage />
          </SiteLayout>
        }
      />
      <Route
        path="/cafe-billing-software"
        element={
          <SiteLayout>
            <CafeBillingLandingPage />
          </SiteLayout>
        }
      />
      <Route
        path="/small-restaurant-billing-software"
        element={
          <SiteLayout>
            <SmallRestaurantLandingPage />
          </SiteLayout>
        }
      />
      <Route
        path="/restaurant-billing-software-with-printer"
        element={
          <SiteLayout>
            <PrinterBillingLandingPage />
          </SiteLayout>
        }
      />
      <Route
        path="/restaurant-menu-management"
        element={
          <SiteLayout>
            <MenuManagementLandingPage />
          </SiteLayout>
        }
      />
      <Route
        path="/features"
        element={
          <SiteLayout>
            <FeaturesPage />
          </SiteLayout>
        }
      />
      <Route
        path="/whatsapp-receipts"
        element={
          <SiteLayout>
            <WhatsappPage />
          </SiteLayout>
        }
      />
      <Route
        path="/security"
        element={
          <SiteLayout>
            <SecurityPage />
          </SiteLayout>
        }
      />
      <Route
        path="/about"
        element={
          <SiteLayout>
            <AboutPage />
          </SiteLayout>
        }
      />
      <Route
        path="/contact"
        element={
          <SiteLayout>
            <ContactPage />
          </SiteLayout>
        }
      />
      <Route
        path="/blog"
        element={
          <SiteLayout>
            <BlogIndexPage />
          </SiteLayout>
        }
      />
      <Route
        path="/blog/:slug"
        element={
          <SiteLayout>
            <BlogPostPage />
          </SiteLayout>
        }
      />
      <Route
        path="/privacy"
        element={
          <SiteLayout>
            <PrivacyPage />
          </SiteLayout>
        }
      />
      <Route
        path="/terms"
        element={
          <SiteLayout>
            <TermsPage />
          </SiteLayout>
        }
      />
    </>
  );
}

function AppRoutes() {
  const { loading, user, restaurant, effectiveRole } = useAuth();
  const [searchParams] = useSearchParams();
  const nextPath = searchParams.get('next');
  const safeNext = nextPath && nextPath.startsWith('/') ? nextPath : null;

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#F5F5F7]">
        <div className="h-7 w-7 animate-spin rounded-full border-2 border-black/15 border-t-[#0071E3]" />
        <span className="text-[13px] font-medium text-[#6E6E73]">Loading KANAK POS...</span>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <RouteSeoSync />
        <Routes>
          {renderMarketingRoutes()}
          <Route path="/r/:token" element={<PublicReceiptPage />} />
          <Route path="/pricing" element={<PricingPage />} />
          <Route path="/auth" element={<AuthPage />} />
          <Route
            path="*"
            element={
              <SiteLayout>
                <NotFoundPage />
              </SiteLayout>
            }
          />
        </Routes>
      </>
    );
  }

  if (!restaurant) {
    return (
      <>
        <RouteSeoSync />
        <Routes>
          {renderMarketingRoutes()}
          <Route path="/r/:token" element={<PublicReceiptPage />} />
          <Route path="/pricing" element={<PricingPage />} />
          <Route path="/onboarding" element={<OnboardingPage />} />
          <Route path="*" element={<Navigate to={safeNext || '/onboarding'} replace />} />
        </Routes>
      </>
    );
  }

  const isOwner = effectiveRole === 'OWNER';

  return (
    <>
      <RouteSeoSync />
      <Routes>
        {renderMarketingRoutes()}
        <Route path="/r/:token" element={<PublicReceiptPage />} />
        <Route path="/auth" element={<Navigate to={safeNext || '/dashboard'} replace />} />
        <Route path="/onboarding" element={<Navigate to={safeNext || '/dashboard'} replace />} />
        <Route
          path="*"
          element={
            <Layout>
              <Routes>
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/billing" element={<BillingPage />} />
                <Route path="/history" element={<HistoryPage />} />
                <Route
                  path="/menu"
                  element={isOwner ? <MenuPage /> : <Navigate to="/billing" replace />}
                />
                <Route
                  path="/whatsapp"
                  element={isOwner ? <WhatsappSettingsPage /> : <Navigate to="/billing" replace />}
                />
                <Route
                  path="/printer"
                  element={isOwner ? <PrinterSettingsPage /> : <Navigate to="/billing" replace />}
                />
                <Route
                  path="/settings"
                  element={isOwner ? <RestaurantSettingsPage /> : <Navigate to="/billing" replace />}
                />
                <Route
                  path="/pricing"
                  element={isOwner ? <PricingPage /> : <Navigate to="/billing" replace />}
                />
                <Route path="*" element={<Navigate to={safeNext || '/dashboard'} replace />} />
              </Routes>
            </Layout>
          }
        />
      </Routes>
    </>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </ToastProvider>
  );
}
