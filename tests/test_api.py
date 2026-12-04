from __future__ import annotations

import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from api_server import _ensure_otel_get_logger_compat, app  # noqa: E402


@pytest.fixture
def client() -> TestClient:
    return TestClient(app)


def test_health_and_metrics_endpoints(client: TestClient) -> None:
    health = client.get("/api/health")
    assert health.status_code == 200
    h = health.json()
    assert h["status"] == "ok"
    assert h["total_accounts"] >= 100
    assert h["active_cases"] >= 4

    metrics = client.get("/api/metrics")
    assert metrics.status_code == 200
    m = metrics.json()
    assert m["evaluated_live"] is True
    assert m["Precision"] >= 90.0
    assert m["Recall"] >= 90.0
    assert m["F1-Score"] >= 90.0
    assert m["clean_cashflow_preserved_pct"] >= 95.0

    alerts_res = client.get("/api/alerts?limit=10")
    assert alerts_res.status_code == 200
    alerts = alerts_res.json()["alerts"]
    assert len(alerts) >= 3
    priorities = [a["priority_value"] for a in alerts]
    assert priorities == sorted(priorities, reverse=True)
    assert all(isinstance(a["signals"], list) and len(a["signals"]) >= 1 for a in alerts)


def test_all_six_scenarios_score_and_feedback_adaptation(client: TestClient) -> None:
    demos_res = client.get("/api/demo/scenarios")
    assert demos_res.status_code == 200
    scenarios = demos_res.json()["scenarios"]
    assert len(scenarios) == 6

    typologies_seen = set()
    for sc in scenarios:
        typologies_seen.add(sc["typology"])
        res = client.post("/api/score", json=sc["features"])
        assert res.status_code == 200
        body = res.json()
        assert body["typology"] == sc["typology"]
        assert pytest.approx(body["total_balance"], abs=0.02) == (
            body["free_balance"] + body["held_amount"]
        )
        if sc["typology"] == "INNOCENT_SPLIT":
            assert body["predicted_fraud"] == 0
            assert body["held_amount"] == 0.0
        else:
            assert body["predicted_fraud"] == 1
            assert body["held_amount"] > 0.0
            assert len(body["signals"]) >= 1
            node_types = {n["node_type"] for n in body["connection_analyzer"]["nodes"]}
            assert "Device/IP" in node_types

    assert typologies_seen == {
        "COORDINATED_TXN",
        "ACCOUNT_TAKEOVER",
        "FAKE_MERCHANT",
        "MONEY_LAUNDERING",
        "IDENTITY_THEFT",
        "INNOCENT_SPLIT",
    }

    fb = client.post(
        "/api/feedback",
        json={
            "tx_id": "TXN-19001",
            "account_id": "ACC-1126",
            "decision": "confirm_fraud",
            "dominant_signal": "graph",
        },
    )
    assert fb.status_code == 200
    fb_data = fb.json()["feedback"]
    assert fb_data["decision"] == "confirm_fraud"
    assert pytest.approx(sum(fb_data["updated_weights"].values()), abs=0.01) == 1.0

    fb_fp = client.post(
        "/api/feedback",
        json={
            "tx_id": "TXN-15601",
            "account_id": "ACC-1002",
            "decision": "false_positive",
            "dominant_signal": "behavioral",
        },
    )
    assert fb_fp.status_code == 200
    assert fb_fp.json()["feedback"]["decision"] == "false_positive"
    assert fb_fp.json()["feedback"]["updated_threshold"] >= fb_data["updated_threshold"]

    tx_filtered = client.get("/api/transactions?typology=INNOCENT_SPLIT&limit=5")
    assert tx_filtered.status_code == 200
    assert tx_filtered.json()["count"] >= 1
    assert all(t["typology"] == "INNOCENT_SPLIT" for t in tx_filtered.json()["transactions"])

    audit = client.get("/api/audit")
    assert audit.status_code == 200
    assert audit.json()["count"] >= 2


def test_copilot_endpoints_and_error_validation(client: TestClient) -> None:
    first_tx = client.get("/api/demo/scenarios").json()["scenarios"][0]["tx_id"]
    brief_res = client.post("/api/copilot/brief", json={"tx_id": first_tx})
    assert brief_res.status_code == 200
    assert "brief" in brief_res.json()

    ask_res = client.post(
        "/api/copilot/ask",
        json={"question": "Can I pay my rent?", "case_id": "VY-2026-0842", "lang": "en-IN"},
    )
    assert ask_res.status_code == 200
    assert len(ask_res.json()["answer"]) > 10

    assert client.post("/api/feedback", json={"decision": "BAD"}).status_code == 400
    assert client.post("/api/hold/advance", json={"days": -3}).status_code == 400
    assert client.get("/api/receipt/VY-MISSING").status_code == 404
    assert client.post("/api/copilot/brief", json={"tx_id": "TXN-MISSING"}).status_code == 404
    assert client.post("/api/score", json={"amount": "invalid"}).status_code == 422

    # Security bounds: reject oversized prompt and negative monetary amounts, escape XSS in receipts
    assert (
        client.post("/api/copilot/ask", json={"question": "x" * 2005}).status_code == 422
    )
    assert client.post("/api/hold/create", json={"amount": -100.0}).status_code == 422

    xss_hold = client.post(
        "/api/hold/create",
        json={
            "account_id": "<script>alert(1)</script>",
            "amount": 5000.0,
            "typology": "COORDINATED_TXN",
            "risk_score": 88.0,
        },
    )
    assert xss_hold.status_code == 200
    assert "<script>" not in xss_hold.json()["hold_receipt"]["html"]
    assert "&lt;script&gt;" in xss_hold.json()["hold_receipt"]["html"]

    # Explicit CORS allowlisting denies arbitrary wildcard credentials
    cors_res = client.options(
        "/api/health",
        headers={
            "Origin": "https://vyuham-frontend-6zeg3di7x-varshithaaaageddas-projects.vercel.app",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert (
        cors_res.headers.get("access-control-allow-origin")
        == "https://vyuham-frontend-6zeg3di7x-varshithaaaageddas-projects.vercel.app"
    )


def test_otel_get_logger_compat_handles_one_arg_signature(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    from opentelemetry import _logs

    def legacy_one_arg_get_logger(name: str, *, schema_url: str | None = None):
        return _logs.NoOpLogger(name, schema_url=schema_url)

    monkeypatch.setattr(_logs, "get_logger", legacy_one_arg_get_logger)
    _ensure_otel_get_logger_compat()

    # Calling with 3 positional args + keyword schema_url (as FastAPI telemetry does) succeeds
    logger = _logs.get_logger("fastapi", "0.165.1", None, schema_url="https://opentelemetry.io/schemas/1.44.0")
    assert logger is not None
    assert client.get("/api/health").status_code == 200
