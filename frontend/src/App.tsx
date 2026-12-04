import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  Check,
  FileText,
  Landmark,
  Languages,
  LogOut,
  PanelLeft,
  Plus,
  Scale,
  Shield,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { api } from './api';
import {
  FALLBACK_ALERTS,
  FALLBACK_AUDIT_LOG,
  FALLBACK_CASES,
  FALLBACK_METRICS,
  FALLBACK_SCENARIOS,
  buildFallbackBrief,
  buildFallbackReceipt,
  scenarioToScoreResponse,
} from './fallbackData';
import {
  normalizeAlert,
  normalizeCase,
  normalizeScenario,
  normalizeScoreResponse,
  sortCasesAndAlerts,
} from './normalizers';
import { speakGuidance } from './voice';
import { auth, onAuthStateChanged, signOut, type User } from './firebase';
import { InvestigatorAuthGate } from './components/InvestigatorAuthGate';
import { RbiLegalModal } from './components/RbiLegalModal';
import { Tabs, TabsList, TabsTrigger } from './components/ui/tabs';
import { ComplianceView } from './views/ComplianceView';
import { CustomerClarityView } from './views/CustomerClarityView';
import { InvestigatorView } from './views/InvestigatorView';
import type {
  AlertItem,
  AuditEntry,
  CopilotBriefResponse,
  DemoScenario,
  HoldCase,
  MetricsResponse,
  PortalTab,
  ReceiptResponse,
  ScoreResponse,
} from './types';

export function App() {
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [portal, setPortal] = useState<PortalTab>('investigator');
  const [legalOpen, setLegalOpen] = useState(false);
  const [lang, setLang] = useState<'en-IN' | 'ta-IN'>('en-IN');

  const [scenarios, setScenarios] = useState<DemoScenario[]>(FALLBACK_SCENARIOS);
  const [activeScenarioId, setActiveScenarioId] = useState<string>('mule_ring');
  const [alerts, setAlerts] = useState<AlertItem[]>(FALLBACK_ALERTS);
  const [scoreResult, setScoreResult] = useState<ScoreResponse | null>(() =>
    scenarioToScoreResponse(FALLBACK_SCENARIOS[0])
  );
  const [scoringLoading, setScoringLoading] = useState(false);

  const [copilotBrief, setCopilotBrief] = useState<CopilotBriefResponse | null>(() =>
    buildFallbackBrief(scenarioToScoreResponse(FALLBACK_SCENARIOS[0]))
  );
  const [briefLoading, setBriefLoading] = useState(false);

  const [cases, setCases] = useState<HoldCase[]>(FALLBACK_CASES);
  const [activeCaseId, setActiveCaseId] = useState<string>('VY-2026-0842');
  const [currentDay, setCurrentDay] = useState<number>(0);
  const [auditLog, setAuditLog] = useState<AuditEntry[]>(FALLBACK_AUDIT_LOG);
  const [weights, setWeights] = useState<Record<string, number>>({
    behavioral: 0.32,
    anomaly: 0.33,
    graph: 0.35,
  });
  const [riskThreshold, setRiskThreshold] = useState<number>(50);
  const [metrics, setMetrics] = useState<MetricsResponse | null>(FALLBACK_METRICS);
  const [receipt, setReceipt] = useState<ReceiptResponse | null>(null);

  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [promptInput, setPromptInput] = useState('');
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [chatMessages, setChatMessages] = useState<
    Array<{ role: 'user' | 'assistant'; text: string; lang?: string; source?: string }>
  >([]);
  const [assistantBanner, setAssistantBanner] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  const refreshCasesAndAudit = useCallback(async () => {
    const res = await api.getCases();
    const normCases = res.cases.map((c) => normalizeCase(c as unknown as Record<string, unknown>));
    const { sortedCases } = sortCasesAndAlerts(normCases, []);
    setCases(sortedCases);
    setCurrentDay(res.current_day);
    setAuditLog(res.audit_log);
    setWeights(res.weights);
    setRiskThreshold(res.risk_threshold);
    return sortedCases;
  }, []);

  const runScore = useCallback(
    async (features: DemoScenario['features'], silent = false) => {
      if (!silent) setScoringLoading(true);
      setFeedbackBanner(null);
      try {
        const raw = await api.scoreTransaction(features);
        const matched =
          scenarios.find(
            (s) => s.tx_id === features.tx_id || s.typology === features.typology
          ) || FALLBACK_SCENARIOS[0];
        const scored = normalizeScoreResponse(
          raw as unknown as Record<string, unknown>,
          scenarioToScoreResponse(matched)
        );
        setScoreResult(scored);
        if (!silent) setCopilotBrief(null);
        return scored;
      } catch {
        const matched =
          scenarios.find(
            (s) => s.tx_id === features.tx_id || s.typology === features.typology
          ) || FALLBACK_SCENARIOS[0];
        const fallbackScored = scenarioToScoreResponse(matched);
        setScoreResult(fallbackScored);
        setCopilotBrief(buildFallbackBrief(fallbackScored));
        return fallbackScored;
      } finally {
        if (!silent) setScoringLoading(false);
      }
    },
    [scenarios]
  );

  // Initial load with Promise.allSettled + resilient fallback hydration
  useEffect(() => {
    let mounted = true;
    (async () => {
      const [scSettled, alSettled, casesSettled, metSettled] = await Promise.allSettled([
        api.getScenarios(),
        api.getAlerts(15),
        api.getCases(),
        api.getMetrics(),
      ]);
      if (!mounted) return;

      const resolvedScenarios =
        scSettled.status === 'fulfilled' && scSettled.value.scenarios.length > 0
          ? scSettled.value.scenarios.map((s, idx) =>
              normalizeScenario(s as unknown as Record<string, unknown>, idx)
            )
          : FALLBACK_SCENARIOS;
      setScenarios(resolvedScenarios);

      const rawAlerts =
        alSettled.status === 'fulfilled' && alSettled.value.alerts.length > 0
          ? alSettled.value.alerts.map((a) => normalizeAlert(a as unknown as Record<string, unknown>))
          : FALLBACK_ALERTS;

      const rawCases =
        casesSettled.status === 'fulfilled' && casesSettled.value.cases.length > 0
          ? casesSettled.value.cases.map((c) => normalizeCase(c as unknown as Record<string, unknown>))
          : FALLBACK_CASES;

      const { sortedCases, sortedAlerts } = sortCasesAndAlerts(rawCases, rawAlerts);
      setAlerts(sortedAlerts);
      setCases(sortedCases);

      if (casesSettled.status === 'fulfilled' && casesSettled.value.cases.length > 0) {
        setCurrentDay(casesSettled.value.current_day);
        setAuditLog(casesSettled.value.audit_log);
        setWeights(casesSettled.value.weights);
        setRiskThreshold(casesSettled.value.risk_threshold);
      } else {
        setAuditLog(FALLBACK_AUDIT_LOG);
      }

      const defaultCase =
        sortedCases.find((c) => c.case_id === 'VY-2026-0842') || sortedCases[0];
      if (defaultCase) {
        setActiveCaseId(defaultCase.case_id);
      }

      if (metSettled.status === 'fulfilled') {
        setMetrics(metSettled.value);
      } else {
        setMetrics(FALLBACK_METRICS);
      }

      const anyFailed = [scSettled, alSettled, casesSettled, metSettled].some(
        (r) => r.status === 'rejected'
      );
      if (anyFailed) {
        showToast('Offline demo mode: hydrated Sample Cases & graphs from fallback data.');
      }

      const first = resolvedScenarios[0];
      if (first) {
        setActiveScenarioId(first.alias);
        const scored = await runScore(first.features, true);
        if (scored && mounted) {
          try {
            const brief = await api.getCopilotBrief({
              tx_id: scored.tx_id,
              account_id: scored.account_id,
              source: scored.source,
              target: scored.target,
              amount: scored.amount,
              typology: scored.typology,
              risk_score: scored.risk_score,
              predicted_fraud: scored.predicted_fraud,
              held_amount: scored.held_amount,
              free_balance: scored.free_balance,
              signals: scored.signals,
            });
            if (mounted) setCopilotBrief(brief);
          } catch {
            if (mounted) setCopilotBrief(buildFallbackBrief(scored));
          }
        }
      }
    })();
    return () => {
      mounted = false;
    };
  }, [runScore, showToast]);

  const activeCase = useMemo(
    () => cases.find((c) => c.case_id === activeCaseId) || cases[0] || null,
    [cases, activeCaseId]
  );

  const handleSelectScenario = async (sc: DemoScenario) => {
    setActiveScenarioId(sc.alias);
    const scored = await runScore(sc.features);
    if (scored) {
      setBriefLoading(true);
      try {
        const brief = await api.getCopilotBrief({
          tx_id: scored.tx_id,
          account_id: scored.account_id,
          source: scored.source,
          target: scored.target,
          amount: scored.amount,
          typology: scored.typology,
          risk_score: scored.risk_score,
          predicted_fraud: scored.predicted_fraud,
          held_amount: scored.held_amount,
          free_balance: scored.free_balance,
          signals: scored.signals,
        });
        setCopilotBrief(brief);
      } catch {
        setCopilotBrief(buildFallbackBrief(scored));
      } finally {
        setBriefLoading(false);
      }
    }
  };

  const handleSelectAlert = async (al: AlertItem) => {
    setActiveScenarioId(al.typology.toLowerCase());
    await runScore(al.features);
  };

  const handleGenerateBrief = async () => {
    if (!scoreResult) return;
    setBriefLoading(true);
    try {
      const brief = await api.getCopilotBrief({
        tx_id: scoreResult.tx_id,
        account_id: scoreResult.account_id,
        source: scoreResult.source,
        target: scoreResult.target,
        amount: scoreResult.amount,
        typology: scoreResult.typology,
        risk_score: scoreResult.risk_score,
        predicted_fraud: scoreResult.predicted_fraud,
        held_amount: scoreResult.held_amount,
        free_balance: scoreResult.free_balance,
        signals: scoreResult.signals,
      });
      setCopilotBrief(brief);
    } catch {
      setCopilotBrief(buildFallbackBrief(scoreResult));
    } finally {
      setBriefLoading(false);
    }
  };

  const handleFeedback = async (decision: 'CONFIRM_FRAUD' | 'FALSE_POSITIVE') => {
    if (!scoreResult) return;
    try {
      const res = await api.submitFeedback({
        tx_id: scoreResult.tx_id,
        account_id: scoreResult.account_id,
        decision,
        dominant_signal: 'graph',
      });
      setWeights(res.feedback.updated_weights);
      setRiskThreshold(res.feedback.updated_threshold);
      setAuditLog(res.audit_log);
      setFeedbackBanner(
        `Adaptive update (${res.feedback.feedback_id}): ${decision} logged. New threshold: ${res.feedback.updated_threshold}, Graph weight: ${(
          res.feedback.updated_weights.graph * 100
        ).toFixed(1)}%.`
      );
      const updatedMetrics = await api.getMetrics();
      setMetrics(updatedMetrics);
    } catch {
      const nextThreshold =
        decision === 'CONFIRM_FRAUD'
          ? Math.max(40, Number((riskThreshold - 1.5).toFixed(1)))
          : Math.min(75, Number((riskThreshold + 2.0).toFixed(1)));
      const nextGraphW =
        decision === 'CONFIRM_FRAUD'
          ? Math.min(0.55, Number((weights.graph + 0.03).toFixed(3)))
          : Math.max(0.15, Number((weights.graph - 0.03).toFixed(3)));
      const nextWeights = { ...weights, graph: nextGraphW };
      setWeights(nextWeights);
      setRiskThreshold(nextThreshold);
      setAuditLog((prev) => [
        {
          audit_id: `AUD-${String(prev.length + 1).padStart(4, '0')}`,
          day: currentDay,
          timestamp: '2026-12-04 Live IST',
          actor: 'Fraud Investigator',
          action: `FEEDBACK_${decision}`,
          case_id: scoreResult.tx_id,
          details: `Local adaptive feedback '${decision}' recorded. New threshold=${nextThreshold}.`,
          severity: 'INFO',
        },
        ...prev,
      ]);
      setFeedbackBanner(
        `Adaptive update (local): ${decision} logged. New threshold: ${nextThreshold}, Graph weight: ${(
          nextGraphW * 100
        ).toFixed(1)}%.`
      );
    }
  };

  const handleApproveHold = async () => {
    setBusy(true);
    const targetAcc = scoreResult?.account_id || activeCase?.account_id || 'ACC-1126';
    const amt = scoreResult?.held_amount || activeCase?.held_amount || 85000;
    try {
      const res = await api.createHold({
        account_id: targetAcc,
        tx_id: scoreResult?.tx_id || activeCase?.tx_id,
        amount: amt > 0 ? amt : scoreResult?.amount || 45000,
        typology: scoreResult?.typology || activeCase?.typology || 'COORDINATED_TXN',
        risk_score: scoreResult?.risk_score || activeCase?.risk_score || 91.4,
        downstream_drain: scoreResult?.downstream_drain || 0,
      });
      await refreshCasesAndAudit();
      const normCase = normalizeCase(res.case as unknown as Record<string, unknown>);
      setActiveCaseId(normCase.case_id);
      setReceipt(res.hold_receipt);
      showToast(`Surgical Lien ${normCase.case_id} approved (₹0 fee, 0 EMIs bounced).`);
    } catch {
      const newCaseId = `VY-2026-${Math.floor(850 + Math.random() * 140)}`;
      const baseCase = activeCase || FALLBACK_CASES[0];
      const created: HoldCase = {
        ...baseCase,
        case_id: newCaseId,
        account_id: targetAcc,
        tx_id: scoreResult?.tx_id || baseCase.tx_id,
        held_amount: amt,
        free_balance: scoreResult?.free_balance ?? baseCase.free_balance,
        total_balance: (scoreResult?.free_balance ?? baseCase.free_balance) + amt,
        risk_score: scoreResult?.risk_score ?? baseCase.risk_score,
        status: 'HOLD_PLACED',
        stage_label: 'Day 0 Hold',
        days_elapsed: 0,
      };
      setCases((prev) => [created, ...prev]);
      setActiveCaseId(newCaseId);
      setReceipt(buildFallbackReceipt(created));
      setAuditLog((prev) => [
        {
          audit_id: `AUD-${String(prev.length + 1).padStart(4, '0')}`,
          day: currentDay,
          timestamp: '2026-12-04 Live IST',
          actor: 'Senior Nodal Officer',
          action: 'TARGETED_HOLD_PLACED',
          case_id: newCaseId,
          details: `Approved surgical LIBR hold of ₹${amt.toLocaleString('en-IN')} on ${targetAcc}.`,
          severity: 'WARN',
        },
        ...prev,
      ]);
      showToast(`Surgical Lien ${newCaseId} approved offline (₹0 fee, 0 EMIs bounced).`);
    } finally {
      setBusy(false);
    }
  };

  const handleAdvanceClock = async (
    days: number,
    officerAction?: string,
    targetStage?: string
  ) => {
    setBusy(true);
    try {
      const res = await api.advanceHold({
        days,
        case_id: activeCase?.case_id,
        officer_action: officerAction,
        target_stage: targetStage,
      });
      const normCases = res.cases.map((c) => normalizeCase(c as unknown as Record<string, unknown>));
      setCases(normCases);
      setCurrentDay(res.current_day);
      setAuditLog(res.audit_log);
      if (res.auto_escalated_cases.length > 0) {
        showToast(
          `Day 7+ non-response: ${res.auto_escalated_cases.join(', ')} escalated to PIN-mapped Police Station.`
        );
      } else if (res.auto_released_cases && res.auto_released_cases.length > 0) {
        showToast(
          `Day-31 Auto-Release triggered for ${res.auto_released_cases.join(', ')}.`
        );
      } else if (officerAction) {
        showToast(`Officer action '${officerAction}' recorded on ${activeCase?.case_id}.`);
      } else if (targetStage) {
        showToast(`Simulated SLA stage '${targetStage}' for ${activeCase?.case_id}.`);
      }
    } catch {
      const nextDay = currentDay + days;
      const targetId = activeCase?.case_id || 'VY-2026-0842';
      let actionLabel = `SIM_CLOCK_ADVANCED_${days}D`;
      let detailMsg = `Simulation clock advanced +${days}d to Day ${nextDay}.`;
      let sev = 'INFO';

      setCurrentDay(nextDay);
      setCases((prev) =>
        prev.map((c) => {
          if (c.case_id !== targetId && targetStage) return c;
          const nextElapsed =
            targetStage === 'day0'
              ? 0
              : targetStage === 'cust7'
              ? 3
              : targetStage === 'bank7'
              ? 6
              : targetStage === 'pol30'
              ? 14
              : targetStage === 'rel31'
              ? 31
              : Math.max(0, c.days_elapsed + days);

          let nextStatus = c.status;
          let nextStage = c.stage_label;
          let nextHeld = c.held_amount;
          let nextFree = c.free_balance;
          let nextNcrp = c.ncrp_packet;

          if (officerAction === 'approve_release' || targetStage === 'rel31' || nextElapsed >= 31) {
            nextStatus = 'CLEARED';
            nextStage = nextElapsed >= 31 ? 'Day-31 Auto-Release' : 'Cleared';
            nextFree = c.total_balance;
            nextHeld = 0;
            actionLabel = nextElapsed >= 31 ? 'AUTO_RELEASE_DAY31' : 'OFFICER_APPROVED_RELEASE';
            detailMsg = `${c.case_id} cleared on Day ${nextElapsed}; full ₹${nextFree.toLocaleString('en-IN')} unlocked.`;
          } else if (
            officerAction === 'escalate_police' ||
            targetStage === 'pol30' ||
            (c.status === 'HOLD_PLACED' && nextElapsed >= 7)
          ) {
            nextStatus = 'POLICE_ESCALATED';
            nextStage = '30-Day Police';
            nextNcrp = c.ncrp_packet || {
              ncrp_ack_id: `NCRP-CFCFRMS-${c.case_id.slice(-4)}9A`,
              fiu_str_ref: `FIU-IND-STR-2026-${c.case_id.slice(-4)}`,
              trigger_reason: 'Day 7+ non-response / SLA escalation.',
              escalated_day: nextDay,
              escalated_at: '2026-12-04 Live IST',
              circular_clause: 'RBI/2026-27/311–316 §4.2',
              jurisdictional_police_station: c.police_jurisdiction.police_station,
              cyber_crime_cell: c.police_jurisdiction.cyber_cell,
              station_code: c.police_jurisdiction.station_code,
              pin_code: c.pin_code,
              held_amount_inr: c.held_amount,
              free_clean_balance_inr: c.free_balance,
              downstream_drain_inr: c.downstream_drain,
            };
            actionLabel = 'AUTO_POLICE_ESCALATION_DAY7';
            detailMsg = `Day ${nextElapsed} escalation routed to ${c.police_jurisdiction.police_station}.`;
            sev = 'CRITICAL';
          } else if (targetStage === 'bank7') {
            nextStatus = 'PROOF_SUBMITTED';
            nextStage = '7-Day Bank';
            actionLabel = 'SLA_STAGE_BANK7';
            detailMsg = `Simulated stage '7-Day Bank' (Day ${nextElapsed}).`;
          } else if (targetStage === 'cust7') {
            nextStatus = 'HOLD_PLACED';
            nextStage = '7-Day Customer';
            actionLabel = 'SLA_STAGE_CUST7';
            detailMsg = `Simulated stage '7-Day Customer' (Day ${nextElapsed}).`;
          } else if (targetStage === 'day0') {
            nextStatus = 'HOLD_PLACED';
            nextStage = 'Day 0 Hold';
            actionLabel = 'SLA_STAGE_DAY0';
            detailMsg = `Simulated stage 'Day 0 Hold'.`;
          }

          return {
            ...c,
            days_elapsed: nextElapsed,
            status: nextStatus,
            stage_label: nextStage,
            held_amount: nextHeld,
            free_balance: nextFree,
            ncrp_packet: nextNcrp,
          };
        })
      );
      setAuditLog((prev) => [
        {
          audit_id: `AUD-${String(prev.length + 1).padStart(4, '0')}`,
          day: nextDay,
          timestamp: '2026-12-04 Live IST',
          actor: 'Vyuham 7+7+30 SLA Engine',
          action: actionLabel,
          case_id: targetId,
          details: detailMsg,
          severity: sev,
        },
        ...prev,
      ]);
      showToast(detailMsg);
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitProof = async (payload: {
    doc_type: string;
    filename: string;
    explanation: string;
    voice_transcript: string;
  }) => {
    setBusy(true);
    try {
      const res = await api.submitProof({
        case_id: activeCase?.case_id,
        ...payload,
      });
      await refreshCasesAndAudit();
      const rec = await api.getReceipt(res.case.case_id);
      setReceipt(rec);
      showToast(`Proof submitted for ${res.case.case_id} (${res.case.proof?.sha256_ref}).`);
    } catch {
      if (activeCase) {
        const proofRef = `DOC-${activeCase.case_id.replace(/[^A-Z0-9]/g, '')}9F2A`;
        const updatedCase: HoldCase = {
          ...activeCase,
          status: 'PROOF_SUBMITTED',
          stage_label: '7-Day Bank',
          proof: {
            doc_type: payload.doc_type,
            filename: payload.filename || 'source_of_funds_proof.pdf',
            explanation: payload.explanation,
            voice_transcript: payload.voice_transcript,
            sha256_ref: proofRef,
            submitted_day: currentDay,
            submitted_at: '2026-12-04 Live IST',
          },
        };
        setCases((prev) => prev.map((c) => (c.case_id === activeCase.case_id ? updatedCase : c)));
        setReceipt(buildFallbackReceipt(updatedCase));
        setAuditLog((prev) => [
          {
            audit_id: `AUD-${String(prev.length + 1).padStart(4, '0')}`,
            day: currentDay,
            timestamp: '2026-12-04 Live IST',
            actor: `Customer (${activeCase.account_id})`,
            action: 'PROOF_SUBMITTED',
            case_id: activeCase.case_id,
            details: `Submitted ${payload.doc_type} (${proofRef}) via Customer Clarity Portal.`,
            severity: 'INFO',
          },
          ...prev,
        ]);
        showToast(`Proof submitted for ${activeCase.case_id} (${proofRef}).`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleViewReceipt = async () => {
    if (!activeCase) return;
    setBusy(true);
    try {
      const rec = await api.getReceipt(activeCase.case_id);
      setReceipt(rec);
    } catch {
      setReceipt(buildFallbackReceipt(activeCase));
    } finally {
      setBusy(false);
    }
  };

  const handleAskQuestion = async (question: string, overrideLang?: 'en-IN' | 'ta-IN') => {
    const q = question.trim();
    if (!q) return;
    const useLang = overrideLang || lang;
    setChatMessages((prev) => [...prev, { role: 'user', text: q, lang: useLang }]);

    const caseId = activeCase?.case_id || 'VY-2026-0842';
    const held = activeCase?.held_amount ?? scoreResult?.held_amount ?? 85000;
    const free = activeCase?.free_balance ?? scoreResult?.free_balance ?? 54000;
    const station =
      activeCase?.nearest_police_station ??
      scoreResult?.nearest_police_station ??
      'Velachery J-7 Police Station';
    const daysEl = activeCase?.days_elapsed ?? 0;

    let answerText = '';
    let sourceTag = 'gemini-3.8-flash';
    try {
      const res = await api.askCopilot({
        question: q,
        case_id: activeCase?.case_id,
        lang: useLang,
        context: {
          case_id: caseId,
          held_amount: held,
          free_balance: free,
          police_station: station,
          days_elapsed: daysEl,
        },
      });
      answerText = res.answer;
      sourceTag = res.source || 'gemini-3.8-flash';
    } catch {
      sourceTag = 'offline_fallback';
      if (useLang.startsWith('ta')) {
        answerText = `${caseId} தொடர்பாக: சர்ச்சைக்குரிய ₹${held.toLocaleString('en-IN')} மட்டுமே தற்காலிக கட்டணமில்லா நிறுத்தத்தில் உள்ளது. உங்கள் சுத்தமான இருப்பு ₹${free.toLocaleString('en-IN')} வாடகை, மளிகை மற்றும் EMI-க்கு தடையின்றி பயன்படுத்தலாம். 7 நாட்களுக்குள் ஆதாரம் சமர்ப்பிக்கவும்.`;
      } else {
        answerText = `Under RBI/2026-27/311–316 for ${caseId}, only ₹${held.toLocaleString('en-IN')} is on a ₹0-fee targeted hold. Your clean balance of ₹${free.toLocaleString('en-IN')} stays 100% spendable for rent, groceries, and EMIs (7-day proof window, routed to ${station} only on non-response).`;
      }
    }

    setChatMessages((prev) => [
      ...prev,
      { role: 'assistant', text: answerText, lang: useLang, source: sourceTag },
    ]);
    setAssistantBanner(answerText);
    if (autoSpeak) {
      speakGuidance(answerText, useLang, useLang === 'ta-IN' ? 0.9 : 0.96, 1.0);
    }
  };

  const handlePromptSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!promptInput.trim()) return;
    const q = promptInput;
    setPromptInput('');
    handleAskQuestion(q);
  };

  return (
    <div lang="en-IN" className="flex min-h-screen bg-[#FAF9F6] text-[#1A2433]">
      <a
        href="#main-workspace"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-[#1D3754] focus:px-3.5 focus:py-2 focus:text-xs focus:font-semibold focus:text-white focus:shadow-lg"
      >
        Skip to main workspace
      </a>
      {/* Left Sidebar (Warm Ivory) */}
      {sidebarOpen && (
        <aside className="hidden w-[264px] shrink-0 flex-col border-r border-[#E7E3DA] bg-[#F7F5F0] lg:flex">
          {/* Brand Header */}
          <div className="flex items-center gap-3 px-4 pt-5 pb-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#1D3754] text-[#D6B26B] shadow-sm">
              <Landmark className="h-5 w-5" />
            </div>
            <div>
              <div className="font-serif text-lg font-semibold leading-tight text-[#1A2433]">
                Vyuham
              </div>
              <div className="text-[10px] font-medium tracking-[0.12em] text-slate-500 uppercase">
                Regulatory Case Workspace
              </div>
            </div>
          </div>

          {/* New Assessment Button */}
          <div className="px-4 pb-4">
            <button
              onClick={() => {
                if (scenarios[0]) handleSelectScenario(scenarios[0]);
                setPortal('investigator');
                setAssistantBanner(null);
              }}
              className="flex w-full items-center gap-2 rounded-xl border border-[#E5E0D5] bg-white px-3.5 py-2.5 text-xs font-medium text-[#1A2433] shadow-sm transition hover:border-[#C9A45C]"
            >
              <Plus className="h-3.5 w-3.5 text-slate-600" />
              <span>New case review</span>
            </button>
          </div>

          {/* Case Workspace Links */}
          <div className="px-4 pb-4">
            <div className="px-2 pb-1.5 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
              Case Workspace
            </div>
            <nav aria-label="Case workspace navigation" className="space-y-1">
              {[
                { id: 'investigator' as PortalTab, label: 'Investigator', icon: Shield },
                { id: 'compliance' as PortalTab, label: 'Bank Compliance', icon: Scale },
                { id: 'customer' as PortalTab, label: 'Customer Clarity', icon: UserCheck },
              ].map((item) => {
                const Icon = item.icon;
                const active = portal === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => setPortal(item.id)}
                    className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition ${
                      active
                        ? 'bg-[#E8EEF5] text-[#1D3754]'
                        : 'text-slate-600 hover:bg-white/70 hover:text-[#1A2433]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      {item.label}
                    </span>
                    {active && <span className="h-1.5 w-1.5 rounded-full bg-[#1D3754]" aria-hidden="true" />}
                  </button>
                );
              })}

              <button
                onClick={() => setLegalOpen(true)}
                className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium text-slate-600 transition hover:bg-white/70 hover:text-[#1A2433]"
              >
                <span className="flex items-center gap-2.5">
                  <BookOpen className="h-3.5 w-3.5" />
                  Legal reference
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 text-slate-400" />
              </button>
            </nav>
          </div>

          {/* Sample Cases List */}
          <div className="vyuham-scroll flex-1 overflow-y-auto px-4">
            <div className="flex items-center justify-between px-2 pb-2 text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
              <span>Sample Cases ({String(cases.length).padStart(2, '0')})</span>
            </div>
            <div className="space-y-1.5">
              {cases.map((c) => {
                const active = activeCase?.case_id === c.case_id;
                return (
                  <button
                    key={c.case_id}
                    onClick={() => setActiveCaseId(c.case_id)}
                    className={`flex w-full items-start gap-2.5 rounded-xl px-3 py-2.5 text-left transition ${
                      active
                        ? 'border border-[#E3D4B8] bg-[#F4EBDD] shadow-sm'
                        : 'hover:bg-white/70'
                    }`}
                  >
                    <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-mono text-xs font-semibold text-[#1A2433]">
                        {c.case_id}
                      </div>
                      <div className="truncate text-[11px] text-slate-500">
                        {c.stage_label || c.status.replace('_', ' ')} · Day {c.days_elapsed}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Sidebar Footer */}
          <div className="border-t border-[#E7E3DA] p-4 space-y-2.5">
            <p className="text-[11px] italic text-slate-500">
              Review with care. Protect with purpose.
            </p>
            <div className="flex items-center gap-2">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#1D3754] text-[10px] font-semibold text-white">
                TA
              </span>
              <div className="text-[11px]">
                <div className="font-semibold text-[#1A2433]">Team Athena</div>
                <div className="text-[10px] text-slate-500">COC-140 · PS-FIN-03</div>
              </div>
            </div>
          </div>
        </aside>
      )}

      {/* Main Content Area */}
      <div className="relative flex min-w-0 flex-1 flex-col">
        {/* Top Metadata Strip */}
        <div className="flex items-center justify-between border-b border-[#EFECE4] bg-[#FAF9F6] px-5 py-1.5 text-[11px] text-slate-500">
          <span>Team Athena / COC-140 · PS-FIN-03</span>
          <span>
            Independent academic project · {lang === 'ta-IN' ? 'தமிழ் (ta-IN)' : 'English (en-IN)'}
          </span>
        </div>

        {/* Institutional Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 bg-white px-5 py-3.5 border-b border-[#E7E3DA]">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label="Toggle sidebar"
              className="rounded-lg border border-[#E7E3DA] p-1.5 text-slate-600 hover:bg-[#FAF9F6]"
            >
              <PanelLeft className="h-4 w-4" />
            </button>

            <div className="flex h-10 w-10 items-center justify-center rounded-full border border-[#D6B26B] bg-[#FBF7EE] text-[#1D3754]">
              <Landmark className="h-5 w-5" />
            </div>

            <div>
              <div lang="hi" className="text-[10px] text-slate-500">व्युहम् · बैंकिंग अनुपालन</div>
              <div className="font-serif text-xl font-semibold leading-none text-[#1A2433]">
                Vyuham
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                RBI Legal Reference &amp; Case Review
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {authUser ? (
              <div className="inline-flex items-center gap-2 rounded-xl border border-[#E2DDD2] bg-[#FAF9F6] px-3 py-1.5 text-xs text-[#1A2433]">
                <span className="h-2 w-2 rounded-full bg-emerald-600" />
                <span className="max-w-[160px] truncate font-medium">
                  {authUser.displayName || authUser.email || 'Officer'}
                </span>
                <button
                  onClick={() => signOut(auth)}
                  title="Sign out"
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E2DDD2] bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:text-rose-700"
                >
                  <LogOut className="h-3 w-3" />
                  Sign out
                </button>
              </div>
            ) : (
              <span className="hidden items-center gap-1.5 text-xs text-slate-500 sm:inline-flex">
                <span className="h-1.5 w-1.5 rounded-full bg-[#1D3754]" />
                {portal === 'customer' ? 'Public Customer Portal' : 'Officer Sign-In Required'}
              </span>
            )}
            <button
              onClick={() => setLegalOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-[#E2DDD2] bg-white px-3.5 py-2 text-xs font-medium text-[#1A2433] shadow-sm transition hover:border-[#1D3754]"
            >
              <Scale className="h-3.5 w-3.5 text-[#1D3754]" />
              <span>RBI Rules &amp; Legal Reference</span>
              <ArrowUpRight className="h-3.5 w-3.5 text-slate-400" />
            </button>
          </div>
        </header>

        {/* Gold Regulatory Ribbon */}
        <div className="flex flex-wrap items-center justify-between gap-2 bg-[#D6B26B] px-5 py-2 text-xs font-medium text-[#1A2433]">
          <div className="flex items-center gap-5">
            <span>Case workspace</span>
            <span>RBI directions</span>
            <span>Legal framework</span>
          </div>
          <span className="text-[11px] opacity-90">
            Customer protection &amp; regulatory diligence
          </span>
        </div>

        {/* Active Case & Portal Switcher Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E7E3DA] bg-white px-5 py-2.5">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 text-xs">
              <label htmlFor="active-case-select" className="text-slate-600">
                Active case
              </label>
              <select
                id="active-case-select"
                aria-label="Select active case"
                value={activeCase?.case_id || ''}
                onChange={(e) => setActiveCaseId(e.target.value)}
                className="rounded-lg border border-[#E7E3DA] bg-[#FAF9F6] px-2.5 py-1 font-mono text-xs font-semibold text-[#1A2433] focus:outline-none"
              >
                {cases.map((c) => (
                  <option key={c.case_id} value={c.case_id}>
                    {c.case_id}
                  </option>
                ))}
              </select>
            </div>

            {/* 3-View shadcn/ui Tabs Switcher */}
            <Tabs value={portal} onValueChange={(v) => setPortal(v as PortalTab)}>
              <TabsList role="tablist" aria-label="Vyuham workspaces">
                <TabsTrigger value="investigator" role="tab" aria-selected={portal === 'investigator'}>
                  1. Investigator
                </TabsTrigger>
                <TabsTrigger value="compliance" role="tab" aria-selected={portal === 'compliance'}>
                  2. Bank Compliance
                </TabsTrigger>
                <TabsTrigger value="customer" role="tab" aria-selected={portal === 'customer'}>
                  3. Customer Clarity
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </div>

          {activeCase && (
            <span className="inline-flex items-center gap-2 rounded-full border border-[#E7E3DA] bg-[#FAF9F6] px-3 py-1 text-xs text-slate-600">
              <span className="h-1.5 w-1.5 rounded-full bg-[#1D3754]" />
              <span>
                {activeCase.stage_label || activeCase.status} / Day {activeCase.days_elapsed}
              </span>
            </span>
          )}
        </div>

        {/* Scrollable Workspace Body */}
        <main
          id="main-workspace"
          tabIndex={-1}
          lang="en-IN"
          className="vyuham-scroll flex-1 overflow-y-auto px-5 py-6 pb-36 focus:outline-none"
        >
          <div className="mx-auto max-w-6xl space-y-5">
            {/* Calm Institutional Hero Header */}
            <div className="rounded-2xl border border-[#E7E3DA] bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#1D3754] px-3.5 py-1.5 text-xs text-white">
                <span className="inline-flex items-center gap-2 font-medium">
                  <Landmark className="h-3.5 w-3.5 text-[#D6B26B]" />
                  RBI-guided case review
                </span>
                <span className="text-[11px] text-slate-300">
                  Vyuham / MicroLien (PS-FIN-03)
                </span>
              </div>

              <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h1 className="font-serif text-3xl font-semibold tracking-tight text-[#1A2433]">
                    Banking compliance. Customer protection.
                  </h1>
                  <p className="mt-1 text-sm text-slate-600">
                    Review the active case against RBI directions, statutory timelines, and
                    surgical hold safeguards.
                  </p>
                </div>

                {/* Quick Portal Jump Cards */}
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => setPortal('investigator')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#E7E3DA] bg-[#FAF9F6] px-3 py-2 text-xs font-medium text-[#1A2433] hover:border-[#1D3754]"
                  >
                    <ShieldCheck className="h-3.5 w-3.5 text-[#1D3754]" />
                    Review this case
                  </button>
                  <button
                    onClick={() => setLegalOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#E7E3DA] bg-[#FAF9F6] px-3 py-2 text-xs font-medium text-[#1A2433] hover:border-[#1D3754]"
                  >
                    <Scale className="h-3.5 w-3.5 text-[#1D3754]" />
                    RBI rules &amp; safeguards
                  </button>
                </div>
              </div>
            </div>

            {toast && (
              <div
                role="status"
                aria-live="polite"
                className="rounded-xl border border-[#1D3754]/20 bg-[#EEF2F7] px-4 py-2.5 text-xs font-medium text-[#1D3754]"
              >
                {toast}
              </div>
            )}

            {/* Active Portal View */}
            {(portal === 'investigator' || portal === 'compliance') && authReady && !authUser && (
              <InvestigatorAuthGate
                targetPortalLabel={
                  portal === 'investigator'
                    ? '1. Investigator Forensics'
                    : '2. Bank Compliance & Police Escalation'
                }
                onSwitchToCustomer={() => setPortal('customer')}
              />
            )}

            {portal === 'investigator' && authUser && (
              <InvestigatorView
                scenarios={scenarios}
                activeScenarioId={activeScenarioId}
                onSelectScenario={handleSelectScenario}
                alerts={alerts}
                onSelectAlert={handleSelectAlert}
                scoreResult={scoreResult}
                scoringLoading={scoringLoading}
                copilotBrief={copilotBrief}
                briefLoading={briefLoading}
                onGenerateBrief={handleGenerateBrief}
                onFeedback={handleFeedback}
                feedbackBanner={feedbackBanner}
                weights={weights}
                riskThreshold={riskThreshold}
                monitoredAccountsCount={metrics?.dataset_summary?.total_accounts ?? 150}
                totalTransactionsCount={metrics?.dataset_summary?.total_transactions ?? 8900}
                onSendToCompliance={() => setPortal('compliance')}
              />
            )}

            {portal === 'compliance' && authUser && (
              <ComplianceView
                activeCase={activeCase}
                scoreResult={scoreResult}
                currentDay={currentDay}
                auditLog={auditLog}
                metrics={metrics}
                onApproveHold={handleApproveHold}
                onAdvanceClock={handleAdvanceClock}
                onRefreshMetrics={async () => {
                  try {
                    const m = await api.getMetrics();
                    setMetrics(m);
                  } catch {
                    // keep fallback metrics
                  }
                }}
                busy={busy}
              />
            )}

            {portal === 'customer' && (
              <CustomerClarityView
                activeCase={activeCase}
                cases={cases}
                onSelectCaseId={setActiveCaseId}
                scoreResult={scoreResult}
                copilotBrief={copilotBrief}
                lang={lang}
                onToggleLang={setLang}
                autoSpeak={autoSpeak}
                onToggleAutoSpeak={setAutoSpeak}
                chatMessages={chatMessages}
                onAskQuestion={handleAskQuestion}
                onSubmitProof={handleSubmitProof}
                onViewReceipt={handleViewReceipt}
                receipt={receipt}
                busy={busy}
              />
            )}
          </div>
        </main>

        {/* Floating Language Toggle (文A) */}
        <button
          onClick={() => setLang((l) => (l === 'en-IN' ? 'ta-IN' : 'en-IN'))}
          title="Toggle English / Tamil"
          className="fixed right-4 top-48 z-30 flex h-10 w-10 items-center justify-center rounded-full border border-[#E7E3DA] bg-white text-[#1D3754] shadow-md transition hover:bg-[#FAF9F6]"
        >
          <Languages className="h-4 w-4" />
        </button>

        {/* Bottom ChatGPT-Style Prompt Bar */}
        <div className="pointer-events-none fixed bottom-0 left-0 right-0 z-20 lg:left-[264px]">
          <div className="mx-auto max-w-4xl px-5 pb-3 pt-6 bg-gradient-to-t from-[#FAF9F6] via-[#FAF9F6]/95 to-transparent">
            {assistantBanner && (
              <div
                role="status"
                aria-live="polite"
                className="pointer-events-auto mb-2 flex items-start justify-between gap-3 rounded-xl border border-[#D4DCE8] bg-white px-4 py-2.5 text-xs text-[#1A2433] shadow-sm"
              >
                <p className="leading-relaxed">{assistantBanner}</p>
                <button
                  type="button"
                  onClick={() => setAssistantBanner(null)}
                  className="text-[11px] font-medium text-slate-600 hover:text-slate-900"
                >
                  Dismiss
                </button>
              </div>
            )}

            <form
              onSubmit={handlePromptSubmit}
              className="pointer-events-auto rounded-2xl border border-[#E2DDD2] bg-white p-3 shadow-sm"
            >
              <input
                type="text"
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                aria-label="Ask about this case or an RBI safeguard"
                placeholder="Ask about this case or an RBI safeguard..."
                className="w-full bg-transparent text-sm text-[#1A2433] placeholder-slate-500 focus:outline-none"
              />
              <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5" />
                  <span className="font-mono font-medium text-[#1A2433]">
                    {activeCase?.case_id || 'VY-2026-0842'}
                  </span>
                  <span>· Sample case</span>
                </span>
                <div className="flex items-center gap-3">
                  <span className="inline-flex items-center gap-1 text-slate-500">
                    <Check className="h-3 w-3 text-[#1D3754]" />
                    Case context included
                  </span>
                  <button
                    type="submit"
                    aria-label="Send question"
                    className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#8599B2] text-white transition hover:bg-[#1D3754]"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </form>

            <div className="pointer-events-auto mt-1.5 flex items-center justify-between px-1 text-[10px] text-slate-600">
              <span>Independent project · Not affiliated with RBI · Not legal advice.</span>
              <button
                onClick={() => setLegalOpen(true)}
                className="inline-flex items-center gap-1 text-slate-600 hover:text-[#1D3754]"
              >
                <BookOpen className="h-3 w-3" />
                RBI Rules &amp; Legal Reference
                <ArrowUpRight className="h-3 w-3" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* RBI Rules & Legal Reference Modal/Drawer */}
      <RbiLegalModal
        open={legalOpen}
        onClose={() => setLegalOpen(false)}
        activeCase={activeCase}
      />
    </div>
  );
}

export default App;
