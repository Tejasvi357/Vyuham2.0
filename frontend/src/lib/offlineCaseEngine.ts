import { FALLBACK_CASES, buildFallbackReceipt } from '../fallbackData';
import type {
  AuditEntry,
  HoldCase,
  ReceiptResponse,
  ScoreResponse,
} from '../types';

/** Return a clean, consistent IST timestamp label for offline audit records. */
export function formatLiveIstTimestamp(now = new Date()): string {
  const iso = now.toISOString().slice(0, 16).replace('T', ' ');
  return `${iso} IST`;
}

/** Build the canonical `/api/copilot/brief` request payload from a scored transaction. */
export function toCopilotBriefPayload(scored: ScoreResponse): Record<string, unknown> {
  return {
    tx_id: scored.tx_id,
    account_id: scored.account_id,
    source: scored.source,
    target: scored.target,
    amount: scored.amount,
    typology: scored.typology,
    risk_score: scored.risk_score,
    predicted_fraud: scored.predicted_fraud,
    held_amount: scored.held_amount,
    free_balance: scored.free_balance,
    signals: scored.signals,
  };
}

/** Compute bounded adaptive weights & threshold updates when backend feedback is offline. */
export function applyOfflineFeedback(opts: {
  decision: 'CONFIRM_FRAUD' | 'FALSE_POSITIVE';
  txId: string;
  currentDay: number;
  riskThreshold: number;
  weights: Record<string, number>;
}): {
  nextThreshold: number;
  nextWeights: Record<string, number>;
  auditEntry: Omit<AuditEntry, 'audit_id'>;
  banner: string;
} {
  const { decision, txId, currentDay, riskThreshold, weights } = opts;
  const nextThreshold =
    decision === 'CONFIRM_FRAUD'
      ? Math.max(40, Number((riskThreshold - 1.5).toFixed(1)))
      : Math.min(75, Number((riskThreshold + 2.0).toFixed(1)));
  const currentGraph = weights.graph ?? 0.35;
  const nextGraphW =
    decision === 'CONFIRM_FRAUD'
      ? Math.min(0.55, Number((currentGraph + 0.03).toFixed(3)))
      : Math.max(0.15, Number((currentGraph - 0.03).toFixed(3)));
  const nextWeights = { ...weights, graph: nextGraphW };

  return {
    nextThreshold,
    nextWeights,
    auditEntry: {
      day: currentDay,
      timestamp: formatLiveIstTimestamp(),
      actor: 'Fraud Investigator',
      action: `FEEDBACK_${decision}`,
      case_id: txId,
      details: `Local adaptive feedback '${decision}' recorded. New threshold=${nextThreshold}.`,
      severity: 'INFO',
    },
    banner: `Adaptive update (local): ${decision} logged. New threshold: ${nextThreshold}, Graph weight: ${(
      nextGraphW * 100
    ).toFixed(1)}%.`,
  };
}

/** Create an offline surgical hold case and its zero-fee receipt + audit entry. */
export function createOfflineHold(opts: {
  activeCase: HoldCase | null;
  scoreResult: ScoreResponse | null;
  currentDay: number;
  caseIdSuffix?: number;
}): {
  createdCase: HoldCase;
  receipt: ReceiptResponse;
  auditEntry: Omit<AuditEntry, 'audit_id'>;
} {
  const { activeCase, scoreResult, currentDay } = opts;
  const baseCase = activeCase || FALLBACK_CASES[0];
  const targetAcc = scoreResult?.account_id || activeCase?.account_id || 'ACC-1126';
  const heldAmt = Math.max(0, scoreResult?.held_amount ?? activeCase?.held_amount ?? 85000);
  const freeBal = Math.max(0, scoreResult?.free_balance ?? baseCase.free_balance);
  const suffix = opts.caseIdSuffix ?? Math.floor(850 + Math.random() * 140);
  const newCaseId = `VY-2026-${String(suffix).padStart(4, '0')}`;

  const createdCase: HoldCase = {
    ...baseCase,
    case_id: newCaseId,
    account_id: targetAcc,
    tx_id: scoreResult?.tx_id || baseCase.tx_id,
    held_amount: heldAmt,
    free_balance: freeBal,
    total_balance: Number((freeBal + heldAmt).toFixed(2)),
    risk_score: scoreResult?.risk_score ?? baseCase.risk_score,
    status: 'HOLD_PLACED',
    stage_label: 'Day 0 Hold',
    days_elapsed: 0,
  };

  return {
    createdCase,
    receipt: buildFallbackReceipt(createdCase),
    auditEntry: {
      day: currentDay,
      timestamp: formatLiveIstTimestamp(),
      actor: 'Senior Nodal Officer',
      action: 'TARGETED_HOLD_PLACED',
      case_id: newCaseId,
      details: `Approved surgical LIBR hold of ₹${heldAmt.toLocaleString('en-IN')} on ${targetAcc}.`,
      severity: 'WARN',
    },
  };
}

/** Advance RBI 7+7+30 SLA clock / stages deterministically when running offline. */
export function advanceOfflineClock(opts: {
  cases: HoldCase[];
  activeCaseId: string;
  currentDay: number;
  days: number;
  officerAction?: string;
  targetStage?: string;
}): {
  nextDay: number;
  updatedCases: HoldCase[];
  auditEntry: Omit<AuditEntry, 'audit_id'>;
  toastMessage: string;
} {
  const { cases, activeCaseId, currentDay, days, officerAction, targetStage } = opts;
  const safeDays = Math.max(0, days);
  const nextDay = currentDay + safeDays;
  const targetId = activeCaseId || 'VY-2026-0842';
  let actionLabel = `SIM_CLOCK_ADVANCED_${safeDays}D`;
  let detailMsg = `Simulation clock advanced +${safeDays}d to Day ${nextDay}.`;
  let severity = 'INFO';

  const stageElapsedMap: Record<string, number> = {
    day0: 0,
    cust7: 3,
    bank7: 6,
    pol30: 14,
    rel31: 31,
  };

  const updatedCases = cases.map((c) => {
    if (c.case_id !== targetId && targetStage) return c;
    const nextElapsed =
      targetStage && targetStage in stageElapsedMap
        ? stageElapsedMap[targetStage]
        : Math.max(0, c.days_elapsed + safeDays);

    let nextStatus = c.status;
    let nextStage = c.stage_label;
    let nextHeld = c.held_amount;
    let nextFree = c.free_balance;
    let nextNcrp = c.ncrp_packet;

    if (officerAction === 'approve_release' || targetStage === 'rel31' || nextElapsed >= 31) {
      nextStatus = 'CLEARED';
      nextStage = nextElapsed >= 31 ? 'Day-31 Auto-Release' : 'Cleared';
      nextFree = c.total_balance;
      nextHeld = 0;
      actionLabel = nextElapsed >= 31 ? 'AUTO_RELEASE_DAY31' : 'OFFICER_APPROVED_RELEASE';
      detailMsg = `${c.case_id} cleared on Day ${nextElapsed}; full ₹${nextFree.toLocaleString('en-IN')} unlocked.`;
    } else if (
      officerAction === 'escalate_police' ||
      targetStage === 'pol30' ||
      (c.status === 'HOLD_PLACED' && nextElapsed >= 7)
    ) {
      nextStatus = 'POLICE_ESCALATED';
      nextStage = '30-Day Police';
      const stationName = c.nearest_police_station || c.police_jurisdiction.police_station;
      nextNcrp = c.ncrp_packet || {
        ncrp_ack_id: `NCRP-CFCFRMS-${c.case_id.slice(-4)}9A`,
        fiu_str_ref: `FIU-IND-STR-2026-${c.case_id.slice(-4)}`,
        trigger_reason: 'Day 7+ non-response / SLA escalation.',
        escalated_day: nextDay,
        escalated_at: formatLiveIstTimestamp(),
        circular_clause: 'RBI/2026-27/311–316 §4.2',
        jurisdictional_police_station: stationName,
        nearest_police_station: stationName,
        cyber_crime_cell: c.police_jurisdiction.cyber_cell,
        station_code: c.police_jurisdiction.station_code,
        pin_code: c.pin_code,
        held_amount_inr: c.held_amount,
        free_clean_balance_inr: c.free_balance,
        downstream_drain_inr: c.downstream_drain,
      };
      actionLabel = 'AUTO_POLICE_ESCALATION_DAY7';
      detailMsg = `${c.case_id} escalated to ${stationName} (Day ${nextElapsed}).`;
      severity = 'CRITICAL';
    } else if (targetStage === 'bank7') {
      nextStatus = 'PROOF_SUBMITTED';
      nextStage = '7-Day Bank';
      actionLabel = 'SLA_STAGE_BANK7';
      detailMsg = `${c.case_id} simulated at Stage 03: 7-Day Bank Review (Day ${nextElapsed}).`;
    } else if (targetStage === 'cust7') {
      nextStatus = 'HOLD_PLACED';
      nextStage = '7-Day Customer';
      actionLabel = 'SLA_STAGE_CUST7';
      detailMsg = `${c.case_id} simulated at Stage 02: 7-Day Customer Proof Window (Day ${nextElapsed}).`;
    } else if (targetStage === 'day0') {
      nextStatus = 'HOLD_PLACED';
      nextStage = 'Day 0 Hold';
      actionLabel = 'SLA_STAGE_DAY0';
      detailMsg = `${c.case_id} reset to Stage 01: Day 0 Hold.`;
    }

    return {
      ...c,
      days_elapsed: nextElapsed,
      status: nextStatus,
      stage_label: nextStage,
      held_amount: nextHeld,
      free_balance: nextFree,
      ncrp_packet: nextNcrp,
    };
  });

  return {
    nextDay,
    updatedCases,
    auditEntry: {
      day: nextDay,
      timestamp: formatLiveIstTimestamp(),
      actor: 'Vyuham 7+7+30 SLA Simulator',
      action: actionLabel,
      case_id: targetId,
      details: detailMsg,
      severity,
    },
    toastMessage: detailMsg,
  };
}

/** Update case status & receipt after offline customer 7-day proof upload. */
export function submitOfflineProof(opts: {
  activeCase: HoldCase;
  currentDay: number;
  payload: {
    doc_type: string;
    filename: string;
    explanation: string;
    voice_transcript: string;
  };
}): {
  updatedCase: HoldCase;
  receipt: ReceiptResponse;
  auditEntry: Omit<AuditEntry, 'audit_id'>;
  proofRef: string;
} {
  const { activeCase, currentDay, payload } = opts;
  const proofRef = `DOC-${activeCase.case_id.replace(/[^A-Z0-9]/g, '')}9F2A`;
  const updatedCase: HoldCase = {
    ...activeCase,
    status: 'PROOF_SUBMITTED',
    stage_label: '7-Day Bank',
    proof: {
      doc_type: payload.doc_type,
      filename: payload.filename || 'source_of_funds_proof.pdf',
      explanation: payload.explanation,
      voice_transcript: payload.voice_transcript,
      sha256_ref: proofRef,
      submitted_day: currentDay,
      submitted_at: formatLiveIstTimestamp(),
    },
  };

  return {
    updatedCase,
    receipt: buildFallbackReceipt(updatedCase),
    auditEntry: {
      day: currentDay,
      timestamp: formatLiveIstTimestamp(),
      actor: `Customer (${activeCase.account_id})`,
      action: 'PROOF_SUBMITTED',
      case_id: activeCase.case_id,
      details: `Submitted ${payload.doc_type} (${proofRef}) via Customer Clarity Portal.`,
      severity: 'INFO',
    },
    proofRef,
  };
}

/** Generate bilingual offline fallback guidance for customer or investigator questions. */
export function buildOfflineCopilotAnswer(opts: {
  caseId: string;
  heldAmount: number;
  freeBalance: number;
  policeStation: string;
  lang: 'en-IN' | 'ta-IN';
}): string {
  const { caseId, heldAmount, freeBalance, policeStation, lang } = opts;
  if (lang.startsWith('ta')) {
    return `${caseId} தொடர்பாக: சர்ச்சைக்குரிய ₹${heldAmount.toLocaleString('en-IN')} மட்டுமே தற்காலிக கட்டணமில்லா நிறுத்தத்தில் உள்ளது. உங்கள் சுத்தமான இருப்பு ₹${freeBalance.toLocaleString('en-IN')} வாடகை, மளிகை மற்றும் EMI-க்கு தடையின்றி பயன்படுத்தலாம். 7 நாட்களுக்குள் ஆதாரம் சமர்ப்பிக்கவும்.`;
  }
  return `Under RBI/2026-27/311–316 for ${caseId}, only ₹${heldAmount.toLocaleString('en-IN')} is on a ₹0-fee targeted hold. Your clean balance of ₹${freeBalance.toLocaleString('en-IN')} stays 100% spendable for rent, groceries, and EMIs (7-day proof window, routed to ${policeStation} only on non-response).`;
}
