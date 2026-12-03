import { useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, X, ArrowRight, Mail, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { trackEvent } from '../../lib/analytics';
import { SUPPORT_EMAIL } from '../../lib/seo';
import { KanakLogo } from '../KanakLogo';

const NAV_LINKS = [
  { to: '/restaurant-billing-software-india', label: 'Billing Software' },
  { to: '/features', label: 'Features' },
  { to: '/pricing', label: 'Pricing' },
  { to: '/blog', label: 'Blog' },
  { to: '/about', label: 'About' },
] as const;

export function SiteLayout({ children }: { children: ReactNode }) {
  const location = useLocation();
  const { user, restaurant } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const primaryDestination = user ? (restaurant ? '/dashboard' : '/onboarding') : '/auth?mode=signup';
  const primaryLabel = user ? (restaurant ? 'Open Dashboard' : 'Complete Setup') : 'Get Started';

  return (
    <div className="flex min-h-screen flex-col bg-[#F5F5F7] text-[#1D1D1F]">
      {/* Translucent Sticky Apple Header */}
      <header className="sticky top-0 z-30 border-b border-black/[0.07] bg-[#F5F5F7]/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link
            to="/"
            aria-label="KANAK POS Home"
            className="flex items-center py-1 rounded-lg focus-visible:ring-4 focus-visible:ring-[#0071E3]/25 focus-visible:outline-none"
          >
            <KanakLogo className="h-[22px] w-auto sm:h-6" />
          </Link>

          <nav aria-label="Primary navigation" className="hidden items-center gap-1 lg:flex">
            {NAV_LINKS.map((item) => {
              const active =
                location.pathname === item.to ||
                (item.to === '/blog' && location.pathname.startsWith('/blog/'));
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`rounded-full px-3.5 py-2 text-[13.5px] font-medium transition-colors ${
                    active
                      ? 'bg-black/[0.06] font-semibold text-[#1D1D1F]'
                      : 'text-[#6E6E73] hover:bg-black/[0.04] hover:text-[#1D1D1F]'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="hidden items-center gap-2.5 lg:flex">
            {!user && (
              <Link
                to="/auth"
                onClick={() =>
                  trackEvent('cta_click', { label: 'header_signin', source: location.pathname })
                }
                className="apple-btn-secondary min-h-9 rounded-full px-4 text-xs"
              >
                Sign In
              </Link>
            )}
            <Link
              to={primaryDestination}
              onClick={() =>
                trackEvent('cta_click', { label: 'header_get_started', source: location.pathname })
              }
              className="apple-btn-primary min-h-9 rounded-full px-4 text-xs"
            >
              {primaryLabel}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-black/[0.08] bg-white text-[#1D1D1F] lg:hidden"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>

        {/* Mobile Nav Drawer */}
        {mobileMenuOpen && (
          <div className="border-t border-black/[0.06] bg-white px-4 py-4 lg:hidden">
            <nav aria-label="Mobile navigation" className="space-y-1">
              {NAV_LINKS.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`block rounded-xl px-3.5 py-2.5 text-sm font-medium ${
                    location.pathname === item.to
                      ? 'bg-[#0071E3]/10 font-semibold text-[#0071E3]'
                      : 'text-[#1D1D1F] hover:bg-[#F5F5F7]'
                  }`}
                >
                  {item.label}
                </Link>
              ))}
              <Link
                to="/contact"
                onClick={() => setMobileMenuOpen(false)}
                className="block rounded-xl px-3.5 py-2.5 text-sm font-medium text-[#1D1D1F] hover:bg-[#F5F5F7]"
              >
                Contact
              </Link>
            </nav>
            <div
              className={`mt-4 grid gap-2.5 border-t border-black/[0.06] pt-4 ${
                user ? 'grid-cols-1' : 'grid-cols-2'
              }`}
            >
              {!user && (
                <Link
                  to="/auth"
                  onClick={() => setMobileMenuOpen(false)}
                  className="apple-btn-secondary min-h-10 rounded-full text-xs"
                >
                  Sign In
                </Link>
              )}
              <Link
                to={primaryDestination}
                onClick={() => setMobileMenuOpen(false)}
                className="apple-btn-primary min-h-10 rounded-full text-xs"
              >
                {primaryLabel}
              </Link>
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">{children}</main>

      {/* Structured SEO Footer */}
      <footer className="border-t border-black/[0.08] bg-white">
        <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
          <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-3">
              <Link to="/" aria-label="KANAK POS Home" className="inline-flex items-center">
                <KanakLogo className="h-5 w-auto" />
              </Link>
              <p className="text-xs leading-relaxed text-[#6E6E73]">
                Simple restaurant billing. Faster service. Less complexity. Built for Indian
                restaurants, cafes, bakeries, and cloud kitchens.
              </p>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-[#34C759]/12 px-2.5 py-1 text-[11px] font-semibold text-[#17722F]">
                <ShieldCheck className="h-3.5 w-3.5" />
                GST-ready · Multi-tenant PostgreSQL
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#86868B]">
                Solutions
              </h3>
              <ul className="mt-3 space-y-2 text-xs text-[#3A3A3C]">
                <li>
                  <Link to="/restaurant-billing-software-india" className="hover:text-[#0071E3]">
                    Restaurant Billing Software India
                  </Link>
                </li>
                <li>
                  <Link to="/restaurant-pos-software" className="hover:text-[#0071E3]">
                    Restaurant POS Software
                  </Link>
                </li>
                <li>
                  <Link to="/cafe-billing-software" className="hover:text-[#0071E3]">
                    Cafe Billing Software
                  </Link>
                </li>
                <li>
                  <Link to="/small-restaurant-billing-software" className="hover:text-[#0071E3]">
                    Small Restaurant Billing Software
                  </Link>
                </li>
                <li>
                  <Link
                    to="/restaurant-billing-software-with-printer"
                    className="hover:text-[#0071E3]"
                  >
                    Billing Software with Printer
                  </Link>
                </li>
                <li>
                  <Link to="/restaurant-menu-management" className="hover:text-[#0071E3]">
                    Restaurant Menu Management
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#86868B]">
                Product &amp; Company
              </h3>
              <ul className="mt-3 space-y-2 text-xs text-[#3A3A3C]">
                <li>
                  <Link to="/features" className="hover:text-[#0071E3]">
                    Features &amp; Workflow
                  </Link>
                </li>
                <li>
                  <Link to="/pricing" className="hover:text-[#0071E3]">
                    Plans &amp; Pricing
                  </Link>
                </li>
                <li>
                  <Link to="/whatsapp-receipts" className="hover:text-[#0071E3]">
                    WhatsApp Bill Delivery
                  </Link>
                </li>
                <li>
                  <Link to="/blog" className="hover:text-[#0071E3]">
                    Restaurant Billing Blog
                  </Link>
                </li>
                <li>
                  <Link to="/about" className="hover:text-[#0071E3]">
                    About KANAK POS
                  </Link>
                </li>
                <li>
                  <Link to="/contact" className="hover:text-[#0071E3]">
                    Contact &amp; Support
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#86868B]">
                Trust &amp; Access
              </h3>
              <ul className="mt-3 space-y-2 text-xs text-[#3A3A3C]">
                <li>
                  <Link to="/security" className="hover:text-[#0071E3]">
                    Security &amp; Data Isolation
                  </Link>
                </li>
                <li>
                  <Link to="/privacy" className="hover:text-[#0071E3]">
                    Privacy Policy
                  </Link>
                </li>
                <li>
                  <Link to="/terms" className="hover:text-[#0071E3]">
                    Terms of Service
                  </Link>
                </li>
                <li>
                  <Link to={user ? primaryDestination : '/auth'} className="hover:text-[#0071E3]">
                    {user ? primaryLabel : 'Sign In / Create Account'}
                  </Link>
                </li>
                <li className="pt-1">
                  <a
                    href={`mailto:${SUPPORT_EMAIL}`}
                    className="inline-flex items-center gap-1.5 font-semibold text-[#0071E3] hover:underline"
                  >
                    <Mail className="h-3.5 w-3.5" />
                    {SUPPORT_EMAIL}
                  </a>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-10 flex flex-col items-start justify-between gap-3 border-t border-black/[0.06] pt-6 text-xs text-[#86868B] sm:flex-row sm:items-center">
            <p>© {new Date().getFullYear()} KANAK POS. Built for Indian restaurants.</p>
            <p>All listed subscription prices are exclusive of 18% GST.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
