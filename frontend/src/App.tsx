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
  Scale,
  ShieldCheck,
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
  advanceOfflineClock,
  applyOfflineFeedback,
  buildOfflineCopilotAnswer,
  createOfflineHold,
  submitOfflineProof,
  toCopilotBriefPayload,
} from './lib/offlineCaseEngine';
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
import { WorkspaceSidebar } from './components/WorkspaceSidebar';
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
            const brief = await api.getCopilotBrief(toCopilotBriefPayload(scored));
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
        setCopilotBrief(await api.getCopilotBrief(toCopilotBriefPayload(scored)));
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
      setCopilotBrief(await api.getCopilotBrief(toCopilotBriefPayload(scoreResult)));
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
      setMetrics(await api.getMetrics());
    } catch {
      const offline = applyOfflineFeedback({
        decision,
        txId: scoreResult.tx_id,
        currentDay,
        riskThreshold,
        weights,
      });
      setWeights(offline.nextWeights);
      setRiskThreshold(offline.nextThreshold);
      setAuditLog((prev) => [
        { audit_id: `AUD-${String(prev.length + 1).padStart(4, '0')}`, ...offline.auditEntry },
        ...prev,
      ]);
      setFeedbackBanner(offline.banner);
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
      const offline = createOfflineHold({ activeCase, scoreResult, currentDay });
      setCases((prev) => [offline.createdCase, ...prev]);
      setActiveCaseId(offline.createdCase.case_id);
      setReceipt(offline.receipt);
      setAuditLog((prev) => [
        { audit_id: `AUD-${String(prev.length + 1).padStart(4, '0')}`, ...offline.auditEntry },
        ...prev,
      ]);
      showToast(`Surgical Lien ${offline.createdCase.case_id} approved offline (₹0 fee, 0 EMIs bounced).`);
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
        showToast(`Day-31 Auto-Release triggered for ${res.auto_released_cases.join(', ')}.`);
      } else if (officerAction) {
        showToast(`Officer action '${officerAction}' recorded on ${activeCase?.case_id}.`);
      } else if (targetStage) {
        showToast(`Simulated SLA stage '${targetStage}' for ${activeCase?.case_id}.`);
      }
    } catch {
      const offline = advanceOfflineClock({
        cases,
        activeCaseId: activeCase?.case_id || 'VY-2026-0842',
        currentDay,
        days,
        officerAction,
        targetStage,
      });
      setCurrentDay(offline.nextDay);
      setCases(offline.updatedCases);
      setAuditLog((prev) => [
        { audit_id: `AUD-${String(prev.length + 1).padStart(4, '0')}`, ...offline.auditEntry },
        ...prev,
      ]);
      showToast(offline.toastMessage);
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
      const res = await api.submitProof({ case_id: activeCase?.case_id, ...payload });
      await refreshCasesAndAudit();
      setReceipt(await api.getReceipt(res.case.case_id));
      showToast(`Proof submitted for ${res.case.case_id} (${res.case.proof?.sha256_ref}).`);
    } catch {
      if (activeCase) {
        const offline = submitOfflineProof({ activeCase, currentDay, payload });
        setCases((prev) => prev.map((c) => (c.case_id === activeCase.case_id ? offline.updatedCase : c)));
        setReceipt(offline.receipt);
        setAuditLog((prev) => [
          { audit_id: `AUD-${String(prev.length + 1).padStart(4, '0')}`, ...offline.auditEntry },
          ...prev,
        ]);
        showToast(`Proof submitted for ${activeCase.case_id} (${offline.proofRef}).`);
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
      answerText = buildOfflineCopilotAnswer({
        caseId,
        heldAmount: held,
        freeBalance: free,
        policeStation: station,
        lang: useLang,
      });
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
        <WorkspaceSidebar
          portal={portal}
          cases={cases}
          activeCaseId={activeCase?.case_id || ''}
          onNewCaseReview={() => {
            if (scenarios[0]) handleSelectScenario(scenarios[0]);
            setPortal('investigator');
            setAssistantBanner(null);
          }}
          onSelectPortal={setPortal}
          onOpenLegal={() => setLegalOpen(true)}
          onSelectCaseId={setActiveCaseId}
        />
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
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label="Toggle sidebar"
              aria-expanded={sidebarOpen}
              aria-controls="workspace-sidebar"
              className="rounded-lg border border-[#E7E3DA] p-1.5 text-slate-600 hover:bg-[#FAF9F6]"
            >
              <PanelLeft className="h-4 w-4" aria-hidden="true" />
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
