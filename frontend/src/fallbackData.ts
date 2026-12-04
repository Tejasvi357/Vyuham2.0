import { JURISDICTIONS, SAMPLE_HOLD_CASES } from './constants/cases';
import type {
  AlertItem,
  AuditEntry,
  CopilotBriefResponse,
  DemoScenario,
  HoldCase,
  MetricsResponse,
  PoliceJurisdiction,
  ReceiptResponse,
  ScoreResponse,
} from './types';

const CHENNAI_JUR = JURISDICTIONS.chennai;
const MUMBAI_JUR = JURISDICTIONS.mumbai;
const DELHI_JUR = JURISDICTIONS.delhi;
const BLR_JUR = JURISDICTIONS.bengaluru;

function makeScenario(opts: {
  scenario_id: string;
  alias: string;
  title: string;
  typology: string;
  description: string;
  tx_id: string;
  source: string;
  target: string;
  amount: number;
  risk_score: number;
  is_fraud: boolean;
  held_amount: number;
  free_balance: number;
  tainted_inflow: number;
  downstream_drain: number;
  jur: PoliceJurisdiction;
  bank: string;
  signals: string[];
  shared_dev: string;
  shared_ip: string;
  dwell: number;
  is_off_hour: number;
  smurf: number;
}): DemoScenario {
  const total_balance = Number((opts.free_balance + opts.held_amount).toFixed(2));
  const rapid = opts.dwell <= 120 ? 1 : 0;
  return {
    scenario_id: opts.scenario_id,
    alias: opts.alias,
    title: opts.title,
    typology: opts.typology,
    description: opts.description,
    tx_id: opts.tx_id,
    source: opts.source,
    target: opts.target,
    account_id: opts.target,
    amount: opts.amount,
    risk_score: opts.risk_score,
    predicted_fraud: opts.is_fraud ? 1 : 0,
    total_balance,
    tainted_inflow: opts.tainted_inflow,
    held_amount: opts.held_amount,
    free_balance: opts.free_balance,
    downstream_drain: opts.downstream_drain,
    pin_code: opts.jur.pin_code,
    police_jurisdiction: opts.jur,
    signals: opts.signals,
    signal_breakdown: {
      behavioral: {
        label: 'Behavioral EWMA / Z-Score',
        raw_score: opts.is_fraud ? 88.4 : 11.2,
        points: opts.is_fraud ? 28.3 : 3.6,
        weight: 0.32,
      },
      anomaly: {
        label: 'IsolationForest + Smurfing',
        raw_score: opts.is_fraud ? 91.8 : 9.4,
        points: opts.is_fraud ? 30.3 : 3.1,
        weight: 0.33,
      },
      graph: {
        label: 'NetworkX + Salted HMAC Graph',
        raw_score: opts.is_fraud ? 95.2 : 8.1,
        points: opts.is_fraud ? 33.3 : 2.8,
        weight: 0.35,
      },
      weights: { behavioral: 0.32, anomaly: 0.33, graph: 0.35 },
    },
    connection_analyzer: {
      nodes: [
        {
          id: opts.source,
          label: `Origin (${opts.source})`,
          node_type: 'Account',
          bank: 'ICICI Bank',
          balance: 148000,
          tainted_inflow: 0,
          is_flagged: false,
          downstream_drain: false,
          hmac_id: opts.shared_dev,
        },
        {
          id: opts.target,
          label: `Suspect (${opts.target})`,
          node_type: opts.typology === 'FAKE_MERCHANT' ? 'Merchant' : 'Account',
          bank: opts.bank,
          balance: total_balance,
          tainted_inflow: opts.tainted_inflow,
          is_flagged: opts.is_fraud,
          downstream_drain: opts.downstream_drain > 0,
          hmac_id: opts.shared_dev,
        },
        {
          id: opts.is_fraud ? 'WLT-EXIT-909' : 'ACC-1008',
          label: opts.is_fraud ? 'Downstream Exit Wallet' : 'Friend Split Peer',
          node_type: opts.is_fraud ? 'Wallet' : 'Account',
          bank: opts.is_fraud ? 'Off-Ramp Wallet' : 'SBI',
          balance: opts.is_fraud ? opts.downstream_drain : 52000,
          tainted_inflow: opts.downstream_drain,
          is_flagged: opts.is_fraud && opts.downstream_drain > 0,
          downstream_drain: opts.downstream_drain > 0,
          hmac_id: opts.shared_ip,
        },
        {
          id: opts.shared_dev,
          label: opts.shared_dev,
          node_type: 'Device/IP',
          bank: 'Salted HMAC-SHA256',
          balance: 0,
          tainted_inflow: 0,
          is_flagged: opts.is_fraud,
          downstream_drain: false,
          hmac_id: opts.shared_dev,
        },
      ],
      edges: [
        {
          id: `e1-${opts.tx_id}`,
          source: opts.source,
          target: opts.target,
          amount: opts.amount,
          channel: opts.typology === 'FAKE_MERCHANT' ? 'PG' : 'IMPS',
          dwell_time_sec: opts.dwell,
          is_tainted: opts.is_fraud,
          is_downstream_drain: false,
          shared_device_hmac: opts.shared_dev,
          shared_ip_hmac: opts.shared_ip,
          label: `₹${opts.amount.toLocaleString('en-IN')} · ${opts.dwell}s`,
        },
        {
          id: `e2-${opts.tx_id}`,
          source: opts.target,
          target: opts.is_fraud ? 'WLT-EXIT-909' : 'ACC-1008',
          amount: opts.is_fraud ? Math.max(opts.downstream_drain, 12000) : 1850,
          channel: opts.is_fraud ? 'WALLET' : 'UPI',
          dwell_time_sec: opts.dwell,
          is_tainted: opts.is_fraud,
          is_downstream_drain: opts.downstream_drain > 0,
          shared_device_hmac: opts.shared_dev,
          shared_ip_hmac: opts.shared_ip,
          label: opts.is_fraud
            ? `Drain ₹${Math.max(opts.downstream_drain, 12000).toLocaleString('en-IN')}`
            : 'Clean Split ₹1,850',
        },
        {
          id: `e3-${opts.tx_id}`,
          source: opts.shared_dev,
          target: opts.target,
          amount: 0,
          channel: 'HMAC',
          dwell_time_sec: 0,
          is_tainted: opts.is_fraud,
          is_downstream_drain: false,
          shared_device_hmac: opts.shared_dev,
          shared_ip_hmac: opts.shared_ip,
          label: 'Salted HMAC Link',
        },
      ],
      shared_device_hmac: opts.shared_dev,
      shared_ip_hmac: opts.shared_ip,
      downstream_drain_detected: opts.downstream_drain > 0,
      downstream_drain_amount: opts.downstream_drain,
      tainted_inflow: opts.tainted_inflow,
      total_balance,
    },
    voice_guidance: {
      en_IN: {
        lang: 'en-IN',
        rate: opts.is_fraud ? 1.08 : 0.94,
        pitch: opts.is_fraud ? 1.06 : 0.98,
        customer_rate: 0.9,
        customer_pitch: 0.98,
        investigator_script: opts.is_fraud
          ? `Urgent Vyuham alert: ${opts.target} scored ${opts.risk_score} out of 100 under ${opts.typology}. Apply a LIBR targeted lien of ₹${opts.held_amount.toLocaleString('en-IN')} while keeping ₹${opts.free_balance.toLocaleString('en-IN')} clean balance unrestricted.`
          : `Clearance notice: ${opts.tx_id} on ${opts.target} is a legitimate transaction scoring ${opts.risk_score} out of 100. No hold applied.`,
        customer_script: opts.is_fraud
          ? `Important RBI Notice: Only ₹${opts.held_amount.toLocaleString('en-IN')} is on a temporary zero-fee hold. Your clean salary and savings of ₹${opts.free_balance.toLocaleString('en-IN')} remain completely free for rent, groceries, and EMIs.`
          : `All clear: Your ₹${opts.amount.toLocaleString('en-IN')} transaction is verified legitimate and your full balance of ₹${opts.free_balance.toLocaleString('en-IN')} is available.`,
      },
      ta_IN: {
        lang: 'ta-IN',
        rate: 0.88,
        pitch: 0.98,
        customer_script: opts.is_fraud
          ? `முக்கிய RBI அறிவிப்பு: சர்ச்சைக்குரிய ₹${opts.held_amount.toLocaleString('en-IN')} மட்டுமே தற்காலிக கட்டணமில்லா நிறுத்தத்தில் உள்ளது. உங்கள் சுத்தமான இருப்பு ₹${opts.free_balance.toLocaleString('en-IN')} வாடகை, மளிகை மற்றும் EMI-க்கு தடையின்றி பயன்படுத்தலாம்.`
          : `சரிபார்ப்பு முடிந்தது: ₹${opts.amount.toLocaleString('en-IN')} பரிவர்த்தனை பாதுகாப்பானது. உங்கள் முழு இருப்பு ₹${opts.free_balance.toLocaleString('en-IN')} தடையின்றி பயன்படுத்தலாம்.`,
      },
    },
    account_profile: {
      account_id: opts.target,
      bank: opts.bank,
      kyc_tier: opts.typology === 'IDENTITY_THEFT' ? 'MIN_KYC' : 'FULL_KYC',
      account_age_days: opts.is_fraud ? 28 : 940,
      ewma_baseline_amt: 6800,
      ewma_baseline_std: 2400,
      current_amount: opts.amount,
    },
    features: {
      tx_id: opts.tx_id,
      account_id: opts.target,
      source: opts.source,
      target: opts.target,
      amount: opts.amount,
      typology: opts.typology,
      amount_ratio: opts.is_fraud ? 12.5 : 0.65,
      amount_z: opts.is_fraud ? 8.4 : 0.3,
      is_off_hour: opts.is_off_hour,
      dwell_time_sec: opts.dwell,
      rapid_passthrough: rapid,
      smurf_micro_flag: opts.smurf,
      shared_device_accounts: opts.is_fraud ? 6 : 1,
      shared_ip_accounts: opts.is_fraud ? 6 : 1,
      new_device_flag: opts.is_fraud ? 1 : 0,
      src_out_degree: opts.is_fraud ? 14 : 3,
      dst_in_degree: opts.is_fraud ? 18 : 4,
      fan_asymmetry: opts.is_fraud ? 10 : 1,
      dst_pagerank_x1k: opts.is_fraud ? 14.5 : 2.1,
      min_kyc_age_risk: opts.is_fraud ? 1 : 0,
    },
  };
}

export const FALLBACK_SCENARIOS: DemoScenario[] = [
  makeScenario({
    scenario_id: 'coordinated_txn',
    alias: 'mule_ring',
    title: 'Coordinated 4-Hop Mule Ring',
    typology: 'COORDINATED_TXN',
    description: 'Synchronized multi-hop ring sharing salted HMAC device/IP with <90s dwell.',
    tx_id: 'TXN-19001',
    source: 'ACC-1005',
    target: 'ACC-1126',
    amount: 154545.45,
    risk_score: 91.4,
    is_fraud: true,
    held_amount: 85000,
    free_balance: 54000,
    tainted_inflow: 142000,
    downstream_drain: 57000,
    jur: CHENNAI_JUR,
    bank: 'HDFC Bank',
    signals: [
      'Amount Z-score +8.4σ above EWMA baseline',
      'Rapid pass-through dwell (42s)',
      'Shared salted HMAC Device/IP (6 accts / 6 IPs)',
    ],
    shared_dev: 'DEV-HMAC-9F31A8C04E7211B5',
    shared_ip: 'IP-HMAC-4B19C82E77D031A9',
    dwell: 42,
    is_off_hour: 1,
    smurf: 0,
  }),
  makeScenario({
    scenario_id: 'account_takeover',
    alias: 'ato',
    title: 'Account Takeover (2–4 AM ATO)',
    typology: 'ACCOUNT_TAKEOVER',
    description: 'Off-hours 10x baseline ticket drain from unrecognized device/IP to exit wallet.',
    tx_id: 'TXN-20001',
    source: 'ACC-1012',
    target: 'ACC-1132',
    amount: 116363.64,
    risk_score: 84.2,
    is_fraud: true,
    held_amount: 64000,
    free_balance: 78000,
    tainted_inflow: 112000,
    downstream_drain: 48000,
    jur: MUMBAI_JUR,
    bank: 'Axis Bank',
    signals: [
      'Off-hours IST activity (02:35 IST)',
      'Amount Z-score +10.2σ above EWMA baseline',
      'Unrecognized device fingerprint vs. home profile',
    ],
    shared_dev: 'DEV-HMAC-7A10E22F91B48C01',
    shared_ip: 'IP-HMAC-8D42F019C3A120E7',
    dwell: 35,
    is_off_hour: 1,
    smurf: 0,
  }),
  makeScenario({
    scenario_id: 'fake_merchant',
    alias: 'fake_merchant',
    title: 'Fake / Shell Merchant Scam',
    typology: 'FAKE_MERCHANT',
    description: 'Payment gateway fan-in followed by immediate zero-inventory settlement sweep.',
    tx_id: 'TXN-21001',
    source: 'ACC-1024',
    target: 'ACC-1137',
    amount: 48500,
    risk_score: 63.5,
    is_fraud: true,
    held_amount: 48500,
    free_balance: 36000,
    tainted_inflow: 96000,
    downstream_drain: 47500,
    jur: DELHI_JUR,
    bank: 'IndusInd Bank',
    signals: [
      'High PG fan-in asymmetry with zero vendor outflows',
      'Rapid pass-through dwell (55s)',
      'Shared salted HMAC Device/IP across shell sweep',
    ],
    shared_dev: 'DEV-HMAC-5E81C02B44D91A33',
    shared_ip: 'IP-HMAC-2F77B809A1E43C60',
    dwell: 55,
    is_off_hour: 0,
    smurf: 0,
  }),
  makeScenario({
    scenario_id: 'money_laundering',
    alias: 'smurfing',
    title: 'Split-Hop Smurfing (<₹50k)',
    typology: 'MONEY_LAUNDERING',
    description: 'Sub-threshold structuring tranches converging into an aggregator sink.',
    tx_id: 'TXN-22001',
    source: 'ACC-1044',
    target: 'ACC-1149',
    amount: 48900,
    risk_score: 94.5,
    is_fraud: true,
    held_amount: 48900,
    free_balance: 42000,
    tainted_inflow: 195600,
    downstream_drain: 146700,
    jur: BLR_JUR,
    bank: 'Federal Bank',
    signals: [
      'Sub-₹50,000 split-hop smurfing convergence',
      'Rapid pass-through dwell (38s)',
      'Off-hours IST structuring burst',
    ],
    shared_dev: 'DEV-HMAC-1C94D77E62A08B55',
    shared_ip: 'IP-HMAC-6A30E11C89F45D22',
    dwell: 38,
    is_off_hour: 1,
    smurf: 1,
  }),
  makeScenario({
    scenario_id: 'identity_theft',
    alias: 'identity_theft',
    title: 'Identity Theft / Synthetic KYC',
    typology: 'IDENTITY_THEFT',
    description: 'MIN_KYC accounts sharing emulator device/IP clusters with velocity mismatch.',
    tx_id: 'TXN-18001',
    source: 'ACC-1018',
    target: 'ACC-1120',
    amount: 72000,
    risk_score: 90.6,
    is_fraud: true,
    held_amount: 72000,
    free_balance: 31000,
    tainted_inflow: 72000,
    downstream_drain: 0,
    jur: CHENNAI_JUR,
    bank: 'Kotak Mahindra',
    signals: [
      'MIN_KYC age vs. volume velocity mismatch',
      'Shared salted HMAC Device/IP across 6 mule accounts',
      'Off-hours IST transfer',
    ],
    shared_dev: 'DEV-HMAC-3B52A11F88C70D19',
    shared_ip: 'IP-HMAC-9E20D44A71B35C88',
    dwell: 64,
    is_off_hour: 1,
    smurf: 0,
  }),
  makeScenario({
    scenario_id: 'innocent_split',
    alias: 'innocent_split',
    title: 'Innocent Group Dinner Split',
    typology: 'INNOCENT_SPLIT',
    description: 'Genuine evening friend bill split on verified home devices — zero hold required.',
    tx_id: 'TXN-15601',
    source: 'ACC-1001',
    target: 'ACC-1002',
    amount: 3200,
    risk_score: 18.0,
    is_fraud: false,
    held_amount: 0,
    free_balance: 123817.54,
    tainted_inflow: 0,
    downstream_drain: 0,
    jur: BLR_JUR,
    bank: 'SBI',
    signals: ['Within normal EWMA baseline & verified home device/IP'],
    shared_dev: 'DEV-HMAC-5624117E1E096CC9',
    shared_ip: 'IP-HMAC-F21959E6836D536C',
    dwell: 14500,
    is_off_hour: 0,
    smurf: 0,
  }),
];

export function scenarioToScoreResponse(sc: DemoScenario): ScoreResponse {
  return {
    tx_id: sc.tx_id,
    account_id: sc.account_id,
    source: sc.source,
    target: sc.target,
    amount: sc.amount,
    typology: sc.typology,
    risk_score: sc.risk_score,
    predicted_fraud: sc.predicted_fraud,
    threshold_used: 50.0,
    isolation_forest_anomaly_score: sc.predicted_fraud ? 0.68 : 0.34,
    total_balance: sc.total_balance,
    tainted_inflow: sc.tainted_inflow,
    held_amount: sc.held_amount,
    free_balance: sc.free_balance,
    downstream_drain: sc.downstream_drain,
    signals: sc.signals,
    signal_breakdown: sc.signal_breakdown,
    connection_analyzer: sc.connection_analyzer,
    voice_guidance: sc.voice_guidance,
    account_profile: sc.account_profile,
    pin_code: sc.pin_code,
    police_station: sc.police_jurisdiction.police_station,
    nearest_police_station: sc.police_jurisdiction.police_station,
    cyber_cell: sc.police_jurisdiction.cyber_cell,
    police_jurisdiction: sc.police_jurisdiction,
  };
}

export function buildFallbackBrief(score: ScoreResponse): CopilotBriefResponse {
  const isFraud = score.predicted_fraud === 1;
  return {
    model: 'gemini-3.8-flash',
    source: 'offline_fallback',
    fallback_reason: 'Using cached RBI copilot brief while backend is offline/unreachable',
    brief: {
      investigator_summary: isFraud
        ? `Transaction ${score.tx_id} on ${score.account_id} (₹${score.amount.toLocaleString('en-IN')}) scored ${score.risk_score.toFixed(1)}/100 under ${score.typology}. Signals: ${score.signals.join('; ')}. Apply a LIBR targeted lien of ₹${score.held_amount.toLocaleString('en-IN')} while keeping ₹${score.free_balance.toLocaleString('en-IN')} clean funds spendable.`
        : `Transaction ${score.tx_id} (${score.account_id}, ₹${score.amount.toLocaleString('en-IN')}) scored ${score.risk_score.toFixed(1)}/100 (${score.typology}) and matches clean baseline behavior; no lien required.`,
      recommended_action: isFraud ? 'TARGETED_RBI_HOLD_AND_NCRP_PREALERT' : 'CLEARED_NO_HOLD',
      customer_message_en: score.voice_guidance.en_IN.customer_script,
      customer_message_ta: score.voice_guidance.ta_IN.customer_script,
      ncrp_str_draft: isFraud
        ? `NCRP-CFCFRMS / FIU-IND STR DRAFT | Ref: ${score.tx_id} | Account: ${score.account_id} (PIN ${score.pin_code}) | Jurisdiction: ${score.police_station} / ${score.cyber_cell} | Disputed Hold: ₹${score.held_amount.toLocaleString('en-IN')} | Downstream Drain: ₹${score.downstream_drain.toLocaleString('en-IN')}.`
        : `NO STR REQUIRED: ${score.tx_id} verified clean.`,
    },
  };
}

export const FALLBACK_ALERTS: AlertItem[] = [...FALLBACK_SCENARIOS]
  .sort((a, b) => b.risk_score - a.risk_score)
  .map((sc) => ({
    tx_id: sc.tx_id,
    account_id: sc.account_id,
    source: sc.source,
    target: sc.target,
    typology: sc.typology,
    amount: sc.amount,
    risk_score: sc.risk_score,
    priority_value: Number((sc.risk_score * sc.amount).toFixed(2)),
    severity:
      sc.risk_score >= 90
        ? 'CRITICAL'
        : sc.risk_score >= 75
        ? 'HIGH'
        : sc.risk_score >= 45
        ? 'MEDIUM'
        : 'LOW',
    bank: sc.account_profile.bank,
    pin_code: sc.pin_code,
    signals: sc.signals,
    features: sc.features,
  }));

export const FALLBACK_CASES: HoldCase[] = SAMPLE_HOLD_CASES;

export const FALLBACK_AUDIT_LOG: AuditEntry[] = [
  {
    audit_id: 'AUD-0003',
    day: 0,
    timestamp: '2026-12-04 10:00 IST',
    actor: 'Vyuham 0–30d SOP Scheduler',
    action: 'CASE_ESCALATED_DAY7',
    case_id: 'VY-2026-0844',
    details: 'Day 7 non-response routed to Parliament Street Police Station & IFSO Special Cell (NCRP).',
    severity: 'CRITICAL',
  },
  {
    audit_id: 'AUD-0002',
    day: -2,
    timestamp: '2026-12-02 10:00 IST',
    actor: 'Customer (ACC-1132)',
    action: 'PROOF_SUBMITTED',
    case_id: 'VY-2026-0843',
    details: 'Uploaded consulting_invoice_nov2026.pdf for Bank Nodal Officer review.',
    severity: 'INFO',
  },
  {
    audit_id: 'AUD-0001',
    day: 0,
    timestamp: '2026-12-04 10:00 IST',
    actor: 'Investigator / Vyuham SOP',
    action: 'TARGETED_HOLD_PLACED',
    case_id: 'VY-2026-0842',
    details: 'Placed LIBR targeted lien of ₹85,000 on ACC-1126 (₹54,000 clean balance preserved).',
    severity: 'WARN',
  },
];

export const FALLBACK_METRICS: MetricsResponse = {
  project: 'Vyuham (PS-FIN-03 | Team Athena COC-140)',
  regulatory_alignment: 'RBI/2026-27/311–316 (Nov 27, 2026)',
  evaluated_live: false,
  threshold_used: 50,
  weights: { behavioral: 0.32, anomaly: 0.33, graph: 0.35 },
  Accuracy: 100,
  Precision: 100,
  Recall: 100,
  'F1-Score': 100,
  FPR: 0,
  latency_ms_per_tx: 0.0227,
  clean_cashflow_preserved_pct: 100,
  confusion_matrix_live: { tp: 2200, fp: 0, tn: 6700, fn: 0 },
  feature_importances: {
    src_out_degree: 0.1942,
    new_device_flag: 0.1489,
    rapid_passthrough: 0.1365,
    shared_ip_accounts: 0.1321,
    smurf_micro_flag: 0.1244,
    dwell_time_sec: 0.1182,
    isolation_forest_anomaly_score: 0.1045,
    amount_ratio: 0.0211,
  },
  dataset_summary: {
    total_accounts: 150,
    total_transactions: 8900,
    legitimate_transactions: 6700,
    fraud_transactions: 2200,
    typology_counts: {
      CLEAN_BASELINE: 5600,
      INNOCENT_SPLIT: 1100,
      MONEY_LAUNDERING: 460,
      IDENTITY_THEFT: 440,
      COORDINATED_TXN: 440,
      FAKE_MERCHANT: 440,
      ACCOUNT_TAKEOVER: 420,
    },
  },
};

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildFallbackReceipt(c: HoldCase): ReceiptResponse {
  const docType =
    c.status === 'CLEARED'
      ? 'clearance_receipt'
      : c.status === 'POLICE_ESCALATED'
      ? 'escalation_packet'
      : 'hold_receipt';
  const sha = `OFFLINE-${c.case_id.replace(/[^A-Z0-9]/g, '')}-SHA256`;
  const safeCaseId = escapeHtml(c.case_id);
  const safeAccountId = escapeHtml(c.account_id);
  const safeBank = escapeHtml(c.bank);
  const safeStatus = escapeHtml(c.status);
  const safeStation = escapeHtml(c.police_jurisdiction?.police_station || '');
  return {
    case_id: c.case_id,
    doc_type: docType,
    sha256_hash: sha,
    case: c,
    payload: {
      document_type: docType.toUpperCase(),
      case_id: c.case_id,
      held_amount_inr: c.held_amount,
      free_balance_inr: c.free_balance,
    },
    html: `<!doctype html><html><body style="font-family:Segoe UI,Arial,sans-serif;padding:24px;"><h2>Vyuham RBI Receipt — ${safeCaseId}</h2><p>Account: ${safeAccountId} (${safeBank}) | Status: ${safeStatus}</p><p>Held: ₹${c.held_amount.toLocaleString('en-IN')} | Free Balance: ₹${c.free_balance.toLocaleString('en-IN')} | Fee: ₹0.00</p><p>Jurisdiction: ${safeStation}</p></body></html>`,
  };
}
