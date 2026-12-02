import { Navigate, Route, Routes, useSearchParams } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ToastProvider } from './contexts/ToastContext';
import { Layout } from './components/Layout';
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

function AppRoutes() {
  const { loading, user, restaurant, effectiveRole } = useAuth();
  const [searchParams] = useSearchParams();
  const nextPath = searchParams.get('next');
  const safeNext = nextPath && nextPath.startsWith('/') ? nextPath : null;

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#F5F5F7]">
        <div className="h-7 w-7 animate-spin rounded-full border-2 border-black/15 border-t-[#0071E3]" />
        <span className="text-[13px] font-medium text-[#6E6E73]">Loading RestaurantOS...</span>
      </div>
    );
  }

  if (!user) {
    return (
      <Routes>
        <Route path="/r/:token" element={<PublicReceiptPage />} />
        <Route path="/pricing" element={<PricingPage />} />
        <Route path="/auth" element={<AuthPage />} />
        <Route path="*" element={<Navigate to="/auth" replace />} />
      </Routes>
    );
  }

  if (!restaurant) {
    return (
      <Routes>
        <Route path="/r/:token" element={<PublicReceiptPage />} />
        <Route path="/pricing" element={<PricingPage />} />
        <Route path="/onboarding" element={<OnboardingPage />} />
        <Route path="*" element={<Navigate to="/onboarding" replace />} />
      </Routes>
    );
  }

  const isOwner = effectiveRole === 'OWNER';

  return (
    <Routes>
      <Route path="/r/:token" element={<PublicReceiptPage />} />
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
