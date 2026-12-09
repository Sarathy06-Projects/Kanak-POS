import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  LayoutGrid,
  Receipt,
  UtensilsCrossed,
  Clock3,
  Printer,
  SlidersHorizontal,
  LogOut,
  Lock,
  Unlock,
  Store,
  Menu,
  X,
  Sparkles,
  PanelLeftClose,
  PanelLeftOpen,
  CreditCard,
  BarChart3,
  Armchair,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { KanakLogo } from './KanakLogo';

const SIDEBAR_STORAGE_KEY = 'restaurantos.sidebarCollapsed';

export function Layout({ children }: { children: ReactNode }) {
  const {
    user,
    restaurant,
    memberships,
    activeRole,
    effectiveRole,
    cashierModeLocked,
    planUsage,
    toggleCashierMode,
    switchRestaurant,
    signOut,
  } = useAuth();
  const location = useLocation();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === '\\') {
        e.preventDefault();
        toggleCollapsed();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const isOwner = effectiveRole === 'OWNER';

  const navItems = [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutGrid, show: true },
    { to: '/billing', label: 'Billing Counter', icon: Receipt, show: true },
    { to: '/tables', label: 'Tables', icon: Armchair, show: true },
    { to: '/history', label: 'Bill History', icon: Clock3, show: true },
    { to: '/reports', label: 'Reports', icon: BarChart3, show: isOwner },
    { to: '/menu', label: 'Menu Management', icon: UtensilsCrossed, show: isOwner },
    // { to: '/whatsapp', label: 'WhatsApp Receipts', icon: MessageCircle, show: isOwner }
    { to: '/settings', label: 'Restaurant Profile', icon: SlidersHorizontal, show: isOwner },
    { to: '/printer', label: 'Hardware & Printers', icon: Printer, show: true },
    { to: '/pricing', label: 'Plans & Pricing', icon: CreditCard, show: isOwner },
  ].filter((item) => item.show);

  const activeNav = navItems.find(
    (n) => location.pathname === n.to || location.pathname.startsWith(`${n.to}/`)
  );

  const renderNavContent = (isCollapsedRail: boolean) => (
    <div className="flex h-full flex-col">
      {/* Brand Mark */}
      <div
        className={`flex items-center ${
          isCollapsedRail ? 'justify-center px-2 py-5' : 'px-5 pt-5 pb-4'
        }`}
      >
        <Link to="/" aria-label="KANAK POS Home" className="inline-flex items-center">
          {isCollapsedRail ? (
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#005CCC] text-xs font-bold text-white">
              KP
            </span>
          ) : (
            <KanakLogo className="h-7 w-auto" />
          )}
        </Link>
      </div>

      {!isCollapsedRail && memberships.length > 1 && (
        <div className="px-4 pb-4">
          <label className="mb-1 block px-1 text-[11px] font-semibold uppercase tracking-wider text-[#86868B]">
            Workspace
          </label>
          <div className="relative flex items-center">
            <Store className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#86868B]" />
            <select
              value={restaurant?.id || ''}
              onChange={(e) => switchRestaurant(e.target.value)}
              className="w-full rounded-xl border border-black/[0.08] bg-white py-1.5 pr-2 pl-8 text-xs font-medium text-[#1D1D1F] focus:border-[#0071E3] focus:outline-none"
            >
              {memberships.map((m) => (
                <option key={m.restaurantId} value={m.restaurantId}>
                  {m.restaurantName} ({m.role})
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* Sidebar Navigation */}
      <div className={isCollapsedRail ? 'px-2 pb-2' : 'px-3 pb-2'}>
        {!isCollapsedRail && (
          <div className="px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#86868B]">
            Workspace
          </div>
        )}
        <nav className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active =
              location.pathname === item.to || location.pathname.startsWith(`${item.to}/`);
            return (
              <Link
                key={item.to}
                to={item.to}
                title={isCollapsedRail ? item.label : undefined}
                aria-label={item.label}
                onClick={() => setMobileNavOpen(false)}
                className={`flex min-h-[42px] items-center rounded-[11px] text-[13.5px] font-medium tracking-[-0.01em] transition-all duration-150 ${
                  isCollapsedRail ? 'mx-auto w-11 justify-center px-0' : 'gap-2.5 px-3 py-2'
                } ${
                  active
                    ? 'bg-[#0071E3]/12 font-semibold text-[#0071E3]'
                    : 'text-[#3A3A3C] hover:bg-black/[0.045] hover:text-[#1D1D1F]'
                }`}
              >
                <Icon
                  className={`h-[18px] w-[18px] shrink-0 ${
                    active ? 'text-[#0071E3]' : 'text-[#6E6E73]'
                  }`}
                  strokeWidth={active ? 2.2 : 1.9}
                />
                {!isCollapsedRail && <span className="truncate">{item.label}</span>}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="flex-1" />

      {/* Sidebar Footer */}
      <div className="space-y-2 border-t border-black/[0.06] p-3">
        {activeRole === 'OWNER' && (
          <button
            type="button"
            onClick={() => toggleCashierMode(!cashierModeLocked)}
            title={
              isCollapsedRail
                ? cashierModeLocked
                  ? 'Exit Cashier Lock'
                  : 'Cashier Lock Mode'
                : undefined
            }
            aria-label={cashierModeLocked ? 'Exit Cashier Lock' : 'Cashier Lock Mode'}
            className={`flex min-h-9 w-full items-center justify-center rounded-[10px] border text-xs font-semibold transition-colors ${
              isCollapsedRail ? 'px-0' : 'gap-2 px-3 py-1.5'
            } ${
              cashierModeLocked
                ? 'border-[#FF9500]/40 bg-[#FF9500]/12 text-[#9A5300] hover:bg-[#FF9500]/20'
                : 'border-black/[0.08] bg-white text-[#3A3A3C] hover:bg-black/[0.04]'
            }`}
          >
            {cashierModeLocked ? (
              <>
                <Unlock className="h-3.5 w-3.5 shrink-0" />
                {!isCollapsedRail && <span>Exit Cashier Lock</span>}
              </>
            ) : (
              <>
                <Lock className="h-3.5 w-3.5 shrink-0" />
                {!isCollapsedRail && <span>Cashier Lock Mode</span>}
              </>
            )}
          </button>
        )}

        <div
          className={`flex items-center rounded-xl border border-black/[0.05] bg-white/80 ${
            isCollapsedRail ? 'justify-center p-1.5' : 'justify-between gap-2 px-3 py-2'
          }`}
        >
          {!isCollapsedRail && (
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-[#1D1D1F]">{user?.name}</div>
              <div className="truncate text-[11px] text-[#86868B]">{user?.email}</div>
            </div>
          )}
          <button
            type="button"
            onClick={signOut}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#6E6E73] transition-colors hover:bg-black/[0.06] hover:text-[#1D1D1F]"
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F5F5F7]">
      {/* Desktop Collapsible Translucent Sidebar */}
      <aside
        className={`hidden shrink-0 border-r border-black/[0.07] bg-[#FBFBFD]/85 backdrop-blur-xl transition-[width] duration-200 ease-out lg:block ${
          collapsed ? 'w-[74px]' : 'w-[252px]'
        }`}
      >
        <div className="sticky top-0 h-screen overflow-y-auto overflow-x-hidden">
          {renderNavContent(collapsed)}
        </div>
      </aside>

      {/* Mobile / Tablet Slide-Over Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/30 backdrop-blur-xs"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-[#FBFBFD]/95 shadow-2xl backdrop-blur-2xl">
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              className="absolute top-3 right-3 flex h-8 w-8 items-center justify-center rounded-full bg-black/[0.06] text-[#6E6E73]"
              aria-label="Close menu"
            >
              <X className="h-4 w-4" />
            </button>
            {renderNavContent(false)}
          </aside>
        </div>
      )}

      {/* Main Content Frame */}
      <div className="flex min-w-0 flex-1 flex-col overflow-x-hidden">
        {/* Sticky Translucent Toolbar */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-2 border-b border-black/[0.06] bg-[#F5F5F7]/80 px-3.5 backdrop-blur-xl sm:px-7">
          <div className="flex min-w-0 items-center gap-2.5">
            {/* Mobile drawer button */}
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-black/[0.08] bg-white text-[#1D1D1F] shadow-2xs lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>

            {/* Desktop sidebar collapse toggle */}
            <button
              type="button"
              onClick={toggleCollapsed}
              title={collapsed ? 'Expand sidebar (Ctrl+\\)' : 'Collapse sidebar (Ctrl+\\)'}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-black/[0.08] bg-white text-[#6E6E73] shadow-2xs transition-colors hover:bg-black/[0.04] hover:text-[#1D1D1F] lg:flex"
            >
              {collapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>

            <div className="flex min-w-0 items-center gap-2">
              <span className="truncate text-[14px] font-semibold tracking-[-0.015em] text-[#1D1D1F]">
                {activeNav?.label || 'KANAK POS'}
              </span>
              {cashierModeLocked && (
                <span className="hidden rounded-full bg-[#FF9500]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#9A5300] sm:inline-flex">
                  Cashier Lock
                </span>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {planUsage && !planUsage.isPaid && (
              <Link
                to={isOwner ? '/pricing' : '#'}
                onClick={(e) => {
                  if (!isOwner) e.preventDefault();
                }}
                title="Free plan includes up to 20 bills per month and 20 menu items"
                className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[11.5px] font-medium transition-colors ${
                  (planUsage.monthlyBillsLimit !== null &&
                    planUsage.monthlyBillsUsed >= planUsage.monthlyBillsLimit) ||
                  (planUsage.menuItemsLimit !== null &&
                    planUsage.menuItemsUsed >= planUsage.menuItemsLimit)
                    ? 'border-[#FF3B30]/25 bg-[#FF3B30]/[0.08] text-[#C41E15]'
                    : 'border-black/[0.08] bg-white text-[#3A3A3C] hover:border-black/20'
                }`}
              >
                <span className="hidden font-semibold text-[#1D1D1F] sm:inline">Free Plan ·</span>
                <span>
                  {planUsage.monthlyBillsUsed}/{planUsage.monthlyBillsLimit ?? 20} Bills/mo
                </span>
                <span className="hidden text-black/20 md:inline">·</span>
                <span className="hidden md:inline">
                  {planUsage.menuItemsUsed}/{planUsage.menuItemsLimit ?? 20} Menu
                </span>
              </Link>
            )}
            {isOwner && (
              <Link
                to="/pricing"
                className="kanak-shiny-btn inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold tracking-[-0.01em] text-white"
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                <span>Upgrade Plan</span>
              </Link>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1360px] flex-1 px-3.5 py-4 sm:px-7 sm:py-7">
          {children}
        </main>
      </div>
    </div>
  );
}
