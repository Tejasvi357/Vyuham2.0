"""
Vyuham — RBI Compliance, LIBR Taint Accounting, 0–30 Day SOP, Feedback & Demo Add-ons
Aligned with RBI Amendment Directions on Suspected Money Mule Accounts (RBI/2026-27/311–316).
"""

from __future__ import annotations

import hashlib
import hmac
import html
import os
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional

import pandas as pd

HMAC_SALT = os.getenv("VYUHUM_HMAC_SALT", "vyuham-ps-fin-03-athena-coc-140-salt").encode("utf-8")


def hmac_hash(kind: str, raw_value: str) -> str:
    """Salted HMAC-SHA256 blind hash (never store raw device IDs or IP addresses)."""
    digest = hmac.new(HMAC_SALT, f"{kind}:{raw_value}".encode("utf-8"), hashlib.sha256).hexdigest()
    return f"{kind.upper()}-HMAC-{digest[:16]}"


class VyuhamAddonsManager:
    """Manages demo scenarios, adaptive investigator feedback, LIBR holds, 0–30d SOP, and receipts."""

    def __init__(
        self,
        accounts_map: Dict[str, Dict[str, Any]],
        tx_df: pd.DataFrame,
        pin_police_directory: Dict[str, Dict[str, str]],
    ) -> None:
        self.accounts_map = accounts_map
        self.tx_df = tx_df
        self.pin_police_directory = pin_police_directory

        self.current_day: int = 0
        self.cases: Dict[str, Dict[str, Any]] = {}
        self.audit_log: List[Dict[str, Any]] = []
        self.feedback_history: List[Dict[str, Any]] = []
        self.weights: Dict[str, float] = {
            "behavioral": 0.32,
            "anomaly": 0.33,
            "graph": 0.35,
        }
        self.risk_threshold: float = 50.0
        self._case_seq: int = 202600
        self._base_dt = datetime(2026, 12, 4, 10, 0, 0)
        self._seed_sample_cases()

    def _seed_sample_cases(self) -> None:
        """Pre-seed 4 realistic sample cases matching the RBI 7+7+30 lifecycle."""
        samples = [
            {
                "case_id": "VY-2026-0842",
                "tx_id": "TXN-19001",
                "account_id": "ACC-1126",
                "typology": "COORDINATED_TXN",
                "risk_score": 91.4,
                "disputed_amount": 85000.0,
                "tainted_inflow": 142000.0,
                "downstream_drain": 57000.0,
                "days_elapsed": 0,
                "status": "HOLD_PLACED",
                "stage_label": "Day 0 Hold",
                "reason": "Coordinated 4-hop mule ring transfer sharing salted HMAC device/IP with 42s dwell.",
            },
            {
                "case_id": "VY-2026-0843",
                "tx_id": "TXN-20001",
                "account_id": "ACC-1132",
                "typology": "ACCOUNT_TAKEOVER",
                "risk_score": 84.2,
                "disputed_amount": 64000.0,
                "tainted_inflow": 112000.0,
                "downstream_drain": 48000.0,
                "days_elapsed": 5,
                "status": "PROOF_SUBMITTED",
                "stage_label": "7-Day Bank Review",
                "reason": "Off-hours 02:30 IST 11x baseline ATO drain from unrecognized device/IP.",
            },
            {
                "case_id": "VY-2026-0844",
                "tx_id": "TXN-21001",
                "account_id": "ACC-1137",
                "typology": "FAKE_MERCHANT",
                "risk_score": 63.5,
                "disputed_amount": 48500.0,
                "tainted_inflow": 96000.0,
                "downstream_drain": 47500.0,
                "days_elapsed": 8,
                "status": "POLICE_ESCALATED",
                "stage_label": "30-Day Police Referral",
                "reason": "Fake merchant PG fan-in followed by zero-inventory sweep; Day 7 non-response.",
            },
            {
                "case_id": "VY-2026-0845",
                "tx_id": "TXN-15601",
                "account_id": "ACC-1002",
                "typology": "INNOCENT_SPLIT",
                "risk_score": 18.0,
                "disputed_amount": 0.0,
                "tainted_inflow": 0.0,
                "downstream_drain": 0.0,
                "days_elapsed": 2,
                "status": "CLEARED",
                "stage_label": "Cleared (Innocent Split)",
                "reason": "Legitimate group dinner split across verified home devices; ₹0 hold placed.",
            },
        ]
        for s in samples:
            acc_meta = self.accounts_map.get(s["account_id"], {})
            clean_bal = float(acc_meta.get("opening_clean_balance", 48000.0))
            held_amt = float(s["disputed_amount"])
            total_bal = round(clean_bal + held_amt, 2)
            pin_code = str(acc_meta.get("pin_code", "600042"))
            jur = self.resolve_police_station(pin_code, acc_meta)
            placed_day = -int(s["days_elapsed"])
            case: Dict[str, Any] = {
                "case_id": s["case_id"],
                "circular_ref": "RBI/2026-27/311–316 (Nov 27, 2026)",
                "tx_id": s["tx_id"],
                "account_id": s["account_id"],
                "bank": str(acc_meta.get("bank", "HDFC Bank")),
                "pin_code": pin_code,
                "city": jur["city"],
                "typology": s["typology"],
                "risk_score": s["risk_score"],
                "reason": s["reason"],
                "status": s["status"],
                "stage_label": s["stage_label"],
                "placed_day": placed_day,
                "days_elapsed": int(s["days_elapsed"]),
                "proof_deadline_day": placed_day + 7,
                "statutory_cap_day": placed_day + 30,
                "placed_at": (self._base_dt + timedelta(days=placed_day)).strftime("%Y-%m-%d %H:%M IST"),
                "total_balance": total_bal,
                "held_amount": held_amt,
                "free_balance": round(clean_bal, 2),
                "tainted_inflow": float(s["tainted_inflow"]),
                "downstream_drain": float(s["downstream_drain"]),
                "nearest_police_station": jur["police_station"],
                "police_jurisdiction": jur,
                "proof": None,
                "ncrp_packet": None,
                "officer_decision": None,
            }
            if s["status"] == "PROOF_SUBMITTED":
                proof_hash = hashlib.sha256(f"{s['case_id']}:salary_invoice.pdf".encode("utf-8")).hexdigest()[:16].upper()
                case["proof"] = {
                    "doc_type": "Freelance Consulting Invoice & Bank Statement",
                    "filename": "consulting_invoice_nov2026.pdf",
                    "explanation": "Payment received for Q4 software audit deliverable; verified against GST invoice.",
                    "voice_transcript": "",
                    "sha256_ref": f"DOC-{proof_hash}",
                    "submitted_day": -2,
                    "submitted_at": (self._base_dt + timedelta(days=-2)).strftime("%Y-%m-%d %H:%M IST"),
                }
            if s["status"] == "POLICE_ESCALATED":
                case["ncrp_packet"] = self._build_ncrp_packet(
                    case,
                    trigger_reason="No customer proof submitted within 7-day RBI window (elapsed: 8d).",
                )
            self.cases[s["case_id"]] = case

        self._log(
            actor="Vyuham 0–30d SOP Scheduler",
            action="CASE_ESCALATED_DAY7",
            case_id="VY-2026-0844",
            details="Day 7 non-response routed to Jurisdictional Police & Cyber Cell (NCRP).",
            severity="CRITICAL",
        )
        self._log(
            actor="Customer (ACC-1132)",
            action="PROOF_SUBMITTED",
            case_id="VY-2026-0843",
            details="Uploaded GST invoice proof within 7-day customer window; routed to Bank review.",
            severity="INFO",
        )
        self._log(
            actor="Nodal Officer R. Venkataraman",
            action="TARGETED_HOLD_PLACED",
            case_id="VY-2026-0842",
            details="Placed ₹85,000.00 surgical LIBR lien; clean salary balance preserved.",
            severity="WARN",
        )

    def _sim_timestamp(self) -> str:
        return (self._base_dt + timedelta(days=self.current_day)).strftime("%Y-%m-%d %H:%M IST")

    def _log(self, actor: str, action: str, case_id: str, details: str, severity: str = "INFO") -> None:
        self.audit_log.insert(
            0,
            {
                "audit_id": f"AUD-{len(self.audit_log) + 1:04d}",
                "day": self.current_day,
                "timestamp": self._sim_timestamp(),
                "actor": actor,
                "action": action,
                "case_id": case_id,
                "details": details,
                "severity": severity,
            },
        )

    def resolve_police_station(self, pin_code: str, acc_meta: Optional[Dict[str, Any]] = None) -> Dict[str, str]:
        if acc_meta and acc_meta.get("police_station"):
            return {
                "pin_code": str(acc_meta.get("pin_code", pin_code)),
                "city": str(acc_meta.get("city", "Chennai")),
                "police_station": str(acc_meta["police_station"]),
                "cyber_cell": str(acc_meta.get("cyber_cell", "Cyber Crime Wing")),
                "station_code": str(acc_meta.get("station_code", f"IN-CYB-{pin_code}")),
            }
        clean_pin = str(pin_code or "600042").strip()
        if clean_pin in self.pin_police_directory:
            return {**self.pin_police_directory[clean_pin], "pin_code": clean_pin}
        return {
            "pin_code": clean_pin,
            "city": "Chennai",
            "police_station": f"Zonal Jurisdictional Police Station (PIN {clean_pin})",
            "cyber_cell": "State Cyber Crime Coordination Cell",
            "station_code": f"IN-CYB-{clean_pin}",
        }

    def compute_signal_breakdown(
        self, row: Dict[str, Any], risk_score: float, iso_score: float = 0.0
    ) -> Dict[str, Any]:
        """Compute 3-signal (Behavioral + Anomaly + Graph) points breakdown summing to risk_score."""
        amt_z = max(0.0, float(row.get("amount_z", 0.0)))
        amt_ratio = max(0.0, float(row.get("amount_ratio", 1.0)))
        off_hr = int(row.get("is_off_hour", 0))
        dwell = float(row.get("dwell_time_sec", 3600.0))
        rapid = int(row.get("rapid_passthrough", 0))
        smurf = int(row.get("smurf_micro_flag", 0))
        shared_dev = int(row.get("shared_device_accounts", 1))
        shared_ip = int(row.get("shared_ip_accounts", 1))
        new_dev = int(row.get("new_device_flag", 0))
        fan_asym = int(row.get("fan_asymmetry", 0))
        min_kyc = int(row.get("min_kyc_age_risk", 0))

        beh_raw = min(100.0, amt_z * 6.5 + max(0.0, amt_ratio - 1.0) * 3.0 + off_hr * 24.0 + (22.0 if dwell < 120 else 0.0))
        anom_raw = min(100.0, max(0.0, iso_score) * 70.0 + rapid * 32.0 + smurf * 28.0)
        graph_raw = min(
            100.0,
            max(0, shared_dev - 1) * 14.0
            + max(0, shared_ip - 1) * 12.0
            + new_dev * 22.0
            + min(20.0, fan_asym * 1.2)
            + min_kyc * 18.0,
        )

        w_beh = self.weights.get("behavioral", 0.32) * max(beh_raw, 1.0)
        w_anom = self.weights.get("anomaly", 0.33) * max(anom_raw, 1.0)
        w_graph = self.weights.get("graph", 0.35) * max(graph_raw, 1.0)
        denom = max(w_beh + w_anom + w_graph, 1e-6)

        beh_pts = round(risk_score * (w_beh / denom), 2)
        anom_pts = round(risk_score * (w_anom / denom), 2)
        graph_pts = round(max(0.0, risk_score - beh_pts - anom_pts), 2)

        return {
            "behavioral": {
                "label": "Behavioral Baseline (EWMA / Z-Score)",
                "raw_score": round(beh_raw, 1),
                "points": beh_pts,
                "weight": self.weights.get("behavioral", 0.32),
            },
            "anomaly": {
                "label": "Anomaly & Structuring (IsolationForest)",
                "raw_score": round(anom_raw, 1),
                "points": anom_pts,
                "weight": self.weights.get("anomaly", 0.33),
            },
            "graph": {
                "label": "NetworkX Graph & Salted HMAC Links",
                "raw_score": round(graph_raw, 1),
                "points": graph_pts,
                "weight": self.weights.get("graph", 0.35),
            },
            "weights": dict(self.weights),
        }

    def build_voice_guidance(
        self,
        risk_score: float,
        held_amount: float,
        free_balance: float,
        typology: str,
        account_id: str,
        tx_id: str,
    ) -> Dict[str, Any]:
        is_flagged = risk_score >= self.risk_threshold
        if is_flagged:
            inv_script = (
                f"Vyuham Priority Alert. Transaction {tx_id} on account {account_id} scored {risk_score:.1f} out of 100 "
                f"under {typology.replace('_', ' ')}. Recommended RBI surgical lien is rupees {held_amount:,.0f}, "
                f"preserving rupees {free_balance:,.0f} in clean customer funds."
            )
            cust_en = (
                f"Hello. For your safety under RBI guidelines, only rupees {held_amount:,.0f} from transaction {tx_id} "
                f"is on a temporary zero-fee hold. Your salary and clean balance of rupees {free_balance:,.0f} remain "
                f"completely free for rent, groceries, and EMIs. Please upload proof within 7 days."
            )
            cust_ta = (
                f"வணக்கம். RBI விதிகளின்படி உங்கள் பாதுகாப்பிற்காக {tx_id} பரிவர்த்தனையில் சர்ச்சைக்குரிய "
                f"₹{held_amount:,.0f} மட்டுமே கட்டணமில்லா தற்காலிக நிறுத்தத்தில் உள்ளது. உங்கள் சுத்தமான இருப்பு "
                f"₹{free_balance:,.0f} வாடகை, மளிகை மற்றும் EMI-க்கு தடையின்றி பயன்படுத்தலாம்."
            )
        else:
            inv_script = (
                f"Vyuham Verification Complete. Transaction {tx_id} on account {account_id} scored {risk_score:.1f} "
                f"and aligns with legitimate baseline behavior. Zero hold required."
            )
            cust_en = (
                f"Good news. Transaction {tx_id} is verified as legitimate. There is no hold on your account, "
                f"and your full balance of rupees {free_balance:,.0f} is available."
            )
            cust_ta = (
                f"வணக்கம். {tx_id} பரிவர்த்தனை பாதுகாப்பானது என உறுதிப்படுத்தப்பட்டது. உங்கள் கணக்கில் "
                f"எந்தத் தடையும் இல்லை; முழு இருப்பு ₹{free_balance:,.0f} பயன்படுத்தத் தயாராக உள்ளது."
            )

        return {
            "en_IN": {
                "lang": "en-IN",
                "rate": 1.04 if is_flagged else 0.96,
                "pitch": 1.0,
                "customer_rate": 0.90,
                "customer_pitch": 0.98,
                "investigator_script": inv_script,
                "customer_script": cust_en,
            },
            "ta_IN": {
                "lang": "ta-IN",
                "rate": 0.88,
                "pitch": 0.98,
                "customer_script": cust_ta,
            },
        }

    def build_connection_analyzer(
        self,
        tx_id: str,
        account_id: str,
        source: str,
        target: str,
        amount: float,
        typology: str,
        risk_score: float,
        predicted_fraud: int,
        total_balance: float,
        tainted_inflow: float,
        features: Dict[str, Any],
    ) -> Dict[str, Any]:
        """Build NetworkX-inspired connection_analyzer graph with Account/Wallet/Merchant/Device-IP & HMAC edges."""
        shared_dev_hmac = str(features.get("device_hash") or hmac_hash("DEV", f"{typology}:{account_id}"))
        shared_ip_hmac = str(features.get("ip_hash") or hmac_hash("IP", f"{typology}:{source}"))
        dwell = int(float(features.get("dwell_time_sec", 42)))
        drain_detected = bool(predicted_fraud == 1 and total_balance < tainted_inflow)
        drain_amount = round(max(0.0, tainted_inflow - total_balance), 2) if drain_detected else 0.0

        src_meta = self.accounts_map.get(source, {})
        tgt_meta = self.accounts_map.get(target, {})

        def _node_type(aid: str, default: str = "Account") -> str:
            meta = self.accounts_map.get(aid, {})
            return str(meta.get("entity_type") or default)

        nodes: List[Dict[str, Any]] = []
        edges: List[Dict[str, Any]] = []
        dev_node_id = f"DEV-{shared_dev_hmac[-6:]}"

        if typology == "COORDINATED_TXN":
            hop1 = source if source != target else "ACC-1005"
            hop2 = target
            hop3 = "ACC-1128"
            exit_wallet = "WALLET-EXIT-901"
            nodes = [
                {"id": hop1, "label": hop1, "node_type": _node_type(hop1, "Account"), "bank": str(src_meta.get("bank", "Federal Bank")), "balance": float(src_meta.get("opening_clean_balance", 177665.0)), "tainted_inflow": 0.0, "is_flagged": False, "downstream_drain": False, "hmac_id": str(src_meta.get("home_device_hash", shared_dev_hmac))},
                {"id": hop2, "label": hop2, "node_type": _node_type(hop2, "Account"), "bank": str(tgt_meta.get("bank", "HDFC Bank")), "balance": total_balance, "tainted_inflow": tainted_inflow, "is_flagged": True, "downstream_drain": drain_detected, "hmac_id": shared_dev_hmac},
                {"id": hop3, "label": hop3, "node_type": "Account", "bank": "ICICI Bank", "balance": 9439.92, "tainted_inflow": round(tainted_inflow * 0.85, 2), "is_flagged": True, "downstream_drain": drain_detected, "hmac_id": shared_dev_hmac},
                {"id": exit_wallet, "label": "P2P Exit Wallet", "node_type": "Wallet", "bank": "UPI/Wallet Sink", "balance": 11200.0, "tainted_inflow": round(tainted_inflow * 0.78, 2), "is_flagged": True, "downstream_drain": drain_detected, "hmac_id": shared_dev_hmac},
                {"id": dev_node_id, "label": f"Device/IP ({shared_dev_hmac[:12]}…)", "node_type": "Device/IP", "bank": "Cross-Bank Blind Hash", "balance": 0.0, "tainted_inflow": 0.0, "is_flagged": True, "downstream_drain": False, "hmac_id": shared_dev_hmac},
            ]
            edges = [
                {"id": f"e-{tx_id}-1", "source": hop1, "target": hop2, "amount": round(tainted_inflow, 2), "channel": "IMPS", "dwell_time_sec": dwell, "is_tainted": True, "is_downstream_drain": False, "shared_device_hmac": shared_dev_hmac, "shared_ip_hmac": shared_ip_hmac, "label": f"₹{tainted_inflow:,.0f} · IMPS"},
                {"id": f"e-{tx_id}-2", "source": hop2, "target": hop3, "amount": round(tainted_inflow * 0.72, 2), "channel": "IMPS", "dwell_time_sec": max(15, dwell - 8), "is_tainted": True, "is_downstream_drain": drain_detected, "shared_device_hmac": shared_dev_hmac, "shared_ip_hmac": shared_ip_hmac, "label": f"Drain ₹{tainted_inflow * 0.72:,.0f} ({max(15, dwell - 8)}s)"},
                {"id": f"e-{tx_id}-3", "source": hop3, "target": exit_wallet, "amount": round(tainted_inflow * 0.68, 2), "channel": "WALLET", "dwell_time_sec": 19, "is_tainted": True, "is_downstream_drain": drain_detected, "shared_device_hmac": shared_dev_hmac, "shared_ip_hmac": shared_ip_hmac, "label": f"Sweep ₹{tainted_inflow * 0.68:,.0f}"},
                {"id": f"e-{tx_id}-dev1", "source": dev_node_id, "target": hop2, "amount": 0.0, "channel": "HMAC-LINK", "dwell_time_sec": 0, "is_tainted": True, "is_downstream_drain": False, "shared_device_hmac": shared_dev_hmac, "shared_ip_hmac": shared_ip_hmac, "label": shared_dev_hmac},
                {"id": f"e-{tx_id}-dev2", "source": dev_node_id, "target": hop3, "amount": 0.0, "channel": "HMAC-LINK", "dwell_time_sec": 0, "is_tainted": True, "is_downstream_drain": False, "shared_device_hmac": shared_dev_hmac, "shared_ip_hmac": shared_ip_hmac, "label": shared_dev_hmac},
            ]
        elif typology == "FAKE_MERCHANT":
            nodes = [
                {"id": source, "label": source, "node_type": "Account", "bank": str(src_meta.get("bank", "ICICI Bank")), "balance": float(src_meta.get("opening_clean_balance", 92000.0)), "tainted_inflow": 0.0, "is_flagged": False, "downstream_drain": False, "hmac_id": str(src_meta.get("home_device_hash", shared_dev_hmac))},
                {"id": "PG-RAZOR-SHELL", "label": "Checkout PG Node", "node_type": "Wallet", "bank": "Payment Gateway", "balance": 0.0, "tainted_inflow": tainted_inflow, "is_flagged": True, "downstream_drain": False, "hmac_id": shared_dev_hmac},
                {"id": target, "label": f"{target} (Shell Merchant)", "node_type": "Merchant", "bank": str(tgt_meta.get("bank", "Axis Bank")), "balance": total_balance, "tainted_inflow": tainted_inflow, "is_flagged": True, "downstream_drain": drain_detected, "hmac_id": shared_dev_hmac},
                {"id": "ACC-1141", "label": "ACC-1141 (Sweep Mule)", "node_type": "Account", "bank": "Kotak Mahindra", "balance": 21400.0, "tainted_inflow": round(tainted_inflow * 0.96, 2), "is_flagged": True, "downstream_drain": drain_detected, "hmac_id": shared_dev_hmac},
                {"id": dev_node_id, "label": f"POS Emulator ({shared_dev_hmac[:12]}…)", "node_type": "Device/IP", "bank": "Salted HMAC", "balance": 0.0, "tainted_inflow": 0.0, "is_flagged": True, "downstream_drain": False, "hmac_id": shared_dev_hmac},
            ]
            edges = [
                {"id": f"e-{tx_id}-1", "source": source, "target": "PG-RAZOR-SHELL", "amount": round(tainted_inflow, 2), "channel": "UPI/PG", "dwell_time_sec": dwell, "is_tainted": True, "is_downstream_drain": False, "shared_device_hmac": shared_dev_hmac, "shared_ip_hmac": shared_ip_hmac, "label": f"₹{tainted_inflow:,.0f} Checkout"},
                {"id": f"e-{tx_id}-2", "source": "PG-RAZOR-SHELL", "target": target, "amount": round(tainted_inflow, 2), "channel": "PG", "dwell_time_sec": 35, "is_tainted": True, "is_downstream_drain": False, "shared_device_hmac": shared_dev_hmac, "shared_ip_hmac": shared_ip_hmac, "label": "Settlement Fan-in"},
                {"id": f"e-{tx_id}-3", "source": target, "target": "ACC-1141", "amount": round(tainted_inflow * 0.96, 2), "channel": "IMPS", "dwell_time_sec": 24, "is_tainted": True, "is_downstream_drain": drain_detected, "shared_device_hmac": shared_dev_hmac, "shared_ip_hmac": shared_ip_hmac, "label": f"Zero-Inv Sweep ₹{tainted_inflow * 0.96:,.0f}"},
                {"id": f"e-{tx_id}-dev", "source": dev_node_id, "target": target, "amount": 0.0, "channel": "HMAC-LINK", "dwell_time_sec": 0, "is_tainted": True, "is_downstream_drain": False, "shared_device_hmac": shared_dev_hmac, "shared_ip_hmac": shared_ip_hmac, "label": shared_dev_hmac},
            ]
        elif typology == "ACCOUNT_TAKEOVER":
            nodes = [
                {"id": source, "label": f"{source} (Victim)", "node_type": "Account", "bank": str(src_meta.get("bank", "SBI")), "balance": float(src_meta.get("opening_clean_balance", 120000.0)), "tainted_inflow": 0.0, "is_flagged": False, "downstream_drain": False, "hmac_id": str(src_meta.get("home_device_hash", shared_dev_hmac))},
                {"id": target, "label": f"{target} (ATO Exit Wallet)", "node_type": _node_type(target, "Wallet"), "bank": str(tgt_meta.get("bank", "Wallet / PG")), "balance": total_balance, "tainted_inflow": tainted_inflow, "is_flagged": True, "downstream_drain": drain_detected, "hmac_id": shared_dev_hmac},
                {"id": "MERCH-P2P-OFFSHORE", "label": "Instant Payout Merchant", "node_type": "Merchant", "bank": "Offshore Rail", "balance": 18000.0, "tainted_inflow": round(tainted_inflow * 0.82, 2), "is_flagged": True, "downstream_drain": drain_detected, "hmac_id": shared_dev_hmac},
                {"id": dev_node_id, "label": f"Rooted Device ({shared_dev_hmac[:12]}…)", "node_type": "Device/IP", "bank": "Unrecognized 3 AM IST", "balance": 0.0, "tainted_inflow": 0.0, "is_flagged": True, "downstream_drain": False, "hmac_id": shared_dev_hmac},
            ]
            edges = [
                {"id": f"e-{tx_id}-1", "source": source, "target": target, "amount": round(tainted_inflow, 2), "channel": "WALLET", "dwell_time_sec": dwell, "is_tainted": True, "is_downstream_drain": False, "shared_device_hmac": shared_dev_hmac, "shared_ip_hmac": shared_ip_hmac, "label": f"03:00 IST · ₹{tainted_inflow:,.0f} (10x)"},
                {"id": f"e-{tx_id}-2", "source": target, "target": "MERCH-P2P-OFFSHORE", "amount": round(tainted_inflow * 0.82, 2), "channel": "PG", "dwell_time_sec": 28, "is_tainted": True, "is_downstream_drain": drain_detected, "shared_device_hmac": shared_dev_hmac, "shared_ip_hmac": shared_ip_hmac, "label": f"Drain ₹{tainted_inflow * 0.82:,.0f}"},
                {"id": f"e-{tx_id}-dev", "source": dev_node_id, "target": source, "amount": 0.0, "channel": "HMAC-LINK", "dwell_time_sec": 0, "is_tainted": True, "is_downstream_drain": False, "shared_device_hmac": shared_dev_hmac, "shared_ip_hmac": shared_ip_hmac, "label": shared_dev_hmac},
            ]
        elif typology == "MONEY_LAUNDERING":
            nodes = [
                {"id": source, "label": f"{source} (Tranche A)", "node_type": "Account", "bank": "HDFC Bank", "balance": 65000.0, "tainted_inflow": 0.0, "is_flagged": False, "downstream_drain": False, "hmac_id": shared_dev_hmac},
                {"id": "ACC-1143", "label": "ACC-1143 (Smurf Hop 1)", "node_type": "Account", "bank": "ICICI Bank", "balance": 19500.0, "tainted_inflow": round(tainted_inflow * 0.5, 2), "is_flagged": True, "downstream_drain": False, "hmac_id": shared_dev_hmac},
                {"id": target, "label": f"{target} (Aggregator Sink)", "node_type": _node_type(target, "Account"), "bank": str(tgt_meta.get("bank", "Axis Bank")), "balance": total_balance, "tainted_inflow": tainted_inflow, "is_flagged": True, "downstream_drain": drain_detected, "hmac_id": shared_dev_hmac},
                {"id": "WALLET-SMURF-OUT", "label": "Cashout Wallet", "node_type": "Wallet", "bank": "PPI Wallet", "balance": 14000.0, "tainted_inflow": round(tainted_inflow * 0.9, 2), "is_flagged": True, "downstream_drain": drain_detected, "hmac_id": shared_dev_hmac},
                {"id": dev_node_id, "label": f"Scripted IP ({shared_dev_hmac[:12]}…)", "node_type": "Device/IP", "bank": "Salted HMAC", "balance": 0.0, "tainted_inflow": 0.0, "is_flagged": True, "downstream_drain": False, "hmac_id": shared_dev_hmac},
            ]
            edges = [
                {"id": f"e-{tx_id}-1", "source": source, "target": "ACC-1143", "amount": round(tainted_inflow * 0.48, 2), "channel": "UPI", "dwell_time_sec": dwell, "is_tainted": True, "is_downstream_drain": False, "shared_device_hmac": shared_dev_hmac, "shared_ip_hmac": shared_ip_hmac, "label": f"<₹50k Tranche ₹{tainted_inflow * 0.48:,.0f}"},
                {"id": f"e-{tx_id}-2", "source": "ACC-1143", "target": target, "amount": round(tainted_inflow * 0.95, 2), "channel": "IMPS", "dwell_time_sec": 34, "is_tainted": True, "is_downstream_drain": False, "shared_device_hmac": shared_dev_hmac, "shared_ip_hmac": shared_ip_hmac, "label": "2-Hop Convergence"},
                {"id": f"e-{tx_id}-3", "source": target, "target": "WALLET-SMURF-OUT", "amount": round(tainted_inflow * 0.78, 2), "channel": "WALLET", "dwell_time_sec": 21, "is_tainted": True, "is_downstream_drain": drain_detected, "shared_device_hmac": shared_dev_hmac, "shared_ip_hmac": shared_ip_hmac, "label": f"Downstream Drain ₹{tainted_inflow * 0.78:,.0f}"},
                {"id": f"e-{tx_id}-dev", "source": dev_node_id, "target": target, "amount": 0.0, "channel": "HMAC-LINK", "dwell_time_sec": 0, "is_tainted": True, "is_downstream_drain": False, "shared_device_hmac": shared_dev_hmac, "shared_ip_hmac": shared_ip_hmac, "label": shared_dev_hmac},
            ]
        elif typology == "IDENTITY_THEFT":
            nodes = [
                {"id": source, "label": source, "node_type": "Account", "bank": str(src_meta.get("bank", "SBI")), "balance": float(src_meta.get("opening_clean_balance", 88000.0)), "tainted_inflow": 0.0, "is_flagged": False, "downstream_drain": False, "hmac_id": str(src_meta.get("home_device_hash", shared_dev_hmac))},
                {"id": target, "label": f"{target} (MIN_KYC Mule)", "node_type": "Account", "bank": str(tgt_meta.get("bank", "Paytm Payments")), "balance": total_balance, "tainted_inflow": tainted_inflow, "is_flagged": True, "downstream_drain": drain_detected, "hmac_id": shared_dev_hmac},
                {"id": "ACC-1121", "label": "ACC-1121 (Sibling KYC)", "node_type": "Account", "bank": "Airtel Payments", "balance": 16110.8, "tainted_inflow": round(tainted_inflow * 0.65, 2), "is_flagged": True, "downstream_drain": drain_detected, "hmac_id": shared_dev_hmac},
                {"id": dev_node_id, "label": f"Shared Emulator ({shared_dev_hmac[:12]}…)", "node_type": "Device/IP", "bank": "Cross-Bank Blind Hash", "balance": 0.0, "tainted_inflow": 0.0, "is_flagged": True, "downstream_drain": False, "hmac_id": shared_dev_hmac},
            ]
            edges = [
                {"id": f"e-{tx_id}-1", "source": source, "target": target, "amount": round(tainted_inflow, 2), "channel": "IMPS", "dwell_time_sec": dwell, "is_tainted": True, "is_downstream_drain": False, "shared_device_hmac": shared_dev_hmac, "shared_ip_hmac": shared_ip_hmac, "label": f"₹{tainted_inflow:,.0f} · Velocity Mismatch"},
                {"id": f"e-{tx_id}-2", "source": target, "target": "ACC-1121", "amount": round(tainted_inflow * 0.65, 2), "channel": "UPI", "dwell_time_sec": 38, "is_tainted": True, "is_downstream_drain": drain_detected, "shared_device_hmac": shared_dev_hmac, "shared_ip_hmac": shared_ip_hmac, "label": "Emulator Cluster Hop"},
                {"id": f"e-{tx_id}-dev1", "source": dev_node_id, "target": target, "amount": 0.0, "channel": "HMAC-LINK", "dwell_time_sec": 0, "is_tainted": True, "is_downstream_drain": False, "shared_device_hmac": shared_dev_hmac, "shared_ip_hmac": shared_ip_hmac, "label": shared_dev_hmac},
                {"id": f"e-{tx_id}-dev2", "source": dev_node_id, "target": "ACC-1121", "amount": 0.0, "channel": "HMAC-LINK", "dwell_time_sec": 0, "is_tainted": True, "is_downstream_drain": False, "shared_device_hmac": shared_dev_hmac, "shared_ip_hmac": shared_ip_hmac, "label": shared_dev_hmac},
            ]
        else:
            # INNOCENT_SPLIT or CLEAN_BASELINE
            nodes = [
                {"id": source, "label": f"{source} (Friend A)", "node_type": "Account", "bank": str(src_meta.get("bank", "HDFC Bank")), "balance": float(src_meta.get("opening_clean_balance", 142000.0)), "tainted_inflow": 0.0, "is_flagged": False, "downstream_drain": False, "hmac_id": str(src_meta.get("home_device_hash", shared_dev_hmac))},
                {"id": "ACC-1012", "label": "ACC-1012 (Friend B)", "node_type": "Account", "bank": "ICICI Bank", "balance": 115000.0, "tainted_inflow": 0.0, "is_flagged": False, "downstream_drain": False, "hmac_id": hmac_hash("DEV", "friend-b-home")},
                {"id": target, "label": f"{target} (Dinner Host)", "node_type": "Account", "bank": str(tgt_meta.get("bank", "SBI")), "balance": total_balance, "tainted_inflow": 0.0, "is_flagged": False, "downstream_drain": False, "hmac_id": str(tgt_meta.get("home_device_hash", shared_dev_hmac))},
                {"id": dev_node_id, "label": f"Verified Home Device ({shared_dev_hmac[:12]}…)", "node_type": "Device/IP", "bank": "Trusted Device", "balance": 0.0, "tainted_inflow": 0.0, "is_flagged": False, "downstream_drain": False, "hmac_id": shared_dev_hmac},
            ]
            edges = [
                {"id": f"e-{tx_id}-1", "source": source, "target": target, "amount": round(amount, 2), "channel": "UPI", "dwell_time_sec": dwell, "is_tainted": False, "is_downstream_drain": False, "shared_device_hmac": shared_dev_hmac, "shared_ip_hmac": shared_ip_hmac, "label": f"₹{amount:,.0f} · Dinner Split"},
                {"id": f"e-{tx_id}-2", "source": "ACC-1012", "target": target, "amount": round(amount * 0.9, 2), "channel": "UPI", "dwell_time_sec": dwell, "is_tainted": False, "is_downstream_drain": False, "shared_device_hmac": hmac_hash("DEV", "friend-b-home"), "shared_ip_hmac": shared_ip_hmac, "label": f"₹{amount * 0.9:,.0f} · Clean"},
                {"id": f"e-{tx_id}-dev", "source": dev_node_id, "target": source, "amount": 0.0, "channel": "HMAC-LINK", "dwell_time_sec": 0, "is_tainted": False, "is_downstream_drain": False, "shared_device_hmac": shared_dev_hmac, "shared_ip_hmac": shared_ip_hmac, "label": shared_dev_hmac},
            ]

        return {
            "nodes": nodes,
            "edges": edges,
            "shared_device_hmac": shared_dev_hmac,
            "shared_ip_hmac": shared_ip_hmac,
            "downstream_drain_detected": drain_detected,
            "downstream_drain_amount": drain_amount,
            "tainted_inflow": round(tainted_inflow, 2),
            "total_balance": round(total_balance, 2),
        }

    def get_demo_scenarios(self, derive_signals_fn) -> List[Dict[str, Any]]:
        """Return curated representative demo scenarios across all 5 fraud typologies + INNOCENT_SPLIT."""
        specs = [
            ("COORDINATED_TXN", "mule_ring", "Coordinated 4-Hop Mule Ring", "Synchronized multi-hop ring sharing salted HMAC device/IP with <90s dwell."),
            ("ACCOUNT_TAKEOVER", "ato", "Account Takeover (2–4 AM ATO)", "Off-hours 10x baseline ticket drain from unrecognized device/IP to exit wallet."),
            ("FAKE_MERCHANT", "fake_merchant", "Fake / Shell Merchant Scam", "Payment gateway fan-in followed by immediate zero-inventory settlement sweep."),
            ("MONEY_LAUNDERING", "smurfing", "Split-Hop Smurfing (<₹50k)", "Sub-threshold structuring tranches converging into an aggregator sink."),
            ("IDENTITY_THEFT", "identity_theft", "Identity Theft / Synthetic KYC", "MIN_KYC accounts sharing emulator device/IP clusters with velocity mismatch."),
            ("INNOCENT_SPLIT", "innocent_split", "Innocent Group Dinner Split", "Genuine evening friend bill split on verified home devices — zero hold required."),
        ]
        scenarios: List[Dict[str, Any]] = []
        for typology, alias, title, desc in specs:
            sub = self.tx_df[self.tx_df["typology"] == typology]
            if sub.empty:
                continue
            row = sub.iloc[0].to_dict()
            target_id = str(row["target"])
            acc_meta = self.accounts_map.get(target_id, {})
            clean_bal = float(acc_meta.get("opening_clean_balance", 65000.0))
            is_fraud = int(row.get("is_fraud", 0)) == 1
            amt = float(row["amount"])
            rapid = int(row.get("rapid_passthrough", 0)) == 1
            tainted_inflow = round(amt * 1.45, 2) if (is_fraud and rapid) else (round(amt, 2) if is_fraud else 0.0)
            held_amt = round(amt * 0.55, 2) if (is_fraud and rapid) else (round(amt, 2) if is_fraud else 0.0)
            total_bal = round(clean_bal + held_amt, 2)
            downstream_drain = round(max(0.0, tainted_inflow - total_bal), 2) if (is_fraud and total_bal < tainted_inflow) else 0.0
            pin_code = str(acc_meta.get("pin_code", "600042"))
            risk_score = float(row.get("risk_score_0_100", 0.0))

            features = {
                "tx_id": str(row["tx_id"]),
                "account_id": target_id,
                "source": str(row["source"]),
                "target": target_id,
                "amount": round(amt, 2),
                "typology": typology,
                "device_hash": str(row.get("device_hash", hmac_hash("DEV", f"{typology}:{target_id}"))),
                "ip_hash": str(row.get("ip_hash", hmac_hash("IP", f"{typology}:{row['source']}"))),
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
            }

            scenarios.append(
                {
                    "scenario_id": alias,
                    "alias": alias,
                    "title": title,
                    "typology": typology,
                    "description": desc,
                    "tx_id": str(row["tx_id"]),
                    "source": str(row["source"]),
                    "target": target_id,
                    "account_id": target_id,
                    "amount": round(amt, 2),
                    "risk_score": risk_score,
                    "predicted_fraud": int(row.get("predicted_fraud", 0)),
                    "total_balance": total_bal,
                    "tainted_inflow": tainted_inflow,
                    "held_amount": held_amt,
                    "free_balance": round(clean_bal, 2),
                    "downstream_drain": downstream_drain,
                    "pin_code": pin_code,
                    "police_jurisdiction": self.resolve_police_station(pin_code, acc_meta),
                    "signals": derive_signals_fn(row),
                    "signal_breakdown": self.compute_signal_breakdown(row, risk_score, iso_score=0.65 if is_fraud else 0.12),
                    "connection_analyzer": self.build_connection_analyzer(
                        tx_id=str(row["tx_id"]),
                        account_id=target_id,
                        source=str(row["source"]),
                        target=target_id,
                        amount=amt,
                        typology=typology,
                        risk_score=risk_score,
                        predicted_fraud=int(row.get("predicted_fraud", 0)),
                        total_balance=total_bal,
                        tainted_inflow=tainted_inflow,
                        features=features,
                    ),
                    "voice_guidance": self.build_voice_guidance(
                        risk_score=risk_score,
                        held_amount=held_amt,
                        free_balance=round(clean_bal, 2),
                        typology=typology,
                        account_id=target_id,
                        tx_id=str(row["tx_id"]),
                    ),
                    "account_profile": {
                        "account_id": target_id,
                        "bank": str(acc_meta.get("bank", "HDFC Bank")),
                        "kyc_tier": str(acc_meta.get("kyc_tier", "FULL_KYC")),
                        "account_age_days": int(acc_meta.get("account_age_days", 120)),
                        "ewma_baseline_amt": round(float(acc_meta.get("ewma_baseline_amt", 6500.0)), 2),
                        "ewma_baseline_std": round(float(acc_meta.get("ewma_baseline_std", 2200.0)), 2),
                        "current_amount": round(amt, 2),
                    },
                    "features": features,
                }
            )
        return scenarios

    def apply_feedback(
        self,
        decision: str,
        tx_id: Optional[str] = None,
        account_id: Optional[str] = None,
        dominant_signal: str = "graph",
        note: str = "",
    ) -> Dict[str, Any]:
        norm = decision.lower().strip()
        if norm not in ("confirm_fraud", "false_positive"):
            raise ValueError("decision must be 'confirm_fraud' or 'false_positive'")
        sig = dominant_signal if dominant_signal in self.weights else "graph"

        if norm == "confirm_fraud":
            self.weights[sig] = min(0.55, self.weights[sig] + 0.03)
            self.risk_threshold = max(40.0, round(self.risk_threshold - 1.5, 1))
        else:
            self.weights[sig] = max(0.15, self.weights[sig] - 0.03)
            self.risk_threshold = min(75.0, round(self.risk_threshold + 2.0, 1))

        total_w = sum(self.weights.values())
        self.weights = {k: round(v / total_w, 4) for k, v in self.weights.items()}

        record = {
            "feedback_id": f"FB-{len(self.feedback_history) + 1:04d}",
            "tx_id": tx_id or "TXN-LIVE",
            "account_id": account_id or "ACC-UNKNOWN",
            "decision": norm,
            "dominant_signal": sig,
            "note": note,
            "updated_weights": dict(self.weights),
            "updated_threshold": self.risk_threshold,
            "day": self.current_day,
        }
        self.feedback_history.append(record)
        self._log(
            actor="Fraud Investigator",
            action=f"FEEDBACK_{norm.upper()}",
            case_id=tx_id or (account_id or "GENERAL"),
            details=f"Recorded '{norm}'. Weights={self.weights}, threshold={self.risk_threshold}.",
            severity="INFO",
        )
        return record

    def create_hold(
        self,
        account_id: str,
        disputed_amount: float,
        tx_id: Optional[str] = None,
        typology: str = "COORDINATED_TXN",
        risk_score: float = 90.0,
        reason: str = "",
        downstream_drain: float = 0.0,
    ) -> Dict[str, Any]:
        acc_meta = self.accounts_map.get(account_id, {})
        clean_bal = float(acc_meta.get("opening_clean_balance", 75000.0))
        held_amt = round(max(0.0, disputed_amount), 2)
        total_bal = round(clean_bal + held_amt, 2)
        free_bal = round(clean_bal, 2)
        pin_code = str(acc_meta.get("pin_code", "600042"))
        jurisdiction = self.resolve_police_station(pin_code, acc_meta)

        self._case_seq += 1
        case_id = f"VY-2026-{self._case_seq % 10000:04d}"
        case = {
            "case_id": case_id,
            "circular_ref": "RBI/2026-27/311–316 (Nov 27, 2026)",
            "tx_id": tx_id or "TXN-LIVE-001",
            "account_id": account_id,
            "bank": str(acc_meta.get("bank", "HDFC Bank")),
            "pin_code": pin_code,
            "city": jurisdiction["city"],
            "typology": typology,
            "risk_score": round(risk_score, 2),
            "reason": reason or f"Targeted LIBR lien on disputed {typology} inflow",
            "status": "HOLD_PLACED",
            "stage_label": "Customer explanation",
            "placed_day": self.current_day,
            "days_elapsed": 0,
            "proof_deadline_day": self.current_day + 7,
            "statutory_cap_day": self.current_day + 30,
            "placed_at": self._sim_timestamp(),
            "total_balance": total_bal,
            "held_amount": held_amt,
            "free_balance": free_bal,
            "tainted_inflow": round(held_amt + max(0.0, downstream_drain), 2),
            "downstream_drain": round(downstream_drain, 2),
            "nearest_police_station": jurisdiction["police_station"],
            "police_jurisdiction": jurisdiction,
            "proof": None,
            "ncrp_packet": None,
            "officer_decision": None,
        }
        self.cases[case_id] = case
        self._log(
            actor="Senior Officer / Vyuham SOP",
            action="TARGETED_HOLD_PLACED",
            case_id=case_id,
            details=(
                f"LIBR targeted lien of ₹{held_amt:,.2f} placed on {account_id} "
                f"(Free clean balance: ₹{free_bal:,.2f}, 0 EMIs bounced). 7-day proof window opened."
            ),
            severity="WARN",
        )
        return case

    def submit_proof(
        self,
        case_id: Optional[str],
        doc_type: str,
        filename: str,
        explanation: str,
        voice_transcript: str = "",
    ) -> Dict[str, Any]:
        target_id = case_id
        if not target_id:
            open_cases = [c for c in self.cases.values() if c["status"] == "HOLD_PLACED"]
            if not open_cases:
                raise ValueError("No active HOLD_PLACED case found")
            target_id = open_cases[-1]["case_id"]

        case = self.cases.get(target_id)
        if case is None:
            raise ValueError(f"Case '{target_id}' not found")

        proof_hash = hashlib.sha256(
            f"{target_id}:{filename}:{explanation}:{self.current_day}".encode("utf-8")
        ).hexdigest()[:16].upper()
        case["proof"] = {
            "doc_type": doc_type,
            "filename": filename or "source_of_funds_proof.pdf",
            "explanation": explanation,
            "voice_transcript": voice_transcript,
            "sha256_ref": f"DOC-{proof_hash}",
            "submitted_day": self.current_day,
            "submitted_at": self._sim_timestamp(),
        }
        case["status"] = "PROOF_SUBMITTED"
        case["stage_label"] = "Bank review"
        self._log(
            actor=f"Customer ({case['account_id']})",
            action="PROOF_SUBMITTED",
            case_id=target_id,
            details=f"Submitted {doc_type} ({case['proof']['sha256_ref']}) on Day {case['days_elapsed']}.",
            severity="INFO",
        )
        return case

    def _build_ncrp_packet(self, case: Dict[str, Any], trigger_reason: str) -> Dict[str, Any]:
        ack = hashlib.sha256(
            f"NCRP:{case['case_id']}:{case['account_id']}:{self.current_day}".encode("utf-8")
        ).hexdigest()[:10].upper()
        jur = case["police_jurisdiction"]
        return {
            "ncrp_ack_id": f"NCRP-CFCFRMS-{ack}",
            "fiu_str_ref": f"FIU-IND-STR-2026-{ack[:6]}",
            "trigger_reason": trigger_reason,
            "escalated_day": self.current_day,
            "escalated_at": self._sim_timestamp(),
            "circular_clause": "RBI/2026-27/311–316 §4.2 (7-Day Non-Response / Mule Escalation)",
            "jurisdictional_police_station": jur["police_station"],
            "nearest_police_station": jur["police_station"],
            "cyber_crime_cell": jur["cyber_cell"],
            "station_code": jur["station_code"],
            "pin_code": case["pin_code"],
            "held_amount_inr": case["held_amount"],
            "free_clean_balance_inr": case["free_balance"],
            "downstream_drain_inr": case["downstream_drain"],
        }

    def advance_hold_timeline(
        self,
        days: int = 7,
        case_id: Optional[str] = None,
        officer_action: Optional[str] = None,
        officer_name: str = "Nodal Officer R. Venkataraman",
        notes: str = "",
        target_stage: Optional[str] = None,
    ) -> Dict[str, Any]:
        if days < 0:
            raise ValueError("days must be >= 0")

        self.current_day += days
        auto_escalated: List[str] = []
        auto_released: List[str] = []

        target_cases = (
            [self.cases[case_id]]
            if case_id and case_id in self.cases
            else list(self.cases.values())
        )

        if target_stage and case_id and case_id in self.cases:
            c = self.cases[case_id]
            stage = target_stage.lower().strip()
            if stage == "day0":
                c["days_elapsed"] = 0
                c["placed_day"] = self.current_day
                c["status"] = "HOLD_PLACED"
                c["stage_label"] = "Day 0 Hold"
            elif stage == "cust7":
                c["days_elapsed"] = 3
                c["placed_day"] = self.current_day - 3
                c["status"] = "HOLD_PLACED"
                c["stage_label"] = "7-Day Customer"
            elif stage == "bank7":
                c["days_elapsed"] = 6
                c["placed_day"] = self.current_day - 6
                c["status"] = "PROOF_SUBMITTED"
                c["stage_label"] = "7-Day Bank"
            elif stage == "pol30":
                c["days_elapsed"] = 14
                c["placed_day"] = self.current_day - 14
                c["status"] = "POLICE_ESCALATED"
                c["stage_label"] = "30-Day Police"
                c["ncrp_packet"] = self._build_ncrp_packet(
                    c,
                    trigger_reason="SLA Stage 04 simulated: Day 7+ non-response routed to Jurisdictional Police & NCRP.",
                )
                auto_escalated.append(c["case_id"])
            elif stage == "rel31":
                released = c["held_amount"]
                c["days_elapsed"] = 31
                c["placed_day"] = self.current_day - 31
                c["status"] = "CLEARED"
                c["stage_label"] = "Day-31 Auto-Release"
                c["held_amount"] = 0.0
                c["free_balance"] = round(c["total_balance"], 2)
                c["officer_decision"] = {
                    "action": "AUTO_RELEASE_DAY31",
                    "officer_name": "RBI 30-Day Statutory Cap Engine",
                    "notes": "Day-31 statutory auto-release triggered under RBI/2026-27/311–316.",
                    "decided_day": self.current_day,
                    "released_amount": released,
                }
                auto_released.append(c["case_id"])
            self._log(
                actor="Vyuham 7+7+30 SLA Simulator",
                action=f"SLA_STAGE_{stage.upper()}",
                case_id=c["case_id"],
                details=f"Simulated stage '{c['stage_label']}' (Day {c['days_elapsed']}, Status: {c['status']}).",
                severity="WARN" if stage == "pol30" else "INFO",
            )
            return {
                "current_day": self.current_day,
                "auto_escalated_cases": auto_escalated,
                "auto_released_cases": auto_released,
                "cases": sorted(self.cases.values(), key=lambda x: x.get("risk_score", 0), reverse=True),
                "audit_log": self.audit_log[:60],
            }

        for c in target_cases:
            c["days_elapsed"] = max(0, self.current_day - c["placed_day"])
            if c["status"] == "HOLD_PLACED" and 7 <= c["days_elapsed"] <= 30:
                c["status"] = "POLICE_ESCALATED"
                c["stage_label"] = "Police referral"
                c["ncrp_packet"] = self._build_ncrp_packet(
                    c,
                    trigger_reason=f"No customer proof submitted within 7-day RBI window (elapsed: {c['days_elapsed']}d).",
                )
                auto_escalated.append(c["case_id"])
                jur = c["police_jurisdiction"]
                self._log(
                    actor="Vyuham 0–30d SOP Scheduler",
                    action="AUTO_POLICE_ESCALATION_DAY7",
                    case_id=c["case_id"],
                    details=(
                        f"Day {c['days_elapsed']} non-response escalation routed to "
                        f"{jur['police_station']} & {jur['cyber_cell']} (NCRP {c['ncrp_packet']['ncrp_ack_id']})."
                    ),
                    severity="CRITICAL",
                )
            elif c["days_elapsed"] >= 31 and c["status"] in ("HOLD_PLACED", "PROOF_SUBMITTED", "POLICE_ESCALATED"):
                released = c["held_amount"]
                c["status"] = "CLEARED"
                c["stage_label"] = "Day-31 Auto-Release"
                c["held_amount"] = 0.0
                c["free_balance"] = round(c["total_balance"], 2)
                c["officer_decision"] = {
                    "action": "AUTO_RELEASE_DAY31",
                    "officer_name": "RBI 30-Day Statutory Cap Engine",
                    "notes": "Day-31 statutory auto-release triggered under RBI/2026-27/311–316 7+7+30 SLA.",
                    "decided_day": self.current_day,
                    "released_amount": released,
                }
                auto_released.append(c["case_id"])
                self._log(
                    actor="Vyuham 7+7+30 SLA Engine",
                    action="AUTO_RELEASE_DAY31",
                    case_id=c["case_id"],
                    details=f"Day {c['days_elapsed']} statutory cap reached; ₹{released:,.2f} lien auto-released.",
                    severity="INFO",
                )

        if days > 0 and not auto_escalated and not auto_released:
            ref_id = case_id or (target_cases[0]["case_id"] if target_cases else "SIM-CLOCK")
            self._log(
                actor="Vyuham 7+7+30 SLA Clock",
                action=f"SIM_CLOCK_ADVANCED_{days}D",
                case_id=ref_id,
                details=f"Simulation clock advanced +{days}d to Day {self.current_day}.",
                severity="INFO",
            )

        if officer_action and case_id:
            case = self.cases.get(case_id)
            if case is None:
                raise ValueError(f"Case '{case_id}' not found")
            act = officer_action.lower().strip()
            if act == "approve_release":
                released = case["held_amount"]
                case["status"] = "CLEARED"
                case["stage_label"] = "Cleared"
                case["held_amount"] = 0.0
                case["free_balance"] = round(case["total_balance"], 2)
                case["officer_decision"] = {
                    "action": "APPROVE_RELEASE",
                    "officer_name": officer_name,
                    "notes": notes or "Proof verified; targeted lien lifted.",
                    "decided_day": self.current_day,
                    "released_amount": released,
                }
                self._log(
                    actor=officer_name,
                    action="OFFICER_APPROVED_RELEASE",
                    case_id=case_id,
                    details=f"Released ₹{released:,.2f} targeted lien; Clearance Receipt issued.",
                    severity="INFO",
                )
            elif act in ("escalate_police", "reject_escalate", "confirm_mule"):
                case["status"] = "POLICE_ESCALATED"
                case["stage_label"] = "Police referral"
                case["ncrp_packet"] = self._build_ncrp_packet(
                    case, trigger_reason=notes or "Senior Officer escalated case to Cyber Crime Cell."
                )
                case["officer_decision"] = {
                    "action": act.upper(),
                    "officer_name": officer_name,
                    "notes": notes or "Escalated to Jurisdictional Police & NCRP.",
                    "decided_day": self.current_day,
                }
                self._log(
                    actor=officer_name,
                    action="OFFICER_ESCALATED_POLICE",
                    case_id=case_id,
                    details=f"Escalated to {case['nearest_police_station']} (NCRP {case['ncrp_packet']['ncrp_ack_id']}).",
                    severity="CRITICAL",
                )

        return {
            "current_day": self.current_day,
            "auto_escalated_cases": auto_escalated,
            "auto_released_cases": auto_released,
            "cases": sorted(self.cases.values(), key=lambda x: x["case_id"], reverse=True),
            "audit_log": self.audit_log[:50],
        }

    def get_receipt(self, case_id: str, doc_type: Optional[str] = None) -> Dict[str, Any]:
        case = self.cases.get(case_id)
        if case is None:
            raise ValueError(f"Case '{case_id}' not found")

        resolved_type = (doc_type or "").lower().strip()
        if not resolved_type:
            if case["status"] == "CLEARED":
                resolved_type = "clearance_receipt"
            elif case["status"] in ("POLICE_ESCALATED", "CONFIRMED_MULE"):
                resolved_type = "escalation_packet"
            else:
                resolved_type = "hold_receipt"

        if resolved_type == "escalation_packet" and case.get("ncrp_packet") is None:
            case["ncrp_packet"] = self._build_ncrp_packet(
                case, trigger_reason="Manual NCRP-CFCFRMS / STR Export"
            )

        jur = case["police_jurisdiction"]
        if resolved_type == "clearance_receipt":
            title = "RBI PROOF VERIFICATION & CLEARANCE RECEIPT"
            dec = case.get("officer_decision") or {}
            payload = {
                "document_type": "CLEARANCE_RECEIPT",
                "case_id": case["case_id"],
                "account_id": case["account_id"],
                "status": case["status"],
                "released_amount_inr": dec.get("released_amount", 0.0),
                "free_balance_inr": case["free_balance"],
                "proof_sha256": (case.get("proof") or {}).get("sha256_ref", "N/A"),
                "officer_name": dec.get("officer_name", "Nodal Officer R. Venkataraman"),
            }
        elif resolved_type == "escalation_packet":
            title = "NCRP-CFCFRMS & JURISDICTIONAL POLICE ESCALATION PACKET"
            pkt = case["ncrp_packet"]
            payload = {
                "document_type": "ESCALATION_PACKET",
                "case_id": case["case_id"],
                "account_id": case["account_id"],
                "status": case["status"],
                **pkt,
            }
        else:
            title = "RBI ZERO-FEE TARGETED LIEN / HOLD RECEIPT"
            payload = {
                "document_type": "HOLD_RECEIPT",
                "case_id": case["case_id"],
                "circular_ref": case["circular_ref"],
                "account_id": case["account_id"],
                "bank": case["bank"],
                "pin_code": case["pin_code"],
                "total_balance_inr": case["total_balance"],
                "held_amount_inr": case["held_amount"],
                "free_balance_inr": case["free_balance"],
                "hold_fee_inr": 0.0,
                "proof_deadline_day": case["proof_deadline_day"],
                "statutory_cap_day": case["statutory_cap_day"],
                "nearest_police_station": jur["police_station"],
                "police_jurisdiction": jur,
            }

        receipt_hash = hashlib.sha256(
            f"{case['case_id']}:{resolved_type}:{case['status']}:{case['held_amount']}:{case['free_balance']}".encode("utf-8")
        ).hexdigest().upper()
        payload["sha256_hash"] = receipt_hash

        printable_html = (
            f"<!doctype html><html><head><meta charset='utf-8'><title>{html.escape(title)}</title></head>"
            f"<body style='font-family:Segoe UI,Arial,sans-serif;margin:24px;'>"
            f"<h2>{html.escape(title)} — {html.escape(case['case_id'])}</h2>"
            f"<p>Account: {html.escape(case['account_id'])} ({html.escape(case['bank'])}) | "
            f"Status: <strong>{html.escape(case['status'])}</strong></p>"
            f"<p>Held: ₹{case['held_amount']:,.2f} | Free Clean Balance: ₹{case['free_balance']:,.2f} | Hold Fee: ₹0.00</p>"
            f"<p>Jurisdiction (PIN {html.escape(case['pin_code'])}): {html.escape(jur['police_station'])} / "
            f"{html.escape(jur['cyber_cell'])}</p>"
            f"<p>SHA-256 Verification Hash: <code>{receipt_hash}</code></p></body></html>"
        )

        return {
            "case_id": case["case_id"],
            "doc_type": resolved_type,
            "sha256_hash": receipt_hash,
            "case": case,
            "payload": payload,
            "html": printable_html,
        }
