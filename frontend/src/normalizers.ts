import { FALLBACK_SCENARIOS, scenarioToScoreResponse } from './fallbackData';
import type { AlertItem, DemoScenario, HoldCase, ScoreResponse } from './types';

type RawObj = Record<string, any>;

function pick<T>(obj: RawObj, snake: string, camel: string, fallback: T): T {
  if (obj && obj[snake] !== undefined && obj[snake] !== null) return obj[snake] as T;
  if (obj && obj[camel] !== undefined && obj[camel] !== null) return obj[camel] as T;
  return fallback;
}

export function normalizeCase(raw: RawObj): HoldCase {
  const jur = pick(raw, 'police_jurisdiction', 'policeJurisdiction', {
    pin_code: pick(raw, 'pin_code', 'pinCode', '600042'),
    city: pick(raw, 'city', 'city', 'Chennai'),
    police_station: pick(raw, 'nearest_police_station', 'nearestPoliceStation', 'Velachery J-7 Police Station'),
    cyber_cell: 'Chennai South Cyber Crime Wing (CCB)',
    station_code: 'TN-CHN-J7-600042',
  });
  return {
    ...(raw as HoldCase),
    case_id: pick(raw, 'case_id', 'caseId', 'VY-2026-0842'),
    circular_ref: pick(raw, 'circular_ref', 'circularRef', 'RBI/2026-27/311–316 (Nov 27, 2026)'),
    tx_id: pick(raw, 'tx_id', 'txId', 'TXN-19001'),
    account_id: pick(raw, 'account_id', 'accountId', 'ACC-1126'),
    bank: pick(raw, 'bank', 'bankName', 'HDFC Bank'),
    pin_code: pick(raw, 'pin_code', 'pinCode', '600042'),
    city: pick(raw, 'city', 'city', 'Chennai'),
    typology: pick(raw, 'typology', 'typology', 'COORDINATED_TXN'),
    risk_score: Number(pick(raw, 'risk_score', 'riskScore', 91.4)),
    reason: pick(raw, 'reason', 'reason', 'Targeted RBI LIBR lien imposed.'),
    status: pick(raw, 'status', 'status', 'HOLD_PLACED'),
    stage_label: pick(raw, 'stage_label', 'stageLabel', undefined),
    placed_day: Number(pick(raw, 'placed_day', 'placedDay', 0)),
    days_elapsed: Number(pick(raw, 'days_elapsed', 'daysElapsed', 0)),
    proof_deadline_day: Number(pick(raw, 'proof_deadline_day', 'proofDeadlineDay', 7)),
    statutory_cap_day: Number(pick(raw, 'statutory_cap_day', 'statutoryCapDay', 30)),
    placed_at: pick(raw, 'placed_at', 'placedAt', '2026-12-04 10:00 IST'),
    total_balance: Number(pick(raw, 'total_balance', 'totalBalance', 139000)),
    held_amount: Number(pick(raw, 'held_amount', 'heldAmount', 85000)),
    free_balance: Number(pick(raw, 'free_balance', 'freeBalance', 54000)),
    tainted_inflow: Number(pick(raw, 'tainted_inflow', 'taintedInflow', 0)),
    downstream_drain: Number(pick(raw, 'downstream_drain', 'downstreamDrain', 0)),
    nearest_police_station: pick(raw, 'nearest_police_station', 'nearestPoliceStation', jur.police_station),
    police_jurisdiction: jur,
    proof: pick(raw, 'proof', 'proof', null),
    ncrp_packet: pick(raw, 'ncrp_packet', 'ncrpPacket', null),
    officer_decision: pick(raw, 'officer_decision', 'officerDecision', null),
  };
}

export function normalizeScoreResponse(raw: RawObj, fallback?: ScoreResponse): ScoreResponse {
  const base = fallback || scenarioToScoreResponse(FALLBACK_SCENARIOS[0]);
  const riskScore = Number(pick(raw, 'risk_score', 'riskScore', base.risk_score));
  const predictedFraud = Number(
    pick(raw, 'predicted_fraud', 'predictedFraud', riskScore >= 50 ? 1 : 0)
  );
  const sigBreak = pick(raw, 'signal_breakdown', 'signalBreakdown', base.signal_breakdown);
  const conn = pick(raw, 'connection_analyzer', 'connectionAnalyzer', base.connection_analyzer);
  const voice = pick(raw, 'voice_guidance', 'voiceGuidance', base.voice_guidance);
  const prof = pick(raw, 'account_profile', 'accountProfile', base.account_profile);
  const jur = pick(raw, 'police_jurisdiction', 'policeJurisdiction', base.police_jurisdiction);

  return {
    ...base,
    ...(raw as ScoreResponse),
    tx_id: pick(raw, 'tx_id', 'txId', base.tx_id),
    account_id: pick(raw, 'account_id', 'accountId', base.account_id),
    source: pick(raw, 'source', 'source', base.source),
    target: pick(raw, 'target', 'target', base.target),
    amount: Number(pick(raw, 'amount', 'amount', base.amount)),
    typology: pick(raw, 'typology', 'typology', base.typology),
    risk_score: riskScore,
    predicted_fraud: predictedFraud,
    threshold_used: Number(pick(raw, 'threshold_used', 'thresholdUsed', 50)),
    isolation_forest_anomaly_score: Number(
      pick(raw, 'isolation_forest_anomaly_score', 'isolationForestAnomalyScore', base.isolation_forest_anomaly_score)
    ),
    total_balance: Number(pick(raw, 'total_balance', 'totalBalance', base.total_balance)),
    tainted_inflow: Number(pick(raw, 'tainted_inflow', 'taintedInflow', base.tainted_inflow)),
    held_amount: Number(pick(raw, 'held_amount', 'heldAmount', base.held_amount)),
    free_balance: Number(pick(raw, 'free_balance', 'freeBalance', base.free_balance)),
    downstream_drain: Number(pick(raw, 'downstream_drain', 'downstreamDrain', base.downstream_drain)),
    signals: pick(raw, 'signals', 'signals', base.signals),
    signal_breakdown: sigBreak || base.signal_breakdown,
    connection_analyzer: conn || base.connection_analyzer,
    voice_guidance: voice || base.voice_guidance,
    account_profile: prof || base.account_profile,
    pin_code: pick(raw, 'pin_code', 'pinCode', base.pin_code),
    police_station: pick(raw, 'police_station', 'policeStation', jur.police_station),
    nearest_police_station: pick(raw, 'nearest_police_station', 'nearestPoliceStation', jur.police_station),
    cyber_cell: pick(raw, 'cyber_cell', 'cyberCell', jur.cyber_cell),
    police_jurisdiction: jur,
  };
}

export function normalizeScenario(raw: RawObj, idx: number): DemoScenario {
  const base = FALLBACK_SCENARIOS[idx % FALLBACK_SCENARIOS.length];
  return {
    ...base,
    ...(raw as DemoScenario),
    scenario_id: pick(raw, 'scenario_id', 'scenarioId', base.scenario_id),
    alias: pick(raw, 'alias', 'alias', base.alias),
    tx_id: pick(raw, 'tx_id', 'txId', base.tx_id),
    account_id: pick(raw, 'account_id', 'accountId', base.account_id),
    risk_score: Number(pick(raw, 'risk_score', 'riskScore', base.risk_score)),
    predicted_fraud: Number(pick(raw, 'predicted_fraud', 'predictedFraud', base.predicted_fraud)),
    total_balance: Number(pick(raw, 'total_balance', 'totalBalance', base.total_balance)),
    tainted_inflow: Number(pick(raw, 'tainted_inflow', 'taintedInflow', base.tainted_inflow)),
    held_amount: Number(pick(raw, 'held_amount', 'heldAmount', base.held_amount)),
    free_balance: Number(pick(raw, 'free_balance', 'freeBalance', base.free_balance)),
    downstream_drain: Number(pick(raw, 'downstream_drain', 'downstreamDrain', base.downstream_drain)),
    signal_breakdown: pick(raw, 'signal_breakdown', 'signalBreakdown', base.signal_breakdown),
    connection_analyzer: pick(raw, 'connection_analyzer', 'connectionAnalyzer', base.connection_analyzer),
    voice_guidance: pick(raw, 'voice_guidance', 'voiceGuidance', base.voice_guidance),
    account_profile: pick(raw, 'account_profile', 'accountProfile', base.account_profile),
    features: pick(raw, 'features', 'features', base.features),
  };
}

export function normalizeAlert(raw: RawObj): AlertItem {
  const rs = Number(pick(raw, 'risk_score', 'riskScore', 80));
  const amt = Number(pick(raw, 'amount', 'amount', 50000));
  const sev = pick(
    raw,
    'severity',
    'severity',
    rs >= 90 ? 'CRITICAL' : rs >= 75 ? 'HIGH' : rs >= 45 ? 'MEDIUM' : 'LOW'
  );
  return {
    ...(raw as AlertItem),
    tx_id: pick(raw, 'tx_id', 'txId', 'TXN-19001'),
    account_id: pick(raw, 'account_id', 'accountId', 'ACC-1126'),
    source: pick(raw, 'source', 'source', 'ACC-1005'),
    target: pick(raw, 'target', 'target', 'ACC-1126'),
    typology: pick(raw, 'typology', 'typology', 'COORDINATED_TXN'),
    amount: amt,
    risk_score: rs,
    priority_value: Number(pick(raw, 'priority_value', 'priorityValue', rs * amt)),
    severity: sev,
    bank: pick(raw, 'bank', 'bankName', 'HDFC Bank'),
    pin_code: pick(raw, 'pin_code', 'pinCode', '600042'),
    signals: pick(raw, 'signals', 'signals', []),
    features: pick(raw, 'features', 'features', FALLBACK_SCENARIOS[0].features),
  };
}

export function sortCasesAndAlerts(cases: HoldCase[], alerts: AlertItem[]) {
  return {
    sortedCases: [...cases].sort((a, b) => b.risk_score - a.risk_score),
    sortedAlerts: [...alerts].sort((a, b) => b.risk_score - a.risk_score),
  };
}
