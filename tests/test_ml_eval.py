from __future__ import annotations

import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from api_server import _compute_live_metrics  # noqa: E402
from vyuham_gemini import (  # noqa: E402
    GEMINI_MODEL_ID,
    answer_case_question,
    generate_copilot_brief,
)


def test_live_ml_eval_metrics_and_clean_cashflow_preservation() -> None:
    metrics = _compute_live_metrics()
    assert metrics["evaluated_live"] is True
    assert metrics["Precision"] >= 95.0
    assert metrics["Recall"] >= 95.0
    assert metrics["F1-Score"] >= 95.0
    assert metrics["FPR"] <= 5.0
    assert metrics["latency_ms_per_tx"] < 50.0
    assert metrics["clean_cashflow_preserved_pct"] >= 95.0


def test_gemini_copilot_offline_fallback_without_external_keys(monkeypatch) -> None:
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("GOOGLE_API_KEY", raising=False)

    brief_res = generate_copilot_brief(
        {
            "tx_id": "TXN-19001",
            "account_id": "ACC-1126",
            "typology": "COORDINATED_TXN",
            "risk_score": 91.4,
            "predicted_fraud": 1,
            "amount": 85000.0,
            "held_amount": 18000.0,
            "free_balance": 127000.0,
            "pin_code": "600042",
            "police_station": "Velachery J-7 Police Station",
            "cyber_cell": "Chennai South Cyber Crime Wing (CCB)",
            "signals": ["Rapid pass-through dwell (42s)"],
        }
    )
    assert brief_res["model"] == GEMINI_MODEL_ID
    assert brief_res["source"] == "offline_fallback"
    assert brief_res["brief"]["recommended_action"] == "TARGETED_RBI_HOLD_AND_NCRP_PREALERT"
    assert "18,000.00" in brief_res["brief"]["customer_message_en"]
    assert "127,000.00" in brief_res["brief"]["customer_message_en"]
    assert len(brief_res["brief"]["customer_message_ta"]) > 20

    ask_en = answer_case_question(
        "Can I still pay rent and EMIs?",
        {"case_id": "VY-2026-0842", "held_amount": 18000.0, "free_balance": 127000.0},
        lang="en-IN",
    )
    assert ask_en["source"] == "offline_fallback"
    assert "NO blanket freeze" in ask_en["answer"]

    ask_ta = answer_case_question(
        "என் சம்பளம்?",
        {"case_id": "VY-2026-0842", "held_amount": 18000.0, "free_balance": 127000.0},
        lang="ta-IN",
    )
    assert ask_ta["source"] == "offline_fallback"
    assert ask_ta["lang"] == "ta-IN"
    assert "VY-2026-0842" in ask_ta["answer"]
