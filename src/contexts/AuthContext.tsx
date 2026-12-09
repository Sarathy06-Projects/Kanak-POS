import type { CSSProperties, ReactNode } from 'react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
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
import {
  executeReceiptPrint,
  type PrintExecutionResult,
} from '../lib/print-engine';
import {
  DEFAULT_PRINT_ROUTING_CONFIG,
  normalizePrintRoutingConfig,
  resolveDeterministicPrintRoute,
} from '../lib/print-routing';
import type {
  AuthUser,
  MembershipSummary,
  PlanUsageSummary,
  ReceiptDocument,
  Restaurant,
  RestaurantPrinter,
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
  printReceipt: (
    doc: ReceiptDocument,
    jobType: 'INITIAL' | 'REPRINT' | 'TEST',
    options?: {
      printer?: RestaurantPrinter | null;
      forceBrowserFallback?: boolean;
      skipJobPersistence?: boolean;
    }
  ) => Promise<PrintExecutionResult>;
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
    async (
      doc: ReceiptDocument,
      jobType: 'INITIAL' | 'REPRINT' | 'TEST',
      options?: {
        printer?: RestaurantPrinter | null;
        forceBrowserFallback?: boolean;
        skipJobPersistence?: boolean;
      }
    ): Promise<PrintExecutionResult> => {
      let targetPrinter = options?.printer ?? null;
      let routeForceBrowserFallback = Boolean(options?.forceBrowserFallback);
      const skipJobPersistence = Boolean(options?.skipJobPersistence);

      if (!targetPrinter && !routeForceBrowserFallback && !skipJobPersistence) {
        try {
          const overview = await api.getPrintersOverview();
          const routingCfg = normalizePrintRoutingConfig(
            overview.routingConfig || DEFAULT_PRINT_ROUTING_CONFIG,
            {
              defaultReceiptPrinterId: overview.overview.defaultReceiptPrinter?.id ?? null,
              defaultKitchenPrinterId: overview.overview.defaultKitchenPrinter?.id ?? null,
            }
          );
          const route = resolveDeterministicPrintRoute({
            workflow: 'RECEIPT',
            printers: overview.printers,
            routingConfig: routingCfg,
          });

          if (route.status === 'DISABLED') {
            showToast(route.reason, 'info');
            return {
              outcome: 'DUPLICATE_SKIPPED',
              printJobId: null,
              message: route.reason,
            };
          }
          if (route.status === 'BLOCKED') {
            showToast(route.reason, 'error');
            return {
              outcome: 'FAILED',
              printJobId: null,
              message: route.reason,
            };
          }
          if (route.status === 'BROWSER_FALLBACK') {
            routeForceBrowserFallback = true;
          } else {
            const selectedId = route.selectedPrinterIds[0] ?? null;
            targetPrinter =
              (selectedId ? overview.printers.find((p) => p.id === selectedId) : null) ||
              overview.overview.defaultReceiptPrinter ||
              overview.printers.find((p) => p.isDefault && p.assignedRole === 'RECEIPT') ||
              null;
            if (route.usedBackup && targetPrinter) {
              showToast(`Primary receipt printer unavailable — failing over to ${targetPrinter.name}.`, 'info');
            }
          }
        } catch {
          targetPrinter = null;
        }
      }

      const result = await executeReceiptPrint({
        doc,
        jobType,
        targetPrinter,
        forceBrowserFallback: routeForceBrowserFallback,
        skipJobPersistence,
        onRenderBrowserDoc: (renderedDoc) => setPrintDoc(renderedDoc),
      });

      if (result.outcome === 'PRINTED') {
        if (result.usedFallbackBrowserPrint) {
          showToast(result.message, 'info');
        } else {
          showToast(result.message, 'success');
        }
      } else if (result.outcome === 'QUEUED_FOR_BRIDGE') {
        showToast(result.message, 'info');
      } else if (result.outcome === 'UNKNOWN' || result.outcome === 'DUPLICATE_SKIPPED') {
        showToast(result.message, 'info');
      } else {
        showToast(`${result.message} Finalized bill remains saved.`, 'error');
      }

      return result;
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
        {printDoc &&
          Array.from({
            length: Math.max(1, Math.min(5, printDoc.restaurant.printCopies ?? 1)),
          }).map((_, copyIdx) => (
            <div
              key={copyIdx}
              style={
                printDoc.restaurant.receiptPaperWidth === 'CUSTOM'
                  ? ({
                      '--receipt-custom-width-mm': String(
                        Math.max(40, Math.min(120, printDoc.restaurant.receiptCustomWidthMm ?? 80))
                      ),
                    } as CSSProperties)
                  : undefined
              }
              className={`thermal-print-copy ${
                printDoc.restaurant.receiptPaperWidth === '58mm'
                  ? 'print-width-58'
                  : printDoc.restaurant.receiptPaperWidth === 'CUSTOM'
                    ? 'print-width-custom'
                    : 'print-width-80'
              }`}
            >
              <ReceiptTemplate
                restaurant={printDoc.restaurant}
                bill={printDoc.bill}
                items={printDoc.items}
                isTestPrint={printDoc.isTestPrint}
              />
            </div>
          ))}
      </div>
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
