import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { ApiError, api, getStoredTenantId, setStoredTenantId } from '../lib/api';
import {
  authClient,
  getActiveSessionToken,
  hasAuthSessionHint,
  setAuthSessionHint,
  setFallbackSessionToken,
} from '../lib/auth';
import { clearAllTenantCaches } from '../lib/tenant-cache';
import type {
  AuthUser,
  MembershipSummary,
  PlanUsageSummary,
  ReceiptDocument,
  Restaurant,
  TenantRole,
} from '../lib/types';
import { ReceiptTemplate } from '../components/ReceiptTemplate';
import { useToast } from './ToastContext';

interface AuthContextValue {
  loading: boolean;
  user: AuthUser | null;
  memberships: MembershipSummary[];
  activeTenantId: string | null;
  activeRole: TenantRole | null;
  effectiveRole: TenantRole | null;
  cashierModeLocked: boolean;
  restaurant: Restaurant | null;
  planUsage: PlanUsageSummary | null;
  refreshMe: (forceSessionRefresh?: boolean) => Promise<void>;
  updateRestaurantState: (restaurant: Restaurant) => void;
  adjustPlanUsage: (updater: (prev: PlanUsageSummary) => PlanUsageSummary) => void;
  switchRestaurant: (restaurantId: string) => Promise<void>;
  toggleCashierMode: (locked: boolean) => void;
  signOut: () => Promise<void>;
  printReceipt: (doc: ReceiptDocument, jobType: 'INITIAL' | 'REPRINT' | 'TEST') => Promise<void>;
}

const PROTECTED_PREFIXES = [
  '/dashboard',
  '/billing',
  '/tables',
  '/waiter',
  '/history',
  '/reports',
  '/menu',
  '/whatsapp',
  '/printer',
  '/settings',
  '/onboarding',
];

function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const { showToast } = useToast();
  const [loading, setLoading] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    const p = window.location.pathname;
    return isProtectedPath(p) || hasAuthSessionHint();
  });
  const [user, setUser] = useState<AuthUser | null>(null);
  const [memberships, setMemberships] = useState<MembershipSummary[]>([]);
  const [activeTenantId, setActiveTenantId] = useState<string | null>(null);
  const [activeRole, setActiveRole] = useState<TenantRole | null>(null);
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [planUsage, setPlanUsage] = useState<PlanUsageSummary | null>(null);
  const [cashierModeLocked, setCashierModeLocked] = useState(false);
  const [printDoc, setPrintDoc] = useState<ReceiptDocument | null>(null);

  const refreshMe = useCallback(async (forceSessionRefresh = false) => {
    try {
      const token = await getActiveSessionToken(forceSessionRefresh);
      if (!token) {
        setUser(null);
        setMemberships([]);
        setActiveTenantId(null);
        setActiveRole(null);
        setRestaurant(null);
        setPlanUsage(null);
        setLoading(false);
        return;
      }

      let me;
      try {
        me = await api.getMe();
      } catch (err) {
        if (err instanceof ApiError && err.status === 403 && getStoredTenantId()) {
          setStoredTenantId(null);
          me = await api.getMe();
        } else {
          throw err;
        }
      }
      setUser(me.user);
      setMemberships(me.memberships);
      setActiveTenantId(me.activeTenantId);
      setActiveRole(me.activeRole);
      setRestaurant(me.restaurant);
      setPlanUsage(me.planUsage ?? null);

      if (me.activeTenantId && getStoredTenantId() !== me.activeTenantId) {
        setStoredTenantId(me.activeTenantId);
      }
      if (!me.activeTenantId) {
        setStoredTenantId(null);
      }
    } catch (err) {
      console.error('Failed to refresh session:', err);
      setUser(null);
      setMemberships([]);
      setActiveTenantId(null);
      setActiveRole(null);
      setRestaurant(null);
      setPlanUsage(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';
    if (isProtectedPath(pathname) || hasAuthSessionHint()) {
      refreshMe();
      return;
    }

    // On public marketing/auth routes without a prior session hint, defer optional
    // background session check until after initial paint so first load stays at 0ms.
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof win.requestIdleCallback === 'function') {
      const idleId = win.requestIdleCallback(() => {
        refreshMe();
      }, { timeout: 1500 });
      return () => {
        win.cancelIdleCallback?.(idleId);
      };
    }
    const timer = window.setTimeout(() => {
      refreshMe();
    }, 600);
    return () => window.clearTimeout(timer);
  }, [refreshMe]);

  const updateRestaurantState = useCallback((nextRestaurant: Restaurant) => {
    setRestaurant(nextRestaurant);
  }, []);

  const adjustPlanUsage = useCallback((updater: (prev: PlanUsageSummary) => PlanUsageSummary) => {
    setPlanUsage((prev) => (prev ? updater(prev) : prev));
  }, []);

  const switchRestaurant = useCallback(
    async (restaurantId: string) => {
      clearAllTenantCaches();
      setStoredTenantId(restaurantId);
      setCashierModeLocked(false);
      await refreshMe();
    },
    [refreshMe]
  );

  const signOut = useCallback(async () => {
    try {
      await authClient.signOut();
    } catch {
      // ignore remote signout errors
    }
    clearAllTenantCaches();
    setAuthSessionHint(false);
    setFallbackSessionToken(null);
    setStoredTenantId(null);
    setUser(null);
    setMemberships([]);
    setActiveTenantId(null);
    setActiveRole(null);
    setRestaurant(null);
    setCashierModeLocked(false);
  }, []);

  const printReceipt = useCallback(
    async (doc: ReceiptDocument, jobType: 'INITIAL' | 'REPRINT' | 'TEST') => {
      let recordedJobId: string | null = null;
      try {
        const res = await api.recordPrintJob({
          billId: jobType === 'TEST' ? null : doc.bill.id,
          jobType,
          printerRoute: doc.restaurant.printerRoute,
          paperWidth: doc.restaurant.receiptPaperWidth,
          status: 'SENT',
        });
        recordedJobId = res.printJob.id;
      } catch (err) {
        showToast(
          err instanceof Error
            ? `Print tracking warning: ${err.message}. Attempting browser print anyway.`
            : 'Print tracking warning; attempting browser print anyway.',
          'info'
        );
      }

      setPrintDoc(doc);

      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          try {
            window.print();
            if (recordedJobId) {
              api.updatePrintJobStatus(recordedJobId, 'PRINTED').catch(() => {});
            }
          } catch (err) {
            if (recordedJobId) {
              api
                .updatePrintJobStatus(
                  recordedJobId,
                  'FAILED',
                  err instanceof Error ? err.message : 'Browser print failed'
                )
                .catch(() => {});
            }
            showToast('Print dialog failed to open. Finalized bill remains saved.', 'error');
          }
        });
      });
    },
    [showToast]
  );

  const effectiveRole: TenantRole | null =
    activeRole === 'OWNER' && cashierModeLocked ? 'CASHIER' : activeRole;

  const contextValue = useMemo<AuthContextValue>(
    () => ({
      loading,
      user,
      memberships,
      activeTenantId,
      activeRole,
      effectiveRole,
      cashierModeLocked,
      restaurant,
      planUsage,
      refreshMe,
      updateRestaurantState,
      adjustPlanUsage,
      switchRestaurant,
      toggleCashierMode: setCashierModeLocked,
      signOut,
      printReceipt,
    }),
    [
      loading,
      user,
      memberships,
      activeTenantId,
      activeRole,
      effectiveRole,
      cashierModeLocked,
      restaurant,
      planUsage,
      refreshMe,
      updateRestaurantState,
      adjustPlanUsage,
      switchRestaurant,
      signOut,
      printReceipt,
    ]
  );

  return (
    <AuthContext.Provider value={contextValue}>
      <div id="app-root-shell">{children}</div>
      <div id="receipt-print-portal" aria-hidden="true">
        {printDoc && (
          <ReceiptTemplate
            restaurant={printDoc.restaurant}
            bill={printDoc.bill}
            items={printDoc.items}
            isTestPrint={printDoc.isTestPrint}
          />
        )}
      </div>
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
