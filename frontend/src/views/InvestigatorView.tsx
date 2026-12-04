import React, { useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Download,
  FileText,
  Play,
  ShieldCheck,
  Sparkles,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import { ConnectionGraph } from '../components/ConnectionGraph';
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
  onSendToCompliance,
}) => {
  const [speaking, setSpeaking] = useState(false);
  const [showPacket, setShowPacket] = useState(false);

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

  return (
    <div className="space-y-5">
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

          <div className="vyuham-scroll max-h-[540px] divide-y divide-[#F0EDE6] overflow-y-auto">
            {alerts.map((al) => {
              const selected = scoreResult?.tx_id === al.tx_id;
              const badgeCls =
                al.severity === 'CRITICAL'
                  ? 'bg-rose-100 text-rose-800 border-rose-200'
                  : al.severity === 'HIGH'
                  ? 'bg-amber-100 text-amber-800 border-amber-200'
                  : 'bg-slate-100 text-slate-700 border-slate-200';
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
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badgeCls}`}>
                      {al.severity}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-xs text-slate-600">
                    <span>{al.typology.replace('_', ' ')}</span>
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
              {/* Interactive Connected Graph */}
              <ConnectionGraph graph={scoreResult.connection_analyzer} />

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

                {/* 3-Signal Points Breakdown */}
                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  {[
                    { sig: beh, color: 'bg-[#1D3754]' },
                    { sig: anom, color: 'bg-[#C9A45C]' },
                    { sig: graphSig, color: 'bg-rose-600' },
                  ].map(
                    ({ sig, color }, idx) =>
                      sig && (
                        <div
                          key={idx}
                          className="rounded-xl border border-[#EFECE4] bg-[#FAF9F6] p-3.5"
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
                        </div>
                      )
                  )}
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
                  <div className="rounded-xl border border-[#D6B26B]/60 bg-[#FBF7EE] px-3.5 py-2 text-xs text-[#5C4518]">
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
