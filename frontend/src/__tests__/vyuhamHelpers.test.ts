import { describe, expect, it } from 'vitest';
import {
  RBI_SLA_MILESTONES,
  clampBalanceSplit,
  computeBalancePercentages,
  formatInr,
  formatPct,
  getRiskSeverity,
  resolveSlaStageDetails,
} from '../lib/vyuhamHelpers';

describe('vyuhamHelpers pure calculations & edge-case safety', () => {
  it('computes LIBR surgical hold splits including zero, exact match, and over-hold clamping', () => {
    // Normal partial hold (e.g. ₹1,45,000 total with ₹18,000 disputed -> ₹1,27,000 spendable)
    const normal = clampBalanceSplit(145000, 18000);
    expect(normal.heldAmount).toBe(18000);
    expect(normal.freeBalance).toBe(127000);
    expect(normal.downstreamDrain).toBe(0);
    expect(normal.freePct + normal.heldPct).toBe(100);

    // Zero balances
    const zero = clampBalanceSplit(0, 0);
    expect(zero).toEqual({
      totalBalance: 0,
      heldAmount: 0,
      freeBalance: 0,
      downstreamDrain: 0,
      freePct: 100,
      heldPct: 0,
    });

    // Exact match
    const exact = clampBalanceSplit(50000, 50000);
    expect(exact.heldAmount).toBe(50000);
    expect(exact.freeBalance).toBe(0);
    expect(exact.downstreamDrain).toBe(0);

    // Over-hold clamp: tainted inflow exceeds account balance -> drain flagged
    const overHold = clampBalanceSplit(45000, 95000);
    expect(overHold.heldAmount).toBe(45000);
    expect(overHold.freeBalance).toBe(0);
    expect(overHold.downstreamDrain).toBe(50000);

    // Negative / NaN safety
    const invalid = clampBalanceSplit(Number.NaN, -500);
    expect(invalid.totalBalance).toBe(0);
    expect(invalid.heldAmount).toBe(0);
    expect(invalid.freeBalance).toBe(0);
  });

  it('computes balance percentages, INR currency, percentages, and severity mapping', () => {
    expect(computeBalancePercentages(0, 0)).toEqual({ freePct: 100, heldPct: 0 });
    expect(computeBalancePercentages(127000, 18000)).toEqual({ freePct: 88, heldPct: 12 });

    expect(formatInr(127000)).toBe('₹1,27,000');
    expect(formatInr(Number.NaN)).toBe('₹0');

    expect(formatPct(91.42)).toBe('91.4%');
    expect(formatPct(150)).toBe('100.0%');
    expect(formatPct(-10)).toBe('0.0%');

    expect(getRiskSeverity(91.4)).toBe('CRITICAL');
    expect(getRiskSeverity(84.2)).toBe('HIGH');
    expect(getRiskSeverity(63.5)).toBe('MEDIUM');
    expect(getRiskSeverity(18.0)).toBe('LOW');
  });

  it('resolves RBI 7+7+30 SLA milestones cleanly across all statuses', () => {
    expect(RBI_SLA_MILESTONES).toHaveLength(5);

    expect(resolveSlaStageDetails({ status: 'HOLD_PLACED', days_elapsed: 0 }).activeIndex).toBe(0);
    expect(resolveSlaStageDetails({ status: 'HOLD_PLACED', days_elapsed: 3 }).activeIndex).toBe(1);
    expect(resolveSlaStageDetails({ status: 'PROOF_SUBMITTED', days_elapsed: 5 }).activeIndex).toBe(2);
    expect(resolveSlaStageDetails({ status: 'POLICE_ESCALATED', days_elapsed: 8 }).activeIndex).toBe(3);

    const autoReleased = resolveSlaStageDetails({
      status: 'HOLD_PLACED',
      days_elapsed: 31,
      officer_decision: { action: 'AUTO_RELEASE_DAY31', officer_name: 'RBI', notes: '', decided_day: 31, released_amount: 0 },
    });
    expect(autoReleased.activeIndex).toBe(4);
    expect(autoReleased.isAutoReleased).toBe(true);
  });
});
