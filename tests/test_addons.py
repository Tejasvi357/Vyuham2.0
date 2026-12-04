from __future__ import annotations

import sys
from pathlib import Path

import pytest

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from api_server import STATE  # noqa: E402
from vyuham_addons import VyuhamAddonsManager, hmac_hash  # noqa: E402


@pytest.fixture
def addons() -> VyuhamAddonsManager:
    bundle = STATE["model_bundle"]
    return VyuhamAddonsManager(
        accounts_map=STATE["accounts_map"],
        tx_df=STATE["tx_df"],
        pin_police_directory=bundle.get("pin_police_directory", {}),
    )


def test_seeded_cases_and_libr_downstream_drain_detection(addons: VyuhamAddonsManager) -> None:
    assert {"VY-2026-0842", "VY-2026-0843", "VY-2026-0844", "VY-2026-0845"}.issubset(
        set(addons.cases.keys())
    )

    # Create a targeted hold where downstream drain > 0 (tainted_inflow > total_balance / held_amount)
    created = addons.create_hold(
        account_id="ACC-1126",
        disputed_amount=18000.0,
        tx_id="TXN-ADDONS-01",
        typology="COORDINATED_TXN",
        risk_score=91.4,
        downstream_drain=42000.0,
    )
    assert created["held_amount"] == 18000.0
    assert created["free_balance"] > 0
    assert created["downstream_drain"] == 42000.0
    assert created["tainted_inflow"] == pytest.approx(60000.0, abs=0.01)
    assert created["total_balance"] == pytest.approx(
        created["free_balance"] + created["held_amount"], abs=0.01
    )

    # Connection analyzer flags downstream_drain_detected when total_balance < tainted_inflow
    graph = addons.build_connection_analyzer(
        tx_id="TXN-ADDONS-01",
        account_id="ACC-1126",
        source="ACC-1005",
        target="ACC-1126",
        amount=60000.0,
        typology="COORDINATED_TXN",
        risk_score=91.4,
        predicted_fraud=1,
        total_balance=45000.0,
        tainted_inflow=90000.0,
        features={"dwell_time_sec": 42},
    )
    assert graph["downstream_drain_detected"] is True
    assert graph["downstream_drain_amount"] == 45000.0
    assert graph["shared_device_hmac"].startswith("DEV-HMAC-")


def test_rbi_7_7_30_sla_milestones_and_sha256_receipt(addons: VyuhamAddonsManager) -> None:
    case = addons.create_hold(
        account_id="ACC-1126",
        disputed_amount=25000.0,
        tx_id="TXN-SLA-01",
        risk_score=89.0,
    )
    cid = case["case_id"]
    assert case["status"] == "HOLD_PLACED"

    # Receipt includes SHA-256 verification and ₹0.00 fee
    receipt = addons.get_receipt(cid, "hold_receipt")
    assert receipt["doc_type"] == "hold_receipt"
    assert len(receipt["sha256_hash"]) >= 16
    assert "₹0.00" in receipt["html"]

    # Day 0 -> Cust 7-day -> Bank 7-day proof submission
    addons.advance_hold_timeline(days=3, case_id=cid, target_stage="cust7")
    assert addons.cases[cid]["days_elapsed"] == 3

    addons.submit_proof(
        case_id=cid,
        doc_type="Salary Slip",
        filename="salary_nov2026.pdf",
        explanation="Verified payroll transfer.",
    )
    assert addons.cases[cid]["status"] == "PROOF_SUBMITTED"
    assert addons.cases[cid]["proof"]["sha256_ref"].startswith("DOC-")

    # Day 7+ non-response / stage pol30 escalates with NCRP/STR & PIN police station
    esc = addons.advance_hold_timeline(days=8, case_id=cid, target_stage="pol30")
    assert cid in esc["auto_escalated_cases"]
    assert addons.cases[cid]["status"] == "POLICE_ESCALATED"
    assert addons.cases[cid]["ncrp_packet"]["ncrp_ack_id"].startswith("NCRP-CFCFRMS-")
    assert addons.cases[cid]["ncrp_packet"]["fiu_str_ref"].startswith("FIU-IND-STR-")

    # Day-31 statutory cap auto-release clears held funds
    rel = addons.advance_hold_timeline(days=23, case_id=cid, target_stage="rel31")
    assert cid in rel["auto_released_cases"]
    assert addons.cases[cid]["status"] == "CLEARED"
    assert addons.cases[cid]["held_amount"] == 0.0
    assert addons.cases[cid]["free_balance"] == addons.cases[cid]["total_balance"]

    # Salted HMAC hashing protects raw device IDs/IPs
    digest = hmac_hash("IP", "192.168.10.42")
    assert digest.startswith("IP-HMAC-")
    assert "192.168.10.42" not in digest

    # Unknown PIN code resolves cleanly with deterministic fallback jurisdiction
    unknown_jur = addons.resolve_police_station("999999")
    assert unknown_jur["pin_code"] == "999999"
    assert "999999" in unknown_jur["police_station"]

    # Manual officer approve_release unlocks full balance and generates clearance receipt
    case2 = addons.create_hold(account_id="ACC-1126", disputed_amount=12000.0, tx_id="TXN-REL-02")
    cid2 = case2["case_id"]
    addons.advance_hold_timeline(days=1, case_id=cid2, officer_action="approve_release")
    assert addons.cases[cid2]["status"] == "CLEARED"
    assert addons.cases[cid2]["held_amount"] == 0.0
    clr_rec = addons.get_receipt(cid2, "clearance_receipt")
    assert clr_rec["doc_type"] == "clearance_receipt"
    assert clr_rec["payload"]["released_amount_inr"] == 12000.0
