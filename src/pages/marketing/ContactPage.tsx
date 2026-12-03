import { Link } from 'react-router-dom';
import { ArrowRight, Mail, MessageSquare, Printer, ShieldCheck } from 'lucide-react';
import { SUPPORT_EMAIL } from '../../lib/seo';

export function ContactPage() {
  return (
    <div className="pb-20 pt-12 sm:pt-16">
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#0071E3]">
          Contact &amp; Support
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#1D1D1F] sm:text-5xl">
          Need help getting your restaurant counter live?
        </h1>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-[#6E6E73] sm:text-lg">
          Reach out directly for onboarding help, 58mm/80mm thermal printer setup tips, GST mode
          questions, or WhatsApp Business API connection guidance.
        </p>

        <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="apple-card p-7">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0071E3]/10 text-[#0071E3]">
              <Mail className="h-5 w-5" aria-hidden="true" />
            </div>
            <h2 className="mt-4 text-lg font-semibold text-[#1D1D1F]">Email Support</h2>
            <p className="mt-2 text-sm leading-relaxed text-[#6E6E73]">
              For onboarding assistance, plan billing, or technical troubleshooting, write to our
              engineering and support desk directly.
            </p>
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-[#0071E3] hover:underline"
            >
              <span>{SUPPORT_EMAIL}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>

          <div className="apple-card p-7">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#34C759]/15 text-[#17722F]">
              <MessageSquare className="h-5 w-5" aria-hidden="true" />
            </div>
            <h2 className="mt-4 text-lg font-semibold text-[#1D1D1F]">Self-Serve Setup in Minutes</h2>
            <p className="mt-2 text-sm leading-relaxed text-[#6E6E73]">
              Create your restaurant workspace directly, seed starter menu items if needed, and
              preview your thermal bill layout right inside the app.
            </p>
            <div className="mt-5 flex flex-wrap gap-2.5">
              <Link to="/auth?mode=signup" className="apple-btn-primary rounded-full px-5 text-xs">
                Get Started
              </Link>
              <Link to="/pricing" className="apple-btn-secondary rounded-full px-5 text-xs">
                View Pricing
              </Link>
            </div>
          </div>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Link
            to="/restaurant-billing-software-with-printer"
            className="apple-card flex items-center gap-3 p-5 hover:border-[#0071E3]/35"
          >
            <Printer className="h-5 w-5 shrink-0 text-[#0071E3]" aria-hidden="true" />
            <div>
              <div className="text-sm font-semibold text-[#1D1D1F]">Thermal Printer Guides</div>
              <div className="text-xs text-[#6E6E73]">58mm &amp; 80mm browser print setup</div>
            </div>
          </Link>

          <Link
            to="/security"
            className="apple-card flex items-center gap-3 p-5 hover:border-[#0071E3]/35"
          >
            <ShieldCheck className="h-5 w-5 shrink-0 text-[#17722F]" aria-hidden="true" />
            <div>
              <div className="text-sm font-semibold text-[#1D1D1F]">Security &amp; Data Isolation</div>
              <div className="text-xs text-[#6E6E73]">How KANAK POS secures outlet records</div>
            </div>
          </Link>
        </div>
      </div>
    </div>
  );
}
