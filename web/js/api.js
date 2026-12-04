export const API_BASE =
  window.location.port === '8000' ? '' : 'http://localhost:8000';

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(errText || `HTTP ${res.status}`);
  }
  return res.json();
}

export const api = {
  health: () => request('/api/health'),
  getScenarios: () => request('/api/demo/scenarios'),
  getAlerts: (limit = 15) => request(`/api/alerts?limit=${limit}`),
  getCases: () => request('/api/cases'),
  getMetrics: () => request('/api/metrics'),
  scoreTransaction: (payload) =>
    request('/api/score', { method: 'POST', body: JSON.stringify(payload) }),
  getCopilotBrief: (payload) =>
    request('/api/copilot/brief', { method: 'POST', body: JSON.stringify(payload) }),
  askCopilot: (payload) =>
    request('/api/copilot/ask', { method: 'POST', body: JSON.stringify(payload) }),
  submitFeedback: (payload) =>
    request('/api/feedback', { method: 'POST', body: JSON.stringify(payload) }),
  createHold: (payload) =>
    request('/api/hold/create', { method: 'POST', body: JSON.stringify(payload) }),
  submitProof: (payload) =>
    request('/api/hold/proof', { method: 'POST', body: JSON.stringify(payload) }),
  advanceHold: (payload) =>
    request('/api/hold/advance', { method: 'POST', body: JSON.stringify(payload) }),
  getReceipt: (caseId, docType) =>
    request(
      `/api/receipt/${encodeURIComponent(caseId)}${docType ? `?doc_type=${docType}` : ''}`
    ),
};
