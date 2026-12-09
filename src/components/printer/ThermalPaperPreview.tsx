import { useMemo } from 'react';
import { Scissors } from 'lucide-react';
import type { VirtualRenderedReceipt } from '../../lib/escpos-engine';
import { encodeCode128B, generateQrMatrix } from '../../lib/thermal-codes';

interface ThermalPaperPreviewProps {
  rendered: VirtualRenderedReceipt;
  restaurantName: string;
  logoUrl?: string | null;
  zoomPercent: number;
  fitWidth: boolean;
  darkSurface: boolean;
  showPrintableBounds: boolean;
  showCharGrid: boolean;
  showCutBoundary: boolean;
}

function QrSvg({ payload, sizePx }: { payload: string; sizePx: number }) {
  const matrix = useMemo(() => generateQrMatrix(payload), [payload]);
  const n = matrix.length;
  return (
    <svg
      width={sizePx}
      height={sizePx}
      viewBox={`0 0 ${n + 4} ${n + 4}`}
      className="mx-auto block bg-white"
      role="img"
      aria-label={`QR Code for ${payload}`}
    >
      <rect x={0} y={0} width={n + 4} height={n + 4} fill="#ffffff" />
      {matrix.map((row, r) =>
        row.map((dark, c) =>
          dark ? <rect key={`${r}_${c}`} x={c + 2} y={r + 2} width={1} height={1} fill="#000000" /> : null
        )
      )}
    </svg>
  );
}

function BarcodeSvg({ payload, widthPx }: { payload: string; widthPx: number }) {
  const encoded = useMemo(() => encodeCode128B(payload), [payload]);
  return (
    <div className="mx-auto flex flex-col items-center">
      <svg
        width={widthPx}
        height={34}
        viewBox={`0 0 ${encoded.totalModules} 34`}
        preserveAspectRatio="none"
        className="block bg-white"
        role="img"
        aria-label={`Barcode ${payload}`}
      >
        <rect x={0} y={0} width={encoded.totalModules} height={34} fill="#ffffff" />
        {encoded.bars.map((b, idx) => (
          <rect key={idx} x={b.x} y={0} width={b.w} height={34} fill="#000000" />
        ))}
      </svg>
      <span className="mt-0.5 font-mono-receipt text-[9.5px] tracking-wider text-black">
        {payload}
      </span>
    </div>
  );
}

export function ThermalPaperPreview({
  rendered,
  restaurantName,
  logoUrl,
  zoomPercent,
  fitWidth,
  darkSurface,
  showPrintableBounds,
  showCharGrid,
  showCutBoundary,
}: ThermalPaperPreviewProps) {
  const is58 = rendered.paperWidth === '58mm';
  const paperPx = is58 ? 256 : 360;
  const cols = rendered.columnsPerLine;
  const rulerNumbers = useMemo(() => {
    let out = '';
    for (let i = 1; i <= cols; i++) {
      out += i % 10 === 0 ? String(Math.floor(i / 10) % 10) : i % 5 === 0 ? '·' : ' ';
    }
    return out;
  }, [cols]);

  return (
    <div
      className={`relative flex min-h-[420px] items-start justify-center overflow-x-auto rounded-2xl border p-6 transition-colors ${
        darkSurface
          ? 'border-black/20 bg-[#1C1C1E]'
          : 'border-black/[0.08] bg-[#E8E8ED]'
      }`}
    >
      <div
        style={{
          width: fitWidth ? '100%' : `${paperPx}px`,
          maxWidth: fitWidth ? `${paperPx * 1.15}px` : undefined,
          transform: fitWidth ? undefined : `scale(${zoomPercent / 100})`,
          transformOrigin: 'top center',
        }}
        className="relative transition-transform duration-150"
      >
        {/* Thermal Roll Top Edge */}
        <div
          className="relative bg-[#FCFBF7] px-3 pt-4 pb-5 font-mono-receipt text-[#111111] shadow-[0_14px_34px_rgba(0,0,0,0.18)]"
          style={{
            borderTop: '3px solid #D1D1D6',
            fontSize: is58 ? '11px' : '11.5px',
          }}
        >
          {showPrintableBounds && (
            <div className="pointer-events-none absolute inset-y-2 right-2 left-2 border border-dashed border-[#0071E3]/45" />
          )}

          {showCharGrid && (
            <div className="mb-2 border-b border-dashed border-[#0071E3]/40 pb-1 text-[9.5px] leading-none text-[#0071E3]">
              <div className="flex justify-between font-sans text-[9px] font-semibold">
                <span>1</span>
                <span>{cols} cols ({is58 ? '48mm' : '72mm'} printable)</span>
              </div>
              <pre className="mt-0.5 overflow-hidden font-mono-receipt whitespace-pre">{rulerNumbers}</pre>
            </div>
          )}

          <div className="space-y-0.5">
            {rendered.lines.map((line) => {
              if (line.kind === 'BLANK') {
                return <div key={line.id} className="h-2.5" />;
              }

              if (line.kind === 'CUT') {
                if (!showCutBoundary) return null;
                return (
                  <div
                    key={line.id}
                    className="my-3 flex items-center gap-2 border-t border-b border-dashed border-[#C41E15]/50 py-1 text-[9.5px] font-semibold uppercase tracking-wider text-[#C41E15]"
                  >
                    <Scissors className="h-3 w-3 shrink-0" />
                    <span className="flex-1 text-center">
                      {line.cutMode === 'FULL' ? 'Full Paper Cut Boundary' : 'Partial Paper Cut Boundary'}
                    </span>
                    <Scissors className="h-3 w-3 shrink-0" />
                  </div>
                );
              }

              if (line.kind === 'LOGO') {
                return (
                  <div key={line.id} className="my-1.5 flex flex-col items-center justify-center">
                    {logoUrl ? (
                      <img
                        src={logoUrl}
                        alt={restaurantName}
                        className="max-h-11 max-w-[120px] object-contain grayscale contrast-150"
                      />
                    ) : (
                      <div className="border border-black/30 px-2.5 py-1 text-[10px] font-bold tracking-wider uppercase text-black/80">
                        {restaurantName.slice(0, 14)} · LOGO
                      </div>
                    )}
                  </div>
                );
              }

              if (line.kind === 'QR' && line.payload) {
                return (
                  <div key={line.id} className="my-2 text-center">
                    <QrSvg payload={line.payload} sizePx={is58 ? 88 : 104} />
                    <div className="mt-0.5 text-[9px] text-neutral-600">
                      Scan receipt verification QR
                    </div>
                  </div>
                );
              }

              if (line.kind === 'BARCODE' && line.payload) {
                return (
                  <div key={line.id} className="my-2 text-center">
                    <BarcodeSvg payload={line.payload} widthPx={is58 ? 175 : 225} />
                  </div>
                );
              }

              if (line.kind === 'SEPARATOR') {
                return (
                  <div
                    key={line.id}
                    className="overflow-hidden whitespace-pre leading-none text-neutral-700"
                    style={{
                      letterSpacing: `${line.charSpacing * 0.35}px`,
                    }}
                  >
                    {line.text}
                  </div>
                );
              }

              const alignCls =
                line.align === 'CENTER'
                  ? 'text-center'
                  : line.align === 'RIGHT'
                    ? 'text-right'
                    : 'text-left';
              const extraLineHeight = line.lineSpacing > 30 ? 1.2 + (line.lineSpacing - 30) * 0.025 : 1.25;

              return (
                <div
                  key={line.id}
                  className={`whitespace-pre ${alignCls} ${line.bold ? 'font-bold' : 'font-normal'} ${
                    line.underline ? 'underline underline-offset-2' : ''
                  } ${line.overflowed ? 'bg-[#FF3B30]/10 text-[#9B1C1C]' : ''}`}
                  style={{
                    lineHeight: extraLineHeight,
                    letterSpacing: `${line.charSpacing * 0.35}px`,
                    fontSize:
                      line.doubleWidth && line.doubleHeight
                        ? is58
                          ? '13.5px'
                          : '15px'
                        : line.doubleHeight
                          ? is58
                            ? '12.5px'
                            : '13.5px'
                          : undefined,
                    transform: line.doubleWidth ? 'scaleX(1.04)' : undefined,
                  }}
                >
                  {line.text}
                </div>
              );
            })}
          </div>
        </div>

        {/* Perforated Paper Tear Edge */}
        <div
          className="h-3 w-full"
          style={{
            backgroundImage:
              'linear-gradient(135deg, #FCFBF7 50%, transparent 50%), linear-gradient(225deg, #FCFBF7 50%, transparent 50%)',
            backgroundPosition: 'bottom left',
            backgroundSize: '10px 10px',
            backgroundRepeat: 'repeat-x',
          }}
        />
      </div>
    </div>
  );
}
