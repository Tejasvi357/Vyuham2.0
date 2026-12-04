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
import { auth, onAuthStateChanged, signOut, type User } from './firebase';
import { InvestigatorAuthGate } from './components/InvestigatorAuthGate';
import { RbiLegalModal } from './components/RbiLegalModal';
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

  const [scenarios, setScenarios] = useState<DemoScenario[]>([]);
  const [activeScenarioId, setActiveScenarioId] = useState<string>('mule_ring');
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [scoreResult, setScoreResult] = useState<ScoreResponse | null>(null);
  const [scoringLoading, setScoringLoading] = useState(false);

  const [copilotBrief, setCopilotBrief] = useState<CopilotBriefResponse | null>(null);
  const [briefLoading, setBriefLoading] = useState(false);

  const [cases, setCases] = useState<HoldCase[]>([]);
  const [activeCaseId, setActiveCaseId] = useState<string>('VY-2026-0842');
  const [currentDay, setCurrentDay] = useState<number>(0);
  const [auditLog, setAuditLog] = useState<AuditEntry[]>([]);
  const [weights, setWeights] = useState<Record<string, number>>({
    behavioral: 0.32,
    anomaly: 0.33,
    graph: 0.35,
  });
  const [riskThreshold, setRiskThreshold] = useState<number>(50);
  const [metrics, setMetrics] = useState<MetricsResponse | null>(null);
  const [receipt, setReceipt] = useState<ReceiptResponse | null>(null);

  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [promptInput, setPromptInput] = useState('');
  const [chatMessages, setChatMessages] = useState<
    Array<{ role: 'user' | 'assistant'; text: string; lang?: string }>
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
    setCases(res.cases);
    setCurrentDay(res.current_day);
    setAuditLog(res.audit_log);
    setWeights(res.weights);
    setRiskThreshold(res.risk_threshold);
    return res.cases;
  }, []);

  const runScore = useCallback(async (features: DemoScenario['features']) => {
    setScoringLoading(true);
    setFeedbackBanner(null);
    try {
      const scored = await api.scoreTransaction(features);
      setScoreResult(scored);
      setCopilotBrief(null);
      return scored;
    } finally {
      setScoringLoading(false);
    }
  }, []);

  // Initial load
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [scRes, alRes, casesRes, metRes] = await Promise.all([
          api.getScenarios(),
          api.getAlerts(15),
          api.getCases(),
          api.getMetrics(),
        ]);
        if (!mounted) return;
        setScenarios(scRes.scenarios);
        setAlerts(alRes.alerts);
        setCases(casesRes.cases);
        setCurrentDay(casesRes.current_day);
        setAuditLog(casesRes.audit_log);
        setWeights(casesRes.weights);
        setRiskThreshold(casesRes.risk_threshold);
        setMetrics(metRes);

        if (casesRes.cases.length > 0) {
          setActiveCaseId(casesRes.cases[0].case_id);
        }
        if (scRes.scenarios.length > 0) {
          const first = scRes.scenarios[0];
          setActiveScenarioId(first.alias);
          const scored = await runScore(first.features);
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
              // ignore brief error on initial load
            }
          }
        }
      } catch (err) {
        showToast(
          `Backend connection notice: ${err instanceof Error ? err.message : 'Unable to reach :8000'}`
        );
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
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Feedback error');
    }
  };

  const handleApproveHold = async () => {
    setBusy(true);
    try {
      const targetAcc = scoreResult?.account_id || activeCase?.account_id || 'ACC-1126';
      const amt = scoreResult?.held_amount || activeCase?.held_amount || 85000;
      const res = await api.createHold({
        account_id: targetAcc,
        tx_id: scoreResult?.tx_id || activeCase?.tx_id,
        amount: amt > 0 ? amt : scoreResult?.amount || 45000,
        typology: scoreResult?.typology || activeCase?.typology || 'COORDINATED_TXN',
        risk_score: scoreResult?.risk_score || activeCase?.risk_score || 95,
        downstream_drain: scoreResult?.downstream_drain || 0,
      });
      await refreshCasesAndAudit();
      setActiveCaseId(res.case.case_id);
      setReceipt(res.hold_receipt);
      showToast(`Surgical Lien ${res.case.case_id} approved (₹0 fee, 0 EMIs bounced).`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to create hold');
    } finally {
      setBusy(false);
    }
  };

  const handleAdvanceClock = async (days: number, officerAction?: string) => {
    setBusy(true);
    try {
      const res = await api.advanceHold({
        days,
        case_id: activeCase?.case_id,
        officer_action: officerAction,
      });
      setCases(res.cases);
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
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Clock advance error');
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
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Proof submission error');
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
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Receipt fetch error');
    } finally {
      setBusy(false);
    }
  };

  const handleAskQuestion = async (question: string, overrideLang?: 'en-IN' | 'ta-IN') => {
    const q = question.trim();
    if (!q) return;
    const useLang = overrideLang || lang;
    setChatMessages((prev) => [...prev, { role: 'user', text: q, lang: useLang }]);
    try {
      const res = await api.askCopilot({
        question: q,
        case_id: activeCase?.case_id,
        lang: useLang,
        context: {
          case_id: activeCase?.case_id,
          held_amount: activeCase?.held_amount ?? scoreResult?.held_amount ?? 0,
          free_balance: activeCase?.free_balance ?? scoreResult?.free_balance ?? 0,
          police_station:
            activeCase?.nearest_police_station ?? scoreResult?.nearest_police_station ?? '',
          days_elapsed: activeCase?.days_elapsed ?? 0,
        },
      });
      setChatMessages((prev) => [...prev, { role: 'assistant', text: res.answer, lang: useLang }]);
      setAssistantBanner(res.answer);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Assistant error');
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
    <div className="flex min-h-screen bg-[#FAF9F6] text-[#1A2433]">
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
            <nav className="space-y-1">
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
                    onClick={() => setPortal(item.id)}
                    className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition ${
                      active
                        ? 'bg-[#E8EEF5] text-[#1D3754]'
                        : 'text-slate-600 hover:bg-white/70 hover:text-[#1A2433]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-3.5 w-3.5" />
                      {item.label}
                    </span>
                    {active && <span className="h-1.5 w-1.5 rounded-full bg-[#1D3754]" />}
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
            <div className="flex items-center justify-between px-2 pb-2 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
              <span>Sample Cases</span>
              <span className="font-mono">{String(cases.length).padStart(2, '0')}</span>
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
              <div className="text-[10px] text-slate-500">व्युहम् · बैंकिंग अनुपालन</div>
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
              <span className="text-slate-500">Active case</span>
              <select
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

            {/* 3-View Pill Switcher */}
            <div className="inline-flex rounded-xl border border-[#E7E3DA] bg-[#FAF9F6] p-1 text-xs">
              {[
                { id: 'investigator' as PortalTab, label: '1. Investigator' },
                { id: 'compliance' as PortalTab, label: '2. Bank Compliance' },
                { id: 'customer' as PortalTab, label: '3. Customer Clarity' },
              ].map((t) => (
                <button
                  key={t.id}
                  onClick={() => setPortal(t.id)}
                  className={`rounded-lg px-3 py-1 font-medium transition ${
                    portal === t.id
                      ? 'bg-[#1D3754] text-white shadow-sm'
                      : 'text-slate-600 hover:text-[#1A2433]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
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
        <main className="vyuham-scroll flex-1 overflow-y-auto px-5 py-6 pb-36">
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
              <div className="rounded-xl border border-[#1D3754]/20 bg-[#EEF2F7] px-4 py-2.5 text-xs font-medium text-[#1D3754]">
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
                  const m = await api.getMetrics();
                  setMetrics(m);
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
              <div className="pointer-events-auto mb-2 flex items-start justify-between gap-3 rounded-xl border border-[#D4DCE8] bg-white px-4 py-2.5 text-xs text-[#1A2433] shadow-sm">
                <p className="leading-relaxed">{assistantBanner}</p>
                <button
                  onClick={() => setAssistantBanner(null)}
                  className="text-[11px] font-medium text-slate-400 hover:text-slate-700"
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
                placeholder="Ask about this case or an RBI safeguard..."
                className="w-full bg-transparent text-sm text-[#1A2433] placeholder-slate-400 focus:outline-none"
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

            <div className="pointer-events-auto mt-1.5 flex items-center justify-between px-1 text-[10px] text-slate-400">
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
