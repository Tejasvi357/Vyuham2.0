"""
Vyuham — FastAPI Inference, RBI Targeted-Hold SOP & Gemini 3.8 Flash Copilot Server
Loads .env via python-dotenv, serves ML predictions from vyuham_model.pkl,
wires vyuham_addons.py (LIBR holds, 0–30d SOP, feedback, demos, receipts),
and exposes POST /api/copilot/brief for investigator & Tamil/English customer guidance.
"""

from __future__ import annotations

import json
import pickle
from pathlib import Path
from typing import Any, Dict, List, Optional

import numpy as np
import pandas as pd
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from vyuham_addons import VyuhamAddonsManager
from vyuham_gemini import GEMINI_MODEL_ID, generate_copilot_brief

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(dotenv_path=BASE_DIR / ".env")

app = FastAPI(
    title="Vyuham Fraud Detection, RBI SOP & Gemini Copilot API",
    description="PS-FIN-03 (Team Athena / COC-140) — RBI/2026-27/311–316",
    version="1.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _load_runtime_artifacts() -> Dict[str, Any]:
    with open(BASE_DIR / "vyuham_model.pkl", "rb") as f:
        model_bundle = pickle.load(f)
    accounts_df = pd.read_csv(BASE_DIR / "vyuham_accounts.csv")
    tx_df = pd.read_csv(BASE_DIR / "vyuham_transactions.csv")
    with open(BASE_DIR / "vyuham_metrics.json", "r", encoding="utf-8") as f:
        metrics_json = json.load(f)

    accounts_map = accounts_df.set_index("account_id").to_dict(orient="index")
    addons = VyuhamAddonsManager(
        accounts_map=accounts_map,
        tx_df=tx_df,
        pin_police_directory=model_bundle.get("pin_police_directory", {}),
    )
    return {
        "model_bundle": model_bundle,
        "accounts_df": accounts_df,
        "accounts_map": accounts_map,
        "tx_df": tx_df,
        "tx_map": tx_df.set_index("tx_id").to_dict(orient="index"),
        "metrics": metrics_json,
        "addons": addons,
    }


STATE = _load_runtime_artifacts()


# ---------- Request Models ----------


class ScoreTransactionRequest(BaseModel):
    tx_id: Optional[str] = None
    account_id: str = "ACC-1126"
    source: str = "ACC-1005"
    target: str = "ACC-1126"
    amount: float = 125000.0
    typology: str = "COORDINATED_TXN"
    amount_ratio: float = 12.5
    amount_z: float = 8.4
    is_off_hour: int = 1
    dwell_time_sec: float = 42.0
    rapid_passthrough: int = 1
    smurf_micro_flag: int = 0
    shared_device_accounts: int = 6
    shared_ip_accounts: int = 6
    new_device_flag: int = 1
    src_out_degree: int = 12
    dst_in_degree: int = 18
    fan_asymmetry: int = 10
    dst_pagerank_x1k: float = 14.5
    min_kyc_age_risk: int = 1


class CopilotBriefRequest(BaseModel):
    tx_id: Optional[str] = None
    account_id: Optional[str] = None
    source: Optional[str] = None
    target: Optional[str] = None
    amount: Optional[float] = None
    typology: Optional[str] = None
    risk_score: Optional[float] = None
    predicted_fraud: Optional[int] = None
    held_amount: Optional[float] = None
    free_balance: Optional[float] = None
    signals: List[str] = Field(default_factory=list)
    features: Optional[ScoreTransactionRequest] = None


class FeedbackRequest(BaseModel):
    tx_id: Optional[str] = None
    account_id: Optional[str] = None
    decision: str = "confirm_fraud"  # "confirm_fraud" | "false_positive"
    dominant_signal: str = "graph"
    note: str = ""


class CreateHoldRequest(BaseModel):
    account_id: str = "ACC-1126"
    tx_id: Optional[str] = None
    amount: float = 125000.0
    typology: str = "COORDINATED_TXN"
    risk_score: float = 95.0
    reason: str = ""
    downstream_drain: float = 0.0


class SubmitProofRequest(BaseModel):
    case_id: Optional[str] = None
    doc_type: str = "Salary Slip / Invoice / Bank Statement"
    filename: str = "source_of_funds_proof.pdf"
    explanation: str = "Verified legitimate source of funds."
    voice_transcript: str = ""


class AdvanceHoldRequest(BaseModel):
    days: int = 7
    case_id: Optional[str] = None
    officer_action: Optional[str] = None  # "approve_release" | "escalate_police"
    officer_name: str = "Nodal Officer R. Venkataraman"
    notes: str = ""


# ---------- Helpers ----------


def _score_feature_dict(feat_dict: Dict[str, Any]) -> Dict[str, Any]:
    bundle = STATE["model_bundle"]
    addons: VyuhamAddonsManager = STATE["addons"]
    feature_cols: List[str] = bundle["feature_cols"]
    row = np.array([[float(feat_dict.get(col, 0.0)) for col in feature_cols]], dtype=float)
    row_scaled = bundle["scaler"].transform(row)
    iso_score = (-bundle["isolation_forest"].score_samples(row_scaled)).reshape(-1, 1)
    fused = np.hstack([row_scaled, iso_score])
    prob = float(bundle["classifier"].predict_proba(fused)[0, 1])
    risk_score = round(prob * 100.0, 2)
    pred = int(risk_score >= addons.risk_threshold)
    return {
        "risk_score": risk_score,
        "predicted_fraud": pred,
        "threshold_used": addons.risk_threshold,
        "isolation_forest_anomaly_score": round(float(iso_score[0, 0]), 4),
    }


def _derive_signals(row: Dict[str, Any]) -> List[str]:
    signals: List[str] = []
    if float(row.get("amount_z", 0)) >= 3.0:
        signals.append(f"Amount Z-score +{float(row['amount_z']):.1f}σ above EWMA baseline")
    if int(row.get("is_off_hour", 0)) == 1:
        signals.append("Off-hours IST activity (23:00–05:00)")
    if int(row.get("rapid_passthrough", 0)) == 1 or float(row.get("dwell_time_sec", 9999)) <= 120:
        signals.append(f"Rapid pass-through dwell ({int(float(row.get('dwell_time_sec', 0)))}s)")
    if int(row.get("smurf_micro_flag", 0)) == 1:
        signals.append("Sub-₹50,000 split-hop smurfing convergence")
    if int(row.get("shared_device_accounts", 1)) >= 2 or int(row.get("shared_ip_accounts", 1)) >= 2:
        signals.append(
            f"Shared salted HMAC Device/IP ({int(row.get('shared_device_accounts', 1))} accts / {int(row.get('shared_ip_accounts', 1))} IPs)"
        )
    if int(row.get("new_device_flag", 0)) == 1:
        signals.append("Unrecognized device fingerprint vs. home profile")
    return signals


# ---------- Endpoints ----------


@app.get("/api/health")
def health() -> Dict[str, Any]:
    addons: VyuhamAddonsManager = STATE["addons"]
    return {
        "status": "ok",
        "service": "vyuham-api",
        "gemini_model": GEMINI_MODEL_ID,
        "current_day": addons.current_day,
        "active_cases": len(addons.cases),
        "total_accounts": int(len(STATE["accounts_df"])),
        "total_transactions": int(len(STATE["tx_df"])),
    }


@app.get("/api/metrics")
def get_metrics() -> Dict[str, Any]:
    return STATE["metrics"]


@app.get("/api/transactions")
def list_transactions(
    typology: Optional[str] = None,
    only_flagged: bool = False,
    limit: int = 50,
) -> Dict[str, Any]:
    df = STATE["tx_df"]
    if typology:
        df = df[df["typology"] == typology]
    if only_flagged:
        df = df[df["predicted_fraud"] == 1]
    sample = df.head(max(1, min(limit, 500))).to_dict(orient="records")
    return {"count": len(sample), "transactions": sample}


@app.get("/api/demo/scenarios")
def get_demo_scenarios() -> Dict[str, Any]:
    addons: VyuhamAddonsManager = STATE["addons"]
    scenarios = addons.get_demo_scenarios(_derive_signals)
    return {
        "count": len(scenarios),
        "current_day": addons.current_day,
        "scenarios": scenarios,
    }


@app.post("/api/score")
def score_transaction(req: ScoreTransactionRequest) -> Dict[str, Any]:
    addons: VyuhamAddonsManager = STATE["addons"]
    scored = _score_feature_dict(req.model_dump())
    acc_meta = STATE["accounts_map"].get(req.account_id) or STATE["accounts_map"].get(req.target) or {}
    clean_bal = float(acc_meta.get("opening_clean_balance", 65000.0))
    held_amt = round(req.amount, 2) if scored["predicted_fraud"] == 1 else 0.0
    total_bal = round(clean_bal + held_amt, 2)
    pin_code = str(acc_meta.get("pin_code", "600042"))
    jur = addons.resolve_police_station(pin_code, acc_meta)
    return {
        "tx_id": req.tx_id or "TXN-LIVE-001",
        "account_id": req.account_id,
        **scored,
        "total_balance": total_bal,
        "held_amount": held_amt,
        "free_balance": round(clean_bal, 2),
        "signals": _derive_signals(req.model_dump()),
        "pin_code": pin_code,
        "police_station": jur["police_station"],
        "cyber_cell": jur["cyber_cell"],
        "police_jurisdiction": jur,
    }


@app.post("/api/copilot/brief")
def copilot_brief(req: CopilotBriefRequest) -> Dict[str, Any]:
    addons: VyuhamAddonsManager = STATE["addons"]
    tx_row: Dict[str, Any] = {}
    if req.tx_id:
        if req.tx_id not in STATE["tx_map"]:
            raise HTTPException(status_code=404, detail=f"Transaction '{req.tx_id}' not found")
        tx_row = dict(STATE["tx_map"][req.tx_id])
        tx_row["tx_id"] = req.tx_id

    if req.features is not None:
        feat_dict = req.features.model_dump()
        scored = _score_feature_dict(feat_dict)
        tx_row.update(feat_dict)
        tx_row["risk_score_0_100"] = scored["risk_score"]
        tx_row["predicted_fraud"] = scored["predicted_fraud"]

    account_id = req.account_id or tx_row.get("target") or req.target or "ACC-1126"
    acc_meta = STATE["accounts_map"].get(account_id, {})

    amount = float(req.amount if req.amount is not None else tx_row.get("amount", 0.0))
    risk_score = float(req.risk_score if req.risk_score is not None else tx_row.get("risk_score_0_100", 0.0))
    predicted_fraud = int(
        req.predicted_fraud if req.predicted_fraud is not None else tx_row.get("predicted_fraud", int(risk_score >= 50.0))
    )
    typology = req.typology or str(tx_row.get("typology", "COORDINATED_TXN"))

    clean_bal = float(acc_meta.get("opening_clean_balance", 75000.0))
    held_amount = float(
        req.held_amount if req.held_amount is not None else (amount if predicted_fraud == 1 else 0.0)
    )
    free_balance = float(req.free_balance if req.free_balance is not None else clean_bal)
    signals = req.signals if req.signals else _derive_signals(tx_row)
    pin_code = str(acc_meta.get("pin_code", "600042"))
    jur = addons.resolve_police_station(pin_code, acc_meta)

    context = {
        "tx_id": req.tx_id or tx_row.get("tx_id", "TXN-LIVE-001"),
        "account_id": account_id,
        "source": req.source or tx_row.get("source", "UNKNOWN"),
        "target": req.target or tx_row.get("target", account_id),
        "amount": round(amount, 2),
        "typology": typology,
        "risk_score": round(risk_score, 2),
        "predicted_fraud": predicted_fraud,
        "held_amount": round(held_amount, 2),
        "free_balance": round(free_balance, 2),
        "signals": signals,
        "pin_code": pin_code,
        "police_station": jur["police_station"],
        "cyber_cell": jur["cyber_cell"],
    }

    copilot_result = generate_copilot_brief(context)
    return {
        "scoring_context": context,
        **copilot_result,
    }


@app.post("/api/feedback")
def submit_feedback(req: FeedbackRequest) -> Dict[str, Any]:
    addons: VyuhamAddonsManager = STATE["addons"]
    try:
        record = addons.apply_feedback(
            decision=req.decision,
            tx_id=req.tx_id,
            account_id=req.account_id,
            dominant_signal=req.dominant_signal,
            note=req.note,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    return {"status": "ok", "feedback": record}


@app.post("/api/hold/create")
def create_hold(req: CreateHoldRequest) -> Dict[str, Any]:
    addons: VyuhamAddonsManager = STATE["addons"]
    case = addons.create_hold(
        account_id=req.account_id,
        disputed_amount=req.amount,
        tx_id=req.tx_id,
        typology=req.typology,
        risk_score=req.risk_score,
        reason=req.reason,
        downstream_drain=req.downstream_drain,
    )
    receipt = addons.get_receipt(case["case_id"], "hold_receipt")
    return {"status": "ok", "case": case, "hold_receipt": receipt}


@app.post("/api/hold/proof")
def submit_hold_proof(req: SubmitProofRequest) -> Dict[str, Any]:
    addons: VyuhamAddonsManager = STATE["addons"]
    try:
        case = addons.submit_proof(
            case_id=req.case_id,
            doc_type=req.doc_type,
            filename=req.filename,
            explanation=req.explanation,
            voice_transcript=req.voice_transcript,
        )
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    return {"status": "ok", "case": case}


@app.post("/api/hold/advance")
def advance_hold(req: AdvanceHoldRequest) -> Dict[str, Any]:
    addons: VyuhamAddonsManager = STATE["addons"]
    try:
        summary = addons.advance_hold_timeline(
            days=req.days,
            case_id=req.case_id,
            officer_action=req.officer_action,
            officer_name=req.officer_name,
            notes=req.notes,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    return {"status": "ok", **summary}


@app.get("/api/receipt/{case_id}")
def get_receipt(
    case_id: str,
    doc_type: Optional[str] = Query(default=None),
) -> Dict[str, Any]:
    addons: VyuhamAddonsManager = STATE["addons"]
    try:
        return addons.get_receipt(case_id=case_id, doc_type=doc_type)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
