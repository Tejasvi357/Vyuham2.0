"""
Vyuham — FastAPI Inference, RBI Targeted-Hold SOP & Gemini 3.8 Flash Copilot Server
Loads .env via python-dotenv, serves ML predictions from vyuham_model.pkl,
wires vyuham_addons.py (LIBR holds, 0–30d SOP, feedback, demos, receipts),
and exposes POST /api/copilot/brief for investigator & Tamil/English customer guidance.
"""

from __future__ import annotations

import inspect
import json
import logging
import os
import pickle
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

import numpy as np
import pandas as pd
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sklearn.ensemble import IsolationForest, RandomForestClassifier
from sklearn.metrics import accuracy_score, confusion_matrix, f1_score, precision_score, recall_score
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler

from train_vyuham import PIN_POLICE_DIRECTORY
from vyuham_addons import VyuhamAddonsManager, hmac_hash
from vyuham_gemini import GEMINI_MODEL_ID, answer_case_question, generate_copilot_brief

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(dotenv_path=BASE_DIR / ".env")


def _ensure_otel_get_logger_compat() -> None:
    """Wrap opentelemetry._logs.get_logger when it accepts fewer positional args than FastAPI telemetry passes."""
    try:
        from opentelemetry import _logs

        orig_get_logger = getattr(_logs, "get_logger", None)
        if orig_get_logger is None:
            return
        sig = inspect.signature(orig_get_logger)
        pos_params = [
            p
            for p in sig.parameters.values()
            if p.kind in (inspect.Parameter.POSITIONAL_ONLY, inspect.Parameter.POSITIONAL_OR_KEYWORD)
        ]
        if len(pos_params) >= 3 or any(
            p.kind == inspect.Parameter.VAR_POSITIONAL for p in sig.parameters.values()
        ):
            return

        def _compat_get_logger(
            name: str = "vyuham",
            version: str = "",
            logger_provider: Any = None,
            *args: Any,
            schema_url: Optional[str] = None,
            attributes: Any = None,
            **kwargs: Any,
        ) -> Any:
            try:
                return orig_get_logger(
                    name,
                    instrumenting_library_version=version,
                    logger_provider=logger_provider,
                    schema_url=schema_url,
                    attributes=attributes,
                    **kwargs,
                )
            except TypeError:
                try:
                    return orig_get_logger(name)
                except TypeError:
                    return logging.getLogger(name)

        _logs.get_logger = _compat_get_logger  # type: ignore[assignment]
    except Exception:
        pass


_ensure_otel_get_logger_compat()

app = FastAPI(
    title="Vyuham Fraud Detection, RBI SOP & Gemini Copilot API",
    description="PS-FIN-03 (Team Athena / COC-140) — RBI/2026-27/311–316",
    version="1.1.0",
)

DEFAULT_ALLOWED_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "https://vyuham-frontend-6zeg3di7x-varshithaaaageddas-projects.vercel.app",
]
extra_origins = [
    o.strip()
    for o in os.getenv("VYUHUM_CORS_ORIGINS", "").split(",")
    if o.strip()
]
ALLOWED_ORIGINS = list(dict.fromkeys(DEFAULT_ALLOWED_ORIGINS + extra_origins))

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
)


@app.exception_handler(Exception)
async def _unhandled_exception_handler(_request: Request, _exc: Exception) -> JSONResponse:
    """Return generic JSON error without leaking stack traces or internal file paths."""
    return JSONResponse(status_code=500, content={"detail": "Internal server error"})


DEFAULT_FEATURE_COLS: List[str] = [
    "amount_ratio",
    "amount_z",
    "is_off_hour",
    "dwell_time_sec",
    "rapid_passthrough",
    "smurf_micro_flag",
    "shared_device_accounts",
    "shared_ip_accounts",
    "new_device_flag",
    "src_out_degree",
    "dst_in_degree",
    "fan_asymmetry",
    "dst_pagerank_x1k",
    "min_kyc_age_risk",
]


def _rebuild_model_bundle(tx_df: pd.DataFrame, feature_cols: List[str]) -> Dict[str, Any]:
    """Rebuild the 3-signal model bundle when vyuham_model.pkl cannot unpickle across Python/sklearn versions."""
    X = tx_df[feature_cols].values.astype(float)
    y = tx_df["is_fraud"].values.astype(int)
    X_train, _, y_train, _ = train_test_split(X, y, test_size=0.25, random_state=42, stratify=y)
    scaler = StandardScaler()
    X_train_scaled = scaler.fit_transform(X_train)
    iso_forest = IsolationForest(n_estimators=150, contamination=0.05, random_state=42)
    iso_forest.fit(X_train_scaled[y_train == 0])
    iso_train_feat = (-iso_forest.score_samples(X_train_scaled)).reshape(-1, 1)
    X_train_fused = np.hstack([X_train_scaled, iso_train_feat])
    rf_clf = RandomForestClassifier(
        n_estimators=160,
        max_depth=10,
        class_weight="balanced",
        random_state=42,
    )
    rf_clf.fit(X_train_fused, y_train)
    return {
        "scaler": scaler,
        "isolation_forest": iso_forest,
        "classifier": rf_clf,
        "feature_cols": feature_cols,
        "pin_police_directory": PIN_POLICE_DIRECTORY,
    }


def _load_runtime_artifacts() -> Dict[str, Any]:
    accounts_df = pd.read_csv(BASE_DIR / "vyuham_accounts.csv")
    tx_df = pd.read_csv(BASE_DIR / "vyuham_transactions.csv")
    with open(BASE_DIR / "vyuham_metrics.json", "r", encoding="utf-8") as f:
        metrics_json = json.load(f)

    model_bundle: Optional[Dict[str, Any]] = None
    pkl_path = BASE_DIR / "vyuham_model.pkl"
    if pkl_path.exists():
        try:
            with open(pkl_path, "rb") as f:
                candidate = pickle.load(f)
            cols = candidate["feature_cols"]
            sample_row = tx_df[cols].iloc[:1].values.astype(float)
            scaled = candidate["scaler"].transform(sample_row)
            iso_s = (-candidate["isolation_forest"].score_samples(scaled)).reshape(-1, 1)
            candidate["classifier"].predict_proba(np.hstack([scaled, iso_s]))
            model_bundle = candidate
        except Exception:
            model_bundle = None

    if model_bundle is None:
        model_bundle = _rebuild_model_bundle(tx_df, DEFAULT_FEATURE_COLS)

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
    tx_id: Optional[str] = Field(default=None, max_length=64)
    account_id: str = Field(default="ACC-1126", min_length=1, max_length=64)
    source: str = Field(default="ACC-1005", min_length=1, max_length=64)
    target: str = Field(default="ACC-1126", min_length=1, max_length=64)
    amount: float = Field(default=125000.0, ge=0.0)
    typology: str = Field(default="COORDINATED_TXN", min_length=1, max_length=64)
    amount_ratio: float = Field(default=12.5, ge=0.0)
    amount_z: float = 8.4
    is_off_hour: int = Field(default=1, ge=0, le=1)
    dwell_time_sec: float = Field(default=42.0, ge=0.0)
    rapid_passthrough: int = Field(default=1, ge=0, le=1)
    smurf_micro_flag: int = Field(default=0, ge=0, le=1)
    shared_device_accounts: int = Field(default=6, ge=0)
    shared_ip_accounts: int = Field(default=6, ge=0)
    new_device_flag: int = Field(default=1, ge=0, le=1)
    src_out_degree: int = Field(default=12, ge=0)
    dst_in_degree: int = Field(default=18, ge=0)
    fan_asymmetry: int = 10
    dst_pagerank_x1k: float = Field(default=14.5, ge=0.0)
    min_kyc_age_risk: int = Field(default=1, ge=0, le=1)
    device_hash: Optional[str] = Field(default=None, max_length=128)
    ip_hash: Optional[str] = Field(default=None, max_length=128)


class CopilotAskRequest(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    case_id: Optional[str] = Field(default=None, max_length=64)
    tx_id: Optional[str] = Field(default=None, max_length=64)
    lang: str = Field(default="en-IN", max_length=16)
    context: Optional[Dict[str, Any]] = None


class CopilotBriefRequest(BaseModel):
    tx_id: Optional[str] = Field(default=None, max_length=64)
    account_id: Optional[str] = Field(default=None, max_length=64)
    source: Optional[str] = Field(default=None, max_length=64)
    target: Optional[str] = Field(default=None, max_length=64)
    amount: Optional[float] = Field(default=None, ge=0.0)
    typology: Optional[str] = Field(default=None, max_length=64)
    risk_score: Optional[float] = Field(default=None, ge=0.0, le=100.0)
    predicted_fraud: Optional[int] = Field(default=None, ge=0, le=1)
    held_amount: Optional[float] = Field(default=None, ge=0.0)
    free_balance: Optional[float] = Field(default=None, ge=0.0)
    signals: List[str] = Field(default_factory=list, max_length=32)
    features: Optional[ScoreTransactionRequest] = None


class FeedbackRequest(BaseModel):
    tx_id: Optional[str] = Field(default=None, max_length=64)
    account_id: Optional[str] = Field(default=None, max_length=64)
    decision: str = Field(default="confirm_fraud", min_length=1, max_length=32)
    dominant_signal: str = Field(default="graph", max_length=32)
    note: str = Field(default="", max_length=1000)


class CreateHoldRequest(BaseModel):
    account_id: str = Field(default="ACC-1126", min_length=1, max_length=64)
    tx_id: Optional[str] = Field(default=None, max_length=64)
    amount: float = Field(default=125000.0, ge=0.0)
    typology: str = Field(default="COORDINATED_TXN", max_length=64)
    risk_score: float = Field(default=95.0, ge=0.0, le=100.0)
    reason: str = Field(default="", max_length=1000)
    downstream_drain: float = Field(default=0.0, ge=0.0)


class SubmitProofRequest(BaseModel):
    case_id: Optional[str] = Field(default=None, max_length=64)
    doc_type: str = Field(default="Salary Slip / Invoice / Bank Statement", min_length=1, max_length=128)
    filename: str = Field(default="source_of_funds_proof.pdf", min_length=1, max_length=256)
    explanation: str = Field(default="Verified legitimate source of funds.", max_length=2000)
    voice_transcript: str = Field(default="", max_length=2000)


class AdvanceHoldRequest(BaseModel):
    days: int = Field(default=7, le=3650)
    case_id: Optional[str] = Field(default=None, max_length=64)
    officer_action: Optional[str] = Field(default=None, max_length=64)
    officer_name: str = Field(default="Nodal Officer R. Venkataraman", max_length=128)
    notes: str = Field(default="", max_length=1000)
    target_stage: Optional[str] = Field(default=None, max_length=32)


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


def _compute_clean_cashflow_preserved_pct(acc_df: pd.DataFrame, tx_df: pd.DataFrame, preds: np.ndarray) -> float:
    tx_eval = tx_df.copy()
    tx_eval["pred_fraud"] = preds
    clean_accounts = acc_df[acc_df["role"] == "clean"]
    total_clean = float(clean_accounts["opening_clean_balance"].sum())
    preserved = 0.0
    flagged_by_acc = tx_eval[tx_eval["pred_fraud"] == 1].groupby("target")["amount"].sum().to_dict()
    for _, acc in clean_accounts.iterrows():
        aid = acc["account_id"]
        clean_bal = float(acc["opening_clean_balance"])
        fp_held = min(clean_bal, float(flagged_by_acc.get(aid, 0.0)) * 0.15)
        preserved += max(0.0, clean_bal - fp_held)
    return round((preserved / max(total_clean, 1.0)) * 100.0, 2)


def _compute_live_metrics() -> Dict[str, Any]:
    bundle = STATE["model_bundle"]
    addons: VyuhamAddonsManager = STATE["addons"]
    tx_df: pd.DataFrame = STATE["tx_df"]
    acc_df: pd.DataFrame = STATE["accounts_df"]
    feature_cols: List[str] = bundle["feature_cols"]

    X = tx_df[feature_cols].values.astype(float)
    y_true = tx_df["is_fraud"].values.astype(int)

    t0 = time.perf_counter()
    X_scaled = bundle["scaler"].transform(X)
    iso_feat = (-bundle["isolation_forest"].score_samples(X_scaled)).reshape(-1, 1)
    X_fused = np.hstack([X_scaled, iso_feat])
    probs = bundle["classifier"].predict_proba(X_fused)[:, 1]
    preds = ((probs * 100.0) >= addons.risk_threshold).astype(int)
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    latency_ms_per_tx = round(elapsed_ms / max(len(X), 1), 4)

    tn, fp, fn, tp = confusion_matrix(y_true, preds).ravel()
    accuracy = round(float(accuracy_score(y_true, preds)) * 100.0, 2)
    precision = round(float(precision_score(y_true, preds, zero_division=0)) * 100.0, 2)
    recall = round(float(recall_score(y_true, preds, zero_division=0)) * 100.0, 2)
    f1 = round(float(f1_score(y_true, preds, zero_division=0)) * 100.0, 2)
    fpr = round(float(fp / max(fp + tn, 1)) * 100.0, 2)
    clean_cashflow_pct = _compute_clean_cashflow_preserved_pct(acc_df, tx_df, preds)

    base = dict(STATE["metrics"])
    base.update(
        {
            "evaluated_live": True,
            "threshold_used": addons.risk_threshold,
            "weights": dict(addons.weights),
            "confusion_matrix_live": {"tp": int(tp), "fp": int(fp), "tn": int(tn), "fn": int(fn)},
            "Accuracy": accuracy,
            "Precision": precision,
            "Recall": recall,
            "F1-Score": f1,
            "FPR": fpr,
            "latency_ms_per_tx": latency_ms_per_tx,
            "clean_cashflow_preserved_pct": clean_cashflow_pct,
        }
    )
    return base


@app.get("/api/metrics")
def get_metrics() -> Dict[str, Any]:
    return _compute_live_metrics()


@app.get("/api/cases")
def list_cases() -> Dict[str, Any]:
    addons: VyuhamAddonsManager = STATE["addons"]
    return {
        "current_day": addons.current_day,
        "risk_threshold": addons.risk_threshold,
        "weights": dict(addons.weights),
        "cases": sorted(addons.cases.values(), key=lambda x: x.get("risk_score", 0), reverse=True),
        "audit_log": addons.audit_log[:60],
        "feedback_history": addons.feedback_history[-20:],
    }


@app.get("/api/audit")
def get_audit_log() -> Dict[str, Any]:
    addons: VyuhamAddonsManager = STATE["addons"]
    return {
        "count": len(addons.audit_log),
        "audit_log": addons.audit_log[:100],
    }


@app.get("/api/alerts")
def get_prioritized_alerts(limit: int = 18) -> Dict[str, Any]:
    addons: VyuhamAddonsManager = STATE["addons"]
    df = STATE["tx_df"]
    flagged = df[df["predicted_fraud"] == 1].copy()
    if flagged.empty:
        flagged = df.head(limit).copy()
    flagged["priority_score"] = flagged["risk_score_0_100"] * flagged["amount"]
    # Pick diverse representatives across typologies sorted by Risk Score x Tainted INR
    reps: List[Dict[str, Any]] = []
    for typ, grp in flagged.groupby("typology"):
        top_grp = grp.sort_values("priority_score", ascending=False).head(3)
        for _, r in top_grp.iterrows():
            row = r.to_dict()
            rs = float(row.get("risk_score_0_100", 0.0))
            amt = float(row.get("amount", 0.0))
            severity = "CRITICAL" if rs >= 88 else ("HIGH" if rs >= 70 else "MEDIUM")
            acc_meta = STATE["accounts_map"].get(str(row["target"]), {})
            reps.append(
                {
                    "tx_id": str(row["tx_id"]),
                    "account_id": str(row["target"]),
                    "source": str(row["source"]),
                    "target": str(row["target"]),
                    "typology": str(typ),
                    "amount": round(amt, 2),
                    "risk_score": round(rs, 2),
                    "priority_value": round(rs * amt, 2),
                    "severity": severity,
                    "bank": str(acc_meta.get("bank", "HDFC Bank")),
                    "pin_code": str(acc_meta.get("pin_code", "600042")),
                    "signals": _derive_signals(row),
                    "features": {
                        "tx_id": str(row["tx_id"]),
                        "account_id": str(row["target"]),
                        "source": str(row["source"]),
                        "target": str(row["target"]),
                        "amount": round(amt, 2),
                        "typology": str(typ),
                        "device_hash": str(row.get("device_hash", "")),
                        "ip_hash": str(row.get("ip_hash", "")),
                        "amount_ratio": float(row["amount_ratio"]),
                        "amount_z": float(row["amount_z"]),
                        "is_off_hour": int(row["is_off_hour"]),
                        "dwell_time_sec": float(row["dwell_time_sec"]),
                        "rapid_passthrough": int(row["rapid_passthrough"]),
                        "smurf_micro_flag": int(row["smurf_micro_flag"]),
                        "shared_device_accounts": int(row["shared_device_accounts"]),
                        "shared_ip_accounts": int(row["shared_ip_accounts"]),
                        "new_device_flag": int(row["new_device_flag"]),
                        "src_out_degree": int(row["src_out_degree"]),
                        "dst_in_degree": int(row["dst_in_degree"]),
                        "fan_asymmetry": int(row["fan_asymmetry"]),
                        "dst_pagerank_x1k": float(row["dst_pagerank_x1k"]),
                        "min_kyc_age_risk": int(row["min_kyc_age_risk"]),
                    },
                }
            )
    reps.sort(key=lambda x: x["priority_value"], reverse=True)
    return {
        "count": len(reps[:limit]),
        "risk_threshold": addons.risk_threshold,
        "alerts": reps[:limit],
    }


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
    feat_dict = req.model_dump()
    scored = _score_feature_dict(feat_dict)
    acc_meta = STATE["accounts_map"].get(req.account_id) or STATE["accounts_map"].get(req.target) or {}
    clean_bal = float(acc_meta.get("opening_clean_balance", 65000.0))

    is_fraud = scored["predicted_fraud"] == 1
    rapid = int(req.rapid_passthrough) == 1
    tainted_inflow = round(req.amount * 1.45, 2) if (is_fraud and rapid) else (round(req.amount, 2) if is_fraud else 0.0)
    held_amt = round(req.amount * 0.55, 2) if (is_fraud and rapid) else (round(req.amount, 2) if is_fraud else 0.0)
    total_bal = round(clean_bal + held_amt, 2)
    downstream_drain = round(max(0.0, tainted_inflow - total_bal), 2) if (is_fraud and total_bal < tainted_inflow) else 0.0

    pin_code = str(acc_meta.get("pin_code", "600042"))
    jur = addons.resolve_police_station(pin_code, acc_meta)
    tx_id = req.tx_id or "TXN-LIVE-001"
    signals = _derive_signals(feat_dict)
    signal_breakdown = addons.compute_signal_breakdown(
        feat_dict, scored["risk_score"], scored["isolation_forest_anomaly_score"]
    )
    connection_analyzer = addons.build_connection_analyzer(
        tx_id=tx_id,
        account_id=req.account_id,
        source=req.source,
        target=req.target,
        amount=req.amount,
        typology=req.typology,
        risk_score=scored["risk_score"],
        predicted_fraud=scored["predicted_fraud"],
        total_balance=total_bal,
        tainted_inflow=tainted_inflow,
        features=feat_dict,
    )
    voice_guidance = addons.build_voice_guidance(
        risk_score=scored["risk_score"],
        held_amount=held_amt,
        free_balance=round(clean_bal, 2),
        typology=req.typology,
        account_id=req.account_id,
        tx_id=tx_id,
    )
    return {
        "tx_id": tx_id,
        "account_id": req.account_id,
        "source": req.source,
        "target": req.target,
        "amount": round(req.amount, 2),
        "typology": req.typology,
        **scored,
        "total_balance": total_bal,
        "tainted_inflow": tainted_inflow,
        "held_amount": held_amt,
        "free_balance": round(clean_bal, 2),
        "downstream_drain": downstream_drain,
        "signals": signals,
        "signal_breakdown": signal_breakdown,
        "connection_analyzer": connection_analyzer,
        "voice_guidance": voice_guidance,
        "account_profile": {
            "account_id": req.account_id,
            "bank": str(acc_meta.get("bank", "HDFC Bank")),
            "kyc_tier": str(acc_meta.get("kyc_tier", "FULL_KYC")),
            "account_age_days": int(acc_meta.get("account_age_days", 120)),
            "ewma_baseline_amt": round(float(acc_meta.get("ewma_baseline_amt", 6500.0)), 2),
            "ewma_baseline_std": round(float(acc_meta.get("ewma_baseline_std", 2200.0)), 2),
            "current_amount": round(req.amount, 2),
        },
        "pin_code": pin_code,
        "police_station": jur["police_station"],
        "nearest_police_station": jur["police_station"],
        "cyber_cell": jur["cyber_cell"],
        "police_jurisdiction": jur,
    }


@app.post("/api/copilot/ask")
def copilot_ask(req: CopilotAskRequest) -> Dict[str, Any]:
    addons: VyuhamAddonsManager = STATE["addons"]
    ctx: Dict[str, Any] = dict(req.context or {})
    if req.case_id and req.case_id in addons.cases:
        c = addons.cases[req.case_id]
        ctx.setdefault("case_id", c["case_id"])
        ctx.setdefault("held_amount", c["held_amount"])
        ctx.setdefault("free_balance", c["free_balance"])
        ctx.setdefault("police_station", c.get("nearest_police_station", ""))
        ctx.setdefault("days_elapsed", c.get("days_elapsed", 0))
        ctx.setdefault("status", c["status"])
    return answer_case_question(req.question, ctx, lang=req.lang)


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
    return {
        "status": "ok",
        "feedback": record,
        "audit_log": addons.audit_log[:60],
        "feedback_history": addons.feedback_history[-20:],
    }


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
            target_stage=req.target_stage,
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
