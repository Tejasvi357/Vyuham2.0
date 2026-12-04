import React, { useEffect, useState } from 'react';
import { cn } from '../../lib/utils';

interface BentoGridProps {
  children: React.ReactNode;
  className?: string;
}

export const BentoGrid: React.FC<BentoGridProps> = ({ children, className }) => (
  <div className={cn('grid w-full auto-rows-[minmax(112px,auto)] grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3', className)}>
    {children}
  </div>
);

interface BentoCardProps {
  name: string;
  description: string;
  icon?: React.ReactNode;
  valueNode?: React.ReactNode;
  badge?: string;
  className?: string;
  children?: React.ReactNode;
}

export const BentoCard: React.FC<BentoCardProps> = ({
  name,
  description,
  icon,
  valueNode,
  badge,
  className,
  children,
}) => (
  <div
    className={cn(
      'group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-[#E7E3DA] bg-[#FAF9F6] p-4 transition-all hover:border-[#C9A45C]/70 hover:bg-white hover:shadow-sm',
      className
    )}
  >
    <div className="flex items-start justify-between gap-2">
      <div className="flex items-center gap-2 text-xs font-semibold text-[#1D3754]">
        {icon && (
          <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#E7E3DA] bg-white text-[#1D3754]">
            {icon}
          </span>
        )}
        <span>{name}</span>
      </div>
      {badge && (
        <span className="rounded-full border border-[#D4DCE8] bg-[#EEF2F7] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#1D3754]">
          {badge}
        </span>
      )}
    </div>

    <div className="mt-2">
      {valueNode && (
        <div className="font-serif text-2xl font-semibold tracking-tight text-[#1A2433]">
          {valueNode}
        </div>
      )}
      <p className="mt-1 text-[11px] leading-relaxed text-slate-600">{description}</p>
      {children}
    </div>
  </div>
);

interface NumberTickerProps {
  value: number;
  decimals?: number;
  suffix?: string;
  prefix?: string;
  durationMs?: number;
}

export const NumberTicker: React.FC<NumberTickerProps> = ({
  value,
  decimals = 0,
  suffix = '',
  prefix = '',
  durationMs = 750,
}) => {
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    let rafId = 0;
    const start = performance.now();
    const target = Number.isFinite(value) ? value : 0;

    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(target * eased);
      if (progress < 1) {
        rafId = requestAnimationFrame(step);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [value, durationMs]);

  return (
    <span className="tabular-nums">
      {prefix}
      {display.toFixed(decimals)}
      {suffix}
    </span>
  );
};
