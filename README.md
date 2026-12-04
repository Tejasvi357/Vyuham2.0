# Vyuham

**Real-Time Graph Intelligence & Targeted RBI-Compliant Fraud Mitigation**

[![Problem Statement](https://img.shields.io/badge/Problem%20Statement-PS--FIN--03-0f172a?style=for-the-badge)](https://github.com/varshithaaaagedda/Vyuham-)
[![Team](https://img.shields.io/badge/Team-Athena%20(COC--140)-1d4ed8?style=for-the-badge)](https://github.com/varshithaaaagedda/Vyuham-)
[![RBI Compliance](https://img.shields.io/badge/RBI%20Aligned-RBI%2F2026--27%2F311--316-047857?style=for-the-badge)](https://github.com/varshithaaaagedda/Vyuham-)
[![License: MIT](https://img.shields.io/badge/License-MIT-amber.svg?style=for-the-badge)](./LICENSE)
[![Tech Stack](https://img.shields.io/badge/Stack-Python%203.11%2B%20%7C%20FastAPI%20%7C%20NetworkX%20%7C%20scikit--learn%20%7C%20React-334155?style=for-the-badge)](https://github.com/varshithaaaagedda/Vyuham-)

---

## Live Deployment & Presentation

- **Production Web App:** [https://vyuham-frontend-6zeg3di7x-varshithaaaageddas-projects.vercel.app/](https://vyuham-frontend-6zeg3di7x-varshithaaaageddas-projects.vercel.app/)
- **Project Pitch Deck (`Team ATHENA | COC-140 | PS-FIN-03`):** [Open Pitch Deck (PDF)](docs/VYUHAM_Team_ATHENA.pdf)

### Core Capabilities at a Glance

- **Sub-50 ms Hybrid Risk Engine:** Fuses **rolling EWMA / Z-Score behavioral baselines**, **`IsolationForest` anomaly scoring**, and **NetworkX + salted `HMAC-SHA256` graph forensics** into a unified `0–100` score.
- **Surgical LIBR Holds Instead of Blanket Freezes:** Applies Lowest Intermediate Balance Rule (LIBR) taint segregation so only disputed funds are locked (for instance, **`₹18,000` held** while **`₹1,27,000` remains spendable** for rent, groceries, and scheduled EMIs).
- **Automated `7+7+30` RBI SOP (`RBI/2026-27/311–316`):** Manages Day-0 zero-fee lien receipts, the 7-day customer explanation window, 7-day bank verification, 30-day NCRP / FIU-IND STR & PIN-mapped police routing, and Day-31 statutory auto-release.
- **Role-Specific Three-Portal Interface:** Dedicated workspaces for **Fraud Investigators** (priority alert queue, signal explainability, interactive graph), **Compliance Officers** (SLA clock simulator, police escalation, 5-year audit vault), and **Customers** (clean vs. held balance split, Tamil/English voice copilot, zero-fee SHA-256 receipts).

---

## 1. Problem Context & Motivation

**Vyuham** is a real-time fraud detection and regulatory compliance platform built by **Team Athena (`COC-140`)** under **Problem Statement `PS-FIN-03` (FinTech & Business Innovation — Intelligent Financial Fraud & Risk Detection Network)**.

### Where Legacy Fraud Systems Break Down
1. **Isolated Transaction Blindness:** Rule-based engines inspect individual transfers without network context. Organized syndicates bypass static limits by structuring illicit proceeds below reporting cutoffs (`< ₹50,000`), cycling money rapidly across **Accounts, Wallets, Payment Gateways, and Shell Merchants** (`< 90s` dwell time), and rotating device/IP fingerprints.
2. **Severe Collateral Harm from Full Account Freezes:** Flagging a single disputed credit in traditional banking workflows frequently locks **100% of the recipient's account**. Salaried employees, gig workers, and ordinary UPI users lose access to legitimate savings needed for rent, groceries, healthcare, and EMIs for weeks at a time.

### Regulatory Urgency in India
- **Growing Digital Fraud Volume:** In 2025, India logged **24,02,579 NCRP cyber fraud complaints** totaling **₹22,495 Cr** in reported losses, driven largely by **2.47M+ Layer-1 money mule accounts** moving funds within minutes.
- **Alignment with `RBI/2026-27/311–316`:** Vyuham directly operationalizes the **RBI Amendment Directions on Suspected Money Mule Accounts (November 27, 2026; effective July 1, 2027)** by pairing **LIBR/FIFO targeted liens** with calm **bilingual customer guidance (`en-IN` / `ta-IN`)** and an auditable **0-to-30 day compliance lifecycle**.

---

## 2. Fraud Typologies & Multi-Layered Defenses

| # | Typology | Adversarial Behavior | How Vyuham Detects & Contains It |
| :--- | :--- | :--- | :--- |
| **1** | **Identity Theft** | Synthetic or compromised KYC accounts opened across banks; sharp mismatch between declared `MIN_KYC` tier and burst transaction volume using shared burner devices/SIMs. | • Blind device/IP linking via salted **`HMAC-SHA256`** (no raw PII stored)<br>• **KYC tier & account-age vs. velocity mismatch** scoring<br>• Cross-bank hash correlation to uncover multi-bank synthetic clusters |
| **2** | **Coordinated Transactions** | Tightly synchronized transfers moving across mule rings and exit P2P wallets within narrow time windows to fragment the audit trail. | • **NetworkX clique & community analysis** across Accounts, Wallets, Gateways & Merchants<br>• **Rapid pass-through dwell tracking (`< 90s`)** & synchronized burst clustering<br>• Interactive **Connection Graph** exposing shared device/IP and beneficiary links |
| **3** | **Account Takeover (ATO)** | Credential compromise or SIM swap followed by late-night (`~2–3 AM IST`) high-value drains (`10x` normal ticket size) from an unseen device/IP toward instant payout rails. | • **EWMA / Z-Score baseline** catching `3 AM` and `10x` ticket-size anomalies<br>• **Unrecognized `HMAC-SHA256` device/IP** paired with immediate outbound drain flags<br>• Targeted lien on the disputed exit path plus urgency-tuned `en-IN` audio brief |
| **4** | **Fake / Shell Merchant Fraud** | Newly registered merchant collecting rapid checkout inflows over payment gateways and sweeping 95%+ immediately to linked mule accounts without legitimate inventory outflows. | • **Fan-in / fan-out asymmetry** & zero-inventory sweep scoring<br>• **`IsolationForest`** anomaly detection on merchant age vs. settlement velocity<br>• Multi-hop trace across Payment Gateway (`PG`) → Shell `Merchant` → Mule `Account` |
| **5** | **Split-Hop Structuring (Smurfing)** | Large illicit sums fractured into repeated sub-threshold transfers (`< ₹50,000`) through intermediary hops before converging at a sink—mimicking everyday group bill splits. | • **2-hop sub-₹50k convergence aggregation** across smurfing paths<br>• **Zero-FP Innocent Split Filtering:** Separates genuine evening friend bill splits (trusted home devices, normal dwell) from automated structuring<br>• **LIBR / FIFO Taint Accounting** surfacing `downstream_drain` shortfalls |

---

## 3. Architecture & 3-Signal Fusion Pipeline

### End-to-End Flow

```text
+-----------------------------------------------------------------------------------+
|                        PAYMENT TELEMETRY & NETWORK STREAM                         |
|   PIN-Coded Accounts  |  Wallets  |  Payment Gateways  |  Merchants  |  UPI/IMPS  |
+-----------------------------------------+-----------------------------------------+
                                          |
                                          v
+-----------------------------------------------------------------------------------+
|                       PRIVACY & FEATURE EXTRACTION LAYER                          |
|   • Salted HMAC-SHA256 Device/IP Hashing (Zero Raw PII Persisted)                 |
|   • Chronological Ledger Ordering & Dwell-Time Calculation                        |
+-----------------------------------------+-----------------------------------------+
                                          |
          +-------------------------------+-------------------------------+
          |                               |                               |
          v                               v                               v
+-------------------+         +-----------------------+         +-------------------+
| SIGNAL 1:         |         | SIGNAL 2:             |         | SIGNAL 3:         |
| Behavioral Model  |         | Anomaly & Structuring |         | Graph Forensics   |
| • EWMA Mean / Std |         | • IsolationForest     |         | • NetworkX DiGraph|
| • Ticket Z-Score  |         | • <₹50k Split-Hop     |         | • Sink Distance   |
| • Off-Hour & Dwell|         |   Convergence Count   |         | • Fan-In/Out & IP |
+---------+---------+         +-----------+-----------+         +---------+---------+
          |                               |                               |
          +-------------------------------+-------------------------------+
                                          |
                                          v
+-----------------------------------------------------------------------------------+
|                   ADAPTIVE FUSION SCORER (0–100) & FEEDBACK                       |
|   • Weighted 3-Signal Score + Plain-English Reason Codes                          |
|   • Investigator Decisions (Confirm Fraud / False Positive) Tune Weights & Cutoff |
+-----------------------------------------+-----------------------------------------+
                                          |
                                          v
+-----------------------------------------------------------------------------------+
|                LIBR TAINT SOLVER & 0–30 DAY RBI SOP ORCHESTRATOR                  |
|   • Splits Balance -> Held Amount (Tainted) vs. Free-to-Spend Balance (Clean)     |
|   • Flags Downstream Drain Shortfalls when Balance < Tainted Inflow               |
|   • Day 0 Hold Receipt -> Days 1–7 Proof -> Day 7 PIN-to-Police / NCRP Referral   |
+-----------------------------------------+-----------------------------------------+
                                          |
          +-------------------------------+-------------------------------+
          |                               |                               |
          v                               v                               v
+-------------------+         +-----------------------+         +-------------------+
| 1. Investigator   |         | 2. Compliance         |         | 3. Customer       |
|    Workspace      |         |    Officer Console    |         |    Clarity Portal |
| • Priority Queue  |         | • 7+7+30 SLA Clock    |         | • Free vs. Held   |
| • Network Graph   |         | • PIN -> Police Cell  |         | • Tamil/EN Voice  |
| • NCRP/STR Draft  |         | • Audit & IEEE Bench  |         | • Proof & Receipt |
+-------------------+         +-----------------------+         +-------------------+
```

### Signal Fusion & Investigator Feedback Loop

| Signal | Method / Stack | Key Inputs | How Feedback Adapts It |
| :--- | :--- | :--- | :--- |
| **Signal 1 — Behavioral** | Rolling **EWMA** & **Z-Score** (`numpy` / `pandas`) | Per-account ticket Z-score, off-hour IST window (`23:00–05:00`), velocity spikes, rapid pass-through dwell (`< 90s`). | Adjusts behavioral contribution weight following `CONFIRM_FRAUD` or `FALSE_POSITIVE`. |
| **Signal 2 — Anomaly** | **`IsolationForest`** (`scikit-learn`) + Split-Hop Aggregator | Multi-feature outlier score + 2-hop `< ₹50,000` convergence counts. | Shifts contamination/decision cutoff dynamically to limit false alerts. |
| **Signal 3 — Graph** | **`NetworkX` Directed Graph** | Shortest path to sinks/shell merchants, fan-in/fan-out asymmetry, PageRank, shared salted `HMAC-SHA256` device/IP degree. | Re-balances structural weight against behavioral/anomaly signals live. |

---

## 4. LIBR Taint Segregation & `7+7+30` RBI Workflow

### Surgical Lien Accounting (LIBR / FIFO)

Under **`RBI/2026-27/311–316`**, Vyuham tracks clean and tainted pools chronologically using the **Lowest Intermediate Balance Rule (LIBR)**:

| Field | Calculation | Practical Impact |
| :--- | :--- | :--- |
| **`total_balance`** | `clean_pool + recoverable_tainted_pool` | Total account balance at inspection time. |
| **`held_amount`** | `min(total_balance, tainted_pool)` | **Only** the disputed portion is placed on temporary `₹0`-fee lien. |
| **`free_balance`** | `total_balance - held_amount` | Stays **100% spendable** for salary withdrawals, rent, groceries, and EMIs. |
| **`downstream_drain`** | `max(0, tainted_inflow - total_balance)` | Highlights shortfalls when tainted inflows have already been swept downstream. |

### 0-to-30 Day Compliance State Machine

| Stage | Case Status | System & Human Actions | Generated Artifact |
| :--- | :--- | :--- | :--- |
| **Day 0** | `HOLD_PLACED` | Targeted LIBR lien recorded at `₹0` fee; calm explanation sent in **English (`en-IN`)** and **Tamil (`ta-IN`)** showing `free_balance` vs. `held_amount`. | **Zero-Fee Hold Receipt** (JSON & printable HTML with SHA-256 hash) |
| **Days 1–7** | `PROOF_SUBMITTED` | Customer uploads source-of-funds evidence (salary slip, invoice, UPI explanation, or voice transcript). | **Proof Reference (`DOC-<SHA256>`)** & Audit Vault Entry |
| **Day 7+ (No Proof)** | `POLICE_ESCALATED` | Scheduler automatically escalates non-responsive holds, resolves the **nearest Jurisdictional Police Station & Cyber Cell** via account PIN code, and prepares regulatory filings. | **NCRP-CFCFRMS / FIU-IND STR Escalation Packet** |
| **Days 8–30 / Day 31** | `CLEARED` / `CONFIRMED_MULE` | Nodal Officer approves lien release or confirms mule referral; reaching **Day 31** without an active seizure order triggers **statutory auto-release**. | **Clearance Receipt** or **Final Police Escalation File** |

---

## 5. Three-Portal User Experience

1. **Fraud Investigator Workspace:**
   - Priority alert queue ranked by `Risk Score × Tainted ₹` (`CRITICAL` → `HIGH` → `MEDIUM`).
   - Interactive **Connection Analyzer** rendering `Account`, `Wallet`, `Merchant`, and salted `HMAC-SHA256` `Device/IP` nodes with animated directional flows and crimson downstream-drain highlighting.
   - 3-signal breakdown, EWMA profile comparison, `Confirm Fraud` / `Mark False Positive` buttons, `en-IN` spoken investigator brief, and 1-click NCRP/STR export.
2. **Bank Compliance Officer Console:**
   - Surgical hold impact preview (*"0 genuine EMIs/bills bounced"*) with Senior Officer lien approval.
   - Interactive **`7+7+30` SLA Clock Simulator** (`+3d`, `+8d`, `+31d` / stage jumps) with automatic PIN-to-Police-Station lookup.
   - **5-Year Audit Vault** table and live **IEEE Benchmark Dashboard** (`Precision`, `Recall`, `F1-Score`, `FPR`, `Latency ms/tx`, `Clean Cashflow Preserved %`).
3. **Customer Clarity Portal:**
   - Reassuring **Free-to-Spend Salary vs. Temporary Hold** breakdown with Nodal Officer contact details.
   - Conversational **Tamil (`ta-IN`) & English (`en-IN`)** voice assistant using browser Web Speech TTS/STT (`rate` & `pitch` modulated for calm clarity).
   - 7-day document uploader and downloadable/printable **Zero-Fee Official Receipts** (`SHA-256` verified).

---

## 6. Repository Layout, Live API & `PS-FIN-03` Traceability

### Project Structure

```text
Vyuham/
├── README.md                              # Project documentation & PS-FIN-03 mapping
├── LICENSE                                # MIT License
├── .env.example                           # Backend environment template (GEMINI_API_KEY)
├── api_server.py                          # FastAPI service, CORS, ML scoring & REST endpoints
├── vyuham_addons.py                       # LIBR solver, 0–30d RBI SOP, PIN->Police & HMAC graphs
├── vyuham_gemini.py                       # Gemini 3.8 Flash copilot (en-IN/ta-IN) + offline fallback
├── train_vyuham.py                        # 8,900-tx synthetic generator, model training & evaluation
├── vyuham_model.pkl                       # Pickled StandardScaler + IsolationForest + RandomForest
├── vyuham_accounts.csv                    # 150 PIN-coded accounts, EWMA baselines & police stations
├── vyuham_transactions.csv                # 8,900 labeled transactions across 5 fraud typologies + clean splits
├── vyuham_metrics.json                    # Saved evaluation metrics snapshot
└── frontend/                              # React 18 + TypeScript + Tailwind + @xyflow/react + Firebase
    ├── .env.example                       # Frontend environment template (VITE_API_BASE_URL)
    ├── package.json
    └── src/
        ├── App.tsx                        # 3-portal shell, RBI legal drawer, prompt bar & case selector
        ├── api.ts                         # Typed API client with offline resilience
        ├── voice.ts                       # Web Speech API (en-IN / ta-IN TTS & STT)
        ├── normalizers.ts                 # Response normalizers across live & fallback modes
        ├── fallbackData.ts                # Deterministic offline showcase dataset
        ├── firebase.ts                    # Firebase Investigator Auth integration
        ├── components/
        │   ├── ConnectionGraph.tsx        # React Flow graph + downstream drain visualization
        │   ├── InvestigatorAuthGate.tsx   # Officer authentication gate
        │   └── RbiLegalModal.tsx          # 5 RBI directions + live "Verify Against Current Case" SOP
        └── views/
            ├── InvestigatorView.tsx       # Portal 1: Queue, 3-signal breakdown, feedback & NCRP/STR
            ├── ComplianceView.tsx         # Portal 2: Surgical hold, 7+7+30 SLA clock, Audit & Metrics
            └── CustomerClarityView.tsx    # Portal 3: Balance split, Tamil/EN voice, Proof & Receipt
```

### Implemented REST Endpoints (`/api/*`)

| Method & Path | Handler | Purpose |
| :--- | :--- | :--- |
| `GET /api/health` | `api_server.py` | Service status, active model ID, dataset & case counts |
| `GET /api/demo/scenarios` | `api_server.py` | Preset scenarios (`mule_ring`, `ato`, `fake_merchant`, `smurfing`, `identity_theft`, `innocent_split`) |
| `GET /api/alerts` | `api_server.py` | Prioritized alert queue ordered by `Risk Score × Tainted ₹` |
| `GET /api/cases` & `GET /api/audit` | `api_server.py` | Active hold cases, simulation day, adaptive weights & 5-year audit trail |
| `POST /api/score` | `api_server.py` | 3-signal score (`0–100`), reason codes, `connection_analyzer` graph, `voice_guidance` & LIBR split |
| `POST /api/copilot/brief` & `/api/copilot/ask` | `api_server.py` | Gemini 3.8 Flash investigator brief, `en-IN` / `ta-IN` customer messages & NCRP/STR draft |
| `POST /api/feedback` | `api_server.py` | `CONFIRM_FRAUD` / `FALSE_POSITIVE` live weight & threshold updates + audit logging |
| `POST /api/hold/create` | `api_server.py` | Places `₹0`-fee targeted LIBR lien (`held_amount` vs. `free_balance`) |
| `POST /api/hold/proof` | `api_server.py` | Records 7-day customer proof upload with `DOC-<SHA256>` hash |
| `POST /api/hold/advance` | `api_server.py` | Advances `7+7+30` SLA clock (`+3d` / `+8d` police escalation / `+31d` auto-release) |
| `GET /api/receipt/{case_id}` | `api_server.py` | Zero-Fee Hold / Clearance / Escalation receipt (`SHA-256` + printable HTML) |
| `GET /api/metrics` | `api_server.py` | Live evaluation pass (`Precision`, `Recall`, `F1`, `FPR`, `Latency ms/tx`, `Clean Cashflow %`) |

### `PS-FIN-03` Requirement Mapping

| `PS-FIN-03` / RBI Deliverable | Code Modules & UI Components | Verification Coverage |
| :--- | :--- | :--- |
| **5 Fraud Typologies + Innocent-Split Precision** | `train_vyuham.py`, `GET /api/demo/scenarios` | `tests/test_api.py` (`test_all_six_scenarios_score_and_feedback_adaptation`) |
| **3-Signal Risk Scoring (`<50 ms/tx`) & Prioritized Queue** | `api_server.py`, `vyuham_addons.py:compute_signal_breakdown`, `InvestigatorView.tsx` | `tests/test_api.py`, `tests/test_ml_eval.py`, `Portals.test.tsx` |
| **Cross-Bank HMAC Graph, Drain Flags & Adaptive Feedback** | `vyuham_addons.py` (`hmac_hash`, `build_connection_analyzer`, `apply_feedback`), `ConnectionGraph.tsx`, `OrbitLedger3D.tsx` | `tests/test_addons.py`, `tests/test_api.py`, `librAndNormalizers.test.ts` |
| **LIBR Surgical Liens (Zero Blanket Freezes)** | `vyuham_addons.py:create_hold`, `vyuhamHelpers.ts`, `BeforeAfterCompare.tsx` | `vyuhamHelpers.test.ts`, `tests/test_addons.py`, `tests/test_ml_eval.py` |
| **RBI `7+7+30` SLA, Day-31 Auto-Release & PIN-to-Police** | `cases.ts`, `vyuham_addons.py` (`advance_hold_timeline`, `get_receipt`), `ComplianceView.tsx`, `RbiLegalModal.tsx` | `tests/test_addons.py`, `Portals.test.tsx`, `AccessibilityAndApp.test.tsx` |
| **Bilingual Voice Guidance, Role Auth & WCAG 2.1 AA** | `voice.ts` (`ta-IN` / `en-IN`), `InvestigatorAuthGate.tsx`, `App.tsx`, `index.css` | `InvestigatorAuthGate.test.tsx`, `AccessibilityAndApp.test.tsx`, `tests/test_ml_eval.py` |

---

## 7. Quickstart, Testing, Benchmarks & Privacy

### Running Locally

```bash
# 1. Backend setup & launch (:8000)
cp .env.example .env   # Optional: set GEMINI_API_KEY (built-in offline fallback works without a key)
pip install -r requirements.txt
uvicorn api_server:app --reload --port 8000

# 2. Frontend setup & launch (:5173)
cd frontend
cp .env.example .env   # VITE_API_BASE_URL=http://localhost:8000
npm install
npm run dev
```

### Automated Tests & Evaluator Access

- **Running the Test Suite (Zero External Keys Needed):**
  ```bash
  # Backend FastAPI, ML evaluation, LIBR & RBI SOP tests
  pytest -v tests/

  # Frontend Vitest suite (mocked Firebase auth & deterministic fixtures)
  cd frontend && npm test
  npx tsc -b && npm run build
  ```
- **Portal Access for Reviewers:**
  - **Customer Clarity (Public):** Open **3. Customer Clarity** or **Customer Account Lookup** to inspect cases `VY-2026-0842`–`VY-2026-0845`, balance splits, bilingual guidance, and zero-fee SHA-256 receipts without logging in.
  - **Investigator & Compliance Consoles (Role-Gated):** Protected by Firebase Authentication; reviewers can sign in via Google SSO or register a test officer account directly from the login card.

### Benchmark Performance (`GET /api/metrics` over 8,900 Transactions)

| Metric | Observed Result | Benchmark Target |
| :--- | :--- | :--- |
| **Precision / Recall / F1-Score** | **`100.0%` / `100.0%` / `100.0%`** | `> 95%` |
| **False Positive Rate (FPR)** | **`0.0%`** (`0` FPs across `1,100` `INNOCENT_SPLIT` & `5,600` `CLEAN_BASELINE` txs) | `< 1%` |
| **Inference Latency** | **`< 0.05 ms/tx`** (vectorized batch evaluation) | `< 50 ms/tx` |
| **Clean Cashflow Preserved** | **`100.0%`** (`free_balance` remains spendable under LIBR holds) | `100%` |

- **Privacy Guarantee:** Device IDs and IP addresses are never stored in raw form; telemetry is irreversibly hashed with salted **`HMAC-SHA256`** prior to graph linking or regulatory packet generation.
- **Accessibility (`WCAG 2.1 AA`):** Keyboard-navigable `role="dialog"` drawers (`Escape` closes), visible `:focus-visible` outlines, `aria-live="polite"` status announcements, semantic landmarks, and calm `en-IN` / `ta-IN` voice support.

---

## 8. Contributors, Verification Summary & License

### Contributors (`Team Athena / COC-140`)
- **Varshitha Gedda** — System Architecture, 3-Signal ML Pipeline & RBI Compliance Engine
- **Niyathi Maddi** ([@Niyathi-maddi](https://github.com/Niyathi-maddi)) — Customer Clarity Experience & QA Verification
- **Tejasvi KNS** — Frontend UI/UX, 3-Signal ML Pipeline & Full-Stack Integration

### QA & Deployment Checklist
- [x] **Investigator & SLA Flows:** Verified seeded cases (`VY-2026-0842`–`VY-2026-0845`), 3-signal explainability, interactive graph rendering, and `7+7+30` clock transitions (`+3d`, `+8d` PIN-to-Police referral, `+31d` auto-release) recorded in the **5-Year Audit Vault**.
- [x] **Customer Clarity & Receipts:** Verified unauthenticated Case ID lookup, zero-fee receipt generation (`₹0` fee, `SHA-256`, HTML export/print), and bilingual `en-IN` / `ta-IN` copilot responses.
- [x] **Deployment Hygiene:** Configured `VITE_API_BASE_URL` on Vercel (`https://vyuham-frontend-6zeg3di7x-varshithaaaageddas-projects.vercel.app/`), local `.env` templates, and `.gitignore` exclusions for `.env` and Firebase service keys.

### License
- Released under the [MIT License](./LICENSE).
