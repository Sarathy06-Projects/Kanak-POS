import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation, useSearchParams } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ToastProvider } from './contexts/ToastContext';
import { Layout } from './components/Layout';
import { SiteLayout } from './components/marketing/SiteLayout';
import { HomePage } from './pages/marketing/HomePage';
import { trackPageView } from './lib/analytics';
import { getSafeNextPath } from './lib/safe-redirect';
import { getSeoForPath, SITE_URL } from './lib/seo';

const AuthPage = lazy(() => import('./pages/AuthPage').then((m) => ({ default: m.AuthPage })));
const OnboardingPage = lazy(() =>
  import('./pages/OnboardingPage').then((m) => ({ default: m.OnboardingPage }))
);
const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const BillingPage = lazy(() =>
  import('./pages/BillingPage').then((m) => ({ default: m.BillingPage }))
);
const TablesPage = lazy(() =>
  import('./pages/TablesPage').then((m) => ({ default: m.TablesPage }))
);
const WaiterOrderPage = lazy(() =>
  import('./pages/WaiterOrderPage').then((m) => ({ default: m.WaiterOrderPage }))
);
const MenuPage = lazy(() => import('./pages/MenuPage').then((m) => ({ default: m.MenuPage })));
const HistoryPage = lazy(() =>
  import('./pages/HistoryPage').then((m) => ({ default: m.HistoryPage }))
);
const ReportsPage = lazy(() =>
  import('./pages/ReportsPage').then((m) => ({ default: m.ReportsPage }))
);
const PrinterOverviewPage = lazy(() =>
  import('./pages/printers/PrinterOverviewPage').then((m) => ({ default: m.PrinterOverviewPage }))
);
const PrinterInventoryPage = lazy(() =>
  import('./pages/printers/PrinterInventoryPage').then((m) => ({ default: m.PrinterInventoryPage }))
);
const PrinterDetailPage = lazy(() =>
  import('./pages/printers/PrinterDetailPage').then((m) => ({ default: m.PrinterDetailPage }))
);
const PrintRoutingPage = lazy(() =>
  import('./pages/printers/PrintRoutingPage').then((m) => ({ default: m.PrintRoutingPage }))
);
const ReceiptKotTemplatesPage = lazy(() =>
  import('./pages/printers/ReceiptKotTemplatesPage').then((m) => ({
    default: m.ReceiptKotTemplatesPage,
  }))
);
const PrintActivityPage = lazy(() =>
  import('./pages/printers/PrintActivityPage').then((m) => ({ default: m.PrintActivityPage }))
);
const RestaurantSettingsPage = lazy(() =>
  import('./pages/RestaurantSettingsPage').then((m) => ({ default: m.RestaurantSettingsPage }))
);
const PricingPage = lazy(() =>
  import('./pages/PricingPage').then((m) => ({ default: m.PricingPage }))
);
const WhatsappSettingsPage = lazy(() =>
  import('./pages/WhatsappSettingsPage').then((m) => ({ default: m.WhatsappSettingsPage }))
);
const PublicReceiptPage = lazy(() =>
  import('./pages/PublicReceiptPage').then((m) => ({ default: m.PublicReceiptPage }))
);

const FeaturesPage = lazy(() =>
  import('./pages/marketing/FeaturesPage').then((m) => ({ default: m.FeaturesPage }))
);
const WhatsappPage = lazy(() =>
  import('./pages/marketing/WhatsappPage').then((m) => ({ default: m.WhatsappPage }))
);
const SecurityPage = lazy(() =>
  import('./pages/marketing/SecurityPage').then((m) => ({ default: m.SecurityPage }))
);
const PrivacyPage = lazy(() =>
  import('./pages/marketing/LegalPages').then((m) => ({ default: m.PrivacyPage }))
);
const TermsPage = lazy(() =>
  import('./pages/marketing/LegalPages').then((m) => ({ default: m.TermsPage }))
);
const IndiaBillingLandingPage = lazy(() =>
  import('./pages/marketing/SeoLandingPages').then((m) => ({
    default: m.IndiaBillingLandingPage,
  }))
);
const RestaurantPosLandingPage = lazy(() =>
  import('./pages/marketing/SeoLandingPages').then((m) => ({
    default: m.RestaurantPosLandingPage,
  }))
);
const CafeBillingLandingPage = lazy(() =>
  import('./pages/marketing/SeoLandingPages').then((m) => ({
    default: m.CafeBillingLandingPage,
  }))
);
const SmallRestaurantLandingPage = lazy(() =>
  import('./pages/marketing/SeoLandingPages').then((m) => ({
    default: m.SmallRestaurantLandingPage,
  }))
);
const PrinterBillingLandingPage = lazy(() =>
  import('./pages/marketing/SeoLandingPages').then((m) => ({
    default: m.PrinterBillingLandingPage,
  }))
);
const MenuManagementLandingPage = lazy(() =>
  import('./pages/marketing/SeoLandingPages').then((m) => ({
    default: m.MenuManagementLandingPage,
  }))
);
const AboutPage = lazy(() =>
  import('./pages/marketing/AboutPage').then((m) => ({ default: m.AboutPage }))
);
const ContactPage = lazy(() =>
  import('./pages/marketing/ContactPage').then((m) => ({ default: m.ContactPage }))
);
const BlogIndexPage = lazy(() =>
  import('./pages/marketing/BlogPages').then((m) => ({ default: m.BlogIndexPage }))
);
const BlogPostPage = lazy(() =>
  import('./pages/marketing/BlogPages').then((m) => ({ default: m.BlogPostPage }))
);
const NotFoundPage = lazy(() =>
  import('./pages/marketing/NotFoundPage').then((m) => ({ default: m.NotFoundPage }))
);

const DEFAULT_APP_TITLE = 'KANAK POS — Simple Restaurant Billing Software';

function PageLoadingFallback({ label = 'Loading...' }: { label?: string }) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 bg-[#F5F5F7]">
      <div className="h-6 w-6 animate-spin rounded-full border-2 border-black/15 border-t-[#0071E3]" />
      <span className="text-[13px] font-medium text-[#6E6E73]">{label}</span>
    </div>
  );
}

function WorkspaceAuthGate({ children }: { children: ReactNode }) {
  const { loading, user, restaurant } = useAuth();
  const [searchParams] = useSearchParams();
  const safeNext = getSafeNextPath(searchParams.get('next'));

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#F5F5F7]">
        <div className="h-7 w-7 animate-spin rounded-full border-2 border-black/15 border-t-[#0071E3]" />
        <span className="text-[13px] font-medium text-[#6E6E73]">Loading KANAK POS...</span>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/auth" replace />;
  }

  if (!restaurant) {
    return <Navigate to={safeNext ? `/onboarding?next=${encodeURIComponent(safeNext)}` : '/onboarding'} replace />;
  }

  return <>{children}</>;
}

function OnboardingGate() {
  const { loading, user, restaurant } = useAuth();
  const [searchParams] = useSearchParams();
  const safeNext = getSafeNextPath(searchParams.get('next'));

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#F5F5F7]">
        <div className="h-7 w-7 animate-spin rounded-full border-2 border-black/15 border-t-[#0071E3]" />
        <span className="text-[13px] font-medium text-[#6E6E73]">Loading KANAK POS...</span>
      </div>
    );
  }

  if (!user) return <Navigate to="/auth" replace />;
  if (restaurant) return <Navigate to={safeNext || '/dashboard'} replace />;
  return <OnboardingPage />;
}

function AuthRouteGate() {
  const { loading, user, restaurant } = useAuth();
  const [searchParams] = useSearchParams();
  const safeNext = getSafeNextPath(searchParams.get('next'));

  if (!loading && user) {
    if (!restaurant) {
      return (
        <Navigate
          to={safeNext ? `/onboarding?next=${encodeURIComponent(safeNext)}` : '/onboarding'}
          replace
        />
      );
    }
    return <Navigate to={safeNext || '/dashboard'} replace />;
  }

  return <AuthPage />;
}

function PricingRouteGate() {
  const { loading, user, restaurant, effectiveRole } = useAuth();

  if (!loading && user && restaurant) {
    if (effectiveRole !== 'OWNER') {
      return <Navigate to="/billing" replace />;
    }
    return (
      <Layout>
        <PricingPage />
      </Layout>
    );
  }

  return <PricingPage />;
}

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

function AppRoutes() {
  const { effectiveRole } = useAuth();
  const isOwner = effectiveRole === 'OWNER';

  return (
    <>
      <RouteSeoSync />
      <Suspense fallback={<PageLoadingFallback label="Loading page..." />}>
        <Routes>
          {/* Public Marketing & SEO Pages — Render Immediately at 0ms */}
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

          {/* Public Customer Digital Receipt & Pricing */}
          <Route path="/r/:token" element={<PublicReceiptPage />} />
          <Route path="/pricing" element={<PricingRouteGate />} />

          {/* Non-Blocking Fast Auth & Onboarding */}
          <Route path="/auth" element={<AuthRouteGate />} />
          <Route path="/onboarding" element={<OnboardingGate />} />

          {/* Authenticated POS Workspace */}
          <Route
            path="/dashboard"
            element={
              <WorkspaceAuthGate>
                <Layout>
                  <DashboardPage />
                </Layout>
              </WorkspaceAuthGate>
            }
          />
          <Route
            path="/billing"
            element={
              <WorkspaceAuthGate>
                <Layout>
                  <BillingPage />
                </Layout>
              </WorkspaceAuthGate>
            }
          />
          <Route
            path="/tables"
            element={
              <WorkspaceAuthGate>
                <Layout>
                  <TablesPage />
                </Layout>
              </WorkspaceAuthGate>
            }
          />
          <Route
            path="/tables/:tableId/order"
            element={
              <WorkspaceAuthGate>
                <Layout>
                  <WaiterOrderPage />
                </Layout>
              </WorkspaceAuthGate>
            }
          />
          <Route path="/waiter" element={<Navigate to="/tables" replace />} />
          <Route
            path="/history"
            element={
              <WorkspaceAuthGate>
                <Layout>
                  <HistoryPage />
                </Layout>
              </WorkspaceAuthGate>
            }
          />
          <Route
            path="/reports"
            element={
              <WorkspaceAuthGate>
                <Layout>{isOwner ? <ReportsPage /> : <Navigate to="/billing" replace />}</Layout>
              </WorkspaceAuthGate>
            }
          />
          <Route
            path="/menu"
            element={
              <WorkspaceAuthGate>
                <Layout>{isOwner ? <MenuPage /> : <Navigate to="/billing" replace />}</Layout>
              </WorkspaceAuthGate>
            }
          />
          <Route
            path="/whatsapp"
            element={
              <WorkspaceAuthGate>
                <Layout>
                  {isOwner ? <WhatsappSettingsPage /> : <Navigate to="/billing" replace />}
                </Layout>
              </WorkspaceAuthGate>
            }
          />
          <Route
            path="/printer"
            element={
              <WorkspaceAuthGate>
                <Layout>
                  <PrinterOverviewPage />
                </Layout>
              </WorkspaceAuthGate>
            }
          />
          <Route
            path="/printer/devices"
            element={
              <WorkspaceAuthGate>
                <Layout>
                  <PrinterInventoryPage />
                </Layout>
              </WorkspaceAuthGate>
            }
          />
          <Route
            path="/printer/devices/:printerId"
            element={
              <WorkspaceAuthGate>
                <Layout>
                  <PrinterDetailPage />
                </Layout>
              </WorkspaceAuthGate>
            }
          />
          <Route
            path="/printer/routing"
            element={
              <WorkspaceAuthGate>
                <Layout>
                  <PrintRoutingPage />
                </Layout>
              </WorkspaceAuthGate>
            }
          />
          <Route
            path="/printer/templates"
            element={
              <WorkspaceAuthGate>
                <Layout>
                  <ReceiptKotTemplatesPage />
                </Layout>
              </WorkspaceAuthGate>
            }
          />
          <Route
            path="/printer/activity"
            element={
              <WorkspaceAuthGate>
                <Layout>
                  <PrintActivityPage />
                </Layout>
              </WorkspaceAuthGate>
            }
          />
          <Route
            path="/settings"
            element={
              <WorkspaceAuthGate>
                <Layout>
                  {isOwner ? <RestaurantSettingsPage /> : <Navigate to="/billing" replace />}
                </Layout>
              </WorkspaceAuthGate>
            }
          />

          <Route
            path="*"
            element={
              <SiteLayout>
                <NotFoundPage />
              </SiteLayout>
            }
          />
        </Routes>
      </Suspense>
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
