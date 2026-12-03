import { Link } from 'react-router-dom';
import { ArrowLeft, Search } from 'lucide-react';

export function NotFoundPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-24 text-center sm:px-6">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0071E3]/10 text-[#0071E3]">
        <Search className="h-6 w-6" aria-hidden="true" />
      </div>
      <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-[#86868B]">Error 404</p>
      <h1 className="mt-1 text-3xl font-bold tracking-tight text-[#1D1D1F]">Page not found</h1>
      <p className="mt-3 text-sm leading-relaxed text-[#6E6E73]">
        The page you requested could not be found. Explore our core restaurant billing software
        pages below or sign in to your outlet workspace.
      </p>

      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <Link to="/" className="apple-btn-primary rounded-full px-6 text-xs">
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to KANAK POS Home
        </Link>
        <Link to="/pricing" className="apple-btn-secondary rounded-full px-6 text-xs">
          View Pricing
        </Link>
        <Link to="/auth" className="apple-btn-secondary rounded-full px-6 text-xs">
          Sign In
        </Link>
      </div>
    </div>
  );
}
