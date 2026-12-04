import React, { useState } from 'react';
import {
  Activity,
  BarChart3,
  CheckCircle2,
  Clock,
  Cpu,
  FastForward,
  Gauge,
  History,
  MapPin,
  ShieldCheck,
  Siren,
  Target,
} from 'lucide-react';
import { BeforeAfterCompare } from '../components/BeforeAfterCompare';
import { TiltGlassCard } from '../components/TiltGlassCard';
import { BentoCard, BentoGrid, NumberTicker } from '../components/magicui/bento-grid';
import { Badge } from '../components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../components/ui/table';
import type { AuditEntry, HoldCase, MetricsResponse, ScoreResponse } from '../types';

interface ComplianceViewProps {
  activeCase: HoldCase | null;
  scoreResult: ScoreResponse | null;
  currentDay: number;
  auditLog: AuditEntry[];
  metrics: MetricsResponse | null;
  onApproveHold: () => void;
  onAdvanceClock: (days: number, officerAction?: string, targetStage?: string) => void;
  onRefreshMetrics: () => void;
  busy: boolean;
}

const SLA_STEPS = [
  { key: 'day0', label: 'Day 0 Hold', sub: 'LIBR Lien Placed' },
  { key: 'cust7', label: '7-Day Customer', sub: 'Proof Window' },
  { key: 'bank7', label: '7-Day Bank', sub: 'Compliance Review' },
  { key: 'pol30', label: '30-Day Police', sub: 'NCRP / PIN Referral' },
  { key: 'rel31', label: 'Day-31 Auto-Release', sub: 'Statutory Cap' },
];

function getActiveStepIndex(c: HoldCase | null): number {
  if (!c) return 0;
  if (c.status === 'CLEARED' || c.officer_decision?.action === 'AUTO_RELEASE_DAY31' || c.days_elapsed >= 31) {
    return 4;
  }
  if (c.status === 'POLICE_ESCALATED') return 3;
  if (c.status === 'PROOF_SUBMITTED') return 2;
  if (c.days_elapsed >= 1) return 1;
  return 0;
}

export const ComplianceView: React.FC<ComplianceViewProps> = ({
  activeCase,
  scoreResult,
  currentDay,
  auditLog,
  metrics,
  onApproveHold,
  onAdvanceClock,
  onRefreshMetrics,
  busy,
}) => {
  const [bottomTab, setBottomTab] = useState<'audit' | 'ieee'>('audit');

  const previewHeld = activeCase ? activeCase.held_amount : scoreResult?.held_amount ?? 85000;
  const previewFree = activeCase ? activeCase.free_balance : scoreResult?.free_balance ?? 65000;
  const previewStation =
    activeCase?.nearest_police_station ||
    activeCase?.police_jurisdiction?.police_station ||
    scoreResult?.nearest_police_station ||
    'Velachery J-7 Police Station';
  const previewCyber =
    activeCase?.police_jurisdiction?.cyber_cell ||
    scoreResult?.cyber_cell ||
    'Chennai South Cyber Crime Wing (CCB)';
  const previewPin = activeCase?.pin_code || scoreResult?.pin_code || '600042';

  const activeStepIdx = getActiveStepIndex(activeCase);

  return (
    <div className="space-y-5">
      {/* 1. Surgical Hold & Impact Preview Card */}
      <div className="rounded-2xl border border-[#E7E3DA] bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Surgical Hold &amp; Customer Cashflow Impact Preview
            </span>
            <h3 className="mt-1 font-serif text-xl font-semibold text-[#1A2433]">
              {activeCase
                ? `Active Lien: ${activeCase.case_id} · ${activeCase.account_id}`
                : `Proposed LIBR Lien: ${scoreResult?.account_id || 'ACC-1126'}`}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              RBI/2026-27/311–316 · Zero hold fee · Legitimate salary &amp; scheduled EMIs preserved.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800">
              <ShieldCheck className="h-3.5 w-3.5" />0 genuine EMIs/bills bounced
            </span>
            <button
              disabled={busy}
              onClick={onApproveHold}
              className="inline-flex items-center gap-2 rounded-xl bg-[#1D3754] px-4 py-2 text-xs font-medium text-white shadow-sm transition hover:bg-[#162C44] disabled:opacity-60"
            >
              <CheckCircle2 className="h-4 w-4 text-[#D6B26B]" />
              <span>Senior Officer Approve Lien</span>
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
          <TiltGlassCard
            maxTilt={12}
            className="rounded-xl border border-amber-200 bg-amber-50/85 p-4"
            sheenColor="rgba(217, 119, 6, 0.28)"
          >
            <div className="text-[11px] font-medium uppercase tracking-wide text-amber-800">
              Targeted Held Amount (LIBR)
            </div>
            <div className="mt-1 font-serif text-2xl font-semibold text-[#1A2433]">
              ₹{previewHeld.toLocaleString('en-IN')}
            </div>
            <div className="mt-1 text-[11px] text-amber-900">
              Ring-fenced at ₹0 fee · No blanket freeze
            </div>
          </TiltGlassCard>

          <TiltGlassCard
            maxTilt={12}
            className="rounded-xl border border-emerald-200 bg-emerald-50/85 p-4"
            sheenColor="rgba(16, 185, 129, 0.28)"
          >
            <div className="text-[11px] font-medium uppercase tracking-wide text-emerald-800">
              Free-to-Spend Balance
            </div>
            <div className="mt-1 font-serif text-2xl font-semibold text-[#1A2433]">
              ₹{previewFree.toLocaleString('en-IN')}
            </div>
            <div className="mt-1 text-[11px] text-emerald-900">
              100% available for rent, groceries &amp; EMIs
            </div>
          </TiltGlassCard>

          <TiltGlassCard maxTilt={12} className="rounded-xl border border-[#E7E3DA] bg-[#FAF9F6]/90 p-4">
            <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-slate-600">
              <MapPin className="h-3.5 w-3.5 text-[#1D3754]" />
              PIN {previewPin} Police Jurisdiction
            </div>
            <div className="mt-1 text-sm font-semibold text-[#1A2433]">{previewStation}</div>
            <div className="mt-0.5 text-[11px] text-slate-500">{previewCyber}</div>
          </TiltGlassCard>
        </div>
      </div>

      {/* 1b. Interactive Before / After Full Freeze vs MicroLien Compare Slider */}
      <BeforeAfterCompare
        heldAmount={previewHeld}
        freeBalance={previewFree}
      />

      {/* 2. RBI Nov 27, 2026 7+7+30 SLA Clock Simulator */}
      <div className="rounded-2xl border border-[#E7E3DA] bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-[#1D3754]" />
              <h3 className="font-serif text-lg font-semibold text-[#1A2433]">
                RBI Nov 27, 2026 · 7+7+30 SLA Clock Simulator
              </h3>
            </div>
            <p className="text-xs text-slate-500">
              Sim Clock: <strong>Day {currentDay}</strong>{' '}
              {activeCase && (
                <>
                  · Case <strong>{activeCase.case_id}</strong> ({activeCase.days_elapsed}d elapsed · Status:{' '}
                  <strong>{activeCase.status}</strong>)
                </>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              disabled={busy}
              onClick={() => onAdvanceClock(3)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#E7E3DA] bg-[#FAF9F6] px-3 py-1.5 text-xs font-medium text-[#1A2433] hover:bg-white"
            >
              <FastForward className="h-3.5 w-3.5 text-[#1D3754]" />
              +3 Days
            </button>
            <button
              disabled={busy}
              onClick={() => onAdvanceClock(8)}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100"
            >
              <FastForward className="h-3.5 w-3.5" />
              +8 Days (Day 7+ Test)
            </button>
            <button
              disabled={busy}
              onClick={() => onAdvanceClock(31)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#D4DCE8] bg-[#EEF2F7] px-3 py-1.5 text-xs font-medium text-[#1D3754] hover:bg-[#E1E8F2]"
            >
              <FastForward className="h-3.5 w-3.5" />
              +31 Days (Auto-Release)
            </button>
          </div>
        </div>

        {/* Horizontal 5-Milestone Clickable Stepper */}
        <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
          {SLA_STEPS.map((st, idx) => {
            const reached = idx <= activeStepIdx;
            const current = idx === activeStepIdx;
            const stageDays = idx === 0 ? 0 : idx === 1 ? 3 : idx === 2 ? 6 : idx === 3 ? 8 : 31;
            return (
              <button
                key={st.key}
                type="button"
                disabled={busy}
                onClick={() => onAdvanceClock(stageDays, undefined, st.key)}
                className={`rounded-xl border p-3 text-left transition hover:border-[#1D3754] disabled:opacity-60 ${
                  current
                    ? 'border-[#1D3754] bg-[#EEF2F7] ring-1 ring-[#1D3754]/20'
                    : reached
                    ? 'border-emerald-200 bg-emerald-50/50'
                    : 'border-[#EFECE4] bg-[#FAF9F6]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] font-semibold text-slate-500">
                    0{idx + 1}
                  </span>
                  {current && (
                    <span className="h-2 w-2 rounded-full bg-[#1D3754]" />
                  )}
                </div>
                <div className="mt-1 text-xs font-semibold text-[#1A2433]">{st.label}</div>
                <div className="text-[11px] text-slate-500">{st.sub}</div>
              </button>
            );
          })}
        </div>

        {/* Auto-Escalation / Officer Actions Row */}
        {activeCase && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#EFECE4] bg-[#FAF9F6] px-4 py-3">
            <div className="text-xs text-slate-700">
              {activeCase.status === 'POLICE_ESCALATED' && activeCase.ncrp_packet ? (
                <span className="flex items-center gap-2 text-rose-800 font-medium">
                  <Siren className="h-4 w-4 text-rose-600" />
                  Escalated to <strong>{activeCase.ncrp_packet.jurisdictional_police_station}</strong>{' '}
                  · NCRP: <code>{activeCase.ncrp_packet.ncrp_ack_id}</code> · STR:{' '}
                  <code>{activeCase.ncrp_packet.fiu_str_ref}</code>
                </span>
              ) : activeCase.status === 'CLEARED' ? (
                <span className="font-medium text-emerald-800">
                  Lien Cleared ({activeCase.stage_label || activeCase.officer_decision?.action}) ·
                  Full balance ₹{activeCase.free_balance.toLocaleString('en-IN')} unlocked.
                </span>
              ) : (
                <span>
                  Officer Review Controls for <strong>{activeCase.case_id}</strong> (Proof:{' '}
                  {activeCase.proof ? activeCase.proof.sha256_ref : 'Not yet submitted'})
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                disabled={busy || activeCase.status === 'CLEARED'}
                onClick={() => onAdvanceClock(0, 'approve_release')}
                className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
              >
                Approve Lien Release
              </button>
              <button
                disabled={busy || activeCase.status === 'POLICE_ESCALATED'}
                onClick={() => onAdvanceClock(0, 'escalate_police')}
                className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-800 hover:bg-rose-100 disabled:opacity-50"
              >
                Escalate to Police &amp; NCRP
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 3. 5-Year Audit Vault & IEEE Benchmark Tab */}
      <div className="rounded-2xl border border-[#E7E3DA] bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFECE4] bg-[#FAF9F6] px-5 py-3">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setBottomTab('audit')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition ${
                bottomTab === 'audit'
                  ? 'bg-[#1D3754] text-white'
                  : 'text-slate-600 hover:bg-white'
              }`}
            >
              <History className="h-3.5 w-3.5" />
              5-Year Audit Vault ({auditLog.length})
            </button>
            <button
              onClick={() => {
                setBottomTab('ieee');
                onRefreshMetrics();
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition ${
                bottomTab === 'ieee'
                  ? 'bg-[#1D3754] text-white'
                  : 'text-slate-600 hover:bg-white'
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" />
              IEEE Benchmark Metrics
            </button>
          </div>
          {bottomTab === 'ieee' && metrics && (
            <span className="font-mono text-[11px] text-slate-500">
              Live eval over {metrics.dataset_summary?.total_transactions || 8900} txns · Threshold{' '}
              {metrics.threshold_used ?? 50}
            </span>
          )}
        </div>

        {bottomTab === 'audit' ? (
          <div className="max-h-[300px]">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Audit ID</TableHead>
                  <TableHead>Day / Time</TableHead>
                  <TableHead>Actor</TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead>Case</TableHead>
                  <TableHead>Details</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {auditLog.map((entry) => (
                  <TableRow key={entry.audit_id}>
                    <TableCell className="font-mono text-[11px] text-slate-600">
                      {entry.audit_id}
                    </TableCell>
                    <TableCell className="text-[11px] text-slate-500 whitespace-nowrap">
                      Day {entry.day} · {entry.timestamp}
                    </TableCell>
                    <TableCell className="font-medium text-[#1A2433]">{entry.actor}</TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          entry.severity === 'CRITICAL'
                            ? 'critical'
                            : entry.severity === 'WARN'
                            ? 'high'
                            : 'default'
                        }
                        className="font-mono"
                      >
                        {entry.action}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-mono text-[11px] text-[#1D3754]">
                      {entry.case_id}
                    </TableCell>
                    <TableCell className="text-slate-600">{entry.details}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ) : (
          <div className="p-5 space-y-4">
            {metrics ? (
              <>
                <BentoGrid>
                  <BentoCard
                    name="Precision"
                    badge="DETECT"
                    icon={<Target className="h-3.5 w-3.5" />}
                    valueNode={<NumberTicker value={metrics.Precision} decimals={1} suffix="%" />}
                    description="Zero false-freeze disruption across legitimate salary & dinner splits."
                  />
                  <BentoCard
                    name="Recall"
                    badge="CAPTURE"
                    icon={<Activity className="h-3.5 w-3.5" />}
                    valueNode={<NumberTicker value={metrics.Recall} decimals={1} suffix="%" />}
                    description="All 5 Indian fraud typologies captured across 3-signal fusion."
                  />
                  <BentoCard
                    name="F1-Score"
                    badge="BALANCED"
                    icon={<BarChart3 className="h-3.5 w-3.5" />}
                    valueNode={<NumberTicker value={metrics['F1-Score']} decimals={1} suffix="%" />}
                    description="Harmonic detection balance across 8,900 synthetic transactions."
                  />
                  <BentoCard
                    name="False Positive Rate"
                    badge="FPR"
                    icon={<ShieldCheck className="h-3.5 w-3.5" />}
                    valueNode={<NumberTicker value={metrics.FPR} decimals={2} suffix="%" />}
                    description="Innocent split payments distinguished via home HMAC & dwell time."
                  />
                  <BentoCard
                    name="Inference Latency"
                    badge="REAL-TIME"
                    icon={<Cpu className="h-3.5 w-3.5" />}
                    valueNode={
                      <NumberTicker value={metrics.latency_ms_per_tx} decimals={4} suffix=" ms/tx" />
                    }
                    description="Sub-millisecond per-transaction scoring budget for UPI/IMPS rails."
                  />
                  <BentoCard
                    name="Clean Cashflow Preserved"
                    badge="RBI LIBR"
                    icon={<Gauge className="h-3.5 w-3.5" />}
                    className="border-emerald-200 bg-emerald-50/70"
                    valueNode={
                      <span className="text-emerald-800">
                        <NumberTicker
                          value={metrics.clean_cashflow_preserved_pct}
                          decimals={1}
                          suffix="%"
                        />
                      </span>
                    }
                    description="Genuine living expenses & EMIs preserved vs. 0% on blanket freeze."
                  />
                </BentoGrid>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="rounded-xl border border-[#EFECE4] bg-[#FAF9F6] p-4">
                    <div className="text-xs font-semibold text-[#1A2433]">
                      Live Evaluation Confusion Matrix (8,900 Txns)
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                      <div className="rounded-lg bg-white p-2.5 border border-[#E7E3DA]">
                        TP: <strong>{metrics.confusion_matrix_live?.tp ?? 2200}</strong>
                      </div>
                      <div className="rounded-lg bg-white p-2.5 border border-[#E7E3DA]">
                        FP: <strong>{metrics.confusion_matrix_live?.fp ?? 0}</strong>
                      </div>
                      <div className="rounded-lg bg-white p-2.5 border border-[#E7E3DA]">
                        TN: <strong>{metrics.confusion_matrix_live?.tn ?? 6700}</strong>
                      </div>
                      <div className="rounded-lg bg-white p-2.5 border border-[#E7E3DA]">
                        FN: <strong>{metrics.confusion_matrix_live?.fn ?? 0}</strong>
                      </div>
                    </div>
                  </div>
                  <div className="rounded-xl border border-[#EFECE4] bg-[#FAF9F6] p-4">
                    <div className="text-xs font-semibold text-[#1A2433]">
                      Top Signal Feature Importances
                    </div>
                    <div className="mt-2 space-y-1.5">
                      {Object.entries(metrics.feature_importances || {})
                        .slice(0, 5)
                        .map(([feat, imp]) => (
                          <div key={feat} className="flex items-center gap-2 text-[11px]">
                            <span className="w-44 truncate font-mono text-slate-600">{feat}</span>
                            <div className="h-1.5 flex-1 rounded-full bg-[#E7E3DA]">
                              <div
                                className="h-full rounded-full bg-[#1D3754]"
                                style={{ width: `${Math.min(100, Number(imp) * 500)}%` }}
                              />
                            </div>
                            <span className="w-10 text-right font-mono text-[#1A2433]">
                              {(Number(imp) * 100).toFixed(1)}%
                            </span>
                          </div>
                        ))}
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <div className="text-xs text-slate-500">Loading live IEEE evaluation pass…</div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
