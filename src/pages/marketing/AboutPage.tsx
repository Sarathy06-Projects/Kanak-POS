import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Layers, ShieldCheck, Zap } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';

export function AboutPage() {
  const { user, restaurant } = useAuth();
  const primaryTo = user ? (restaurant ? '/dashboard' : '/onboarding') : '/auth?mode=signup';

  return (
    <div className="pb-20 pt-12 sm:pt-16">
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#0071E3]">
          About KANAK POS
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#1D1D1F] sm:text-5xl">
          Simple restaurant billing. Faster service. Less complexity.
        </h1>
        <p className="mt-5 text-base leading-relaxed text-[#6E6E73] sm:text-lg">
          Most Indian restaurants do not need bloated enterprise ERP modules to bill a Masala Dosa,
          split CGST and SGST accurately, or print a clean 80mm receipt. KANAK POS was built around
          what independent restaurants, cafes, bakeries, tiffin centres, and cloud kitchens actually
          need every shift.
        </p>

        <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-3">
          <div className="apple-card p-6">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0071E3]/10 text-[#0071E3]">
              <Zap className="h-5 w-5" aria-hidden="true" />
            </div>
            <h2 className="mt-4 text-base font-semibold text-[#1D1D1F]">Focused by Design</h2>
            <p className="mt-2 text-sm leading-relaxed text-[#6E6E73]">
              A clean billing workspace cashiers understand on day one, without nested configuration
              screens slowing down the counter.
            </p>
          </div>

          <div className="apple-card p-6">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#34C759]/15 text-[#17722F]">
              <Layers className="h-5 w-5" aria-hidden="true" />
            </div>
            <h2 className="mt-4 text-base font-semibold text-[#1D1D1F]">Honest Engineering</h2>
            <p className="mt-2 text-sm leading-relaxed text-[#6E6E73]">
              Server-verified integer-paise math, sequential invoice numbering, immutable bill
              snapshots, and isolated PostgreSQL Row-Level Security.
            </p>
          </div>

          <div className="apple-card p-6">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-black/5 text-[#1D1D1F]">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <h2 className="mt-4 text-base font-semibold text-[#1D1D1F]">Transparent Pricing</h2>
            <p className="mt-2 text-sm leading-relaxed text-[#6E6E73]">
              Published INR plans starting at ₹399/month (+ 18% GST) so small food businesses can
              predict expenses cleanly without surprise add-on fees.
            </p>
          </div>
        </div>

        <section className="mt-12 rounded-3xl border border-black/7 bg-white p-7 sm:p-9">
          <h2 className="text-xl font-semibold text-[#1D1D1F]">Who KANAK POS serves best</h2>
          <ul className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 text-sm text-[#1D1D1F]">
            {[
              'Independent & family-run Indian restaurants',
              'Cafes, specialty coffee bars & bakeries',
              'Tiffin centres, fast-food outlets & food stalls',
              'Highway dhabas & takeaway counters',
              'Cloud kitchens needing GST & WhatsApp bills',
              'Growing multi-outlet owners managing separate tenants',
            ].map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#17722F]" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <div className="mt-7 flex flex-wrap gap-3 border-t border-black/6 pt-6">
            <Link to={primaryTo} className="apple-btn-primary rounded-full px-6 text-sm">
              <span>{user ? 'Open KANAK POS' : 'Get Started'}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link to="/contact" className="apple-btn-secondary rounded-full px-6 text-sm">
              Contact Our Team
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
