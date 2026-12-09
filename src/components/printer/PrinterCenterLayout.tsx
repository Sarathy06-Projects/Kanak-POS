import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Activity,
  FileText,
  GitBranch,
  LayoutDashboard,
  Plus,
  Printer,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';

interface PrinterCenterLayoutProps {
  title: string;
  subtitle: string;
  onAddPrinter?: () => void;
  actions?: ReactNode;
  children: ReactNode;
}

const PRIMARY_TABS = [
  { to: '/printer', label: 'Overview', icon: LayoutDashboard, exact: true },
  { to: '/printer/devices', label: 'Printers', icon: Printer, exact: false },
  { to: '/printer/routing', label: 'Print Routing', icon: GitBranch, exact: false },
  { to: '/printer/templates', label: 'Receipt & KOT Templates', icon: FileText, exact: false },
  { to: '/printer/activity', label: 'Print Activity', icon: Activity, exact: false },
] as const;

export function PrinterCenterLayout({
  title,
  subtitle,
  onAddPrinter,
  actions,
  children,
}: PrinterCenterLayoutProps) {
  const { effectiveRole } = useAuth();
  const location = useLocation();
  const isOwner = effectiveRole === 'OWNER';

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#86868B]">
            Hardware &amp; Printers
          </div>
          <h1 className="mt-0.5 text-[24px] font-bold tracking-[-0.025em] text-[#1D1D1F]">
            {title}
          </h1>
          <p className="mt-0.5 text-[13px] text-[#6E6E73]">{subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {actions}
          {isOwner && onAddPrinter && (
            <button type="button" onClick={onAddPrinter} className="apple-btn-primary">
              <Plus className="h-4 w-4" />
              Add Printer
            </button>
          )}
        </div>
      </div>

      {/* Sub-Navigation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.08] pb-3">
        <nav
          aria-label="Printer Management Center sections"
          className="flex flex-wrap items-center gap-1.5"
        >
          {PRIMARY_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = tab.exact
              ? location.pathname === tab.to
              : location.pathname === tab.to || location.pathname.startsWith(`${tab.to}/`);
            return (
              <Link
                key={tab.to}
                to={tab.to}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-[#1D1D1F] text-white'
                    : 'text-[#3A3A3C] hover:bg-black/[0.05] hover:text-[#1D1D1F]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </Link>
            );
          })}
        </nav>
      </div>

      {children}
    </div>
  );
}
