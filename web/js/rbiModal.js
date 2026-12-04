import { escHtml } from './graph.js';

const SOP_ITEMS = [
  {
    num: '01',
    category: 'FUNDS PROTECTION',
    title: 'Surgical lien & ₹0 fee',
    desc: 'Place a temporary debit hold only on suspected tainted funds. Keep clean funds and salary balances available, with ₹0 hold fees.',
    matchRule: (c) => c.held_amount > 0 || c.status === 'HOLD_PLACED',
    badgeText: 'Active Surgical Lien (₹0 Fee)',
  },
  {
    num: '02',
    category: 'CUSTOMER RIGHTS',
    title: '7-day customer explanation window',
    desc: 'Notify the customer immediately in their preferred language (en-IN / ta-IN) and allow 7 calendar days to submit an explanation or supporting proof.',
    matchRule: (c) => c.status === 'HOLD_PLACED' && c.days_elapsed <= 7,
    badgeText: 'Current Active Window (Days 0–7)',
  },
  {
    num: '03',
    category: 'BANK RESPONSIBILITY',
    title: '7-day bank review & police escalation',
    desc: 'Bank Compliance Officer reviews customer proof within 7 days, or auto-escalates Day-7+ non-response to the PIN-mapped Jurisdictional Police Station & NCRP/STR.',
    matchRule: (c) => c.status === 'PROOF_SUBMITTED' || c.status === 'POLICE_ESCALATED',
    badgeText: 'Bank Review / Police Escalation Active',
  },
  {
    num: '04',
    category: 'STATUTORY CAP',
    title: '30-day maximum lien & Day-31 auto-release',
    desc: 'A temporary lien cannot extend beyond 30 calendar days without a judicial seizure order; Day-31 triggers automatic lien release.',
    matchRule: (c) =>
      c.days_elapsed >= 30 ||
      c.status === 'CLEARED' ||
      c.officer_decision?.action === 'AUTO_RELEASE_DAY31',
    badgeText: 'Day-30 Cap / Day-31 Auto-Release Triggered',
  },
  {
    num: '05',
    category: 'TRANSPARENCY & GRIEVANCE',
    title: 'Nodal Officer display & 5-year MIS audit vault',
    desc: 'Display Nodal Officer contact details, issue SHA-256 verifiable Hold/Clearance receipts, and retain immutable decision records for 5 years.',
    matchRule: (c) => Boolean(c.case_id),
    badgeText: 'Nodal Officer & SHA-256 Receipt Enforced',
  },
];

const RBI_REFERENCES = [
  {
    num: '01',
    ref: 'RBI/2026-27/311',
    date: '27 Nov 2026',
    title: 'Commercial Banks — KYC Second Amendment Directions, 2026',
    desc: 'Section 35A, Banking Regulation Act, 1949. Uniform Money Mule SOP, temporary debit holds, zero hold fees, Nodal Officer display, grievance resolution and MIS logging.',
    url: 'https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=13641',
  },
  {
    num: '02',
    ref: 'Press Release 2026-2027/1584',
    date: '27 Nov 2026',
    title: 'Amendment Directions on Suspected Money Mule Accounts',
    desc: 'Parallel directions RBI/2026-27/311–316 for Commercial, Small Finance, Payments, Local Area, Regional Rural and Urban Co-operative Banks.',
    url: 'https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid=59315',
  },
  {
    num: '03',
    ref: 'Draft SOP Annex (Id=5170)',
    date: '11 Sep 2026',
    title: 'Draft KYC Amendment Directions & SOP Annex',
    desc: 'Uniform SOP annexure following Supreme Court directive: 7-day customer explanation, 7-day bank review, 30-day statutory cap, escrow & nodal safeguards.',
    url: 'https://www.rbi.org.in/Scripts/bs_viewcontent.aspx?Id=5170',
  },
  {
    num: '04',
    ref: 'Commercial Banks Fraud Risk (id=13641)',
    date: 'Master Directions',
    title: 'Master Directions on Fraud Risk Management — Commercial Banks',
    desc: 'Early warning signals, real-time graph & behavioral mule monitoring, FIU-IND STR & NCRP-CFCFRMS reporting obligations.',
    url: 'https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=13641',
  },
  {
    num: '05',
    ref: 'Payments Banks Fraud Risk (id=13623)',
    date: 'Master Directions',
    title: 'Master Directions on Fraud Risk Management — Payments Banks',
    desc: 'Targeted hold safeguards for MIN_KYC wallets and payments banks sharing cross-bank device/IP fraud telemetry.',
    url: 'https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=13623',
  },
];

export function renderRbiModal(root, { open, tab, verifyLive, activeCase, onClose, onTab, onToggleVerify }) {
  if (!open) {
    root.innerHTML = '';
    return;
  }

  root.innerHTML = `
    <div class="drawer-backdrop" data-backdrop>
      <div class="drawer-panel">
        <div style="background:#1D3754;color:#fff;padding:20px 24px;">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;">
            <div>
              <div style="font-size:11px;font-weight:600;letter-spacing:0.14em;color:#D6B26B;text-transform:uppercase;">
                ⚖ Reserve Bank of India · References
              </div>
              <h2 class="font-serif" style="margin:6px 0 0;font-size:24px;font-weight:600;">
                RBI Rules &amp; Legal Reference
              </h2>
              <p style="margin:4px 0 0;font-size:12px;color:#CBD5E1;">
                The safeguards behind every case decision.
              </p>
            </div>
            <button data-close class="btn" style="background:transparent;border-color:rgba(255,255,255,0.25);color:#fff;padding:6px 10px;">
              ✕
            </button>
          </div>
        </div>

        <div style="display:flex;gap:8px;padding:12px 24px;border-bottom:1px solid #E7E3DA;background:#FAF9F6;">
          <button data-tab="sop" class="btn ${tab === 'sop' ? 'btn-navy' : ''}">
            🛡 SOP checklist <span class="font-mono">05</span>
          </button>
          <button data-tab="refs" class="btn ${tab === 'refs' ? 'btn-navy' : ''}">
            📖 RBI references <span class="font-mono">05</span>
          </button>
        </div>

        <div style="flex:1;overflow-y:auto;padding:20px 24px;">
          ${
            tab === 'sop'
              ? `
              <div style="display:flex;justify-content:space-between;align-items:center;padding:12px 14px;border:1px solid #E7E3DA;border-radius:12px;background:#FAF9F6;margin-bottom:12px;">
                <div>
                  <div style="font-size:12px;font-weight:600;">Verify Against Current Case</div>
                  <div style="font-size:11px;color:#64748B;">
                    ${
                      activeCase
                        ? `${escHtml(activeCase.case_id)} · Day ${activeCase.days_elapsed} (${escHtml(activeCase.status)})`
                        : 'Select a case to live-verify active rules'
                    }
                  </div>
                </div>
                <button data-toggle-verify class="switch-btn ${verifyLive ? 'on' : ''}" role="switch" aria-checked="${verifyLive}">
                  <span class="switch-knob"></span>
                </button>
              </div>
              ${
                verifyLive && activeCase
                  ? `<div style="padding:10px 14px;border-radius:10px;border:1px solid #D6B26B;background:#FBF7EE;font-size:11.5px;color:#5C4518;margin-bottom:14px;">
                       Live verification for <strong>${escHtml(activeCase.case_id)}</strong>:
                       day_elapsed=<strong>${activeCase.days_elapsed}</strong> ·
                       proof_submitted=<strong>${activeCase.proof ? 'true' : 'false'}</strong> ·
                       police_escalated=<strong>${activeCase.status === 'POLICE_ESCALATED' ? 'true' : 'false'}</strong>
                     </div>`
                  : ''
              }
              <div>
                ${SOP_ITEMS.map((item) => {
                  const isActive = Boolean(verifyLive && activeCase && item.matchRule(activeCase));
                  return `
                    <div style="padding:14px 12px;border-bottom:1px solid #EFECE4;border-radius:12px;${
                      isActive ? 'background:#F0F5FA;border:1px solid rgba(29,55,84,0.22);margin-bottom:8px;' : ''
                    }">
                      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                        <span style="font-size:10px;font-weight:700;letter-spacing:0.08em;color:#64748B;">
                          ${item.num} · ${item.category}
                        </span>
                        ${
                          isActive
                            ? `<span class="badge badge-navy" style="background:#1D3754;color:#fff;">✓ ${item.badgeText}</span>`
                            : ''
                        }
                      </div>
                      <h3 class="font-serif" style="margin:6px 0 4px;font-size:16px;font-weight:600;">
                        ${item.title}
                      </h3>
                      <p style="margin:0;font-size:12px;line-height:1.55;color:#475569;">
                        ${item.desc}
                      </p>
                    </div>
                  `;
                }).join('')}
              </div>
            `
              : `
              <p style="margin:0 0 12px;font-size:12px;color:#64748B;">
                Five official Reserve Bank of India regulatory sources governing this workspace:
              </p>
              ${RBI_REFERENCES.map(
                (r) => `
                  <a href="${r.url}" target="_blank" rel="noopener noreferrer"
                     style="display:block;padding:14px 10px;border-bottom:1px solid #EFECE4;text-decoration:none;color:inherit;">
                    <div style="display:flex;justify-content:space-between;font-size:11px;color:#64748B;">
                      <span class="font-mono" style="color:#1D3754;font-weight:600;">${r.num} / ${r.ref}</span>
                      <span>${r.date}</span>
                    </div>
                    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;margin-top:4px;">
                      <h3 class="font-serif" style="margin:0;font-size:15.5px;font-weight:600;color:#1A2433;">
                        ${r.title}
                      </h3>
                      <span style="color:#64748B;">↗</span>
                    </div>
                    <p style="margin:4px 0 0;font-size:12px;line-height:1.5;color:#475569;">${r.desc}</p>
                  </a>
                `
              ).join('')}
            `
          }
        </div>

        <div style="padding:12px 24px;border-top:1px solid #E7E3DA;background:#FAF9F6;font-size:11px;color:#64748B;">
          Reference guidance aligned with RBI/2026-27/311–316 (Nov 27, 2026). Confirm current RBI text before binding legal decisions.
        </div>
      </div>
    </div>
  `;

  root.querySelector('[data-backdrop]')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) onClose();
  });
  root.querySelector('[data-close]')?.addEventListener('click', onClose);
  root.querySelectorAll('[data-tab]').forEach((btn) =>
    btn.addEventListener('click', () => onTab(btn.getAttribute('data-tab')))
  );
  root.querySelector('[data-toggle-verify]')?.addEventListener('click', onToggleVerify);
}
