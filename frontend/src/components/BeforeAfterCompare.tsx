import React, { useState } from 'react';
import { GripVertical, ShieldAlert, ShieldCheck } from 'lucide-react';
import { computeBalancePercentages, formatInr } from '../lib/vyuhamHelpers';

interface BeforeAfterCompareProps {
  heldAmount?: number;
  freeBalance?: number;
}

export const BeforeAfterCompare: React.FC<BeforeAfterCompareProps> = ({
  heldAmount = 18000,
  freeBalance = 127000,
}) => {
  const [splitPct, setSplitPct] = useState(50);

  const displayHeld = heldAmount > 0 ? heldAmount : 18000;
  const displayFree = freeBalance > 0 ? freeBalance : 127000;
  const total = displayHeld + displayFree;
  const { freePct } = computeBalancePercentages(displayFree, displayHeld);

  return (
    <div className="rounded-2xl border border-[#E7E3DA] bg-white p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Interactive Before / After Impact Compare
          </span>
          <h4 className="font-serif text-lg font-semibold text-[#1A2433]">
            Legacy Full-Account Freeze vs. MicroLien Surgical Hold
          </h4>
        </div>
        <span className="rounded-full border border-[#E7E3DA] bg-[#FAF9F6] px-2.5 py-1 font-mono text-[11px] text-[#1D3754]">
          Drag slider · {splitPct}% split
        </span>
      </div>

      {/* Interactive Split Comparison Box */}
      <div className="relative h-[168px] w-full select-none overflow-hidden rounded-xl border border-[#E7E3DA]">
        {/* AFTER (Right / Background layer): MicroLien Surgical Hold */}
        <div className="absolute inset-0 flex flex-col justify-between bg-gradient-to-br from-emerald-50 via-[#FAF9F6] to-emerald-100/70 p-4 pl-6">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
              <ShieldCheck className="h-3.5 w-3.5" />
              AFTER · MicroLien Surgical Hold (RBI/2026-27/311–316)
            </span>
            <span className="font-mono text-xs font-semibold text-emerald-800">
              {freePct}% Spendable
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-lg border border-emerald-200 bg-white/90 p-2.5">
              <div className="text-[10px] uppercase text-emerald-700">Active Clean Balance</div>
              <div className="font-serif text-xl font-semibold text-emerald-950">
                {formatInr(displayFree)} active
              </div>
              <div className="text-[10px] text-emerald-700">Rent, groceries &amp; EMIs clear</div>
            </div>
            <div className="rounded-lg border border-amber-200 bg-amber-50/90 p-2.5">
              <div className="text-[10px] uppercase text-amber-800">Targeted Lien Only</div>
              <div className="font-serif text-xl font-semibold text-amber-950">
                {formatInr(displayHeld)} held
              </div>
              <div className="text-[10px] text-amber-800">₹0 hold fee · 0 bounced EMIs</div>
            </div>
          </div>
        </div>

        {/* BEFORE (Left clipped layer): Legacy Full-Account Freeze */}
        <div
          className="absolute inset-0 flex flex-col justify-between bg-gradient-to-br from-rose-50 via-[#FFF8F8] to-rose-100/80 p-4 pr-6"
          style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-300 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-rose-800">
              <ShieldAlert className="h-3.5 w-3.5" />
              BEFORE · Legacy Full-Account Freeze
            </span>
            <span className="font-mono text-xs font-semibold text-rose-800">0% Spendable</span>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-lg border border-rose-200 bg-white/90 p-2.5">
              <div className="text-[10px] uppercase text-rose-700">Frozen Clean Salary</div>
              <div className="font-serif text-xl font-semibold text-rose-950">
                ₹0 spendable
              </div>
              <div className="text-[10px] text-rose-700">100% of {formatInr(total)} locked</div>
            </div>
            <div className="rounded-lg border border-rose-200 bg-rose-50/90 p-2.5">
              <div className="text-[10px] uppercase text-rose-800">Customer Collateral</div>
              <div className="font-serif text-xl font-semibold text-rose-950">
                Bounced EMIs
              </div>
              <div className="text-[10px] text-rose-800">Rent, UPI &amp; medical bills declined</div>
            </div>
          </div>
        </div>

        {/* Full-width Accessible Range Overlay (precedes handle so peer-focus-visible works) */}
        <input
          type="range"
          min={8}
          max={92}
          value={splitPct}
          onChange={(e) => setSplitPct(Number(e.target.value))}
          aria-label="Compare Legacy Full-Account Freeze vs MicroLien Surgical Hold"
          className="peer absolute inset-0 z-20 h-full w-full cursor-ew-resize opacity-0"
        />

        {/* Vertical Divider Handle */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-[#1D3754] peer-focus-visible:[&>div]:ring-4 peer-focus-visible:[&>div]:ring-[#1D3754]/50 peer-focus-visible:[&>div]:scale-110"
          style={{ left: `${splitPct}%` }}
        >
          <div className="absolute left-1/2 top-1/2 flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-[#D6B26B] bg-[#1D3754] text-white shadow-md transition-transform">
            <GripVertical className="h-4 w-4" />
          </div>
        </div>
      </div>
    </div>
  );
};
