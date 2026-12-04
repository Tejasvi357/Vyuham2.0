# Vyuham

**Untangling Coordinated Financial Fraud in Real Time.**

[![Problem Statement](https://img.shields.io/badge/Problem%20Statement-PS--FIN--03-0f172a?style=for-the-badge)](https://github.com/varshithaaaagedda/Vyuham-)
[![Team](https://img.shields.io/badge/Team-Athena%20(COC--140)-1d4ed8?style=for-the-badge)](https://github.com/varshithaaaagedda/Vyuham-)
[![RBI Compliance](https://img.shields.io/badge/RBI%20Aligned-RBI%2F2026--27%2F311--316-047857?style=for-the-badge)](https://github.com/varshithaaaagedda/Vyuham-)
[![License: MIT](https://img.shields.io/badge/License-MIT-amber.svg?style=for-the-badge)](./LICENSE)
[![Tech Stack](https://img.shields.io/badge/Stack-Python%203.11%2B%20%7C%20FastAPI%20%7C%20NetworkX%20%7C%20scikit--learn%20%7C%20React-334155?style=for-the-badge)](https://github.com/varshithaaaagedda/Vyuham-)

---

## Live Demo & Presentation

- **Live Web App:** [https://vyuham-frontend-3ksw.vercel.app/](https://vyuham-frontend-3ksw.vercel.app/)
- **Pitch Deck (Team ATHENA | COC-140 | PS-FIN-03):** [View Pitch Deck (PDF)](docs/VYUHAM_Team_ATHENA.pdf)

### Scan to Open Live App

<img src="docs/vyuham-live-qr.png" alt="Vyuham Live App QR" width="220" />

### Solution Summary

- **3-Layer Hybrid Scoring Engine (`<50 ms/tx`):** Combines **Behavioural EWMA / Z-Score**, **IsolationForest Anomaly Detection**, and **NetworkX + salted `HMAC-SHA256` Graph Forensics**.
- **LIBR Surgical Hold (Zero Blanket Freezes):** Protects legitimate funds using Lowest Intermediate Balance Rule taint accounting (e.g., **`₹18,000` held** vs. **`₹1,27,000` spendable** for rent, groceries, and EMIs).
- **RBI `7+7+30` & Day-31 Auto-Release SOP (`RBI/2026-27/311-316`):** Enforces Day-0 zero-fee hold notification, 7-day customer clarity & proof window, 7-day bank verification, 30-day NCRP/FIU-IND STR & jurisdictional police routing, and Day-31 auto-release safeguards.
- **Three Unified Portals:** **Fraud Investigator** (prioritized queue, risk breakdown, connection graph), **Compliance Console** (SLA clock simulator, police escalation, 5-year audit vault), and **Customer Clarity** (clean vs. held breakdown, voice-guided copilot, zero-fee receipt).

---

## 1. Executive Overview

**Vyuham** is an intelligent, graph-first financial fraud and risk detection network developed by **Team Athena (`COC-140`)** for **Problem Statement `PS-FIN-03` (FinTech & Business Innovation — Build an Intelligent Financial Fraud & Risk Detection Network)**.

### Why Single-Transaction Checks & Blanket Account Freezes Fail
1. **Single-Transaction Blindness:** Traditional rule engines evaluate isolated transfers in a vacuum. Modern fraud syndicates evade static thresholds by splitting illicit proceeds across sub-threshold tranches (`< ₹50,000`), bouncing funds across multiple **Accounts, Wallets, Payment Gateways, and Shell Merchants** within seconds (`< 90s` dwell time), and rotating devices or IP addresses.
2. **Collateral Damage from Blanket Freezes:** When legacy compliance systems flag a single suspicious credit, they routinely impose a **100% blanket freeze** on the beneficiary's entire bank account. Innocent citizens—such as gig workers, freelancers, or everyday UPI users receiving a disputed marketplace refund—are abruptly locked out of their legitimate salary, rent, grocery, medical, and EMI cashflows for weeks.

### Real-World Urgency in India & Regulatory Alignment
- **Scale of Cyber Financial Crime:** India recorded **24,02,579 NCRP cyber fraud complaints** with **₹22,495 Cr** reported lost in 2025, propelled by **2.47M+ Layer-1 money mule accounts** acting as rapid pass-through conduits.
- **RBI Mandate (`RBI/2026-27/311–316`):** Vyuham is engineered from the ground up to comply with the **Reserve Bank of India (RBI) Amendment Directions on Suspected Money Mule Accounts dated November 27, 2026 (`RBI/2026-27/311–316`, effective July 1, 2027)**—replacing blunt blanket freezes with **LIBR/FIFO Targeted Liens**, transparent **multilingual customer check-ins (`en-IN` / `ta-IN`)**, and a strict **0-to-30 day compliance and jurisdictional police escalation workflow**.

---

## 2. All 5 Fraud Typologies & Multi-Layered Countermeasures

| # | Fraud Typology | Attack Signature & Evasion Pattern | Vyuham Multi-Layered Countermeasures |
| :--- | :--- | :--- | :--- |
| **1** | **Identity Theft** | Synthetic or stolen KYC identities opened across multiple banks; mule onboarding exhibits sharp mismatch between declared income/KYC tier and sudden high-value velocity; shared burner phones/SIMs across accounts. | • Salted **`HMAC-SHA256` Device/IP blind linking** (zero raw PII stored)<br>• **KYC profile vs. volume/velocity mismatch** scoring<br>• Cross-bank blind hash matching to expose multi-bank synthetic clusters |
| **2** | **Coordinated Transactions** | Synchronized multi-account transfers executing within tight time windows across mule cliques, shared beneficiaries, or offshore P2P exit wallets to obscure audit trails. | • **NetworkX graph clique & community detection** across Accounts, Wallets, Gateways & Merchants<br>• **Synchronized time-window clustering** & rapid dwell-time tracking (`< 90s`)<br>• Interactive **Connection Analyzer** highlighting shared device/IP & beneficiary edges |
| **3** | **Account Takeover (ATO)** | Compromised credentials or SIM-swap attack triggering off-hours (`~2–3 AM IST`) high-value drains (`10x` normal ticket size) from an unrecognised device/IP directly to anonymous wallets or instant payout gateways. | • **EWMA / Z-Score behavioral baseline** flagging `3 AM` / `10x` ticket-size deviations<br>• **Unrecognised `HMAC-SHA256` Device/IP** + rapid outbound drain detection<br>• Instant targeted lien on suspect exit vector & urgency-modulated `en-IN` investigator alert |
| **4** | **Fake / Shell Merchant Fraud** | Newly onboarded merchant/aggregator node collecting rapid checkout payments from victims via payment gateways, then immediately sweeping 95%+ funds to linked mule accounts with zero genuine vendor/inventory outflows. | • **Fan-in / fan-out asymmetry** & zero-inventory settlement sweep detection<br>• Merchant account-age vs. burst-settlement anomaly via **`IsolationForest`**<br>• Payment Gateway (`PG`) to Shell Merchant (`Merchant`) to Mule (`Account`) 2-hop trace |
| **5** | **Split-Hop Structuring (Smurfing) & Mule Rings** | Large illicit sums broken into repeated sub-threshold transfers (`< ₹50,000`) routed through intermediary smurf nodes before re-aggregating at a sink account—while mimicking legitimate group splits. | • **Split-hop smurfing aggregation** summing sub-threshold inflows converging within 2 hops<br>• **Precision Innocent-Split Differentiation:** Distinguishes genuine evening friend/family splits (distinct verified devices, normal dwell) from bot-driven smurfing<br>• **LIBR / FIFO Taint Solver** exposing `downstream_drain` shortfalls |

---

## 3. System Architecture & 3-Signal Detection Engine

### High-Level Architecture

```text
+-----------------------------------------------------------------------------------+
|                        SYNTHETIC / LIVE PAYMENT NETWORK                           |
|   Accounts (PIN-coded)  |  Wallets  |  Payment Gateways  |  Merchants  |  UPI/IMPS|
+-----------------------------------------+-----------------------------------------+
                                          |
                                          v
+-----------------------------------------------------------------------------------+
|                     PRIVACY & TELEMETRY NORMALIZATION LAYER                       |
|   * Salted HMAC-SHA256 Device & IP Fingerprinting (Zero Raw Device/IP Storage)    |
|   * Chronological Ledger & Dwell-Time Extraction                                  |
+-----------------------------------------+-----------------------------------------+
                                          |
          +-------------------------------+-------------------------------+
          |                               |                               |
          v                               v                               v
+-------------------+         +-----------------------+         +-------------------+
| SIGNAL 1:         |         | SIGNAL 2:             |         | SIGNAL 3:         |
| Behavioral Engine |         | Anomaly & Structuring |         | Graph Forensics   |
| * EWMA Mean/Std   |         | * IsolationForest     |         | * NetworkX DiGraph|
| * Amount Z-Score  |         | * Sub-₹50k Split-Hop  |         | * Hop Dist to Sink|
| * Off-Hour & Dwell|         |   Aggregation         |         | * Fan-In/Out & IP |
+---------+---------+         +-----------+-----------+         +---------+---------+
          |                               |                               |
          +-------------------------------+-------------------------------+
                                          |
                                          v
+-----------------------------------------------------------------------------------+
|                  ADAPTIVE FUSION SCORER (0–100) & FEEDBACK LOOP                   |
|   * Weighted Signal Fusion + Plain-English Reason Codes                           |
|   * Investigator Feedback (Confirm Fraud / False Positive) Adapts Weights/Cutoff  |
+-----------------------------------------+-----------------------------------------+
                                          |
                                          v
+-----------------------------------------------------------------------------------+
|               LIBR / FIFO TAINT SOLVER & 0–30 DAY RBI SOP ENGINE                  |
|   * Splits Total Balance -> Held Amount (Tainted) vs. Free Balance (Clean)        |
|   * Flags Downstream Drain Shortfalls when Balance < Tainted Inflow               |
|   * Day 0 Hold Receipt -> Days 1–7 Proof -> Day 7 PIN-to-Police / NCRP Escalation |
+-----------------------------------------+-----------------------------------------+
                                          |
          +-------------------------------+-------------------------------+
          |                               |                               |
          v                               v                               v
+-------------------+         +-----------------------+         +-------------------+
| 1. Investigator   |         | 2. Customer Check-In  |         | 3. Bank & Police  |
|    Console        |         |    Portal             |         |    Escalation Hub |
| * Priority Alerts |         | * Free vs Held Split  |         | * 0–30d Tracker   |
| * Graph Analyzer  |         | * Tamil/English Voice |         | * PIN->Cyber Cell |
| * en-IN Briefing  |         | * 7-Day Proof Upload  |         | * NCRP/STR & Eval |
+-------------------+         +-----------------------+         +-------------------+
```

### 3-Signal Fusion & Adaptive Learning

| Signal | Engine / Algorithm | Features Analyzed | Adaptive Feedback Behavior |
| :--- | :--- | :--- | :--- |
| **Signal 1 — Behavioral Baseline** | Rolling **EWMA** & **Z-Score** (`numpy` / `pandas`) | Per-account ticket-size Z-score, off-hour IST flags (`00:00–05:00`, `23:00`), velocity spikes, rapid inflow-to-outflow dwell time (`< 90s`). | Reinforces or dampens behavioral weight on `Confirm Fraud` / `False Positive`. |
| **Signal 2 — Anomaly & Smurfing** | **`IsolationForest`** (`scikit-learn`) + Split-Hop Aggregator | Multi-dimensional outlier score (`log_amount`, `dwell_inv`, `odd_hour`, `sub_threshold_burst`, `split_hop_agg`, `velocity`) + 2-hop `< ₹50,000` convergence. | Adjusts contamination sensitivity & decision threshold dynamically. |
| **Signal 3 — Network Forensics** | **`NetworkX` Multi-Relational `DiGraph`** | Shortest hop distance to known sinks/shell merchants, fan-in/fan-out asymmetry, cycle centrality, shared salted `HMAC-SHA256` Device/IP degree. | Updates structural graph weight to balance precision vs. recall. |

---

## 4. LIBR / FIFO Taint Accounting & 0–30 Day RBI Compliance Lifecycle

### Targeted Lien vs. Legacy Blanket Freeze

Under **`RBI/2026-27/311–316`**, Vyuham applies the **Lowest Intermediate Balance Rule (LIBR) / FIFO** over each account's chronological ledger so legitimate living expenses are never collateral damage:

| Accounting Output | Formula / Rule | Customer & Compliance Impact |
| :--- | :--- | :--- |
| **`total_balance`** | Current ledger balance (`clean_pool + tainted_pool`) | Full account snapshot prior to lien segregation. |
| **`held_amount`** | Exact recoverable disputed/tainted portion (`min(total_balance, tainted_pool)`) | **Only** this disputed portion is ring-fenced under targeted RBI lien. |
| **`free_balance`** | `total_balance - held_amount` | Remains **100% spendable** for rent, groceries, utilities, medical bills, and EMIs. |
| **`downstream_drain`** | `max(0, total_tainted_inflow - held_amount)` | Automatically detects when illicit funds were already siphoned downstream before the hold and traces destination hops. |

### 0-to-30 Day RBI SOP Workflow

| Lifecycle Window | State Transition | Automated & Human Actions | Official Artifacts Issued |
| :--- | :--- | :--- | :--- |
| **Day 0** | `HOLD_PLACED` | Targeted LIBR lien imposed; immediate calm guidance delivered in **English (`en-IN`)** and **Tamil (`ta-IN`)** showing `free_balance` vs. `held_amount`. | **Targeted Hold Receipt** (JSON & printable HTML) |
| **Days 1–7** | `PROOF_SUBMITTED` | Customer submits source-of-funds proof (salary slip, invoice, UPI/NEFT explanation, or speech-to-text voice statement). | Proof SHA-256 Reference & Audit Entry |
| **Day 7+ (No Response)** | `POLICE_ESCALATED` | If no proof is uploaded by Day 7, the SOP scheduler **automatically escalates** the case, resolves the **nearest Jurisdictional Police Station & Cyber Crime Cell** from the account's **Indian PIN code**, and builds regulatory filings. | **NCRP-CFCFRMS / FIU-IND STR Escalation Packet** |
| **Days 8–30** | `CLEARED` or `CONFIRMED_MULE` | Bank Senior / Nodal Officer reviews submitted evidence or escalation file to release the lien (`₹0` held) or confirm mule status and lock regulatory reporting. | **Proof / Clearance Receipt** or **Final Police Packet** |

---

## 5. Three-Interface Operational Suite

1. **Investigator Console:**
   - Prioritized risk alert queue with `0–100` composite scores and plain-English reason codes.
   - Interactive **Connection Analyzer** visualizing `Account`, `Wallet`, `PaymentGateway`, `Merchant`, and salted `HMAC-SHA256` `DeviceIP` nodes and tainted money trails.
   - 3-signal breakdown, EWMA behavioral profile, `Confirm Fraud` / `False Positive` adaptive feedback buttons, one-click **Targeted RBI Hold**, and urgency-modulated `en-IN` voice briefing.
2. **Customer Check-In Portal:**
   - Transparent **Held Amount vs. Free-to-Spend Balance** visualizer with a live **Genuine Payment Previewer** (demonstrating rent/groceries/EMI clearing from `free_balance` vs. legacy blanket freeze blocking).
   - **Tamil (`ta-IN`) & English (`en-IN`)** calm voice-modulated guidance plus **Web Speech API voice input (STT)** for accessible proof explanations.
   - 7-day document upload and downloadable/printable **Hold** and **Clearance** receipts.
3. **Bank & Police Escalation Hub:**
   - **0-to-30 day** RBI case lifecycle tracker with simulation clock fast-forward (`+1d` / `+7d` / `+30d`).
   - Senior Nodal Officer approval/escalation controls and automatic **PIN-to-Jurisdictional-Police-Station / Cyber Cell** routing upon 7-day non-response.
   - Exportable **NCRP-CFCFRMS / FIU-IND STR** packets, immutable audit log, and live benchmark dashboard (`Precision`, `Recall`, `F1-Score`, `FPR`, `Inference Latency ms/tx`, and `Clean Cashflow Preserved %`).

---

## 6. Target Monorepo Structure & Core API Contract

```text
vyuham/
├── README.md                 # Project documentation (Team Athena / COC-140)
├── LICENSE                   # MIT License
├── backend/                  # Python 3.11+ FastAPI service
│   ├── main.py               # FastAPI app, CORSMiddleware, REST endpoints
│   ├── simulator.py          # Synthetic Indian payment network & 5 scenario triggers
│   ├── scorer.py             # 3-Signal fusion: EWMA/Z-Score + IsolationForest + NetworkX
│   ├── taint_solver.py       # LIBR / FIFO clean-vs-tainted accounting & impact preview
│   ├── sop_engine.py         # 0–30 day RBI SOP lifecycle, PIN->Police routing, receipts
│   ├── eval.py               # Precision, Recall, F1, FPR, Latency, Clean Cashflow Preserved
│   └── requirements.txt
└── frontend/                 # React + TypeScript + Tailwind CSS web application
    ├── index.html
    ├── package.json
    └── src/
        ├── App.tsx           # Persistent Demo Bar + 3-Interface Navigation
        ├── api.ts            # Typed API client (/api/*)
        ├── voice.ts          # Web Speech API (en-IN / ta-IN) modulation & STT
        └── views/
            ├── InvestigatorConsole.tsx
            ├── CustomerCheckIn.tsx
            └── EscalationHub.tsx
```

### Planned REST API Endpoints (`/api/*`)

| Method & Endpoint | Responsibility |
| :--- | :--- |
| `GET /api/health` | Service health check, RBI circular metadata, and active scenarios |
| `GET /api/state` | Full synchronized network snapshot (entities, scores, alerts, taint, cases, audit log, metrics) |
| `POST /api/simulate/{scenario}` | Trigger `mule-ring`, `ato`, `fake-merchant`, `smurfing`, `innocent-split`, or `reset` |
| `GET /api/graph` | NetworkX nodes and edges for the interactive Connection Analyzer |
| `GET /api/taint/{account_id}` | LIBR/FIFO breakdown (`total_balance`, `held_amount`, `free_balance`, `downstream_drain`) |
| `POST /api/taint/preview` | Preview genuine payment approval against `free_balance` under RBI targeted hold |
| `POST /api/alerts/{alert_id}/feedback` | Submit `confirm_fraud` or `false_positive` to adapt scorer weights & thresholds |
| `POST /api/cases/hold` | Impose targeted RBI hold and generate Hold Receipt |
| `POST /api/cases/{case_id}/proof` | Customer submits 7-day source-of-funds document & explanation |
| `POST /api/cases/{case_id}/decision` | Senior Nodal Officer decision (`approve_release`, `reject_escalate`, `escalate_police`) |
| `POST /api/timeline/advance` | Fast-forward simulation clock (`+1d` / `+7d` / `+30d`) to trigger Day 7 police escalation |
| `GET /api/cases/{case_id}/receipt/{doc_type}` | JSON & printable HTML for `hold_receipt`, `clearance_receipt`, and `escalation_packet` |
| `GET /api/eval` | Live `Precision`, `Recall`, `F1-Score`, `FPR`, `Latency (ms/tx)`, and `Clean Cashflow Preserved (%)` |

---

## 7. Evaluation Metrics & Privacy Guarantees

- **Detection & Business Impact Benchmarks (`eval.py`):** Evaluates **Precision**, **Recall**, **F1-Score**, **False Positive Rate (FPR)**, **Inference Latency (`ms/tx`)**, and **Clean Cashflow Preserved (%)** (directly comparing LIBR targeted holds against legacy blanket account freezes).
- **Privacy by Design:** Device identifiers and IP addresses are **never persisted in raw form**; all telemetry is transformed using salted **`HMAC-SHA256`** blind hashes before graph linking or regulatory packet export.

---

## 8. Team & Contributors, QA Checklist & License

### Team & Contributors (`Team Athena / COC-140`)
- **Project:** Vyuham (`PS-FIN-03` — *Build an Intelligent Financial Fraud & Risk Detection Network*)
- **Contributors:**
  - **Varshitha Gedda** — Architecture, 3-Signal ML Engine, RBI Compliance & Full-Stack Integration
  - **Niyathi Maddi** ([@Niyathi-maddi](https://github.com/Niyathi-maddi)) — Frontend UI/UX, Customer Clarity & QA Verification

### Fintech QA & Compliance Verification Checklist
- [ ] **Investigator Risk & SLA Checks:** Verify seeded cases (`VY-2026-0842`–`VY-2026-0845`), 3-signal breakdown, `OrbitLedger3D` graph, and 7+7+30 SLA stage buttons (`01`–`05`, `+3d`, `+8d`, `+31d`) log entries in **5-Year Audit Vault**.
- [ ] **Customer Zero-Fee Receipt & Copilot Checks:** Confirm Account/Case ID lookup works without officer login, Official Zero-Fee Hold Receipt (`₹0` fee, `SHA-256`, Download/Print) renders cleanly, and `gemini-3.8-flash` voice/text queries return `en-IN` / `ta-IN` guidance.
- [ ] **Vercel & Environment Setup:** Configure `VITE_API_BASE_URL` in Vercel project settings (points to `http://localhost:8000` locally via `frontend/.env`), keep `GEMINI_API_KEY` in local `.env`, and ensure `.env` and `firebase-service-account.json` remain excluded via `.gitignore`.

### License
- Distributed under the [MIT License](./LICENSE).
