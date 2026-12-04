import { describe, expect, it } from 'vitest';
import {
  FALLBACK_ALERTS,
  FALLBACK_CASES,
  FALLBACK_SCENARIOS,
  buildFallbackBrief,
  buildFallbackReceipt,
  scenarioToScoreResponse,
} from '../fallbackData';
import {
  normalizeAlert,
  normalizeCase,
  normalizeScenario,
  normalizeScoreResponse,
  sortCasesAndAlerts,
} from '../normalizers';

describe('LIBR surgical hold & fallback calculation invariants', () => {
  it('preserves total_balance = free_balance + held_amount across seeded cases', () => {
    expect(FALLBACK_CASES.length).toBeGreaterThanOrEqual(4);
    for (const c of FALLBACK_CASES) {
      expect(c.held_amount).toBeGreaterThanOrEqual(0);
      expect(c.free_balance).toBeGreaterThanOrEqual(0);
      expect(c.total_balance).toBeCloseTo(c.free_balance + c.held_amount, 2);
      expect(c.circular_ref).toContain('RBI/2026-27/311');
    }

    const v842 = FALLBACK_CASES.find((c) => c.case_id === 'VY-2026-0842');
    expect(v842).toBeDefined();
    expect(v842?.risk_score).toBe(91.4);
    expect(v842?.held_amount).toBe(85000);
    expect(v842?.free_balance).toBe(54000);

    const v845 = FALLBACK_CASES.find((c) => c.case_id === 'VY-2026-0845');
    expect(v845?.status).toBe('CLEARED');
    expect(v845?.held_amount).toBe(0);
  });

  it('builds zero-fee hold, clearance, and escalation receipts with SHA-256 hash', () => {
    const holdCase = FALLBACK_CASES[0];
    const holdReceipt = buildFallbackReceipt(holdCase);
    expect(holdReceipt.doc_type).toBe('hold_receipt');
    expect(holdReceipt.payload.held_amount_inr).toBe(holdCase.held_amount);
    expect(holdReceipt.payload.free_balance_inr).toBe(holdCase.free_balance);
    expect(holdReceipt.html).toContain('Fee: ₹0.00');
    expect(holdReceipt.sha256_hash).toContain('VY20260842');

    const clearedCase = FALLBACK_CASES.find((c) => c.status === 'CLEARED')!;
    expect(buildFallbackReceipt(clearedCase).doc_type).toBe('clearance_receipt');

    const escalatedCase = FALLBACK_CASES.find((c) => c.status === 'POLICE_ESCALATED')!;
    expect(buildFallbackReceipt(escalatedCase).doc_type).toBe('escalation_packet');

    // Escapes XSS HTML payloads safely in offline printable receipt HTML
    const malicious = {
      ...holdCase,
      bank: '<script>alert(1)</script>Bank',
      account_id: '<img src=x onerror=alert(1)>',
    };
    const safeHtml = buildFallbackReceipt(malicious).html;
    expect(safeHtml).not.toContain('<script>');
    expect(safeHtml).toContain('&lt;script&gt;alert(1)&lt;/script&gt;Bank');
    expect(safeHtml).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });

  it('maps demo scenarios to score responses and brief summaries without blanks', () => {
    const sc = FALLBACK_SCENARIOS[0];
    const scored = scenarioToScoreResponse(sc);
    expect(scored.risk_score).toBe(sc.risk_score);
    expect(scored.held_amount + scored.free_balance).toBeCloseTo(scored.total_balance, 2);
    expect(scored.signal_breakdown.behavioral.weight).toBeGreaterThan(0);
    expect(scored.signal_breakdown.anomaly.weight).toBeGreaterThan(0);
    expect(scored.signal_breakdown.graph.weight).toBeGreaterThan(0);

    const brief = buildFallbackBrief(scored);
    expect(brief.brief.investigator_summary).toContain(sc.account_id);
    expect(brief.brief.customer_message_en).toContain('zero-fee');
    expect(brief.brief.customer_message_ta.length).toBeGreaterThan(10);
  });
});

describe('API payload normalization (camelCase & snake_case)', () => {
  it('normalizes camelCase hold cases and score responses accurately', () => {
    const normCase = normalizeCase({
      caseId: 'VY-2026-0999',
      accountId: 'ACC-7777',
      bankName: 'ICICI Bank',
      riskScore: 88.5,
      totalBalance: 120000,
      heldAmount: 45000,
      freeBalance: 75000,
      daysElapsed: 3,
      nearestPoliceStation: 'Adyar J-2 Police Station',
    });
    expect(normCase.case_id).toBe('VY-2026-0999');
    expect(normCase.account_id).toBe('ACC-7777');
    expect(normCase.bank).toBe('ICICI Bank');
    expect(normCase.risk_score).toBe(88.5);
    expect(normCase.free_balance).toBe(75000);
    expect(normCase.held_amount).toBe(45000);
    expect(normCase.nearest_police_station).toBe('Adyar J-2 Police Station');

    const normScore = normalizeScoreResponse({
      txId: 'TXN-888',
      riskScore: 93.2,
      heldAmount: 50000,
      freeBalance: 90000,
      totalBalance: 140000,
    });
    expect(normScore.tx_id).toBe('TXN-888');
    expect(normScore.risk_score).toBe(93.2);
    expect(normScore.predicted_fraud).toBe(1);
    expect(normScore.held_amount).toBe(50000);
    expect(normScore.free_balance).toBe(90000);
  });

  it('normalizes scenarios and sorts alerts/cases descending by severity & risk', () => {
    const normSc = normalizeScenario({ scenarioId: 'custom_1', riskScore: 76.4 }, 0);
    expect(normSc.scenario_id).toBe('custom_1');
    expect(normSc.risk_score).toBe(76.4);

    const lowAlert = normalizeAlert({ txId: 'TXN-LOW', riskScore: 22, amount: 1200 });
    expect(lowAlert.severity).toBe('LOW');

    const { sortedCases, sortedAlerts } = sortCasesAndAlerts(FALLBACK_CASES, FALLBACK_ALERTS);
    expect(sortedCases[0].risk_score).toBeGreaterThanOrEqual(sortedCases[1].risk_score);
    expect(sortedAlerts[0].risk_score).toBeGreaterThanOrEqual(sortedAlerts[1].risk_score);
  });
});
