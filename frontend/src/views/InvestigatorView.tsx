import React, { useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Download,
  FileText,
  Landmark,
  Play,
  ShieldCheck,
  Sparkles,
  Store,
  UserCheck,
  Users,
  Volume2,
  VolumeX,
  Wallet,
  XCircle,
} from 'lucide-react';
import { ConnectionGraph } from '../components/ConnectionGraph';
import { OrbitLedger3D } from '../components/OrbitLedger3D';
import { TiltGlassCard } from '../components/TiltGlassCard';
import { AnimatedBeam } from '../components/magicui/animated-beam';
import { AnimatedCircularProgressBar } from '../components/magicui/animated-circular-progress-bar';
import { AnimatedList } from '../components/magicui/animated-list';
import { Badge } from '../components/ui/badge';
import { computeBalancePercentages, formatInr } from '../lib/vyuhamHelpers';
import { speakGuidance, stopSpeaking } from '../voice';
import type {
  AlertItem,
  CopilotBriefResponse,
  DemoScenario,
  ScoreResponse,
} from '../types';

interface InvestigatorViewProps {
  scenarios: DemoScenario[];
  activeScenarioId: string;
  onSelectScenario: (scenario: DemoScenario) => void;
  alerts: AlertItem[];
  onSelectAlert: (alert: AlertItem) => void;
  scoreResult: ScoreResponse | null;
  scoringLoading: boolean;
  copilotBrief: CopilotBriefResponse | null;
  briefLoading: boolean;
  onGenerateBrief: () => void;
  onFeedback: (decision: 'CONFIRM_FRAUD' | 'FALSE_POSITIVE') => void;
  feedbackBanner: string | null;
  weights: Record<string, number>;
  riskThreshold: number;
  monitoredAccountsCount: number;
  totalTransactionsCount: number;
  onSendToCompliance: () => void;
}

const SCENARIO_SHORT_LABELS: Record<string, string> = {
  mule_ring: 'Mule Ring',
  ato: 'Account Takeover',
  fake_merchant: 'Fake Merchant',
  smurfing: 'Split-Hop Smurfing',
  identity_theft: 'Identity Theft',
  innocent_split: 'Innocent Split',
};

export const InvestigatorView: React.FC<InvestigatorViewProps> = ({
  scenarios,
  activeScenarioId,
  onSelectScenario,
  alerts,
  onSelectAlert,
  scoreResult,
  scoringLoading,
  copilotBrief,
  briefLoading,
  onGenerateBrief,
  onFeedback,
  feedbackBanner,
  weights,
  riskThreshold,
  monitoredAccountsCount,
  totalTransactionsCount,
  onSendToCompliance,
}) => {
  const [speaking, setSpeaking] = useState(false);
  const [showPacket, setShowPacket] = useState(false);
  const beamContainerRef = useRef<HTMLDivElement | null>(null);
  const victimRef = useRef<HTMLDivElement | null>(null);
  const muleRef = useRef<HTMLDivElement | null>(null);
  const walletRef = useRef<HTMLDivElement | null>(null);
  const merchantRef = useRef<HTMLDivElement | null>(null);

  const handleVoiceBrief = () => {
    if (speaking) {
      stopSpeaking();
      setSpeaking(false);
      return;
    }
    if (!scoreResult) return;
    const vg = scoreResult.voice_guidance?.en_IN;
    const script =
      copilotBrief?.brief?.investigator_summary ||
      vg?.investigator_script ||
      `Account ${scoreResult.account_id} scored ${scoreResult.risk_score} out of 100.`;
    const started = speakGuidance(
      script,
      'en-IN',
      vg?.rate || 1.0,
      vg?.pitch || 1.0,
      () => setSpeaking(true),
      () => setSpeaking(false)
    );
    if (!started) setSpeaking(false);
  };

  const handleDownloadPacket = () => {
    if (!scoreResult) return;
    const payload = {
      generated_at: new Date().toISOString(),
      tx_id: scoreResult.tx_id,
      account_id: scoreResult.account_id,
      typology: scoreResult.typology,
      risk_score: scoreResult.risk_score,
      held_amount_inr: scoreResult.held_amount,
      free_balance_inr: scoreResult.free_balance,
      downstream_drain_inr: scoreResult.downstream_drain,
      shared_device_hmac: scoreResult.connection_analyzer.shared_device_hmac,
      police_jurisdiction: scoreResult.police_jurisdiction,
      signals: scoreResult.signals,
      ncrp_str_draft: copilotBrief?.brief?.ncrp_str_draft || 'Pending Gemini STR synthesis',
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vyuham-ncrp-str-${scoreResult.tx_id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const isFlagged = (scoreResult?.predicted_fraud || 0) === 1;
  const beh = scoreResult?.signal_breakdown?.behavioral;
  const anom = scoreResult?.signal_breakdown?.anomaly;
  const graphSig = scoreResult?.signal_breakdown?.graph;
  const prof = scoreResult?.account_profile;

  const { freePct, heldPct } = computeBalancePercentages(
    scoreResult?.free_balance ?? 54000,
    scoreResult?.held_amount ?? 85000
  );

  // Deterministic per-case / live edge flow series for Mule / Transaction Flow Chart
  const flowSeries = (() => {
    const baseAmt = Math.max(1000, scoreResult?.amount || 45000);
    const edgeAmounts = (scoreResult?.connection_analyzer?.edges || [])
      .filter((e) => e.amount > 0)
      .map((e, i) => ({ label: `Hop ${i + 1}`, value: e.amount, tainted: e.is_tainted }));
    const seed = (scoreResult?.tx_id || 'TXN').split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
    const pts = [
      { label: '00h', value: Math.round(baseAmt * 0.08), tainted: false },
      { label: '06h', value: Math.round(baseAmt * 0.12), tainted: false },
      { label: '12h', value: Math.round(baseAmt * (0.14 + (seed % 7) * 0.02)), tainted: false },
      ...(edgeAmounts.length > 0
        ? edgeAmounts
        : [{ label: 'Hop 1', value: Math.round(baseAmt), tainted: isFlagged }]),
      {
        label: 'Drain',
        value: Math.round(scoreResult?.downstream_drain || baseAmt * (isFlagged ? 0.45 : 0.1)),
        tainted: (scoreResult?.downstream_drain || 0) > 0 || isFlagged,
      },
    ];
    const maxVal = Math.max(1, ...pts.map((p) => p.value));
    return pts.map((p) => ({ ...p, pct: Math.max(10, Math.round((p.value / maxVal) * 100)) }));
  })();

  return (
    <div className="space-y-5">
      {/* Monitored Accounts & Network Telemetry Strip */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <TiltGlassCard maxTilt={12} className="rounded-2xl border border-[#E7E3DA] bg-white/90 p-4">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <Users className="h-3.5 w-3.5 text-[#1D3754]" />
            Monitored Accounts / Users
          </div>
          <div className="mt-1 font-serif text-2xl font-semibold text-[#1A2433]">
            {monitoredAccountsCount.toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] text-slate-500">
            Active across {totalTransactionsCount.toLocaleString('en-IN')} txns
          </div>
        </TiltGlassCard>
        <TiltGlassCard maxTilt={12} className="rounded-2xl border border-[#E7E3DA] bg-white/90 p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Prioritized Alerts
          </div>
          <div className="mt-1 font-serif text-2xl font-semibold text-[#1A2433]">
            {alerts.length}
          </div>
          <div className="text-[11px] text-slate-500">
            Sorted CRITICAL → LOW
          </div>
        </TiltGlassCard>
        <TiltGlassCard
          maxTilt={12}
          className="rounded-2xl border border-[#E7E3DA] bg-white/90 p-4"
          sheenColor={isFlagged ? 'rgba(225, 29, 72, 0.28)' : 'rgba(16, 185, 129, 0.28)'}
        >
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Active Risk Score
          </div>
          <div className={`mt-1 font-serif text-2xl font-semibold ${isFlagged ? 'text-rose-700' : 'text-emerald-700'}`}>
            {(scoreResult?.risk_score ?? 91.4).toFixed(1)} / 100
          </div>
          <div className="text-[11px] text-slate-500">
            {scoreResult?.tx_id || 'TXN-19001'} · {scoreResult?.account_id || 'ACC-1126'}
          </div>
        </TiltGlassCard>
        <TiltGlassCard
          maxTilt={12}
          className="rounded-2xl border border-[#E7E3DA] bg-white/90 p-4"
          sheenColor="rgba(16, 185, 129, 0.28)"
        >
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Clean Cashflow Free
          </div>
          <div className="mt-1 font-serif text-2xl font-semibold text-emerald-800">
            {formatInr(scoreResult?.free_balance ?? 54000)}
          </div>
          <div className="text-[11px] text-emerald-700">
            {freePct}% protected (₹0 hold fee)
          </div>
        </TiltGlassCard>
      </div>

      {/* Cross-Bank AnimatedBeam Flow Strip (Victim -> Mule Account -> Wallet -> Fake Merchant) */}
      <div
        ref={beamContainerRef}
        className="relative overflow-hidden rounded-2xl border border-[#E7E3DA] bg-white px-5 py-4"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Cross-Bank Taint Hop Trace
            </span>
            <Badge variant="hmac">
              {scoreResult?.connection_analyzer?.shared_device_hmac || 'DEV-HMAC-9F31A8C0'}
            </Badge>
          </div>
          <Badge variant={isFlagged ? 'critical' : 'low'}>
            {isFlagged ? 'Coordinated Multi-Hop Active' : 'Verified Clean Path'}
          </Badge>
        </div>

        <div className="relative z-10 grid grid-cols-4 items-center gap-3">
          {[
            {
              refObj: victimRef,
              title: 'Victim Origin',
              sub: scoreResult?.source || 'ACC-1005',
              icon: <UserCheck className="h-4 w-4 text-[#1D3754]" />,
              cls: 'border-[#D4DCE8] bg-[#FAF9F6]',
            },
            {
              refObj: muleRef,
              title: 'Mule Account',
              sub: scoreResult?.account_id || 'ACC-1126',
              icon: <Landmark className="h-4 w-4 text-amber-800" />,
              cls: isFlagged ? 'border-amber-300 bg-amber-50' : 'border-[#E7E3DA] bg-[#FAF9F6]',
            },
            {
              refObj: walletRef,
              title: 'Exit Wallet',
              sub: 'WLT-EXIT-909',
              icon: <Wallet className="h-4 w-4 text-rose-700" />,
              cls: isFlagged ? 'border-rose-300 bg-rose-50' : 'border-[#E7E3DA] bg-[#FAF9F6]',
            },
            {
              refObj: merchantRef,
              title: 'Fake Merchant',
              sub: 'MRC-SHELL-FX9',
              icon: <Store className="h-4 w-4 text-rose-800" />,
              cls: isFlagged ? 'border-rose-400 bg-rose-50/90' : 'border-[#E7E3DA] bg-[#FAF9F6]',
            },
          ].map((hop) => (
            <div
              key={hop.title}
              ref={hop.refObj}
              className={`relative z-10 flex flex-col items-center rounded-xl border px-2.5 py-2.5 text-center shadow-sm ${hop.cls}`}
            >
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-white border border-[#E7E3DA]">
                {hop.icon}
              </div>
              <div className="mt-1 text-[11px] font-semibold text-[#1A2433]">{hop.title}</div>
              <div className="font-mono text-[10px] text-slate-500 truncate max-w-full">{hop.sub}</div>
            </div>
          ))}
        </div>

        <AnimatedBeam containerRef={beamContainerRef} fromRef={victimRef} toRef={muleRef} duration={2.2} />
        <AnimatedBeam containerRef={beamContainerRef} fromRef={muleRef} toRef={walletRef} duration={2.5} />
        <AnimatedBeam containerRef={beamContainerRef} fromRef={walletRef} toRef={merchantRef} duration={2.8} />
      </div>

      {/* 1-Click Scenario Bar */}
      <div className="rounded-2xl border border-[#E7E3DA] bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              1-Click Typology Simulator
            </span>
            <p className="text-xs text-slate-500">
              Trigger any fraud typology or innocent split to run live ML + IsolationForest + NetworkX scoring.
            </p>
          </div>
          <span className="rounded-full bg-[#FAF9F6] border border-[#E7E3DA] px-2.5 py-1 font-mono text-[11px] text-slate-600">
            Threshold: {riskThreshold.toFixed(1)} · Weights B:{weights.behavioral?.toFixed(2)} A:{weights.anomaly?.toFixed(2)} G:{weights.graph?.toFixed(2)}
          </span>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {scenarios.map((sc) => {
            const active = activeScenarioId === sc.alias || activeScenarioId === sc.scenario_id;
            const isClean = sc.typology === 'INNOCENT_SPLIT';
            return (
              <button
                key={sc.scenario_id}
                onClick={() => onSelectScenario(sc)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
                  active
                    ? 'border-[#1D3754] bg-[#1D3754] text-white shadow-sm'
                    : isClean
                    ? 'border-emerald-200 bg-emerald-50/60 text-emerald-800 hover:bg-emerald-100/70'
                    : 'border-[#E7E3DA] bg-[#FAF9F6] text-[#1A2433] hover:border-[#C9A45C] hover:bg-white'
                }`}
              >
                <Play className="h-3 w-3" />
                <span>{SCENARIO_SHORT_LABELS[sc.alias] || sc.title}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Split: Prioritized Alert Queue + Active Investigation Workspace */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Prioritized Alert Queue */}
        <div className="xl:col-span-4 rounded-2xl border border-[#E7E3DA] bg-white overflow-hidden flex flex-col">
          <div className="border-b border-[#EFECE4] bg-[#FAF9F6] px-4 py-3">
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-base font-semibold text-[#1A2433]">
                Prioritized Alert Queue
              </h3>
              <span className="rounded-full bg-[#EEF2F7] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#1D3754]">
                Risk × Tainted ₹
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              Ranked CRITICAL → HIGH → MEDIUM across {alerts.length} live signals
            </p>
          </div>

          <div className="vyuham-scroll max-h-[540px] overflow-y-auto">
            <AnimatedList className="divide-y divide-[#F0EDE6]" delayMs={45}>
              {alerts.map((al) => {
                const selected = scoreResult?.tx_id === al.tx_id;
                const badgeVariant =
                  al.severity === 'CRITICAL'
                    ? 'critical'
                    : al.severity === 'HIGH'
                    ? 'high'
                    : al.severity === 'LOW'
                    ? 'low'
                    : 'medium';
                return (
                  <button
                    key={al.tx_id}
                    onClick={() => onSelectAlert(al)}
                    className={`w-full text-left px-4 py-3 transition hover:bg-[#FAF9F6] ${
                      selected ? 'bg-[#F4EBDD]/70 border-l-4 border-l-[#1D3754]' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-[#1A2433]">
                        {al.tx_id} · {al.account_id}
                      </span>
                      <Badge variant={badgeVariant}>{al.severity}</Badge>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-xs text-slate-600">
                      <Badge variant="outline" className="text-[10px]">
                        {al.typology.replace('_', ' ')}
                      </Badge>
                      <span className="font-semibold text-[#1A2433]">
                        ₹{al.amount.toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                      <span>Score: {al.risk_score.toFixed(1)}/100</span>
                      <span>Priority ₹{(al.priority_value / 100000).toFixed(1)}L</span>
                    </div>
                  </button>
                );
              })}
            </AnimatedList>
          </div>
        </div>

        {/* Right Column: Graph + 3-Signal Explainability + Adaptive Feedback */}
        <div className="xl:col-span-8 space-y-5">
          {scoringLoading || !scoreResult ? (
            <div className="rounded-2xl border border-[#E7E3DA] bg-white p-10 text-center text-sm text-slate-500">
              Scoring transaction across Behavioral, IsolationForest, and NetworkX Graph engines…
            </div>
          ) : (
            <>
              {/* Prominent 3D OrbitLedger Projection right beside Prioritized Queue */}
              <OrbitLedger3D
                highRisk={isFlagged || scoreResult.risk_score >= 50}
                riskScore={scoreResult.risk_score}
                accountId={scoreResult.account_id}
                txId={scoreResult.tx_id}
                graph={scoreResult.connection_analyzer}
              />

              {/* Account Behavioral Profile + 3-Signal Explainability */}
              <div className="rounded-2xl border border-[#E7E3DA] bg-white p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EFECE4] pb-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        Account Behavioral Profile &amp; 3-Signal Explainability
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          isFlagged
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {isFlagged ? (
                          <AlertCircle className="h-3 w-3" />
                        ) : (
                          <ShieldCheck className="h-3 w-3" />
                        )}
                        Risk {scoreResult.risk_score.toFixed(1)} / 100
                      </span>
                    </div>
                    <h3 className="mt-1 font-serif text-xl font-semibold text-[#1A2433]">
                      {scoreResult.account_id} ({prof?.bank || 'Bank'}) · {scoreResult.typology.replace('_', ' ')}
                    </h3>
                    <p className="text-xs text-slate-500">
                      EWMA Baseline: <strong>₹{prof?.ewma_baseline_amt.toLocaleString('en-IN')}</strong> (±₹
                      {prof?.ewma_baseline_std.toLocaleString('en-IN')}) → Current Spike:{' '}
                      <strong className={isFlagged ? 'text-rose-700' : 'text-emerald-700'}>
                        ₹{scoreResult.amount.toLocaleString('en-IN')}
                      </strong>{' '}
                      · KYC: {prof?.kyc_tier} · Age: {prof?.account_age_days}d
                    </p>
                  </div>

                  {/* Audio Brief (EN) Button */}
                  <button
                    onClick={handleVoiceBrief}
                    className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium transition ${
                      speaking
                        ? 'border-rose-300 bg-rose-50 text-rose-800'
                        : 'border-[#E7E3DA] bg-[#FAF9F6] text-[#1D3754] hover:bg-[#EEF2F7]'
                    }`}
                  >
                    {speaking ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                    <span>{speaking ? 'Stop Brief' : 'Audio Brief (EN)'}</span>
                  </button>
                </div>

                {/* 3-Signal Points Breakdown & Magic UI AnimatedCircularProgressBar */}
                <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
                  <TiltGlassCard
                    maxTilt={12}
                    className="rounded-xl border border-[#EFECE4] bg-[#FAF9F6]/90 p-3.5"
                    sheenColor={isFlagged ? 'rgba(225, 29, 72, 0.28)' : 'rgba(16, 185, 129, 0.28)'}
                  >
                    <div className="flex items-center gap-3">
                      <AnimatedCircularProgressBar
                        value={scoreResult.risk_score}
                        size={68}
                        label="SCORE"
                      />
                      <div>
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                          Risk Gauge
                        </div>
                        <Badge variant={isFlagged ? 'critical' : 'low'} className="mt-1">
                          {isFlagged ? 'FLAGGED' : 'CLEAN'}
                        </Badge>
                        <div className="mt-1 text-[10px] text-slate-500">out of 100</div>
                      </div>
                    </div>
                  </TiltGlassCard>
                  {[
                    { sig: beh, color: 'bg-[#1D3754]' },
                    { sig: anom, color: 'bg-[#C9A45C]' },
                    { sig: graphSig, color: 'bg-rose-600' },
                  ].map(
                    ({ sig, color }, idx) =>
                      sig && (
                        <TiltGlassCard
                          key={idx}
                          maxTilt={12}
                          className="rounded-xl border border-[#EFECE4] bg-[#FAF9F6]/90 p-3.5"
                        >
                          <div className="flex items-center justify-between text-[11px] font-medium text-slate-600">
                            <span>{sig.label}</span>
                            <span className="font-mono font-semibold text-[#1A2433]">
                              +{sig.points.toFixed(1)} pts
                            </span>
                          </div>
                          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#E7E3DA]">
                            <div
                              className={`h-full rounded-full ${color}`}
                              style={{ width: `${Math.min(100, sig.raw_score)}%` }}
                            />
                          </div>
                          <div className="mt-1.5 flex justify-between text-[10px] text-slate-500">
                            <span>Signal intensity: {sig.raw_score.toFixed(0)}%</span>
                            <span>Weight: {(sig.weight * 100).toFixed(0)}%</span>
                          </div>
                        </TiltGlassCard>
                      )
                  )}
                </div>

                {/* Interactive Connected Graph */}
                <ConnectionGraph graph={scoreResult.connection_analyzer} />

                {/* Analyzer Visual Charts: Clean vs Surgical Hold + Mule / Tx Flow */}
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="rounded-xl border border-[#EFECE4] bg-[#FAF9F6] p-4 space-y-2.5">
                    <div className="flex items-center justify-between text-xs font-semibold text-[#1A2433]">
                      <span>Clean vs. Surgical-Hold Balance Split (LIBR)</span>
                      <span className="font-mono text-[11px] text-slate-500">
                        Total {formatInr(scoreResult.total_balance)}
                      </span>
                    </div>
                    <div className="flex h-4 w-full overflow-hidden rounded-full bg-[#E7E3DA]">
                      <div
                        className="bg-emerald-600 transition-all"
                        style={{ width: `${freePct}%` }}
                        title={`Clean Free: ₹${scoreResult.free_balance.toLocaleString('en-IN')}`}
                      />
                      <div
                        className="bg-amber-500 transition-all"
                        style={{ width: `${heldPct}%` }}
                        title={`Targeted Hold: ₹${scoreResult.held_amount.toLocaleString('en-IN')}`}
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between text-[11px]">
                      <span className="text-emerald-800 font-medium">
                        Clean Free ({freePct}%): ₹{scoreResult.free_balance.toLocaleString('en-IN')}
                      </span>
                      <span className="text-amber-800 font-medium">
                        Surgical Hold ({heldPct}%): ₹{scoreResult.held_amount.toLocaleString('en-IN')}
                      </span>
                    </div>
                  </div>

                  <div className="rounded-xl border border-[#EFECE4] bg-[#FAF9F6] p-4 space-y-2">
                    <div className="flex items-center justify-between text-xs font-semibold text-[#1A2433]">
                      <span>Mule / Transaction Hop Flow Chart</span>
                      <span className="font-mono text-[11px] text-slate-500">
                        {scoreResult.tx_id}
                      </span>
                    </div>
                    <div className="flex h-16 items-end gap-2 pt-1">
                      {flowSeries.map((pt, i) => (
                        <div key={i} className="flex flex-1 flex-col items-center gap-1">
                          <div className="flex h-11 w-full items-end">
                            <div
                              className={`w-full rounded-t transition-all ${
                                pt.tainted ? 'bg-rose-500' : 'bg-[#1D3754]'
                              }`}
                              style={{ height: `${pt.pct}%` }}
                              title={`${pt.label}: ₹${pt.value.toLocaleString('en-IN')}`}
                            />
                          </div>
                          <span className="font-mono text-[9px] text-slate-500">{pt.label}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Plain-English Reason Codes */}
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Plain-English Reason Codes
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {(scoreResult.signals.length > 0
                      ? scoreResult.signals
                      : ['Matches clean historical EWMA baseline & verified home device profile']
                    ).map((sig, i) => (
                      <span
                        key={i}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7E3DA] bg-[#FAF9F6] px-3 py-1.5 text-xs text-[#1A2433]"
                      >
                        <Activity className="h-3.5 w-3.5 text-[#1D3754]" />
                        {sig}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Adaptive Feedback & Evidence Action Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EFECE4] pt-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => onFeedback('CONFIRM_FRAUD')}
                      className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3.5 py-1.5 text-xs font-medium text-rose-800 transition hover:bg-rose-100"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Confirm Fraud
                    </button>
                    <button
                      onClick={() => onFeedback('FALSE_POSITIVE')}
                      className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1.5 text-xs font-medium text-emerald-800 transition hover:bg-emerald-100"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Mark False Positive
                    </button>
                    <button
                      onClick={() => {
                        setShowPacket(true);
                        onGenerateBrief();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#D4DCE8] bg-[#EEF2F7] px-3.5 py-1.5 text-xs font-medium text-[#1D3754] transition hover:bg-[#E1E8F2]"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      {briefLoading ? 'Synthesizing Brief…' : 'View NCRP / STR Packet'}
                    </button>
                  </div>

                  <button
                    onClick={onSendToCompliance}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#1D3754] px-4 py-2 text-xs font-medium text-white shadow-sm transition hover:bg-[#162C44]"
                  >
                    <span>Review Surgical Hold in Compliance</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                {feedbackBanner && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="rounded-xl border border-[#D6B26B]/60 bg-[#FBF7EE] px-3.5 py-2 text-xs text-[#5C4518]"
                  >
                    {feedbackBanner}
                  </div>
                )}
              </div>

              {/* NCRP / FIU-IND STR Packet Preview Card */}
              {(showPacket || copilotBrief) && (
                <div className="rounded-2xl border border-[#E7E3DA] bg-white p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Sparkles className="h-4 w-4 text-[#C9A45C]" />
                      <h4 className="font-serif text-base font-semibold text-[#1A2433]">
                        1-Click NCRP-CFCFRMS &amp; FIU-IND STR Packet
                      </h4>
                      <span className="rounded-full bg-[#FAF9F6] border border-[#E7E3DA] px-2 py-0.5 font-mono text-[10px] text-slate-600">
                        {copilotBrief?.source || 'gemini-3.8-flash'}
                      </span>
                    </div>
                    <button
                      onClick={handleDownloadPacket}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7E3DA] bg-[#FAF9F6] px-3 py-1.5 text-xs font-medium text-[#1D3754] hover:bg-white"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download Packet (.json)
                    </button>
                  </div>
                  {copilotBrief ? (
                    <div className="space-y-2.5 text-xs">
                      <div className="rounded-xl bg-[#FAF9F6] border border-[#EFECE4] p-3">
                        <div className="font-semibold text-[#1D3754]">Investigator Brief</div>
                        <p className="mt-1 leading-relaxed text-slate-700">
                          {copilotBrief.brief.investigator_summary}
                        </p>
                      </div>
                      <div className="rounded-xl bg-[#F4F6FA] border border-[#DCE3EE] p-3 font-mono text-[11px] leading-relaxed text-[#1A2433]">
                        {copilotBrief.brief.ncrp_str_draft}
                      </div>
                    </div>
                  ) : (
                    <div className="text-xs text-slate-500">Generating forensic NCRP/STR draft…</div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
