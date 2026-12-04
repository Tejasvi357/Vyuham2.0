import type {
  AlertItem,
  CopilotBriefResponse,
  DemoScenario,
  HoldCase,
  MetricsResponse,
  ReceiptResponse,
  ScoreResponse,
  TransactionFeatures,
  AuditEntry,
} from './types';

export const API_BASE =
  (import.meta.env.VITE_API_BASE_URL as string) ||
  (import.meta.env.VITE_API_BASE as string) ||
  'http://localhost:8000';

const REQUEST_TIMEOUT_MS = 8000;

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) },
      signal: controller.signal,
      ...options,
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(errText || `HTTP ${res.status}`);
    }
    return res.json() as Promise<T>;
  } finally {
    clearTimeout(timer);
  }
}

export const api = {
  health: () => request<{ status: string; current_day: number; total_transactions: number }>('/api/health'),
  getScenarios: () =>
    request<{ count: number; current_day: number; scenarios: DemoScenario[] }>('/api/demo/scenarios'),
  getAlerts: (limit = 15) =>
    request<{ count: number; risk_threshold: number; alerts: AlertItem[] }>(`/api/alerts?limit=${limit}`),
  getCases: () =>
    request<{
      current_day: number;
      risk_threshold: number;
      weights: Record<string, number>;
      cases: HoldCase[];
      audit_log: AuditEntry[];
    }>('/api/cases'),
  getMetrics: () => request<MetricsResponse>('/api/metrics'),
  scoreTransaction: (payload: TransactionFeatures) =>
    request<ScoreResponse>('/api/score', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getCopilotBrief: (payload: Record<string, unknown>) =>
    request<CopilotBriefResponse>('/api/copilot/brief', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  askCopilot: (payload: { question: string; case_id?: string; lang?: string; context?: Record<string, unknown> }) =>
    request<{ answer: string; source: string; lang: string }>('/api/copilot/ask', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  submitFeedback: (payload: {
    tx_id?: string;
    account_id?: string;
    decision: 'CONFIRM_FRAUD' | 'FALSE_POSITIVE';
    dominant_signal?: string;
    note?: string;
  }) =>
    request<{
      status: string;
      feedback: {
        feedback_id: string;
        decision: string;
        updated_weights: Record<string, number>;
        updated_threshold: number;
      };
      audit_log: AuditEntry[];
    }>('/api/feedback', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  createHold: (payload: {
    account_id: string;
    tx_id?: string;
    amount: number;
    typology: string;
    risk_score: number;
    reason?: string;
    downstream_drain?: number;
  }) =>
    request<{ status: string; case: HoldCase; hold_receipt: ReceiptResponse }>('/api/hold/create', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  submitProof: (payload: {
    case_id?: string;
    doc_type: string;
    filename: string;
    explanation: string;
    voice_transcript?: string;
  }) =>
    request<{ status: string; case: HoldCase }>('/api/hold/proof', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  advanceHold: (payload: {
    days: number;
    case_id?: string;
    officer_action?: string;
    officer_name?: string;
    notes?: string;
    target_stage?: string;
  }) =>
    request<{
      status: string;
      current_day: number;
      auto_escalated_cases: string[];
      auto_released_cases?: string[];
      cases: HoldCase[];
      audit_log: AuditEntry[];
    }>('/api/hold/advance', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getReceipt: (caseId: string, docType?: string) =>
    request<ReceiptResponse>(`/api/receipt/${encodeURIComponent(caseId)}${docType ? `?doc_type=${docType}` : ''}`),
};
