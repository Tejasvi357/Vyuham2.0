import React from 'react';
import {
  ArrowUpRight,
  BookOpen,
  FileText,
  Landmark,
  Plus,
  Scale,
  Shield,
  UserCheck,
} from 'lucide-react';
import type { HoldCase, PortalTab } from '../types';

interface WorkspaceSidebarProps {
  portal: PortalTab;
  cases: HoldCase[];
  activeCaseId: string;
  onNewCaseReview: () => void;
  onSelectPortal: (portal: PortalTab) => void;
  onOpenLegal: () => void;
  onSelectCaseId: (caseId: string) => void;
}

const PORTAL_ITEMS: Array<{ id: PortalTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'investigator', label: 'Investigator', icon: Shield },
  { id: 'compliance', label: 'Bank Compliance', icon: Scale },
  { id: 'customer', label: 'Customer Clarity', icon: UserCheck },
];

export const WorkspaceSidebar: React.FC<WorkspaceSidebarProps> = ({
  portal,
  cases,
  activeCaseId,
  onNewCaseReview,
  onSelectPortal,
  onOpenLegal,
  onSelectCaseId,
}) => (
  <aside
    id="workspace-sidebar"
    aria-label="Workspace navigation sidebar"
    className="hidden w-[264px] shrink-0 flex-col border-r border-[#E7E3DA] bg-[#F7F5F0] lg:flex"
  >
    <div className="flex items-center gap-3 px-4 pt-5 pb-4">
      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#1D3754] text-[#D6B26B] shadow-sm">
        <Landmark className="h-5 w-5" aria-hidden="true" />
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

    <div className="px-4 pb-4">
      <button
        type="button"
        onClick={onNewCaseReview}
        className="flex w-full items-center gap-2 rounded-xl border border-[#E5E0D5] bg-white px-3.5 py-2.5 text-xs font-medium text-[#1A2433] shadow-sm transition hover:border-[#C9A45C]"
      >
        <Plus className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
        <span>New case review</span>
      </button>
    </div>

    <div className="px-4 pb-4">
      <div className="px-2 pb-1.5 text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
        Case Workspace
      </div>
      <nav aria-label="Case workspace navigation" className="space-y-1">
        {PORTAL_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = portal === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => onSelectPortal(item.id)}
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
          type="button"
          onClick={onOpenLegal}
          className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium text-slate-600 transition hover:bg-white/70 hover:text-[#1A2433]"
        >
          <span className="flex items-center gap-2.5">
            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
            Legal reference
          </span>
          <ArrowUpRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
        </button>
      </nav>
    </div>

    <div className="vyuham-scroll flex-1 overflow-y-auto px-4">
      <div className="flex items-center justify-between px-2 pb-2 text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
        <span>Sample Cases ({String(cases.length).padStart(2, '0')})</span>
      </div>
      <div className="space-y-1.5">
        {cases.map((c) => {
          const active = activeCaseId === c.case_id;
          return (
            <button
              key={c.case_id}
              type="button"
              onClick={() => onSelectCaseId(c.case_id)}
              className={`flex w-full items-start gap-2.5 rounded-xl px-3 py-2.5 text-left transition ${
                active ? 'border border-[#E3D4B8] bg-[#F4EBDD] shadow-sm' : 'hover:bg-white/70'
              }`}
            >
              <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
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

    <div className="border-t border-[#E7E3DA] p-4 space-y-2.5">
      <p className="text-[11px] italic text-slate-600">Review with care. Protect with purpose.</p>
      <div className="flex items-center gap-2">
        <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#1D3754] text-[10px] font-semibold text-white">
          TA
        </span>
        <div className="text-[11px]">
          <div className="font-semibold text-[#1A2433]">Team Athena</div>
          <div className="text-[10px] text-slate-600">COC-140 · PS-FIN-03</div>
        </div>
      </div>
    </div>
  </aside>
);
