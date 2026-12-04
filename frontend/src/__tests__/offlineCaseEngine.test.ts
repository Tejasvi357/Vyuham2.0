import { describe, expect, it } from 'vitest';
import { FALLBACK_CASES, FALLBACK_SCENARIOS, scenarioToScoreResponse } from '../fallbackData';
import {
  advanceOfflineClock,
  applyOfflineFeedback,
  buildOfflineCopilotAnswer,
  createOfflineHold,
  formatLiveIstTimestamp,
  submitOfflineProof,
  toCopilotBriefPayload,
} from '../lib/offlineCaseEngine';

describe('offlineCaseEngine pure workflow & boundary tests', () => {
  it('formats IST timestamp and extracts copilot brief payloads', () => {
    const ts = formatLiveIstTimestamp(new Date('2026-12-05T10:15:00.000Z'));
    expect(ts).toBe('2026-12-05 10:15 IST');

    const scored = scenarioToScoreResponse(FALLBACK_SCENARIOS[0]);
    const payload = toCopilotBriefPayload(scored);
    expect(payload.tx_id).toBe(scored.tx_id);
    expect(payload.held_amount).toBe(scored.held_amount);
    expect(payload.free_balance).toBe(scored.free_balance);
  });

  it('clamps adaptive feedback thresholds and graph weights within safe limits', () => {
    // Lower clamp on confirm_fraud
    const confirmLow = applyOfflineFeedback({
      decision: 'CONFIRM_FRAUD',
      txId: 'TXN-1',
      currentDay: 2,
      riskThreshold: 40.5,
      weights: { behavioral: 0.32, anomaly: 0.33, graph: 0.54 },
    });
    expect(confirmLow.nextThreshold).toBe(40);
    expect(confirmLow.nextWeights.graph).toBe(0.55);
    expect(confirmLow.auditEntry.action).toBe('FEEDBACK_CONFIRM_FRAUD');

    // Upper clamp on false_positive
    const fpHigh = applyOfflineFeedback({
      decision: 'FALSE_POSITIVE',
      txId: 'TXN-2',
      currentDay: 2,
      riskThreshold: 74.0,
      weights: { behavioral: 0.32, anomaly: 0.33, graph: 0.16 },
    });
    expect(fpHigh.nextThreshold).toBe(75);
    expect(fpHigh.nextWeights.graph).toBe(0.15);
    expect(fpHigh.banner).toContain('FALSE_POSITIVE');
  });

  it('handles offline hold creation, proof submission, and RBI 7+7+30 SLA stages', () => {
    const scored = scenarioToScoreResponse(FALLBACK_SCENARIOS[0]);
    const created = createOfflineHold({
      activeCase: FALLBACK_CASES[0],
      scoreResult: scored,
      currentDay: 0,
      caseIdSuffix: 912,
    });
    expect(created.createdCase.case_id).toBe('VY-2026-0912');
    expect(created.createdCase.status).toBe('HOLD_PLACED');
    expect(created.receipt.doc_type).toBe('hold_receipt');

    // Proof upload transitions case to PROOF_SUBMITTED
    const proofRes = submitOfflineProof({
      activeCase: created.createdCase,
      currentDay: 3,
      payload: {
        doc_type: 'Salary Slip',
        filename: 'payslip.pdf',
        explanation: 'Payroll credit',
        voice_transcript: '',
      },
    });
    expect(proofRes.updatedCase.status).toBe('PROOF_SUBMITTED');
    expect(proofRes.proofRef).toContain('DOC-VY20260912');

    // Stage pol30 escalates with NCRP packet; stage rel31 auto-releases held amount
    const esc = advanceOfflineClock({
      cases: [created.createdCase],
      activeCaseId: 'VY-2026-0912',
      currentDay: 0,
      days: 8,
      targetStage: 'pol30',
    });
    expect(esc.nextDay).toBe(8);
    expect(esc.updatedCases[0].status).toBe('POLICE_ESCALATED');
    expect(esc.updatedCases[0].ncrp_packet?.ncrp_ack_id).toContain('NCRP-CFCFRMS');

    const rel = advanceOfflineClock({
      cases: esc.updatedCases,
      activeCaseId: 'VY-2026-0912',
      currentDay: 8,
      days: 23,
      targetStage: 'rel31',
    });
    expect(rel.updatedCases[0].status).toBe('CLEARED');
    expect(rel.updatedCases[0].held_amount).toBe(0);
    expect(rel.updatedCases[0].free_balance).toBe(rel.updatedCases[0].total_balance);
  });

  it('produces English and Tamil offline copilot guidance strings', () => {
    const en = buildOfflineCopilotAnswer({
      caseId: 'VY-2026-0842',
      heldAmount: 18000,
      freeBalance: 127000,
      policeStation: 'Velachery J-7 Police Station',
      lang: 'en-IN',
    });
    expect(en).toContain('18,000');
    expect(en).toContain('1,27,000');
    expect(en).toContain('Velachery J-7 Police Station');

    const ta = buildOfflineCopilotAnswer({
      caseId: 'VY-2026-0842',
      heldAmount: 18000,
      freeBalance: 127000,
      policeStation: 'Velachery J-7 Police Station',
      lang: 'ta-IN',
    });
    expect(ta).toContain('VY-2026-0842');
    expect(ta).toContain('1,27,000');
  });
});
