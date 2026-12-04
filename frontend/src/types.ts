export type PortalTab = 'investigator' | 'compliance' | 'customer';

export interface PoliceJurisdiction {
  pin_code: string;
  city: string;
  state?: string;
  police_station: string;
  cyber_cell: string;
  station_code: string;
}

export interface SignalItem {
  label: string;
  raw_score: number;
  points: number;
  weight: number;
}

export interface SignalBreakdown {
  behavioral: SignalItem;
  anomaly: SignalItem;
  graph: SignalItem;
  weights: Record<string, number>;
}

export interface GraphNodeData {
  id: string;
  label: string;
  node_type: 'Account' | 'Wallet' | 'Merchant' | 'Device/IP' | 'Gateway' | string;
  bank: string;
  balance: number;
  tainted_inflow: number;
  is_flagged: boolean;
  downstream_drain: boolean;
  hmac_id: string;
}

export interface GraphEdgeData {
  id: string;
  source: string;
  target: string;
  amount: number;
  channel: string;
  dwell_time_sec: number;
  is_tainted: boolean;
  is_downstream_drain: boolean;
  shared_device_hmac: string;
  shared_ip_hmac: string;
  label: string;
}

export interface ConnectionAnalyzer {
  nodes: GraphNodeData[];
  edges: GraphEdgeData[];
  shared_device_hmac: string;
  shared_ip_hmac: string;
  downstream_drain_detected: boolean;
  downstream_drain_amount: number;
  tainted_inflow: number;
  total_balance: number;
}

export interface VoiceGuidance {
  en_IN: {
    lang: string;
    rate: number;
    pitch: number;
    customer_rate: number;
    customer_pitch: number;
    investigator_script: string;
    customer_script: string;
  };
  ta_IN: {
    lang: string;
    rate: number;
    pitch: number;
    customer_script: string;
  };
}

export interface AccountProfile {
  account_id: string;
  bank: string;
  kyc_tier: string;
  account_age_days: number;
  ewma_baseline_amt: number;
  ewma_baseline_std: number;
  current_amount: number;
}

export interface TransactionFeatures {
  tx_id?: string;
  account_id: string;
  source: string;
  target: string;
  amount: number;
  typology: string;
  device_hash?: string;
  ip_hash?: string;
  amount_ratio: number;
  amount_z: number;
  is_off_hour: number;
  dwell_time_sec: number;
  rapid_passthrough: number;
  smurf_micro_flag: number;
  shared_device_accounts: number;
  shared_ip_accounts: number;
  new_device_flag: number;
  src_out_degree: number;
  dst_in_degree: number;
  fan_asymmetry: number;
  dst_pagerank_x1k: number;
  min_kyc_age_risk: number;
}

export interface DemoScenario {
  scenario_id: string;
  alias: string;
  title: string;
  typology: string;
  description: string;
  tx_id: string;
  source: string;
  target: string;
  account_id: string;
  amount: number;
  risk_score: number;
  predicted_fraud: number;
  total_balance: number;
  tainted_inflow: number;
  held_amount: number;
  free_balance: number;
  downstream_drain: number;
  pin_code: string;
  police_jurisdiction: PoliceJurisdiction;
  signals: string[];
  signal_breakdown: SignalBreakdown;
  connection_analyzer: ConnectionAnalyzer;
  voice_guidance: VoiceGuidance;
  account_profile: AccountProfile;
  features: TransactionFeatures;
}

export interface ScoreResponse {
  tx_id: string;
  account_id: string;
  source: string;
  target: string;
  amount: number;
  typology: string;
  risk_score: number;
  predicted_fraud: number;
  threshold_used: number;
  isolation_forest_anomaly_score: number;
  total_balance: number;
  tainted_inflow: number;
  held_amount: number;
  free_balance: number;
  downstream_drain: number;
  signals: string[];
  signal_breakdown: SignalBreakdown;
  connection_analyzer: ConnectionAnalyzer;
  voice_guidance: VoiceGuidance;
  account_profile: AccountProfile;
  pin_code: string;
  police_station: string;
  nearest_police_station: string;
  cyber_cell: string;
  police_jurisdiction: PoliceJurisdiction;
}

export interface AlertItem {
  tx_id: string;
  account_id: string;
  source: string;
  target: string;
  typology: string;
  amount: number;
  risk_score: number;
  priority_value: number;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | string;
  bank: string;
  pin_code: string;
  signals: string[];
  features: TransactionFeatures;
}

export interface CopilotBriefData {
  investigator_summary: string;
  recommended_action: string;
  customer_message_en: string;
  customer_message_ta: string;
  ncrp_str_draft: string;
}

export interface CopilotBriefResponse {
  model: string;
  source: string;
  fallback_reason: string | null;
  brief: CopilotBriefData;
  scoring_context?: Record<string, unknown>;
}

export interface HoldCase {
  case_id: string;
  circular_ref: string;
  tx_id: string;
  account_id: string;
  bank: string;
  pin_code: string;
  city: string;
  typology: string;
  risk_score: number;
  reason: string;
  status: 'HOLD_PLACED' | 'PROOF_SUBMITTED' | 'POLICE_ESCALATED' | 'CLEARED' | 'CONFIRMED_MULE' | string;
  stage_label?: string;
  placed_day: number;
  days_elapsed: number;
  proof_deadline_day: number;
  statutory_cap_day: number;
  placed_at: string;
  total_balance: number;
  held_amount: number;
  free_balance: number;
  tainted_inflow?: number;
  downstream_drain: number;
  nearest_police_station?: string;
  police_jurisdiction: PoliceJurisdiction;
  proof: {
    doc_type: string;
    filename: string;
    explanation: string;
    voice_transcript?: string;
    sha256_ref: string;
    submitted_day: number;
    submitted_at: string;
  } | null;
  ncrp_packet: {
    ncrp_ack_id: string;
    fiu_str_ref: string;
    trigger_reason: string;
    escalated_day: number;
    escalated_at: string;
    circular_clause: string;
    jurisdictional_police_station: string;
    nearest_police_station?: string;
    cyber_crime_cell: string;
    station_code: string;
    pin_code: string;
    held_amount_inr: number;
    free_clean_balance_inr: number;
    downstream_drain_inr: number;
  } | null;
  officer_decision: {
    action: string;
    officer_name: string;
    notes: string;
    decided_day: number;
    released_amount?: number;
  } | null;
}

export interface AuditEntry {
  audit_id: string;
  day: number;
  timestamp: string;
  actor: string;
  action: string;
  case_id: string;
  details: string;
  severity: string;
}

export interface MetricsResponse {
  project: string;
  regulatory_alignment: string;
  evaluated_live?: boolean;
  threshold_used?: number;
  weights?: Record<string, number>;
  Accuracy: number;
  Precision: number;
  Recall: number;
  'F1-Score': number;
  FPR: number;
  latency_ms_per_tx: number;
  clean_cashflow_preserved_pct: number;
  confusion_matrix_live?: { tp: number; fp: number; tn: number; fn: number };
  confusion_matrix_test?: { tp: number; fp: number; tn: number; fn: number };
  feature_importances?: Record<string, number>;
  dataset_summary?: {
    total_accounts: number;
    total_transactions: number;
    legitimate_transactions: number;
    fraud_transactions: number;
    typology_counts: Record<string, number>;
  };
}

export interface ReceiptResponse {
  case_id: string;
  doc_type: string;
  sha256_hash: string;
  case: HoldCase;
  payload: Record<string, unknown>;
  html: string;
}
