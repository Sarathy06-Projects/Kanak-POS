import { SUPPORT_EMAIL } from '../../lib/seo';

export function PrivacyPage() {
  return (
    <div className="pb-20 pt-12 sm:pt-16">
      <article className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#0071E3]">Legal</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#1D1D1F] sm:text-4xl">
          Privacy Policy
        </h1>
        <p className="mt-2 text-sm text-[#86868B]">Effective Date: December 2026</p>

        <div className="mt-8 space-y-6 rounded-3xl border border-black/7 bg-white p-7 text-sm leading-relaxed text-[#6E6E73] sm:p-9">
          <section>
            <h2 className="text-base font-semibold text-[#1D1D1F]">1. Information We Collect</h2>
            <p className="mt-2">
              Kanak POS stores account registration details (name, email, restaurant name, GSTIN,
              and outlet address), menu items, generated invoices, and optional customer phone
              numbers entered by your staff when sending digital WhatsApp receipts.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-[#1D1D1F]">
              2. Tenant Ownership &amp; Data Isolation
            </h2>
            <p className="mt-2">
              All operational records inside Kanak POS are isolated per tenant using database
              row-level security. We do not sell, rent, or cross-share customer phone numbers or
              restaurant sales data with competing restaurants or advertisers.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-[#1D1D1F]">
              3. WhatsApp Business Credentials
            </h2>
            <p className="mt-2">
              If you connect your restaurant’s WhatsApp Business Account via Meta Embedded Signup,
              access credentials and webhook identifiers are used strictly to send bill notifications
              and display delivery status inside your account.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-[#1D1D1F]">4. Contact &amp; Data Requests</h2>
            <p className="mt-2">
              For privacy questions, export requests, or account deletion inquiries, email{' '}
              <a href={`mailto:${SUPPORT_EMAIL}`} className="text-[#0071E3] hover:underline">
                {SUPPORT_EMAIL}
              </a>
              .
            </p>
          </section>
        </div>
      </article>
    </div>
  );
}

export function TermsPage() {
  return (
    <div className="pb-20 pt-12 sm:pt-16">
      <article className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#0071E3]">Legal</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#1D1D1F] sm:text-4xl">
          Terms of Service
        </h1>
        <p className="mt-2 text-sm text-[#86868B]">Effective Date: December 2026</p>

        <div className="mt-8 space-y-6 rounded-3xl border border-black/7 bg-white p-7 text-sm leading-relaxed text-[#6E6E73] sm:p-9">
          <section>
            <h2 className="text-base font-semibold text-[#1D1D1F]">1. Service Scope</h2>
            <p className="mt-2">
              Kanak POS provides cloud software for restaurant menu management, counter billing,
              thermal receipt formatting, sales summaries, and optional WhatsApp receipt dispatch
              using your connected WhatsApp Business Account.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-[#1D1D1F]">2. Subscriptions &amp; GST</h2>
            <p className="mt-2">
              Plans are offered as Kanak Basic (₹399/month or ₹3,990/year) and Kanak Growth
              (₹599/month or ₹5,990/year). Listed subscription prices are exclusive of GST.
              Applicable 18% GST is calculated and displayed prior to payment at checkout.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-[#1D1D1F]">3. Merchant Responsibilities</h2>
            <p className="mt-2">
              Outlets are responsible for verifying their configured GSTIN, FSSAI registration
              details, item tax rates, and obtaining appropriate customer consent before dispatching
              digital receipts on WhatsApp.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-[#1D1D1F]">4. Support</h2>
            <p className="mt-2">
              Questions regarding subscriptions or terms can be sent to{' '}
              <a href={`mailto:${SUPPORT_EMAIL}`} className="text-[#0071E3] hover:underline">
                {SUPPORT_EMAIL}
              </a>
              .
            </p>
          </section>
        </div>
      </article>
    </div>
  );
}
