"""
Vyuham — Gemini 3.8 Flash AI Copilot Module
Provides structured forensic briefings, calm bilingual (en-IN / ta-IN) customer guidance,
and NCRP-CFCFRMS / FIU-IND STR drafts with graceful offline fallback.
"""

from __future__ import annotations

import json
import os
from typing import Any, Dict, List, Optional

from google import genai
from google.genai import types
from pydantic import BaseModel, Field

GEMINI_MODEL_ID = "gemini-3.8-flash"


class CopilotBrief(BaseModel):
    investigator_summary: str = Field(
        description="Plain-English forensic summary for the fraud investigator referencing 3-signal indicators and LIBR hold scope."
    )
    recommended_action: str = Field(
        description="RBI-compliant action code such as TARGETED_RBI_HOLD, REQUEST_7DAY_PROOF, ESCALATE_POLICE_NCRP, or CLEARED_NO_HOLD."
    )
    customer_message_en: str = Field(
        description="Calm, empathetic en-IN customer notification explaining held vs. free-to-spend clean balance and 7-day proof window."
    )
    customer_message_ta: str = Field(
        description="Calm, empathetic ta-IN (Tamil) customer notification explaining held vs. free-to-spend clean balance and 7-day proof window."
    )
    ncrp_str_draft: str = Field(
        description="Structured NCRP-CFCFRMS / FIU-IND STR narrative citing PIN-mapped police station, cyber cell, and salted HMAC indicators."
    )


def _offline_fallback_brief(context: Dict[str, Any], reason: str) -> Dict[str, Any]:
    tx_id = context.get("tx_id", "TXN-UNKNOWN")
    account_id = context.get("account_id", context.get("target", "ACC-UNKNOWN"))
    typology = context.get("typology", "COORDINATED_TXN")
    risk_score = float(context.get("risk_score", 0.0))
    amount = float(context.get("amount", 0.0))
    held_amount = float(context.get("held_amount", amount if risk_score >= 50 else 0.0))
    free_balance = float(context.get("free_balance", 0.0))
    pin_code = str(context.get("pin_code", "600042"))
    police_station = context.get("police_station", "Velachery J-7 Police Station")
    cyber_cell = context.get("cyber_cell", "Chennai South Cyber Crime Wing (CCB)")
    signals = context.get("signals") or []

    is_high_risk = risk_score >= 50.0 or context.get("predicted_fraud") == 1
    if risk_score >= 80.0:
        action = "TARGETED_RBI_HOLD_AND_NCRP_PREALERT"
    elif is_high_risk:
        action = "TARGETED_RBI_HOLD"
    else:
        action = "CLEARED_NO_HOLD"

    signal_txt = "; ".join(signals) if signals else f"typology={typology}, risk_score={risk_score:.1f}/100"

    if is_high_risk:
        inv_summary = (
            f"Transaction {tx_id} involving {account_id} (₹{amount:,.2f}) scored {risk_score:.1f}/100 "
            f"under {typology}. Key indicators: {signal_txt}. Per RBI/2026-27/311–316, apply a LIBR "
            f"targeted lien of ₹{held_amount:,.2f} while keeping ₹{free_balance:,.2f} clean funds spendable."
        )
        msg_en = (
            f"Important RBI Compliance Notice: For your security, only the disputed amount of ₹{held_amount:,.2f} "
            f"from transaction {tx_id} has been placed under a temporary targeted lien. Your clean balance of "
            f"₹{free_balance:,.2f} remains completely free for rent, groceries, EMIs, and daily payments. Please "
            f"upload source-of-funds proof within 7 days to avoid automatic escalation."
        )
        msg_ta = (
            f"முக்கிய RBI அறிவிப்பு: உங்கள் பாதுகாப்பிற்காக, {tx_id} பரிவர்த்தனையில் சர்ச்சைக்குரிய ₹{held_amount:,.2f} "
            f"மட்டுமே தற்காலிகமாக நிறுத்தி வைக்கப்பட்டுள்ளது. உங்கள் சுத்தமான இருப்பு ₹{free_balance:,.2f} வாடகை, மளிகை "
            f"மற்றும் EMI போன்ற தேவைகளுக்கு தடையின்றி பயன்படுத்தலாம். 7 நாட்களுக்குள் ஆதார ஆவணத்தை சமர்ப்பிக்கவும்."
        )
        ncrp_draft = (
            f"NCRP-CFCFRMS / FIU-IND STR DRAFT | Ref: {tx_id} | Account: {account_id} (PIN {pin_code}) | "
            f"Jurisdiction: {police_station} / {cyber_cell} | Disputed Exposure: ₹{held_amount:,.2f} | "
            f"Typology: {typology} | Risk Score: {risk_score:.1f}/100 | Indicators: {signal_txt}. "
            f"Escalates automatically on Day 7 non-response under RBI/2026-27/311–316."
        )
    else:
        inv_summary = (
            f"Transaction {tx_id} ({account_id}, ₹{amount:,.2f}) scored {risk_score:.1f}/100 ({typology}). "
            f"Activity aligns with clean baseline / innocent split patterns; no RBI lien required."
        )
        msg_en = (
            f"All clear: Transaction {tx_id} for ₹{amount:,.2f} has been verified as legitimate. "
            f"No hold has been placed on your account, and your full balance (₹{free_balance:,.2f}) is available."
        )
        msg_ta = (
            f"சரிபார்ப்பு முடிந்தது: ₹{amount:,.2f} மதிப்புள்ள {tx_id} பரிவர்த்தனை பாதுகாப்பானது என "
            f"உறுதிப்படுத்தப்பட்டது. உங்கள் கணக்கில் எந்தத் தடையும் இல்லை; முழு இருப்பு ₹{free_balance:,.2f} பயன்படுத்தத் தயாராக உள்ளது."
        )
        ncrp_draft = f"NO STR REQUIRED: {tx_id} ({account_id}) verified clean ({typology}, score {risk_score:.1f}/100)."

    brief = CopilotBrief(
        investigator_summary=inv_summary,
        recommended_action=action,
        customer_message_en=msg_en,
        customer_message_ta=msg_ta,
        ncrp_str_draft=ncrp_draft,
    )
    return {
        "model": GEMINI_MODEL_ID,
        "source": "offline_fallback",
        "fallback_reason": reason,
        "brief": brief.model_dump(),
    }


def generate_copilot_brief(context: Dict[str, Any]) -> Dict[str, Any]:
    """
    Generate structured investigator, bilingual customer (en-IN / ta-IN), and NCRP/STR
    guidance using Gemini 3.8 Flash with ThinkingConfig(thinking_level='LOW'), falling back
    gracefully when offline or unauthenticated.
    """
    api_key = (os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY") or "").strip()
    if not api_key or api_key.startswith("your_") or "placeholder" in api_key.lower():
        return _offline_fallback_brief(context, reason="GEMINI_API_KEY not configured in environment/.env")

    prompt = (
        "You are Vyuham AI Copilot, a senior Indian banking fraud analyst aligned with "
        "RBI Amendment Directions on Suspected Money Mule Accounts (RBI/2026-27/311-316, Nov 27, 2026).\n"
        "Analyze the scored transaction context below and return structured JSON matching CopilotBrief.\n"
        "Requirements:\n"
        "1. Distinguish LIBR targeted lien (held_amount) vs. free clean balance (free_balance) — never suggest a blanket freeze.\n"
        "2. Write calm, reassuring customer guidance in both English (en-IN) and natural Tamil (ta-IN) mentioning exact INR amounts and the 7-day proof window.\n"
        "3. Draft a concise NCRP-CFCFRMS / FIU-IND STR summary citing the PIN-mapped Police Station & Cyber Cell.\n\n"
        f"SCORED TRANSACTION CONTEXT:\n{json.dumps(context, ensure_ascii=False, indent=2)}"
    )

    try:
        client = genai.Client(api_key=api_key)
        config = types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=CopilotBrief,
            thinking_config=types.ThinkingConfig(thinking_level="LOW"),
        )
        response = client.models.generate_content(
            model=GEMINI_MODEL_ID,
            contents=prompt,
            config=config,
        )
        parsed = getattr(response, "parsed", None)
        if parsed is not None:
            brief_dict = parsed.model_dump() if isinstance(parsed, BaseModel) else dict(parsed)
        else:
            brief_dict = CopilotBrief.model_validate_json(response.text).model_dump()

        return {
            "model": GEMINI_MODEL_ID,
            "source": GEMINI_MODEL_ID,
            "fallback_reason": None,
            "brief": brief_dict,
        }
    except Exception as exc:
        return _offline_fallback_brief(context, reason=f"Gemini API fallback ({type(exc).__name__}: {exc})")


def answer_case_question(question: str, context: Dict[str, Any], lang: str = "en-IN") -> Dict[str, Any]:
    """Answer an investigator or customer question about the active case or RBI 7+7+30 rules."""
    api_key = (os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY") or "").strip()
    if api_key and not api_key.startswith("your_") and "placeholder" not in api_key.lower():
        try:
            client = genai.Client(api_key=api_key)
            prompt = (
                "You are Vyuham Assistant aligned with RBI/2026-27/311-316 (Nov 27, 2026).\n"
                f"Respond calmly and concisely in {'Tamil (ta-IN)' if lang.startswith('ta') else 'English (en-IN)'} "
                "using the case context below.\n"
                f"Question: {question}\n"
                f"Context: {json.dumps(context, ensure_ascii=False)}"
            )
            resp = client.models.generate_content(model=GEMINI_MODEL_ID, contents=prompt)
            return {
                "answer": resp.text.strip(),
                "source": GEMINI_MODEL_ID,
                "lang": lang,
            }
        except Exception:
            pass

    q_low = (question or "").lower()
    case_id = context.get("case_id", context.get("tx_id", "active case"))
    held = float(context.get("held_amount", 0.0))
    free = float(context.get("free_balance", 0.0))
    station = context.get("police_station", "Velachery J-7 Police Station")
    days_el = int(context.get("days_elapsed", 0))

    if lang.startswith("ta"):
        answer = (
            f"{case_id} தொடர்பாக: உங்கள் சர்ச்சைக்குரிய ₹{held:,.2f} மட்டுமே தற்காலிக கட்டணமில்லா நிறுத்தத்தில் உள்ளது. "
            f"உங்கள் சுத்தமான சம்பள இருப்பு ₹{free:,.2f} எப்போதும் போல வாடகை, மளிகை மற்றும் EMI-க்கு பயன்படுத்தலாம். "
            f"RBI/2026-27/311–316 விதிப்படி 7 நாட்களுக்குள் ஆதாரம் சமர்ப்பிக்கவும்; 30 நாட்களுக்குப் பிறகு 31-வது நாளில் தானியங்கி விடுவிப்பு விதி பொருந்தும்."
        )
    elif any(k in q_low for k in ["salary", "rent", "emi", "spend", "free", "balance", "freeze"]):
        answer = (
            f"Under RBI/2026-27/311–316 Surgical Lien (LIBR), there is NO blanket freeze on {case_id}. "
            f"Only ₹{held:,.2f} is temporarily held at ₹0 fee, while your clean balance of ₹{free:,.2f} "
            "remains 100% free-to-spend for salary, rent, groceries, and EMIs (0 genuine EMIs bounced)."
        )
    elif any(k in q_low for k in ["police", "ncrp", "escalat", "station", "30", "7", "timeline", "day"]):
        answer = (
            f"Case {case_id} is currently at Day {days_el} of the RBI 7+7+30 SLA clock: "
            f"Days 0–7 Customer explanation window → Days 8–14 Bank review → up to Day 30 Police/NCRP referral "
            f"({station}) → Day-31 automatic lien release if no judicial seizure order is active."
        )
    else:
        answer = (
            f"For {case_id}, ₹{held:,.2f} is under a zero-fee targeted RBI lien (free-to-spend balance: ₹{free:,.2f}). "
            f"Submitting source-of-funds proof within 7 days routes the case to bank compliance review; "
            f"non-response escalates to {station} under RBI/2026-27/311–316."
        )

    return {
        "answer": answer,
        "source": "offline_fallback",
        "lang": lang,
    }
