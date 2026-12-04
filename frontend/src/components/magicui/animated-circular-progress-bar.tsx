import React from 'react';
import { cn } from '../../lib/utils';

interface AnimatedCircularProgressBarProps {
  max?: number;
  min?: number;
  value: number;
  gaugePrimaryColor?: string;
  gaugeSecondaryColor?: string;
  className?: string;
  size?: number;
  label?: string;
}

export const AnimatedCircularProgressBar: React.FC<AnimatedCircularProgressBarProps> = ({
  max = 100,
  min = 0,
  value,
  gaugePrimaryColor,
  gaugeSecondaryColor = '#E7E3DA',
  className,
  size = 86,
  label = 'RISK',
}) => {
  const clamped = Math.max(min, Math.min(max, Number.isFinite(value) ? value : 0));
  const pct = max === min ? 0 : ((clamped - min) / (max - min)) * 100;

  // Color-coded green -> amber -> crimson when not overridden
  const strokeColor =
    gaugePrimaryColor ||
    (pct >= 75 ? '#BE123C' : pct >= 45 ? '#D97706' : '#047857');

  const textColor =
    pct >= 75 ? 'text-rose-700' : pct >= 45 ? 'text-amber-800' : 'text-emerald-700';

  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (pct / 100) * circumference;

  return (
    <div
      className={cn('relative inline-flex items-center justify-center', className)}
      style={{ width: size, height: size }}
    >
      <svg className="h-full w-full -rotate-90" viewBox="0 0 100 100">
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="transparent"
          stroke={gaugeSecondaryColor}
          strokeWidth="9"
        />
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="transparent"
          stroke={strokeColor}
          strokeWidth="9"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          strokeLinecap="round"
          className="transition-all duration-700 ease-out"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span className={cn('font-serif text-lg font-semibold', textColor)}>
          {clamped.toFixed(1)}
        </span>
        <span className="mt-0.5 font-mono text-[9px] font-semibold tracking-wider text-slate-500">
          {label}
        </span>
      </div>
    </div>
  );
};
