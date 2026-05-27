import React from 'react';
import { formatRupiah } from '../utils/formatter';
import { TrendingUp, HelpCircle } from 'lucide-react';

interface BreakdownItem {
  name: string;
  amount: number;
  color: string;
}

interface HPPBreakdownVisualProps {
  items: BreakdownItem[];
  totalCost: number;
  unitHpp: number;
  sellingPrice: number;
  profitPerUnit: number;
  isPricingStrategyEnabled?: boolean;
}

export default function HPPBreakdownVisual({
  items,
  totalCost,
  unitHpp,
  sellingPrice,
  profitPerUnit,
  isPricingStrategyEnabled = true,
}: HPPBreakdownVisualProps) {
  const [activeIndex, setActiveIndex] = React.useState<number | null>(null);

  const nonzeroItems = items.filter(item => item.amount > 0);
  const aggregateCost = nonzeroItems.reduce((acc, curr) => acc + curr.amount, 0);

  return (
    <div className="space-y-6">
      {/* Cost Contribution Breakdown */}
      <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-xs space-y-5">
        <h3 className="font-semibold text-slate-800 text-sm md:text-base flex items-center justify-between">
          <span>Struktur Kontribusi Biaya</span>
          <span className="text-xs text-slate-400 font-normal">Proporsi Pengeluaran</span>
        </h3>

        {aggregateCost > 0 ? (
          <div className="flex flex-col md:flex-row items-center justify-center gap-6 md:gap-8 py-3">
            {/* Circular Donut Chart Block */}
            <div className="relative w-40 h-40 shrink-0 flex items-center justify-center">
              <svg className="w-full h-full transform -rotate-90" viewBox="0 0 120 120">
                {/* Background track */}
                <circle
                  cx="60"
                  cy="60"
                  r="45"
                  fill="transparent"
                  stroke="#f1f5f9"
                  strokeWidth="15"
                />
                {(() => {
                  let accumulatedCircumference = 0;
                  const radius = 45;
                  const circumference = 2 * Math.PI * radius; // ~282.74

                  return nonzeroItems.map((item, idx) => {
                    const percentage = item.amount / aggregateCost;
                    const strokeLength = percentage * circumference;
                    const strokeOffset = -accumulatedCircumference;
                    accumulatedCircumference += strokeLength;

                    // Map background color classes to concrete fill colors
                    const colorMap: Record<string, string> = {
                      'bg-indigo-500': '#6366f1',
                      'bg-emerald-500': '#10b981',
                      'bg-amber-500': '#f59e0b',
                    };
                    const strokeColor = colorMap[item.color] || '#cbd5e1';

                    const isHovered = activeIndex === idx;

                    return (
                      <circle
                        key={idx}
                        cx="60"
                        cy="60"
                        r={radius}
                        fill="transparent"
                        stroke={strokeColor}
                        strokeWidth={isHovered ? 19 : 15}
                        strokeDasharray={`${strokeLength} ${circumference - strokeLength}`}
                        strokeDashoffset={strokeOffset}
                        className="transition-all duration-300 ease-out cursor-pointer origin-center"
                        onMouseEnter={() => setActiveIndex(idx)}
                        onMouseLeave={() => setActiveIndex(null)}
                      />
                    );
                  });
                })()}
              </svg>

              {/* Central Details readout (Donut Hole text) */}
              <div 
                className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center px-4"
                aria-live="polite"
              >
                {activeIndex !== null ? (
                  <>
                    <span className="text-[9px] uppercase tracking-wider font-extrabold text-slate-400 block truncate max-w-full">
                      {nonzeroItems[activeIndex].name}
                    </span>
                    <span className="text-sm font-black text-slate-800 block leading-tight font-mono">
                      {Math.max(0, (nonzeroItems[activeIndex].amount / aggregateCost) * 100).toFixed(1)}%
                    </span>
                    <span className="text-[10px] font-bold text-slate-500 block truncate max-w-full">
                      {formatRupiah(nonzeroItems[activeIndex].amount)}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="text-[9px] uppercase tracking-wider font-black text-indigo-500 block">
                      TOTAL HPP
                    </span>
                    <span className="text-xs sm:text-sm font-black text-slate-800 block font-mono leading-tight">
                      {formatRupiah(aggregateCost)}
                    </span>
                    <span className="text-[9px] font-semibold text-slate-400 block">
                      Per Batch
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* Legend layout */}
            <div className="flex-1 w-full space-y-2.5">
              {items.map((item, idx) => {
                const percentage = aggregateCost > 0 ? (item.amount / aggregateCost) * 100 : 0;
                const nonzeroIdx = nonzeroItems.findIndex(i => i.name === item.name);
                const isHovered = activeIndex !== null && nonzeroIdx === activeIndex;

                const colorMap: Record<string, { indicator: string; bg: string; text: string }> = {
                  'bg-indigo-500': { indicator: 'bg-indigo-500 ring-indigo-300', bg: 'bg-indigo-50/70 border-indigo-150', text: 'text-indigo-950 font-extrabold' },
                  'bg-emerald-500': { indicator: 'bg-emerald-500 ring-emerald-300', bg: 'bg-emerald-50/70 border-emerald-150', text: 'text-emerald-950 font-extrabold' },
                  'bg-amber-500': { indicator: 'bg-amber-500 ring-amber-300', bg: 'bg-amber-50/70 border-amber-150', text: 'text-amber-950 font-extrabold' },
                };
                const spec = colorMap[item.color] || { indicator: 'bg-slate-500 ring-slate-100', bg: 'bg-slate-50 border-slate-200', text: 'text-slate-800' };

                return (
                  <div
                    key={idx}
                    onMouseEnter={() => nonzeroIdx !== -1 && setActiveIndex(nonzeroIdx)}
                    onMouseLeave={() => setActiveIndex(null)}
                    className={`flex items-center justify-between p-2.5 rounded-xl border transition-all duration-200 cursor-pointer ${
                      isHovered 
                        ? `${spec.bg} shadow-xs translate-x-1.5` 
                        : 'bg-white border-slate-100/60 hover:bg-slate-50/80 hover:border-slate-200/60'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className={`w-3 h-3 rounded-full shrink-0 ring-4 ring-offset-0 transition-transform ${isHovered ? 'scale-110' : ''} ${spec.indicator}`} />
                      <div className="min-w-0 leading-tight">
                        <span className="text-[11px] font-semibold text-slate-500 block truncate">
                          {item.name}
                        </span>
                        <span className={`text-xs block font-mono ${isHovered ? spec.text : 'text-slate-700 font-bold'}`}>
                          {formatRupiah(item.amount)}
                        </span>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="text-[10px] font-black text-slate-400 font-mono block bg-slate-50/10 border border-slate-200/40 px-1.5 py-0.5 rounded-md">
                        {percentage.toFixed(1)}%
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="py-8 text-center text-slate-400 text-xs">
            Isi nominal biaya di form sebelah kiri untuk melihat diagram kontribusi.
          </div>
        )}
      </div>

      {/* Safety Buffer Composition: Cost vs Buffer Margin */}
      {isPricingStrategyEnabled && sellingPrice > 0 && (
        <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-xs space-y-4">
          <h3 className="font-semibold text-slate-800 text-sm md:text-base flex items-center justify-between">
            <span>Struktur HPP + Buffer Toleransi</span>
            <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
              profitPerUnit > 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-50 text-slate-600'
            }`}>
              {profitPerUnit > 0 ? 'Safety Buffer Aktif' : 'HPP Murni Tanpa Buffer'}
            </span>
          </h3>

          <div className="space-y-3">
            {/* Visual breakdown bar */}
            <div className="h-6 w-full rounded-xl overflow-hidden flex bg-slate-100 border border-slate-200">
              <div 
                className="bg-indigo-500 h-full flex items-center justify-center transition-all duration-300" 
                style={{ width: `${Math.min(100, (unitHpp / sellingPrice) * 100)}%` }}
              >
                {unitHpp / sellingPrice > 0.15 && (
                  <span className="text-[10px] sm:text-xs font-bold text-white tracking-wider">
                    HPP Murni ({((unitHpp / sellingPrice) * 100).toFixed(0)}%)
                  </span>
                )}
              </div>
              <div 
                className="bg-emerald-500 h-full flex items-center justify-center transition-all duration-300"
                style={{ width: `${Math.max(0, 100 - (unitHpp / sellingPrice) * 100)}%` }}
              >
                {1 - unitHpp / sellingPrice > 0.15 && (
                  <span className="text-[10px] sm:text-xs font-bold text-white tracking-wider">
                    Buffer Jaga-jaga ({((1 - unitHpp / sellingPrice) * 100).toFixed(0)}%)
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 pt-2">
              <div className="p-3 bg-indigo-50/50 rounded-xl border border-indigo-100/50">
                <span className="text-[11px] text-indigo-600 block font-medium uppercase tracking-wider">HPP Pokok Murni</span>
                <span className="text-base font-extrabold text-indigo-900 block mt-0.5">{formatRupiah(unitHpp)}</span>
                <span className="text-[10px] text-indigo-500 block font-mono">{((unitHpp / sellingPrice) * 100).toFixed(1)}% dari HPP Aman</span>
              </div>
              <div className="p-3 bg-emerald-50/50 rounded-xl border border-emerald-100/50">
                <span className="text-[11px] text-emerald-600 block font-medium uppercase tracking-wider">Buffer Toleransi</span>
                <span className="text-base font-extrabold text-emerald-900 block mt-0.5">+{formatRupiah(profitPerUnit)}</span>
                <span className="text-[10px] text-emerald-500 block font-mono">Antisipasi kenaikan harga / salah hitung</span>
              </div>
            </div>

            {profitPerUnit > 0 ? (
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/50 flex justify-between items-center text-xs">
                <div className="flex items-center gap-1.5 text-slate-500">
                  <TrendingUp className="w-4 h-4 text-emerald-600" />
                  <span>Total Markup Toleransi HPP :</span>
                </div>
                <span className="font-bold font-mono text-slate-700">
                  +{((profitPerUnit / (unitHpp || 1)) * 100).toFixed(0)}% Buffer
                </span>
              </div>
            ) : (
              <div className="p-3 bg-amber-50/20 rounded-xl border border-amber-200/20 flex items-center gap-2 text-xs text-amber-800">
                <HelpCircle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Menunjukkan HPP murni tanpa margin toleransi biaya tambahan untuk kenaikan harga.</span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
