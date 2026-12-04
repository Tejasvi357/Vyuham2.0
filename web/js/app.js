import { api } from './api.js';
import { escHtml, fmtInr, mountConnectionGraph } from './graph.js';
import { renderRbiModal } from './rbiModal.js';
import { speakGuidance, startSpeechRecognition, stopSpeaking } from './voice.js';

const SCENARIO_LABELS = {
  mule_ring: 'Mule Ring',
  ato: 'Account Takeover',
  fake_merchant: 'Fake Merchant',
  smurfing: 'Split-Hop Smurfing',
  identity_theft: 'Identity Theft',
  innocent_split: 'Innocent Split',
};

const SLA_STEPS = [
  { key: 'day0', label: 'Day 0 Hold', sub: 'LIBR Lien Placed' },
  { key: 'cust7', label: '7-Day Customer', sub: 'Proof Window' },
  { key: 'bank7', label: '7-Day Bank', sub: 'Compliance Review' },
  { key: 'pol30', label: '30-Day Police', sub: 'NCRP / PIN Referral' },
  { key: 'rel31', label: 'Day-31 Auto-Release', sub: 'Statutory Cap' },
];

const state = {
  sidebarOpen: true,
  portal: 'investigator', // 'investigator' | 'compliance' | 'customer'
  legalOpen: false,
  legalTab: 'sop',
  verifyLive: true,
  lang: 'en-IN',
  complianceBottomTab: 'audit', // 'audit' | 'ieee'

  scenarios: [],
  activeScenarioId: 'mule_ring',
  alerts: [],
  scoreResult: null,
  scoringLoading: false,
  copilotBrief: null,
  briefLoading: false,
  showPacket: false,

  cases: [],
  activeCaseId: 'VY-2026-0842',
  currentDay: 0,
  auditLog: [],
  weights: { behavioral: 0.32, anomaly: 0.33, graph: 0.35 },
  riskThreshold: 50,
  metrics: null,
  receipt: null,

  feedbackBanner: null,
  toast: null,
  assistantBanner: null,
  busy: false,
  speakingTarget: null, // 'inv' | 'cust-en' | 'cust-ta' | null
  listening: false,

  chatMessages: [],
  proofDocType: 'Salary Slip / Employment Proof',
  proofFilename: 'november_salary_slip.pdf',
  proofExplanation: 'Legitimate salary credit and verified freelance invoice settlement.',
  proofTranscript: '',
};

const appRoot = document.getElementById('app');
let modalRoot = null;

function getActiveCase() {
  return state.cases.find((c) => c.case_id === state.activeCaseId) || state.cases[0] || null;
}

function getActiveStepIdx(c) {
  if (!c) return 0;
  if (
    c.status === 'CLEARED' ||
    c.officer_decision?.action === 'AUTO_RELEASE_DAY31' ||
    c.days_elapsed >= 31
  ) {
    return 4;
  }
  if (c.status === 'POLICE_ESCALATED') return 3;
  if (c.status === 'PROOF_SUBMITTED') return 2;
  if (c.days_elapsed >= 1) return 1;
  return 0;
}

function setToast(msg) {
  state.toast = msg;
  render();
  setTimeout(() => {
    if (state.toast === msg) {
      state.toast = null;
      render();
    }
  }, 4500);
}

async function refreshCasesAndAudit() {
  const res = await api.getCases();
  state.cases = res.cases;
  state.currentDay = res.current_day;
  state.auditLog = res.audit_log;
  state.weights = res.weights;
  state.riskThreshold = res.risk_threshold;
}

async function runScore(features, fetchBrief = true) {
  state.scoringLoading = true;
  state.feedbackBanner = null;
  render();
  try {
    const scored = await api.scoreTransaction(features);
    state.scoreResult = scored;
    state.copilotBrief = null;
    state.scoringLoading = false;
    render();
    if (fetchBrief) {
      await generateBrief();
    }
    return scored;
  } catch (err) {
    state.scoringLoading = false;
    setToast(`Scoring error: ${err.message}`);
    render();
    return null;
  }
}

async function generateBrief() {
  const s = state.scoreResult;
  if (!s) return;
  state.briefLoading = true;
  render();
  try {
    state.copilotBrief = await api.getCopilotBrief({
      tx_id: s.tx_id,
      account_id: s.account_id,
      source: s.source,
      target: s.target,
      amount: s.amount,
      typology: s.typology,
      risk_score: s.risk_score,
      predicted_fraud: s.predicted_fraud,
      held_amount: s.held_amount,
      free_balance: s.free_balance,
      signals: s.signals,
    });
  } catch (err) {
    setToast(`Copilot notice: ${err.message}`);
  } finally {
    state.briefLoading = false;
    render();
  }
}

async function init() {
  render();
  try {
    const [scRes, alRes, casesRes, metRes] = await Promise.all([
      api.getScenarios(),
      api.getAlerts(15),
      api.getCases(),
      api.getMetrics(),
    ]);
    state.scenarios = scRes.scenarios || [];
    state.alerts = alRes.alerts || [];
    state.cases = casesRes.cases || [];
    state.currentDay = casesRes.current_day || 0;
    state.auditLog = casesRes.audit_log || [];
    state.weights = casesRes.weights || state.weights;
    state.riskThreshold = casesRes.risk_threshold || 50;
    state.metrics = metRes;

    if (state.cases.length > 0) {
      state.activeCaseId = state.cases[0].case_id;
    }
    if (state.scenarios.length > 0) {
      state.activeScenarioId = state.scenarios[0].alias;
      await runScore(state.scenarios[0].features, true);
    } else {
      render();
    }
  } catch (err) {
    setToast(`Unable to reach backend at http://localhost:8000 (${err.message})`);
    render();
  }
}

function renderInvestigatorHtml() {
  const s = state.scoreResult;
  const isFlagged = (s?.predicted_fraud || 0) === 1;
  const beh = s?.signal_breakdown?.behavioral;
  const anom = s?.signal_breakdown?.anomaly;
  const graphSig = s?.signal_breakdown?.graph;
  const prof = s?.account_profile;

  return `
    <!-- 1-Click Scenario Bar -->
    <div class="card">
      <div class="card-body">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;">
          <div>
            <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#64748B;">
              1-Click Typology Simulator
            </div>
            <div style="font-size:12px;color:#64748B;">
              Trigger any fraud typology or innocent split to run live ML + IsolationForest + NetworkX scoring.
            </div>
          </div>
          <span class="font-mono badge badge-medium" style="background:#FAF9F6;border-color:#E7E3DA;">
            Threshold: ${state.riskThreshold.toFixed(1)} · B:${Number(state.weights.behavioral).toFixed(2)} A:${Number(state.weights.anomaly).toFixed(2)} G:${Number(state.weights.graph).toFixed(2)}
          </span>
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:12px;">
          ${state.scenarios
            .map((sc) => {
              const active = state.activeScenarioId === sc.alias || state.activeScenarioId === sc.scenario_id;
              const isClean = sc.typology === 'INNOCENT_SPLIT';
              const lbl = SCENARIO_LABELS[sc.alias] || sc.title;
              return `
                <button data-scenario="${escHtml(sc.alias)}"
                        class="scenario-chip ${isClean ? 'clean' : ''} ${active ? 'active' : ''}">
                  ▶ ${escHtml(lbl)}
                </button>
              `;
            })
            .join('')}
        </div>
      </div>
    </div>

    <div class="inv-grid">
      <!-- Prioritized Alert Queue -->
      <div class="card" style="overflow:hidden;display:flex;flex-direction:column;">
        <div class="card-header">
          <div>
            <div class="font-serif" style="font-size:16px;font-weight:600;">Prioritized Alert Queue</div>
            <div style="font-size:11px;color:#64748B;">Ranked CRITICAL → HIGH → MEDIUM</div>
          </div>
          <span class="badge badge-navy font-mono" style="font-size:10px;">Risk × Tainted ₹</span>
        </div>
        <div style="max-height:540px;overflow-y:auto;">
          ${state.alerts
            .map((al) => {
              const selected = s?.tx_id === al.tx_id;
              const bCls =
                al.severity === 'CRITICAL'
                  ? 'badge-critical'
                  : al.severity === 'HIGH'
                  ? 'badge-high'
                  : 'badge-medium';
              return `
                <button data-alert="${escHtml(al.tx_id)}" class="alert-row ${selected ? 'selected' : ''}">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                    <span class="font-mono" style="font-size:12px;font-weight:600;">
                      ${escHtml(al.tx_id)} · ${escHtml(al.account_id)}
                    </span>
                    <span class="badge ${bCls}" style="font-size:10px;">${escHtml(al.severity)}</span>
                  </div>
                  <div style="display:flex;justify-content:space-between;font-size:12px;color:#475569;margin-top:4px;">
                    <span>${escHtml(al.typology.replace('_', ' '))}</span>
                    <strong style="color:#1A2433;">₹${fmtInr(al.amount)}</strong>
                  </div>
                  <div style="display:flex;justify-content:space-between;font-size:11px;color:#64748B;margin-top:3px;">
                    <span>Score: ${Number(al.risk_score).toFixed(1)}/100</span>
                    <span>Priority ₹${(al.priority_value / 100000).toFixed(1)}L</span>
                  </div>
                </button>
              `;
            })
            .join('')}
        </div>
      </div>

      <!-- Right Column -->
      <div style="display:flex;flex-direction:column;gap:18px;">
        ${
          state.scoringLoading || !s
            ? `<div class="card"><div class="card-body" style="text-align:center;padding:44px;color:#64748B;font-size:13px;">
                 Scoring transaction across Behavioral, IsolationForest, and NetworkX Graph engines…
               </div></div>`
            : `
            <!-- Interactive Connected Graph Mount -->
            <div id="connection-graph-mount" class="card" style="overflow:hidden;"></div>

            <!-- Account Behavioral Profile + 3-Signal Explainability -->
            <div class="card">
              <div class="card-body" style="display:flex;flex-direction:column;gap:16px;">
                <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:12px;padding-bottom:14px;border-bottom:1px solid #EFECE4;">
                  <div>
                    <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;">
                      <span style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#64748B;">
                        Account Behavioral Profile &amp; 3-Signal Explainability
                      </span>
                      <span class="badge ${isFlagged ? 'badge-critical' : 'badge-clean'}">
                        Risk ${Number(s.risk_score).toFixed(1)} / 100
                      </span>
                    </div>
                    <h3 class="font-serif" style="margin:6px 0 4px;font-size:21px;font-weight:600;">
                      ${escHtml(s.account_id)} (${escHtml(prof?.bank || 'Bank')}) · ${escHtml(s.typology.replace('_', ' '))}
                    </h3>
                    <div style="font-size:12px;color:#64748B;">
                      EWMA Baseline: <strong>₹${fmtInr(prof?.ewma_baseline_amt)}</strong> (±₹${fmtInr(prof?.ewma_baseline_std)})
                      → Current Tx: <strong style="color:${isFlagged ? '#BE123C' : '#047857'};">₹${fmtInr(s.amount)}</strong>
                      · KYC: ${escHtml(prof?.kyc_tier)} · Age: ${escHtml(prof?.account_age_days)}d
                    </div>
                  </div>

                  <button data-voice-inv class="btn ${state.speakingTarget === 'inv' ? 'btn-rose' : 'btn-navy'}" style="background:${state.speakingTarget === 'inv' ? '' : '#FAF9F6'};color:${state.speakingTarget === 'inv' ? '' : '#1D3754'};border-color:#E7E3DA;">
                    🔊 ${state.speakingTarget === 'inv' ? 'Stop Brief' : 'Audio Brief (EN)'}
                  </button>
                </div>

                <!-- 3-Signal Points Breakdown -->
                <div class="grid-3">
                  ${[
                    { sig: beh, color: '#1D3754' },
                    { sig: anom, color: '#C9A45C' },
                    { sig: graphSig, color: '#DC2626' },
                  ]
                    .map(({ sig, color }) =>
                      sig
                        ? `
                        <div style="border:1px solid #EFECE4;background:#FAF9F6;border-radius:12px;padding:12px 14px;">
                          <div style="display:flex;justify-content:space-between;font-size:11px;font-weight:500;color:#475569;">
                            <span>${escHtml(sig.label)}</span>
                            <strong class="font-mono" style="color:#1A2433;">+${Number(sig.points).toFixed(1)} pts</strong>
                          </div>
                          <div class="progress-track" style="margin-top:8px;">
                            <div class="progress-fill" style="width:${Math.min(100, sig.raw_score)}%;background:${color};"></div>
                          </div>
                          <div style="display:flex;justify-content:space-between;font-size:10px;color:#64748B;margin-top:6px;">
                            <span>Intensity: ${Number(sig.raw_score).toFixed(0)}%</span>
                            <span>Weight: ${(sig.weight * 100).toFixed(0)}%</span>
                          </div>
                        </div>`
                        : ''
                    )
                    .join('')}
                </div>

                <!-- Reason Codes -->
                <div>
                  <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#64748B;">
                    Plain-English Reason Codes
                  </div>
                  <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:8px;">
                    ${(s.signals?.length
                      ? s.signals
                      : ['Matches clean historical EWMA baseline & verified home device profile']
                    )
                      .map(
                        (sig) =>
                          `<span style="display:inline-flex;align-items:center;gap:6px;border:1px solid #E7E3DA;background:#FAF9F6;padding:6px 12px;border-radius:10px;font-size:12px;">
                             ● ${escHtml(sig)}
                           </span>`
                      )
                      .join('')}
                  </div>
                </div>

                <!-- Feedback & Evidence Action Bar -->
                <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;padding-top:12px;border-top:1px solid #EFECE4;">
                  <div style="display:flex;flex-wrap:wrap;gap:8px;">
                    <button data-feedback="CONFIRM_FRAUD" class="btn btn-rose" style="border-radius:999px;">
                      ✓ Confirm Fraud
                    </button>
                    <button data-feedback="FALSE_POSITIVE" class="btn btn-emerald" style="border-radius:999px;">
                      ✕ Mark False Positive
                    </button>
                    <button data-view-packet class="btn" style="border-radius:999px;background:#EEF2F7;color:#1D3754;border-color:#D4DCE8;">
                      📄 ${state.briefLoading ? 'Synthesizing Brief…' : 'View NCRP / STR Packet'}
                    </button>
                  </div>

                  <button data-go-compliance class="btn btn-navy">
                    Review Surgical Hold in Compliance →
                  </button>
                </div>

                ${
                  state.feedbackBanner
                    ? `<div style="padding:10px 14px;border-radius:12px;border:1px solid #D6B26B;background:#FBF7EE;font-size:12px;color:#5C4518;">
                         ${escHtml(state.feedbackBanner)}
                       </div>`
                    : ''
                }
              </div>
            </div>

            ${
              state.showPacket || state.copilotBrief
                ? `<div class="card">
                     <div class="card-body" style="display:flex;flex-direction:column;gap:10px;">
                       <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;">
                         <div style="display:flex;align-items:center;gap:8px;">
                           <span class="font-serif" style="font-size:16px;font-weight:600;">
                             ✨ 1-Click NCRP-CFCFRMS &amp; FIU-IND STR Packet
                           </span>
                           <span class="badge badge-medium font-mono" style="font-size:10px;">
                             ${escHtml(state.copilotBrief?.source || 'gemini-3.8-flash')}
                           </span>
                         </div>
                         <button data-download-packet class="btn">
                           ⬇ Download Packet (.json)
                         </button>
                       </div>
                       ${
                         state.copilotBrief
                           ? `<div style="border:1px solid #EFECE4;background:#FAF9F6;border-radius:12px;padding:12px;font-size:12px;">
                                <strong style="color:#1D3754;">Investigator Brief</strong>
                                <p style="margin:5px 0 0;line-height:1.55;color:#334155;">
                                  ${escHtml(state.copilotBrief.brief.investigator_summary)}
                                </p>
                              </div>
                              <div class="font-mono" style="border:1px solid #DCE3EE;background:#F4F6FA;border-radius:12px;padding:12px;font-size:11px;line-height:1.55;">
                                ${escHtml(state.copilotBrief.brief.ncrp_str_draft)}
                              </div>`
                           : `<div style="font-size:12px;color:#64748B;">Generating forensic NCRP/STR draft…</div>`
                       }
                     </div>
                   </div>`
                : ''
            }
          `
        }
      </div>
    </div>
  `;
}

function renderComplianceHtml() {
  const c = getActiveCase();
  const s = state.scoreResult;
  const held = c ? c.held_amount : s?.held_amount ?? 85000;
  const free = c ? c.free_balance : s?.free_balance ?? 65000;
  const station =
    c?.nearest_police_station ||
    c?.police_jurisdiction?.police_station ||
    s?.nearest_police_station ||
    'Velachery J-7 Police Station';
  const cyber =
    c?.police_jurisdiction?.cyber_cell || s?.cyber_cell || 'Chennai South Cyber Crime Wing (CCB)';
  const pin = c?.pin_code || s?.pin_code || '600042';
  const stepIdx = getActiveStepIdx(c);
  const m = state.metrics;

  return `
    <!-- 1. Surgical Hold & Impact Preview Card -->
    <div class="card">
      <div class="card-body">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:12px;">
          <div>
            <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#64748B;">
              Surgical Hold &amp; Customer Cashflow Impact Preview
            </div>
            <h3 class="font-serif" style="margin:4px 0;font-size:21px;font-weight:600;">
              ${
                c
                  ? `Active Lien: ${escHtml(c.case_id)} · ${escHtml(c.account_id)}`
                  : `Proposed LIBR Lien: ${escHtml(s?.account_id || 'ACC-1126')}`
              }
            </h3>
            <div style="font-size:12px;color:#64748B;">
              RBI/2026-27/311–316 · Zero hold fee · Legitimate salary &amp; scheduled EMIs preserved.
            </div>
          </div>

          <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
            <span class="badge badge-clean">🛡 0 genuine EMIs/bills bounced</span>
            <button data-approve-hold class="btn btn-navy" ${state.busy ? 'disabled' : ''}>
              ✓ Senior Officer Approve Lien
            </button>
          </div>
        </div>

        <div class="grid-3" style="margin-top:16px;">
          <div style="border:1px solid #FDE68A;background:#FFFBEB;border-radius:12px;padding:14px;">
            <div style="font-size:11px;font-weight:600;text-transform:uppercase;color:#92400E;">
              Targeted Held Amount (LIBR)
            </div>
            <div class="font-serif" style="font-size:26px;font-weight:600;margin-top:4px;">
              ₹${fmtInr(held)}
            </div>
            <div style="font-size:11px;color:#78350F;margin-top:4px;">
              Ring-fenced at ₹0 fee · No blanket freeze
            </div>
          </div>

          <div style="border:1px solid #A7F3D0;background:#ECFDF5;border-radius:12px;padding:14px;">
            <div style="font-size:11px;font-weight:600;text-transform:uppercase;color:#065F46;">
              Free-to-Spend Balance
            </div>
            <div class="font-serif" style="font-size:26px;font-weight:600;margin-top:4px;">
              ₹${fmtInr(free)}
            </div>
            <div style="font-size:11px;color:#064E3B;margin-top:4px;">
              100% available for rent, groceries &amp; EMIs
            </div>
          </div>

          <div style="border:1px solid #E7E3DA;background:#FAF9F6;border-radius:12px;padding:14px;">
            <div style="font-size:11px;font-weight:600;text-transform:uppercase;color:#475569;">
              📍 PIN ${escHtml(pin)} Police Jurisdiction
            </div>
            <div style="font-size:13.5px;font-weight:600;margin-top:6px;">
              ${escHtml(station)}
            </div>
            <div style="font-size:11px;color:#64748B;margin-top:3px;">
              ${escHtml(cyber)}
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 2. RBI 7+7+30 SLA Clock Simulator -->
    <div class="card">
      <div class="card-body" style="display:flex;flex-direction:column;gap:14px;">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;">
          <div>
            <h3 class="font-serif" style="margin:0;font-size:18px;font-weight:600;">
              ⏱ RBI Nov 27, 2026 · 7+7+30 SLA Clock Simulator
            </h3>
            <div style="font-size:12px;color:#64748B;margin-top:2px;">
              Sim Clock: <strong>Day ${state.currentDay}</strong>
              ${
                c
                  ? ` · Case <strong>${escHtml(c.case_id)}</strong> (${c.days_elapsed}d elapsed · Status: <strong>${escHtml(c.status)}</strong>)`
                  : ''
              }
            </div>
          </div>

          <div style="display:flex;flex-wrap:wrap;gap:8px;">
            <button data-advance="3" class="btn" ${state.busy ? 'disabled' : ''}>⏩ +3 Days</button>
            <button data-advance="8" class="btn btn-amber" ${state.busy ? 'disabled' : ''}>⏩ +8 Days (Day 7+ Test)</button>
            <button data-advance="31" class="btn" style="background:#EEF2F7;color:#1D3754;border-color:#D4DCE8;" ${state.busy ? 'disabled' : ''}>
              ⏩ +31 Days (Auto-Release)
            </button>
          </div>
        </div>

        <div class="grid-5">
          ${SLA_STEPS.map((st, idx) => {
            const reached = idx <= stepIdx;
            const current = idx === stepIdx;
            const bg = current ? '#EEF2F7' : reached ? '#ECFDF5' : '#FAF9F6';
            const bdr = current ? '#1D3754' : reached ? '#A7F3D0' : '#EFECE4';
            return `
              <div style="border:1.5px solid ${bdr};background:${bg};border-radius:12px;padding:11px;">
                <div style="display:flex;justify-content:space-between;align-items:center;">
                  <span class="font-mono" style="font-size:10px;font-weight:600;color:#64748B;">0${idx + 1}</span>
                  ${current ? '<span style="width:7px;height:7px;border-radius:999px;background:#1D3754;"></span>' : ''}
                </div>
                <div style="font-size:12px;font-weight:600;margin-top:4px;">${st.label}</div>
                <div style="font-size:11px;color:#64748B;">${st.sub}</div>
              </div>
            `;
          }).join('')}
        </div>

        ${
          c
            ? `<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;border:1px solid #EFECE4;background:#FAF9F6;border-radius:12px;padding:12px 14px;">
                 <div style="font-size:12px;">
                   ${
                     c.status === 'POLICE_ESCALATED' && c.ncrp_packet
                       ? `<span style="color:#9F1239;font-weight:600;">
                            🚨 Escalated to ${escHtml(c.ncrp_packet.jurisdictional_police_station)}
                            · NCRP: <code>${escHtml(c.ncrp_packet.ncrp_ack_id)}</code>
                            · STR: <code>${escHtml(c.ncrp_packet.fiu_str_ref)}</code>
                          </span>`
                       : c.status === 'CLEARED'
                       ? `<span style="color:#065F46;font-weight:600;">
                            ✓ Lien Cleared (${escHtml(c.stage_label || c.officer_decision?.action || 'CLEARED')}) · Full ₹${fmtInr(c.free_balance)} unlocked.
                          </span>`
                       : `<span>
                            Officer Review Controls for <strong>${escHtml(c.case_id)}</strong>
                            (Proof: ${c.proof ? escHtml(c.proof.sha256_ref) : 'Not yet submitted'})
                          </span>`
                   }
                 </div>
                 <div style="display:flex;gap:8px;">
                   <button data-officer="approve_release" class="btn btn-emerald" ${state.busy || c.status === 'CLEARED' ? 'disabled' : ''}>
                     Approve Lien Release
                   </button>
                   <button data-officer="escalate_police" class="btn btn-rose" ${state.busy || c.status === 'POLICE_ESCALATED' ? 'disabled' : ''}>
                     Escalate to Police &amp; NCRP
                   </button>
                 </div>
               </div>`
            : ''
        }
      </div>
    </div>

    <!-- 3. 5-Year Audit Vault & IEEE Benchmark Tab -->
    <div class="card" style="overflow:hidden;">
      <div class="card-header">
        <div style="display:flex;gap:8px;">
          <button data-comp-tab="audit" class="btn ${state.complianceBottomTab === 'audit' ? 'btn-navy' : ''}">
            📜 5-Year Audit Vault (${state.auditLog.length})
          </button>
          <button data-comp-tab="ieee" class="btn ${state.complianceBottomTab === 'ieee' ? 'btn-navy' : ''}">
            📊 IEEE Benchmark Metrics
          </button>
        </div>
        ${
          state.complianceBottomTab === 'ieee' && m
            ? `<span class="font-mono" style="font-size:11px;color:#64748B;">
                 Live eval over ${m.dataset_summary?.total_transactions || 8900} txns · Threshold ${m.threshold_used ?? 50}
               </span>`
            : ''
        }
      </div>

      ${
        state.complianceBottomTab === 'audit'
          ? `<div style="max-height:300px;overflow:auto;">
               <table class="audit-table">
                 <thead>
                   <tr>
                     <th>Audit ID</th>
                     <th>Day / Time</th>
                     <th>Actor</th>
                     <th>Action</th>
                     <th>Case</th>
                     <th>Details</th>
                   </tr>
                 </thead>
                 <tbody>
                   ${state.auditLog
                     .map(
                       (e) => `
                       <tr>
                         <td class="font-mono" style="font-size:11px;color:#64748B;">${escHtml(e.audit_id)}</td>
                         <td style="font-size:11px;color:#64748B;white-space:nowrap;">Day ${e.day} · ${escHtml(e.timestamp)}</td>
                         <td style="font-weight:500;">${escHtml(e.actor)}</td>
                         <td><span class="badge badge-navy font-mono" style="font-size:10px;">${escHtml(e.action)}</span></td>
                         <td class="font-mono" style="font-size:11px;color:#1D3754;">${escHtml(e.case_id)}</td>
                         <td style="color:#475569;">${escHtml(e.details)}</td>
                       </tr>`
                     )
                     .join('')}
                 </tbody>
               </table>
             </div>`
          : `<div class="card-body">
               ${
                 m
                   ? `
                   <div class="grid-6">
                     ${[
                       ['Precision', `${m.Precision}%`],
                       ['Recall', `${m.Recall}%`],
                       ['F1-Score', `${m['F1-Score']}%`],
                       ['False Positive Rate', `${m.FPR}%`],
                       ['Inference Latency', `${m.latency_ms_per_tx} ms/tx`],
                       ['Clean Cashflow Preserved', `${m.clean_cashflow_preserved_pct}%`],
                     ]
                       .map(
                         ([lbl, val]) => `
                         <div style="border:1px solid #EFECE4;background:#FAF9F6;border-radius:12px;padding:12px;">
                           <div style="font-size:11px;color:#64748B;">${lbl}</div>
                           <div class="font-serif" style="font-size:21px;font-weight:600;color:#1D3754;margin-top:4px;">${val}</div>
                         </div>`
                       )
                       .join('')}
                   </div>
                   <div class="grid-2" style="margin-top:14px;">
                     <div style="border:1px solid #EFECE4;background:#FAF9F6;border-radius:12px;padding:14px;">
                       <div style="font-size:12px;font-weight:600;">Live Evaluation Confusion Matrix (8,900 Txns)</div>
                       <div class="grid-2" style="margin-top:10px;gap:8px;font-size:12px;">
                         <div style="background:#fff;border:1px solid #E7E3DA;border-radius:8px;padding:8px 10px;">TP: <strong>${m.confusion_matrix_live?.tp ?? 2200}</strong></div>
                         <div style="background:#fff;border:1px solid #E7E3DA;border-radius:8px;padding:8px 10px;">FP: <strong>${m.confusion_matrix_live?.fp ?? 0}</strong></div>
                         <div style="background:#fff;border:1px solid #E7E3DA;border-radius:8px;padding:8px 10px;">TN: <strong>${m.confusion_matrix_live?.tn ?? 6700}</strong></div>
                         <div style="background:#fff;border:1px solid #E7E3DA;border-radius:8px;padding:8px 10px;">FN: <strong>${m.confusion_matrix_live?.fn ?? 0}</strong></div>
                       </div>
                     </div>
                     <div style="border:1px solid #EFECE4;background:#FAF9F6;border-radius:12px;padding:14px;">
                       <div style="font-size:12px;font-weight:600;">Top Signal Feature Importances</div>
                       <div style="margin-top:10px;display:flex;flex-direction:column;gap:6px;">
                         ${Object.entries(m.feature_importances || {})
                           .slice(0, 5)
                           .map(
                             ([feat, imp]) => `
                             <div style="display:flex;align-items:center;gap:8px;font-size:11px;">
                               <span class="font-mono" style="width:170px;overflow:hidden;text-overflow:ellipsis;color:#475569;">${escHtml(feat)}</span>
                               <div class="progress-track" style="flex:1;height:6px;">
                                 <div class="progress-fill" style="width:${Math.min(100, Number(imp) * 500)}%;background:#1D3754;"></div>
                               </div>
                               <span class="font-mono" style="width:42px;text-align:right;">${(Number(imp) * 100).toFixed(1)}%</span>
                             </div>`
                           )
                           .join('')}
                       </div>
                     </div>
                   </div>`
                   : '<div style="font-size:12px;color:#64748B;">Loading live IEEE benchmark…</div>'
               }
             </div>`
      }
    </div>
  `;
}

function renderCustomerHtml() {
  const c = getActiveCase();
  const s = state.scoreResult;
  const heldAmt = c ? c.held_amount : s?.held_amount ?? 85000;
  const freeAmt = c ? c.free_balance : s?.free_balance ?? 65000;
  const caseLabel = c?.case_id || s?.tx_id || 'VY-2026-0842';

  const enMsg =
    state.copilotBrief?.brief?.customer_message_en ||
    s?.voice_guidance?.en_IN?.customer_script ||
    `Important RBI Notice: Only ₹${fmtInr(heldAmt)} is on a temporary zero-fee hold. Your salary and clean balance of ₹${fmtInr(freeAmt)} remain completely free for rent, groceries, and EMIs.`;

  const taMsg =
    state.copilotBrief?.brief?.customer_message_ta ||
    s?.voice_guidance?.ta_IN?.customer_script ||
    `முக்கிய RBI அறிவிப்பு: ₹${fmtInr(heldAmt)} மட்டுமே தற்காலிக கட்டணமில்லா நிறுத்தத்தில் உள்ளது. உங்கள் சுத்தமான இருப்பு ₹${fmtInr(freeAmt)} வாடகை, மளிகை மற்றும் EMI-க்கு தடையின்றி பயன்படுத்தலாம்.`;

  const rec = state.receipt;

  return `
    <!-- 1. Calm Balance Split Banner -->
    <div class="card">
      <div class="card-body">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:12px;">
          <div>
            <span class="badge badge-navy">🛡 RBI Customer Clarity · Zero-Fee Protection (${escHtml(caseLabel)})</span>
            <h3 class="font-serif" style="margin:8px 0 4px;font-size:24px;font-weight:600;">
              Your daily salary &amp; essential payments stay protected.
            </h3>
            <p style="margin:0;font-size:12.5px;color:#475569;">
              Only the disputed inflow is temporarily segregated. Rent, groceries, medical bills, and EMIs continue uninterrupted.
            </p>
          </div>
          <div style="border:1px solid #E7E3DA;background:#FAF9F6;border-radius:12px;padding:10px 14px;font-size:12px;">
            <div style="font-weight:600;color:#1D3754;">📞 Nodal Officer Desk</div>
            <div style="color:#475569;margin-top:2px;">R. Venkataraman · 1800-22-0311</div>
            <div style="font-size:11px;color:#64748B;">nodal.rbi311@vyuham-bank.in</div>
          </div>
        </div>

        <div class="grid-2" style="margin-top:16px;">
          <div style="border:1px solid #A7F3D0;background:#ECFDF5;border-radius:12px;padding:16px;">
            <div style="font-size:12px;font-weight:600;color:#065F46;">
              Free-to-Spend Salary &amp; Clean Balance
            </div>
            <div class="font-serif" style="font-size:30px;font-weight:600;color:#022C22;margin-top:4px;">
              ₹${fmtInr(freeAmt)}
            </div>
            <div style="font-size:12px;color:#065F46;margin-top:4px;">
              100% spendable immediately via UPI, NEFT, Debit Card &amp; Auto-EMI
            </div>
          </div>

          <div style="border:1px solid #FDE68A;background:#FFFBEB;border-radius:12px;padding:16px;">
            <div style="font-size:12px;font-weight:600;color:#92400E;">
              Temporary Targeted Hold (₹0 Hold Fee)
            </div>
            <div class="font-serif" style="font-size:30px;font-weight:600;color:#451A03;margin-top:4px;">
              ₹${fmtInr(heldAmt)}
            </div>
            <div style="font-size:12px;color:#92400E;margin-top:4px;">
              ${
                c?.status === 'CLEARED'
                  ? 'Cleared & released to your available balance'
                  : '7-day proof window · Statutory cap: 30 days'
              }
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 2. Bilingual Assistant + Proof Uploader -->
    <div class="cust-grid">
      <div class="card">
        <div class="card-body" style="display:flex;flex-direction:column;gap:14px;">
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;padding-bottom:10px;border-bottom:1px solid #EFECE4;">
            <div>
              <h4 class="font-serif" style="margin:0;font-size:18px;font-weight:600;">
                Calm Voice &amp; Chat Assistant (English / தமிழ்)
              </h4>
              <div style="font-size:11.5px;color:#64748B;">
                Web Speech API (en-IN / ta-IN) with calm rate &amp; pitch modulation.
              </div>
            </div>
            <div class="pill-switcher">
              <button data-set-lang="en-IN" class="pill-tab ${state.lang === 'en-IN' ? 'active' : ''}">English</button>
              <button data-set-lang="ta-IN" class="pill-tab ${state.lang === 'ta-IN' ? 'active' : ''}">தமிழ்</button>
            </div>
          </div>

          <div style="border:1px solid #EFECE4;background:#FAF9F6;border-radius:12px;padding:14px;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
              <span style="font-size:11px;font-weight:700;text-transform:uppercase;color:#1D3754;">
                English Explanation (en-IN)
              </span>
              <button data-voice-cust="en-IN" class="btn" style="padding:5px 11px;border-radius:999px;background:#fff;">
                ${state.speakingTarget === 'cust-en' ? '⏹ Stop' : '🔊 Listen in English'}
              </button>
            </div>
            <p style="margin:8px 0 0;font-size:12.5px;line-height:1.6;">${escHtml(enMsg)}</p>
          </div>

          <div style="border:1px solid #EFECE4;background:#FAF9F6;border-radius:12px;padding:14px;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
              <span style="font-size:11px;font-weight:700;text-transform:uppercase;color:#1D3754;">
                தமிழ் விளக்கம் (ta-IN)
              </span>
              <button data-voice-cust="ta-IN" class="btn" style="padding:5px 11px;border-radius:999px;background:#fff;">
                ${state.speakingTarget === 'cust-ta' ? '⏹ நிறுத்து' : '🔊 தமிழில் கேட்க'}
              </button>
            </div>
            <p style="margin:8px 0 0;font-size:12.5px;line-height:1.6;">${escHtml(taMsg)}</p>
          </div>

          <div style="display:flex;flex-wrap:wrap;gap:8px;">
            <button data-mic class="btn ${state.listening ? 'btn-rose' : 'btn-navy'}" style="border-radius:999px;">
              🎙 ${state.listening ? 'Listening…' : `Voice Ask (${state.lang})`}
            </button>
            <button data-quick-ask="Can I still pay my rent and EMIs?" data-quick-lang="en-IN" class="btn" style="border-radius:999px;">
              Can I pay rent &amp; EMIs?
            </button>
            <button data-quick-ask="என் சம்பள பணத்தை எடுக்க முடியுமா?" data-quick-lang="ta-IN" class="btn" style="border-radius:999px;">
              தமிழில் கேட்க
            </button>
          </div>

          ${
            state.chatMessages.length
              ? `<div style="max-height:180px;overflow-y:auto;display:flex;flex-direction:column;gap:8px;padding-top:10px;border-top:1px solid #EFECE4;">
                   ${state.chatMessages
                     .map(
                       (m) => `
                       <div style="padding:9px 12px;border-radius:12px;font-size:12px;line-height:1.5;${
                         m.role === 'user'
                           ? 'margin-left:32px;background:#EEF2F7;color:#1D3754;'
                           : 'margin-right:16px;border:1px solid #EFECE4;background:#FAF9F6;'
                       }">
                         ${escHtml(m.text)}
                       </div>`
                     )
                     .join('')}
                 </div>`
              : ''
          }
        </div>
      </div>

      <!-- Proof Uploader & Receipt -->
      <div style="display:flex;flex-direction:column;gap:14px;">
        <div class="card">
          <div class="card-body" style="display:flex;flex-direction:column;gap:10px;">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <h4 class="font-serif" style="margin:0;font-size:18px;font-weight:600;">7-Day Proof Uploader</h4>
              ${c?.proof ? '<span class="badge badge-clean">✓ Submitted</span>' : ''}
            </div>

            <div>
              <label style="font-size:11px;font-weight:500;color:#475569;">Document Type</label>
              <select id="proof-doc-type" class="form-control">
                ${[
                  'Salary Slip / Employment Proof',
                  'Freelance Consulting Invoice & GST Receipt',
                  'UPI / NEFT Source-of-Funds Statement',
                  'Signed Customer Declaration',
                ]
                  .map(
                    (opt) =>
                      `<option ${state.proofDocType === opt ? 'selected' : ''}>${escHtml(opt)}</option>`
                  )
                  .join('')}
              </select>
            </div>

            <div>
              <label style="font-size:11px;font-weight:500;color:#475569;">Attach Document</label>
              <input id="proof-file" type="file" style="display:block;margin-top:4px;font-size:12px;" />
              <div class="font-mono" style="font-size:10px;color:#64748B;margin-top:3px;">
                Selected: ${escHtml(state.proofFilename)}
              </div>
            </div>

            <div>
              <label style="font-size:11px;font-weight:500;color:#475569;">Explanation / Voice Statement</label>
              <textarea id="proof-exp" rows="3" class="form-control">${escHtml(state.proofExplanation)}</textarea>
            </div>

            <div style="display:flex;flex-wrap:wrap;gap:8px;padding-top:4px;">
              <button data-submit-proof class="btn btn-navy" style="flex:1;justify-content:center;" ${state.busy ? 'disabled' : ''}>
                ⬆ Submit Proof (7-Day Window)
              </button>
              <button data-view-receipt class="btn" ${state.busy ? 'disabled' : ''}>
                🧾 View Official Receipt
              </button>
            </div>
          </div>
        </div>

        ${
          rec
            ? `<div class="card" style="background:#F7F9FC;border-color:#D4DCE8;">
                 <div class="card-body" style="display:flex;flex-direction:column;gap:8px;">
                   <div style="display:flex;justify-content:space-between;align-items:center;">
                     <strong style="font-size:12px;color:#1D3754;">
                       ✓ ${escHtml(String(rec.payload.document_type || rec.doc_type).replace('_', ' '))}
                     </strong>
                     <button data-print-receipt class="btn" style="padding:4px 10px;background:#fff;font-size:11px;">
                       🖨 Print HTML
                     </button>
                   </div>
                   <div style="font-size:12px;color:#334155;">
                     Case: <strong>${escHtml(rec.case_id)}</strong> · Account: <strong>${escHtml(rec.case.account_id)}</strong> · Status: <strong>${escHtml(rec.case.status)}</strong>
                   </div>
                   <div style="font-size:12px;color:#334155;">
                     Held: <strong>₹${fmtInr(rec.case.held_amount)}</strong> · Free: <strong>₹${fmtInr(rec.case.free_balance)}</strong> · Fee: <strong>₹0.00</strong>
                   </div>
                   <div class="font-mono" style="word-break:break-all;background:#fff;border:1px solid #E2E8F0;border-radius:8px;padding:6px 8px;font-size:10px;color:#475569;">
                     SHA-256: ${escHtml(rec.sha256_hash)}
                   </div>
                 </div>
               </div>`
            : ''
        }
      </div>
    </div>
  `;
}

function render() {
  const c = getActiveCase();

  appRoot.innerHTML = `
    <div class="layout-shell">
      <aside class="sidebar ${state.sidebarOpen ? '' : 'collapsed'}">
        <div class="sidebar-brand">
          <div class="brand-badge">🏛</div>
          <div>
            <div class="font-serif" style="font-size:18px;font-weight:600;line-height:1.1;">Vyuham</div>
            <div style="font-size:9.5px;font-weight:600;letter-spacing:0.12em;color:#64748B;text-transform:uppercase;">
              Regulatory Case Workspace
            </div>
          </div>
        </div>

        <button data-new-review class="new-btn">＋ New case review</button>

        <div class="sidebar-section-label"><span>Case Workspace</span></div>
        <div class="nav-list">
          ${[
            ['investigator', '🛡 Investigator'],
            ['compliance', '⚖ Bank Compliance'],
            ['customer', '👤 Customer Clarity'],
          ]
            .map(
              ([id, lbl]) => `
              <button data-portal="${id}" class="nav-item ${state.portal === id ? 'active' : ''}">
                <span>${lbl}</span>
                ${state.portal === id ? '<span class="nav-dot"></span>' : ''}
              </button>`
            )
            .join('')}
          <button data-open-legal class="nav-item">
            <span>📖 Legal reference</span>
            <span style="color:#94A3B8;">↗</span>
          </button>
        </div>

        <div class="sidebar-section-label">
          <span>Sample Cases</span>
          <span class="font-mono">${String(state.cases.length).padStart(2, '0')}</span>
        </div>
        <div class="case-list">
          ${state.cases
            .map(
              (item) => `
              <button data-select-case="${escHtml(item.case_id)}"
                      class="case-item ${c?.case_id === item.case_id ? 'active' : ''}">
                <span style="font-size:13px;color:#64748B;">📄</span>
                <div style="min-width:0;flex:1;">
                  <div class="font-mono" style="font-size:12px;font-weight:600;">${escHtml(item.case_id)}</div>
                  <div style="font-size:11px;color:#64748B;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                    ${escHtml(item.stage_label || item.status.replace('_', ' '))} · Day ${item.days_elapsed}
                  </div>
                </div>
              </button>`
            )
            .join('')}
        </div>

        <div class="sidebar-footer">
          <p style="margin:0 0 10px;font-size:11px;font-style:italic;color:#64748B;">
            Review with care. Protect with purpose.
          </p>
          <div style="display:flex;align-items:center;gap:8px;">
            <span style="width:24px;height:24px;border-radius:999px;background:#1D3754;color:#fff;font-size:10px;font-weight:700;display:flex;align-items:center;justify-content:center;">TA</span>
            <div>
              <div style="font-size:11px;font-weight:600;">Team Athena</div>
              <div style="font-size:10px;color:#64748B;">COC-140 · PS-FIN-03</div>
            </div>
          </div>
        </div>
      </aside>

      <div class="main-col">
        <div class="top-meta-strip">
          <span>Team Athena / COC-140 · PS-FIN-03</span>
          <span>Independent academic project · ${state.lang === 'ta-IN' ? 'தமிழ் (ta-IN)' : 'English (en-IN)'}</span>
        </div>

        <header class="header-bar">
          <div style="display:flex;align-items:center;gap:12px;">
            <button data-toggle-sidebar class="btn" style="padding:6px 9px;background:#fff;">◫</button>
            <div class="header-emblem">🏛</div>
            <div>
              <div style="font-size:10px;color:#64748B;">व्युहम् · बैंकिंग अनुपालन</div>
              <div class="font-serif" style="font-size:21px;font-weight:600;line-height:1;">Vyuham</div>
              <div style="font-size:11px;color:#64748B;margin-top:2px;">RBI Legal Reference &amp; Case Review</div>
            </div>
          </div>
          <div style="display:flex;align-items:center;gap:12px;">
            <span style="font-size:12px;color:#64748B;">• Sample workspace</span>
            <button data-open-legal class="btn" style="background:#fff;">
              ⚖ RBI Rules &amp; Legal Reference ↗
            </button>
          </div>
        </header>

        <div class="gold-ribbon">
          <div style="display:flex;gap:20px;">
            <span>Case workspace</span>
            <span>RBI directions</span>
            <span>Legal framework</span>
          </div>
          <span style="font-size:11px;">Customer protection &amp; regulatory diligence</span>
        </div>

        <div class="sub-toolbar">
          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:12px;">
            <div style="display:flex;align-items:center;gap:8px;font-size:12px;">
              <span style="color:#64748B;">Active case</span>
              <select id="active-case-select" class="font-mono" style="padding:4px 8px;border-radius:8px;border:1px solid #E7E3DA;background:#FAF9F6;font-size:12px;font-weight:600;">
                ${state.cases
                  .map(
                    (item) =>
                      `<option value="${escHtml(item.case_id)}" ${c?.case_id === item.case_id ? 'selected' : ''}>${escHtml(item.case_id)}</option>`
                  )
                  .join('')}
              </select>
            </div>

            <div class="pill-switcher">
              ${[
                ['investigator', '1. Investigator'],
                ['compliance', '2. Bank Compliance'],
                ['customer', '3. Customer Clarity'],
              ]
                .map(
                  ([id, lbl]) =>
                    `<button data-portal="${id}" class="pill-tab ${state.portal === id ? 'active' : ''}">${lbl}</button>`
                )
                .join('')}
            </div>
          </div>

          ${
            c
              ? `<span class="badge" style="background:#FAF9F6;border-color:#E7E3DA;color:#475569;font-weight:500;">
                   • ${escHtml(c.stage_label || c.status)} / Day ${c.days_elapsed}
                 </span>`
              : ''
          }
        </div>

        <main class="workspace-scroll">
          <div class="workspace-inner">
            <!-- Hero Header -->
            <div class="card">
              <div class="card-body">
                <div style="display:flex;justify-content:space-between;align-items:center;background:#1D3754;color:#fff;padding:7px 14px;border-radius:10px;font-size:12px;">
                  <span>🏛 <strong>RBI-guided case review</strong></span>
                  <span style="font-size:11px;color:#CBD5E1;">Vyuham / MicroLien (PS-FIN-03)</span>
                </div>
                <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:14px;margin-top:14px;">
                  <div>
                    <h1 class="font-serif" style="margin:0;font-size:30px;font-weight:600;letter-spacing:-0.01em;">
                      Banking compliance. Customer protection.
                    </h1>
                    <p style="margin:4px 0 0;font-size:13px;color:#475569;">
                      Review the active case against RBI directions, statutory timelines, and surgical hold safeguards.
                    </p>
                  </div>
                  <div style="display:flex;gap:8px;flex-wrap:wrap;">
                    <button data-portal="investigator" class="btn">🛡 Review this case</button>
                    <button data-open-legal class="btn">⚖ RBI rules &amp; safeguards</button>
                  </div>
                </div>
              </div>
            </div>

            ${
              state.toast
                ? `<div style="padding:10px 14px;border-radius:12px;border:1px solid rgba(29,55,84,0.2);background:#EEF2F7;color:#1D3754;font-size:12px;font-weight:500;">
                     ${escHtml(state.toast)}
                   </div>`
                : ''
            }

            ${
              state.portal === 'investigator'
                ? renderInvestigatorHtml()
                : state.portal === 'compliance'
                ? renderComplianceHtml()
                : renderCustomerHtml()
            }
          </div>
        </main>

        <button data-toggle-lang class="floating-lang-btn" title="Toggle English / Tamil">文A</button>

        <div class="prompt-dock ${state.sidebarOpen ? '' : 'full-width'}">
          <div class="prompt-box">
            ${
              state.assistantBanner
                ? `<div style="margin-bottom:8px;padding:10px 14px;border-radius:12px;border:1px solid #D4DCE8;background:#fff;font-size:12px;display:flex;justify-content:space-between;gap:12px;box-shadow:0 2px 8px rgba(0,0,0,0.05);">
                     <span>${escHtml(state.assistantBanner)}</span>
                     <button data-dismiss-assistant style="border:none;background:none;color:#64748B;cursor:pointer;font-size:11px;">Dismiss</button>
                   </div>`
                : ''
            }
            <form id="prompt-form" class="prompt-card">
              <input id="prompt-input" type="text" class="prompt-input" placeholder="Ask about this case or an RBI safeguard..." />
              <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px;font-size:11px;color:#64748B;">
                <span>📄 <strong class="font-mono" style="color:#1A2433;">${escHtml(c?.case_id || 'VY-2026-0842')}</strong> · Sample case</span>
                <div style="display:flex;align-items:center;gap:10px;">
                  <span>✓ Case context included</span>
                  <button type="submit" class="send-btn" aria-label="Ask">↑</button>
                </div>
              </div>
            </form>
            <div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px;padding:0 4px;font-size:10px;color:#94A3B8;">
              <span>Independent project · Not affiliated with RBI · Not legal advice.</span>
              <button data-open-legal style="border:none;background:none;color:#475569;cursor:pointer;font-size:10.5px;">
                📖 RBI Rules &amp; Legal Reference ↗
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
    <div id="rbi-modal-root"></div>
  `;

  // Mount interactive graph if present
  if (state.portal === 'investigator' && state.scoreResult && !state.scoringLoading) {
    const graphMount = document.getElementById('connection-graph-mount');
    mountConnectionGraph(graphMount, state.scoreResult.connection_analyzer);
  }

  // Render RBI Modal
  modalRoot = document.getElementById('rbi-modal-root');
  renderRbiModal(modalRoot, {
    open: state.legalOpen,
    tab: state.legalTab,
    verifyLive: state.verifyLive,
    activeCase: c,
    onClose: () => {
      state.legalOpen = false;
      render();
    },
    onTab: (t) => {
      state.legalTab = t;
      render();
    },
    onToggleVerify: () => {
      state.verifyLive = !state.verifyLive;
      render();
    },
  });

  bindEvents();
}

function bindEvents() {
  document.querySelector('[data-toggle-sidebar]')?.addEventListener('click', () => {
    state.sidebarOpen = !state.sidebarOpen;
    render();
  });

  document.querySelector('[data-new-review]')?.addEventListener('click', () => {
    state.portal = 'investigator';
    state.assistantBanner = null;
    if (state.scenarios[0]) {
      state.activeScenarioId = state.scenarios[0].alias;
      runScore(state.scenarios[0].features, true);
    } else {
      render();
    }
  });

  document.querySelectorAll('[data-portal]').forEach((btn) =>
    btn.addEventListener('click', () => {
      state.portal = btn.getAttribute('data-portal');
      render();
    })
  );

  document.querySelectorAll('[data-open-legal]').forEach((btn) =>
    btn.addEventListener('click', () => {
      state.legalOpen = true;
      render();
    })
  );

  document.querySelectorAll('[data-select-case]').forEach((btn) =>
    btn.addEventListener('click', () => {
      state.activeCaseId = btn.getAttribute('data-select-case');
      render();
    })
  );

  document.getElementById('active-case-select')?.addEventListener('change', (e) => {
    state.activeCaseId = e.target.value;
    render();
  });

  document.querySelector('[data-toggle-lang]')?.addEventListener('click', () => {
    state.lang = state.lang === 'en-IN' ? 'ta-IN' : 'en-IN';
    render();
  });

  // Investigator events
  document.querySelectorAll('[data-scenario]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-scenario');
      const sc = state.scenarios.find((x) => x.alias === id || x.scenario_id === id);
      if (sc) {
        state.activeScenarioId = sc.alias;
        runScore(sc.features, true);
      }
    })
  );

  document.querySelectorAll('[data-alert]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const txId = btn.getAttribute('data-alert');
      const al = state.alerts.find((x) => x.tx_id === txId);
      if (al) {
        state.activeScenarioId = al.typology.toLowerCase();
        runScore(al.features, true);
      }
    })
  );

  document.querySelector('[data-voice-inv]')?.addEventListener('click', () => {
    if (state.speakingTarget === 'inv') {
      stopSpeaking();
      state.speakingTarget = null;
      render();
      return;
    }
    const s = state.scoreResult;
    if (!s) return;
    const vg = s.voice_guidance?.en_IN;
    const text =
      state.copilotBrief?.brief?.investigator_summary ||
      vg?.investigator_script ||
      `Account ${s.account_id} scored ${s.risk_score} out of 100.`;
    state.speakingTarget = 'inv';
    render();
    speakGuidance(
      text,
      'en-IN',
      vg?.rate || 1.0,
      vg?.pitch || 1.0,
      () => {},
      () => {
        state.speakingTarget = null;
        render();
      }
    );
  });

  document.querySelectorAll('[data-feedback]').forEach((btn) =>
    btn.addEventListener('click', async () => {
      const decision = btn.getAttribute('data-feedback');
      const s = state.scoreResult;
      if (!s) return;
      try {
        const res = await api.submitFeedback({
          tx_id: s.tx_id,
          account_id: s.account_id,
          decision,
          dominant_signal: 'graph',
        });
        state.weights = res.feedback.updated_weights;
        state.riskThreshold = res.feedback.updated_threshold;
        state.auditLog = res.audit_log;
        state.feedbackBanner = `Adaptive update (${res.feedback.feedback_id}): ${decision} logged. Threshold: ${res.feedback.updated_threshold}, Graph weight: ${(res.feedback.updated_weights.graph * 100).toFixed(1)}%.`;
        state.metrics = await api.getMetrics();
        render();
      } catch (err) {
        setToast(`Feedback error: ${err.message}`);
      }
    })
  );

  document.querySelector('[data-view-packet]')?.addEventListener('click', () => {
    state.showPacket = true;
    generateBrief();
  });

  document.querySelector('[data-download-packet]')?.addEventListener('click', () => {
    const s = state.scoreResult;
    if (!s) return;
    const payload = {
      generated_at: new Date().toISOString(),
      tx_id: s.tx_id,
      account_id: s.account_id,
      typology: s.typology,
      risk_score: s.risk_score,
      held_amount_inr: s.held_amount,
      free_balance_inr: s.free_balance,
      downstream_drain_inr: s.downstream_drain,
      shared_device_hmac: s.connection_analyzer.shared_device_hmac,
      police_jurisdiction: s.police_jurisdiction,
      signals: s.signals,
      ncrp_str_draft: state.copilotBrief?.brief?.ncrp_str_draft || '',
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vyuham-ncrp-str-${s.tx_id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  document.querySelector('[data-go-compliance]')?.addEventListener('click', () => {
    state.portal = 'compliance';
    render();
  });

  // Compliance events
  document.querySelector('[data-approve-hold]')?.addEventListener('click', async () => {
    const c = getActiveCase();
    const s = state.scoreResult;
    state.busy = true;
    render();
    try {
      const res = await api.createHold({
        account_id: s?.account_id || c?.account_id || 'ACC-1126',
        tx_id: s?.tx_id || c?.tx_id,
        amount: s?.held_amount > 0 ? s.held_amount : s?.amount || c?.held_amount || 85000,
        typology: s?.typology || c?.typology || 'COORDINATED_TXN',
        risk_score: s?.risk_score || c?.risk_score || 95,
        downstream_drain: s?.downstream_drain || 0,
      });
      await refreshCasesAndAudit();
      state.activeCaseId = res.case.case_id;
      state.receipt = res.hold_receipt;
      setToast(`Surgical Lien ${res.case.case_id} approved (₹0 fee, 0 EMIs bounced).`);
    } catch (err) {
      setToast(`Hold error: ${err.message}`);
    } finally {
      state.busy = false;
      render();
    }
  });

  document.querySelectorAll('[data-advance]').forEach((btn) =>
    btn.addEventListener('click', async () => {
      const days = Number(btn.getAttribute('data-advance'));
      const c = getActiveCase();
      state.busy = true;
      render();
      try {
        const res = await api.advanceHold({ days, case_id: c?.case_id });
        state.cases = res.cases;
        state.currentDay = res.current_day;
        state.auditLog = res.audit_log;
        if (res.auto_escalated_cases?.length) {
          setToast(
            `Day 7+ non-response: ${res.auto_escalated_cases.join(', ')} escalated to PIN-mapped Police Station.`
          );
        } else if (res.auto_released_cases?.length) {
          setToast(`Day-31 Auto-Release triggered for ${res.auto_released_cases.join(', ')}.`);
        } else {
          setToast(`Simulated clock advanced +${days} days (Day ${res.current_day}).`);
        }
      } catch (err) {
        setToast(`Clock error: ${err.message}`);
      } finally {
        state.busy = false;
        render();
      }
    })
  );

  document.querySelectorAll('[data-officer]').forEach((btn) =>
    btn.addEventListener('click', async () => {
      const act = btn.getAttribute('data-officer');
      const c = getActiveCase();
      if (!c) return;
      state.busy = true;
      render();
      try {
        const res = await api.advanceHold({ days: 0, case_id: c.case_id, officer_action: act });
        state.cases = res.cases;
        state.auditLog = res.audit_log;
        setToast(`Officer action '${act}' applied to ${c.case_id}.`);
      } catch (err) {
        setToast(`Officer action error: ${err.message}`);
      } finally {
        state.busy = false;
        render();
      }
    })
  );

  document.querySelectorAll('[data-comp-tab]').forEach((btn) =>
    btn.addEventListener('click', async () => {
      state.complianceBottomTab = btn.getAttribute('data-comp-tab');
      if (state.complianceBottomTab === 'ieee') {
        try {
          state.metrics = await api.getMetrics();
        } catch {
          // ignore
        }
      }
      render();
    })
  );

  // Customer events
  document.querySelectorAll('[data-set-lang]').forEach((btn) =>
    btn.addEventListener('click', () => {
      state.lang = btn.getAttribute('data-set-lang');
      render();
    })
  );

  document.querySelectorAll('[data-voice-cust]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const targetLang = btn.getAttribute('data-voice-cust');
      const key = targetLang === 'ta-IN' ? 'cust-ta' : 'cust-en';
      if (state.speakingTarget === key) {
        stopSpeaking();
        state.speakingTarget = null;
        render();
        return;
      }
      const c = getActiveCase();
      const s = state.scoreResult;
      const heldAmt = c ? c.held_amount : s?.held_amount ?? 85000;
      const freeAmt = c ? c.free_balance : s?.free_balance ?? 65000;
      const text =
        targetLang === 'ta-IN'
          ? state.copilotBrief?.brief?.customer_message_ta ||
            s?.voice_guidance?.ta_IN?.customer_script ||
            `முக்கிய RBI அறிவிப்பு: ₹${fmtInr(heldAmt)} மட்டுமே தற்காலிக நிறுத்தத்தில் உள்ளது.`
          : state.copilotBrief?.brief?.customer_message_en ||
            s?.voice_guidance?.en_IN?.customer_script ||
            `Important RBI Notice: Only ₹${fmtInr(heldAmt)} is on a temporary hold. ₹${fmtInr(freeAmt)} is free to spend.`;
      const rate =
        targetLang === 'ta-IN'
          ? s?.voice_guidance?.ta_IN?.rate ?? 0.88
          : s?.voice_guidance?.en_IN?.customer_rate ?? 0.9;
      const pitch =
        targetLang === 'ta-IN'
          ? s?.voice_guidance?.ta_IN?.pitch ?? 0.98
          : s?.voice_guidance?.en_IN?.customer_pitch ?? 0.98;

      state.speakingTarget = key;
      render();
      speakGuidance(
        text,
        targetLang,
        rate,
        pitch,
        () => {},
        () => {
          state.speakingTarget = null;
          render();
        }
      );
    })
  );

  document.querySelector('[data-mic]')?.addEventListener('click', () => {
    if (state.listening) return;
    state.listening = true;
    render();
    startSpeechRecognition(
      state.lang,
      (transcript) => {
        state.proofTranscript = transcript;
        askQuestion(transcript, state.lang);
      },
      () => {
        state.listening = false;
        render();
      },
      () => {
        state.listening = false;
        render();
      }
    );
  });

  document.querySelectorAll('[data-quick-ask]').forEach((btn) =>
    btn.addEventListener('click', () => {
      askQuestion(btn.getAttribute('data-quick-ask'), btn.getAttribute('data-quick-lang'));
    })
  );

  document.getElementById('proof-doc-type')?.addEventListener('change', (e) => {
    state.proofDocType = e.target.value;
  });
  document.getElementById('proof-file')?.addEventListener('change', (e) => {
    const f = e.target.files?.[0];
    if (f) {
      state.proofFilename = f.name;
      render();
    }
  });
  document.getElementById('proof-exp')?.addEventListener('input', (e) => {
    state.proofExplanation = e.target.value;
  });

  document.querySelector('[data-submit-proof]')?.addEventListener('click', async () => {
    const c = getActiveCase();
    state.busy = true;
    render();
    try {
      const res = await api.submitProof({
        case_id: c?.case_id,
        doc_type: state.proofDocType,
        filename: state.proofFilename,
        explanation: state.proofExplanation,
        voice_transcript: state.proofTranscript,
      });
      await refreshCasesAndAudit();
      state.receipt = await api.getReceipt(res.case.case_id);
      setToast(`Proof submitted for ${res.case.case_id} (${res.case.proof?.sha256_ref}).`);
    } catch (err) {
      setToast(`Proof error: ${err.message}`);
    } finally {
      state.busy = false;
      render();
    }
  });

  document.querySelector('[data-view-receipt]')?.addEventListener('click', async () => {
    const c = getActiveCase();
    if (!c) return;
    state.busy = true;
    render();
    try {
      state.receipt = await api.getReceipt(c.case_id);
    } catch (err) {
      setToast(`Receipt error: ${err.message}`);
    } finally {
      state.busy = false;
      render();
    }
  });

  document.querySelector('[data-print-receipt]')?.addEventListener('click', () => {
    if (!state.receipt) return;
    const win = window.open('', '_blank', 'width=720,height=560');
    if (win) {
      win.document.write(state.receipt.html);
      win.document.close();
    }
  });

  // Bottom prompt
  document.getElementById('prompt-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const inp = document.getElementById('prompt-input');
    const q = inp?.value?.trim();
    if (!q) return;
    inp.value = '';
    askQuestion(q, state.lang);
  });

  document.querySelector('[data-dismiss-assistant]')?.addEventListener('click', () => {
    state.assistantBanner = null;
    render();
  });
}

async function askQuestion(question, overrideLang) {
  const useLang = overrideLang || state.lang;
  const c = getActiveCase();
  const s = state.scoreResult;
  state.chatMessages.push({ role: 'user', text: question, lang: useLang });
  render();
  try {
    const res = await api.askCopilot({
      question,
      case_id: c?.case_id,
      lang: useLang,
      context: {
        case_id: c?.case_id,
        held_amount: c?.held_amount ?? s?.held_amount ?? 0,
        free_balance: c?.free_balance ?? s?.free_balance ?? 0,
        police_station: c?.nearest_police_station ?? s?.nearest_police_station ?? '',
        days_elapsed: c?.days_elapsed ?? 0,
      },
    });
    state.chatMessages.push({ role: 'assistant', text: res.answer, lang: useLang });
    state.assistantBanner = res.answer;
  } catch (err) {
    setToast(`Assistant error: ${err.message}`);
  }
  render();
}

init();
