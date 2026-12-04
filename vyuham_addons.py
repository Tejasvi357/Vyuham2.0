"""
Vyuham — RBI Compliance, LIBR Taint Accounting, 0–30 Day SOP, Feedback & Demo Add-ons
Aligned with RBI Amendment Directions on Suspected Money Mule Accounts (RBI/2026-27/311–316).
"""

from __future__ import annotations

import hashlib
import html
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional

import pandas as pd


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

    def get_demo_scenarios(self, derive_signals_fn) -> List[Dict[str, Any]]:
        """Return curated representative demo scenarios across all 5 fraud typologies + INNOCENT_SPLIT."""
        specs = [
            ("COORDINATED_TXN", "Coordinated 4-Hop Mule Ring", "Synchronized multi-hop ring sharing salted HMAC device/IP with <90s dwell."),
            ("ACCOUNT_TAKEOVER", "Account Takeover (2–4 AM ATO)", "Off-hours 10x baseline ticket drain from unrecognized device/IP to exit wallet."),
            ("FAKE_MERCHANT", "Fake / Shell Merchant Scam", "Payment gateway fan-in followed by immediate zero-inventory settlement sweep."),
            ("MONEY_LAUNDERING", "Split-Hop Smurfing (<₹50k)", "Sub-threshold structuring tranches converging into an aggregator sink."),
            ("IDENTITY_THEFT", "Identity Theft / Synthetic KYC", "MIN_KYC accounts sharing emulator device/IP clusters with velocity mismatch."),
            ("INNOCENT_SPLIT", "Innocent Group Dinner Split", "Genuine evening friend bill split on verified home devices — zero hold required."),
        ]
        scenarios: List[Dict[str, Any]] = []
        for typology, title, desc in specs:
            sub = self.tx_df[self.tx_df["typology"] == typology]
            if sub.empty:
                continue
            row = sub.iloc[0].to_dict()
            target_id = str(row["target"])
            acc_meta = self.accounts_map.get(target_id, {})
            clean_bal = float(acc_meta.get("opening_clean_balance", 65000.0))
            is_fraud = int(row.get("is_fraud", 0)) == 1
            amt = float(row["amount"])
            held_amt = round(amt, 2) if is_fraud else 0.0
            pin_code = str(acc_meta.get("pin_code", "600042"))

            scenarios.append(
                {
                    "scenario_id": typology.lower(),
                    "title": title,
                    "typology": typology,
                    "description": desc,
                    "tx_id": str(row["tx_id"]),
                    "source": str(row["source"]),
                    "target": target_id,
                    "account_id": target_id,
                    "amount": round(amt, 2),
                    "risk_score": float(row.get("risk_score_0_100", 0.0)),
                    "predicted_fraud": int(row.get("predicted_fraud", 0)),
                    "held_amount": held_amt,
                    "free_balance": round(clean_bal, 2),
                    "pin_code": pin_code,
                    "police_jurisdiction": self.resolve_police_station(pin_code, acc_meta),
                    "signals": derive_signals_fn(row),
                    "features": {
                        "tx_id": str(row["tx_id"]),
                        "account_id": target_id,
                        "source": str(row["source"]),
                        "target": target_id,
                        "amount": round(amt, 2),
                        "typology": typology,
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
        case_id = f"RBI-CASE-{self._case_seq}"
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
            "placed_day": self.current_day,
            "days_elapsed": 0,
            "proof_deadline_day": self.current_day + 7,
            "statutory_cap_day": self.current_day + 30,
            "placed_at": self._sim_timestamp(),
            "total_balance": total_bal,
            "held_amount": held_amt,
            "free_balance": free_bal,
            "downstream_drain": round(downstream_drain, 2),
            "police_jurisdiction": jurisdiction,
            "proof": None,
            "ncrp_packet": None,
            "officer_decision": None,
        }
        self.cases[case_id] = case
        self._log(
            actor="Investigator / Vyuham SOP",
            action="TARGETED_HOLD_PLACED",
            case_id=case_id,
            details=(
                f"LIBR targeted lien of ₹{held_amt:,.2f} placed on {account_id} "
                f"(Free clean balance: ₹{free_bal:,.2f}). 7-day proof window opened."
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
    ) -> Dict[str, Any]:
        if days < 0:
            raise ValueError("days must be >= 0")

        self.current_day += days
        auto_escalated: List[str] = []

        for c in self.cases.values():
            c["days_elapsed"] = self.current_day - c["placed_day"]
            if c["status"] == "HOLD_PLACED" and c["days_elapsed"] >= 7:
                c["status"] = "POLICE_ESCALATED"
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

        if officer_action and case_id:
            case = self.cases.get(case_id)
            if case is None:
                raise ValueError(f"Case '{case_id}' not found")
            act = officer_action.lower().strip()
            if act == "approve_release":
                released = case["held_amount"]
                case["status"] = "CLEARED"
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
                case["ncrp_packet"] = self._build_ncrp_packet(
                    case, trigger_reason=notes or "Senior Officer escalated case to Cyber Crime Cell."
                )
                case["officer_decision"] = {
                    "action": act.upper(),
                    "officer_name": officer_name,
                    "notes": notes or "Escalated to Jurisdictional Police & NCRP.",
                    "decided_day": self.current_day,
                }

        return {
            "current_day": self.current_day,
            "auto_escalated_cases": auto_escalated,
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
            title = "RBI TARGETED LIEN / HOLD RECEIPT"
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
                "proof_deadline_day": case["proof_deadline_day"],
                "statutory_cap_day": case["statutory_cap_day"],
                "police_jurisdiction": jur,
            }

        printable_html = (
            f"<!doctype html><html><head><meta charset='utf-8'><title>{html.escape(title)}</title></head>"
            f"<body style='font-family:Segoe UI,Arial,sans-serif;margin:24px;'>"
            f"<h2>{html.escape(title)} — {html.escape(case['case_id'])}</h2>"
            f"<p>Account: {html.escape(case['account_id'])} ({html.escape(case['bank'])}) | "
            f"Status: <strong>{html.escape(case['status'])}</strong></p>"
            f"<p>Held: ₹{case['held_amount']:,.2f} | Free Clean Balance: ₹{case['free_balance']:,.2f}</p>"
            f"<p>Jurisdiction (PIN {html.escape(case['pin_code'])}): {html.escape(jur['police_station'])} / "
            f"{html.escape(jur['cyber_cell'])}</p></body></html>"
        )

        return {
            "case_id": case["case_id"],
            "doc_type": resolved_type,
            "case": case,
            "payload": payload,
            "html": printable_html,
        }
