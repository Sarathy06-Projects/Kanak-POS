import { useMemo, useState } from 'react';
import { Minus, Plus, Printer, CheckCircle2 } from 'lucide-react';

interface DemoItem {
  id: string;
  name: string;
  category: string;
  pricePaise: number;
}

const DEMO_MENU: readonly DemoItem[] = [
  { id: 'dosa', name: 'Masala Dosa', category: 'Breakfast', pricePaise: 9000 },
  { id: 'idli', name: 'Idli Vada Combo', category: 'Breakfast', pricePaise: 7000 },
  { id: 'pbm', name: 'Paneer Butter Masala', category: 'Main Course', pricePaise: 24000 },
  { id: 'naan', name: 'Butter Naan', category: 'Main Course', pricePaise: 5000 },
  { id: 'coffee', name: 'Filter Coffee', category: 'Beverages', pricePaise: 4000 },
  { id: 'chai', name: 'Masala Chai', category: 'Beverages', pricePaise: 3000 },
];

function formatInr(paise: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(paise / 100);
}

export function InteractiveBillingDemo() {
  const [quantities, setQuantities] = useState<Record<string, number>>({
    dosa: 2,
    coffee: 1,
  });
  const [paperWidth, setPaperWidth] = useState<'58mm' | '80mm'>('80mm');
  const [payment, setPayment] = useState<'UPI' | 'CASH' | 'CARD'>('UPI');

  const cartLines = useMemo(() => {
    return DEMO_MENU.filter((m) => (quantities[m.id] || 0) > 0).map((m) => {
      const qty = quantities[m.id] || 0;
      return {
        ...m,
        qty,
        lineTotalPaise: m.pricePaise * qty,
      };
    });
  }, [quantities]);

  const totals = useMemo(() => {
    const subtotal = cartLines.reduce((sum, l) => sum + l.lineTotalPaise, 0);
    // 5% GST (2.5% CGST + 2.5% SGST) in integer paise
    const tax = Math.round((subtotal * 500) / 10_000);
    const cgst = Math.floor(tax / 2);
    const sgst = tax - cgst;
    return {
      subtotal,
      cgst,
      sgst,
      grandTotal: subtotal + tax,
    };
  }, [cartLines]);

  const updateQty = (id: string, delta: number) => {
    setQuantities((prev) => {
      const next = Math.max(0, (prev[id] || 0) + delta);
      return { ...prev, [id]: next };
    });
  };

  return (
    <div className="apple-card overflow-hidden">
      {/* Window Chrome Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] bg-[#FBFBFD] px-5 py-3">
        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-[#FF5F57]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#FEBC2E]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#28C840]" />
          <span className="ml-2 text-xs font-semibold text-[#6E6E73]">
            Interactive Counter Preview — Try tapping menu items
          </span>
        </div>

        <div className="flex items-center gap-1.5 rounded-lg bg-black/[0.05] p-0.5 text-[11px] font-semibold">
          {(['58mm', '80mm'] as const).map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => setPaperWidth(w)}
              className={`rounded-md px-2.5 py-1 transition-colors ${
                paperWidth === w
                  ? 'bg-white text-[#1D1D1F] shadow-2xs'
                  : 'text-[#6E6E73] hover:text-[#1D1D1F]'
              }`}
            >
              {w} Receipt
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-6 p-5 lg:grid-cols-12 lg:p-6">
        {/* Left: Touch Menu Tiles */}
        <div className="space-y-4 lg:col-span-7">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#86868B]">
              1. Tap Items to Add
            </span>
            <div className="flex gap-1 rounded-lg bg-black/[0.05] p-0.5 text-[11px] font-semibold">
              {(['UPI', 'CASH', 'CARD'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setPayment(m)}
                  className={`rounded-md px-2.5 py-1 ${
                    payment === m ? 'bg-white text-[#1D1D1F] shadow-2xs' : 'text-[#6E6E73]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {DEMO_MENU.map((item) => {
              const qty = quantities[item.id] || 0;
              return (
                <div
                  key={item.id}
                  className={`flex flex-col justify-between rounded-2xl border p-3 transition-all ${
                    qty > 0
                      ? 'border-[#0071E3] bg-[#0071E3]/[0.05]'
                      : 'border-black/[0.08] bg-white'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => updateQty(item.id, 1)}
                    className="text-left focus-visible:outline-none"
                  >
                    <div className="text-[11px] font-medium text-[#86868B]">{item.category}</div>
                    <div className="mt-0.5 text-[13.5px] font-semibold text-[#1D1D1F]">
                      {item.name}
                    </div>
                  </button>
                  <div className="mt-3 flex items-center justify-between gap-1">
                    <span className="font-mono-receipt text-xs font-semibold text-[#0071E3]">
                      {formatInr(item.pricePaise)}
                    </span>
                    <div className="flex items-center gap-1">
                      {qty > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={() => updateQty(item.id, -1)}
                            aria-label={`Remove one ${item.name}`}
                            className="flex h-6 w-6 items-center justify-center rounded-full border border-black/10 bg-white text-[#1D1D1F] hover:bg-[#F5F5F7]"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="w-4 text-center font-mono-receipt text-xs font-bold">
                            {qty}
                          </span>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => updateQty(item.id, 1)}
                        aria-label={`Add one ${item.name}`}
                        className="flex h-6 w-6 items-center justify-center rounded-full bg-[#0071E3] text-white hover:bg-[#0077ED]"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-4 rounded-xl bg-[#F5F5F7] px-4 py-2.5 text-xs text-[#6E6E73]">
            <span className="inline-flex items-center gap-1.5 font-medium text-[#1D1D1F]">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#34C759]" />
              Integer-paise server calculation
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium text-[#1D1D1F]">
              <Printer className="h-3.5 w-3.5 text-[#0071E3]" />
              Exact {paperWidth} thermal layout
            </span>
          </div>
        </div>

        {/* Right: Live Thermal Receipt Output */}
        <div className="flex items-center justify-center rounded-2xl bg-[#E8E8ED] p-4 lg:col-span-5">
          <div
            className={`font-mono-receipt max-w-full overflow-hidden border border-black/[0.08] bg-white p-3.5 text-black shadow-sm transition-all ${
              paperWidth === '58mm' ? 'w-[220px] text-[10.5px]' : 'w-[296px] text-[11.5px]'
            }`}
          >
            <div className="text-center">
              <div className="font-bold uppercase tracking-wide">KANAK SPICE KITCHEN</div>
              <div className="text-[10px] text-neutral-600">Indiranagar, Bengaluru</div>
              <div className="text-[10px] font-semibold">GSTIN: 29ABCDE1234F1Z5</div>
            </div>

            <div className="my-2 border-t border-dashed border-black" />
            <div className="flex justify-between text-[10.5px]">
              <span>Bill No:</span>
              <span className="font-bold">INV-0042</span>
            </div>
            <div className="my-2 border-t border-dashed border-black" />

            {cartLines.length === 0 ? (
              <div className="py-4 text-center text-[10.5px] text-neutral-500">
                Tap an item on the left to preview receipt
              </div>
            ) : (
              <div className="space-y-1.5">
                {cartLines.map((line) => (
                  <div key={line.id}>
                    <div className="font-medium">{line.name}</div>
                    <div className="flex justify-between tabular-nums text-neutral-700">
                      <span>
                        {line.qty} × {(line.pricePaise / 100).toFixed(2)}
                      </span>
                      <span className="font-semibold text-black">
                        {(line.lineTotalPaise / 100).toFixed(2)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="my-2 border-t border-dashed border-black" />
            <div className="space-y-0.5 tabular-nums">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>{formatInr(totals.subtotal)}</span>
              </div>
              <div className="flex justify-between text-neutral-700">
                <span>CGST (2.5%)</span>
                <span>{formatInr(totals.cgst)}</span>
              </div>
              <div className="flex justify-between text-neutral-700">
                <span>SGST (2.5%)</span>
                <span>{formatInr(totals.sgst)}</span>
              </div>
            </div>
            <div className="my-1.5 border-t border-black" />
            <div className="flex justify-between text-xs font-bold tabular-nums">
              <span>GRAND TOTAL</span>
              <span>{formatInr(totals.grandTotal)}</span>
            </div>
            <div className="mt-1 flex justify-between text-[10.5px]">
              <span>Payment:</span>
              <span className="font-semibold">{payment}</span>
            </div>
            <div className="my-2 border-t border-dashed border-black" />
            <div className="text-center text-[10px]">Thank you for dining with us!</div>
          </div>
        </div>
      </div>
    </div>
  );
}
