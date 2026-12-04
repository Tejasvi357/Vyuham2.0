import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold transition-colors',
  {
    variants: {
      variant: {
        default: 'border-[#D4DCE8] bg-[#EEF2F7] text-[#1D3754]',
        critical: 'border-rose-200 bg-rose-100 text-rose-800',
        high: 'border-amber-200 bg-amber-100 text-amber-800',
        medium: 'border-slate-200 bg-slate-100 text-slate-700',
        low: 'border-emerald-200 bg-emerald-100 text-emerald-800',
        hmac: 'border-[#D4DCE8] bg-[#EEF2F7] font-mono text-[#1D3754]',
        outline: 'border-[#E7E3DA] bg-[#FAF9F6] text-slate-700',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
