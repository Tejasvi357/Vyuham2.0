import { RBI_SLA_THRESHOLDS } from '../constants/cases';
import type { AlertItem, HoldCase } from '../types';

export type RiskSeverity = AlertItem['severity'];

export interface BalanceSplitResult {
  totalBalance: number;
  heldAmount: number;
  freeBalance: number;
  downstreamDrain: number;
  freePct: number;
  heldPct: number;
}

export interface SlaMilestone {
  key: 'day0' | 'cust7' | 'bank7' | 'pol30' | 'rel31';
  label: string;
  sub: string;
  stageDays: number;
}

export const RBI_SLA_MILESTONES: readonly SlaMilestone[] = [
  { key: 'day0', label: 'Day 0 Hold', sub: 'LIBR Lien Placed', stageDays: RBI_SLA_THRESHOLDS.DAY_0_HOLD },
  { key: 'cust7', label: '7-Day Customer', sub: 'Proof Window', stageDays: 3 },
  { key: 'bank7', label: '7-Day Bank', sub: 'Compliance Review', stageDays: 6 },
  { key: 'pol30', label: '30-Day Police', sub: 'NCRP / PIN Referral', stageDays: RBI_SLA_THRESHOLDS.CUSTOMER_PROOF_DAYS + 1 },
  { key: 'rel31', label: 'Day-31 Auto-Release', sub: 'Statutory Cap', stageDays: RBI_SLA_THRESHOLDS.AUTO_RELEASE_DAY },
] as const;

function finiteOrZero(value: unknown): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
}

/**
 * Compute LIBR surgical hold balance split with over-hold clamping and downstream drain tracking.
 */
export function clampBalanceSplit(
  totalBalanceInput: number,
  taintedOrHeldInput: number
): BalanceSplitResult {
  const totalBalance = Math.max(0, Number(finiteOrZero(totalBalanceInput).toFixed(2)));
  const tainted = Math.max(0, Number(finiteOrZero(taintedOrHeldInput).toFixed(2)));
  const heldAmount = Math.min(totalBalance, tainted);
  const freeBalance = Math.max(0, Number((totalBalance - heldAmount).toFixed(2)));
  const downstreamDrain = Math.max(0, Number((tainted - totalBalance).toFixed(2)));
  const { freePct, heldPct } = computeBalancePercentages(freeBalance, heldAmount);

  return {
    totalBalance,
    heldAmount,
    freeBalance,
    downstreamDrain,
    freePct,
    heldPct,
  };
}

/**
 * Safely compute integer free vs. held percentages that sum to 100.
 */
export function computeBalancePercentages(
  freeBalanceInput: number,
  heldAmountInput: number
): { freePct: number; heldPct: number } {
  const free = Math.max(0, finiteOrZero(freeBalanceInput));
  const held = Math.max(0, finiteOrZero(heldAmountInput));
  const total = free + held;
  if (total <= 0) {
    return { freePct: 100, heldPct: 0 };
  }
  const freePct = Math.min(100, Math.max(0, Math.round((free / total) * 100)));
  return { freePct, heldPct: Math.max(0, 100 - freePct) };
}

/**
 * Format an INR currency value safely for en-IN display.
 */
export function formatInr(amount: number): string {
  const safe = finiteOrZero(amount);
  return `₹${safe.toLocaleString('en-IN')}`;
}

/**
 * Format a percentage value safely with configurable precision.
 */
export function formatPct(value: number, decimals = 1): string {
  const safe = Math.min(100, Math.max(0, finiteOrZero(value)));
  return `${safe.toFixed(decimals)}%`;
}

/**
 * Map a 0-100 risk score to Vyuham's four canonical severity tiers.
 */
export function getRiskSeverity(score: number): RiskSeverity {
  const safe = finiteOrZero(score);
  if (safe >= 90) return 'CRITICAL';
  if (safe >= 75) return 'HIGH';
  if (safe >= 45) return 'MEDIUM';
  return 'LOW';
}

/**
 * Resolve active RBI 7+7+30 SLA stage details from a case snapshot.
 */
export function resolveSlaStageDetails(
  holdCase: Partial<Pick<HoldCase, 'status' | 'days_elapsed' | 'officer_decision'>> | null | undefined,
  currentDay = 0
): {
  activeIndex: number;
  milestone: SlaMilestone;
  daysElapsed: number;
  isAutoReleased: boolean;
} {
  if (!holdCase) {
    const safeDay = Math.max(0, finiteOrZero(currentDay));
    const fallbackIdx =
      safeDay >= RBI_SLA_THRESHOLDS.AUTO_RELEASE_DAY
        ? 4
        : safeDay > RBI_SLA_THRESHOLDS.CUSTOMER_PROOF_DAYS
        ? 3
        : safeDay >= 1
        ? 1
        : 0;
    return {
      activeIndex: fallbackIdx,
      milestone: RBI_SLA_MILESTONES[fallbackIdx],
      daysElapsed: safeDay,
      isAutoReleased: fallbackIdx === 4,
    };
  }

  const daysElapsed = Math.max(0, finiteOrZero(holdCase.days_elapsed));
  const isAutoReleased =
    holdCase.status === 'CLEARED' ||
    holdCase.officer_decision?.action === 'AUTO_RELEASE_DAY31' ||
    daysElapsed >= RBI_SLA_THRESHOLDS.AUTO_RELEASE_DAY;

  let activeIndex = 0;
  if (isAutoReleased) {
    activeIndex = 4;
  } else if (holdCase.status === 'POLICE_ESCALATED') {
    activeIndex = 3;
  } else if (holdCase.status === 'PROOF_SUBMITTED') {
    activeIndex = 2;
  } else if (daysElapsed >= 1) {
    activeIndex = 1;
  }

  return {
    activeIndex,
    milestone: RBI_SLA_MILESTONES[activeIndex],
    daysElapsed,
    isAutoReleased,
  };
}
