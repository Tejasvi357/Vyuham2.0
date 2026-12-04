import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ExternalLink,
  Scale,
  ShieldCheck,
} from 'lucide-react';
import { Badge } from './ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs';
import type { HoldCase } from '../types';

interface RbiLegalModalProps {
  open: boolean;
  onClose: () => void;
  activeCase: HoldCase | null;
}

const SOP_ITEMS = [
  {
    num: '01',
    category: 'FUNDS PROTECTION',
    title: 'Surgical lien & ₹0 fee',
    desc: 'Place a temporary debit hold only on suspected tainted funds. Keep clean funds and salary balances available, with ₹0 hold fees.',
    matchRule: (c: HoldCase) => c.held_amount > 0 || c.status === 'HOLD_PLACED',
    badgeText: 'Active Surgical Lien (₹0 Fee)',
  },
  {
    num: '02',
    category: 'CUSTOMER RIGHTS',
    title: '7-day customer explanation window',
    desc: 'Notify the customer immediately in their preferred language (en-IN / ta-IN) and allow 7 calendar days to submit an explanation or supporting proof.',
    matchRule: (c: HoldCase) => c.status === 'HOLD_PLACED' && c.days_elapsed <= 7,
    badgeText: 'Current Active Window (Days 0–7)',
  },
  {
    num: '03',
    category: 'BANK RESPONSIBILITY',
    title: '7-day bank review & police escalation',
    desc: 'Bank Compliance Officer reviews customer proof within 7 days, or auto-escalates Day-7+ non-response to the PIN-mapped Jurisdictional Police Station & NCRP/STR.',
    matchRule: (c: HoldCase) =>
      c.status === 'PROOF_SUBMITTED' || c.status === 'POLICE_ESCALATED',
    badgeText: 'Bank Review / Police Escalation Active',
  },
  {
    num: '04',
    category: 'STATUTORY CAP',
    title: '30-day maximum lien & Day-31 auto-release',
    desc: 'A temporary lien cannot extend beyond 30 calendar days without a judicial seizure order; Day-31 triggers automatic lien release.',
    matchRule: (c: HoldCase) =>
      c.days_elapsed >= 30 ||
      c.status === 'CLEARED' ||
      c.officer_decision?.action === 'AUTO_RELEASE_DAY31',
    badgeText: 'Day-30 Cap / Day-31 Auto-Release Triggered',
  },
  {
    num: '05',
    category: 'TRANSPARENCY & GRIEVANCE',
    title: 'Nodal Officer display & 5-year MIS audit vault',
    desc: 'Display Nodal Officer contact details, issue SHA-256 verifiable Hold/Clearance receipts, and retain immutable decision records for 5 years.',
    matchRule: (c: HoldCase) => Boolean(c.case_id),
    badgeText: 'Nodal Officer & SHA-256 Receipt Enforced',
  },
];

const RBI_REFERENCES = [
  {
    num: '01',
    ref: 'RBI/2026-27/311',
    date: '27 Nov 2026',
    title: 'Commercial Banks — KYC Second Amendment Directions, 2026',
    desc: 'Section 35A, Banking Regulation Act, 1949. Uniform Money Mule SOP, temporary debit holds, zero hold fees, Nodal Officer display, grievance resolution and MIS logging.',
    url: 'https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=13641',
  },
  {
    num: '02',
    ref: 'Press Release 2026-2027/1584',
    date: '27 Nov 2026',
    title: 'Amendment Directions on Suspected Money Mule Accounts',
    desc: 'Parallel directions RBI/2026-27/311–316 for Commercial, Small Finance, Payments, Local Area, Regional Rural and Urban Co-operative Banks.',
    url: 'https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid=59315',
  },
  {
    num: '03',
    ref: 'Draft SOP Annex (Id=5170)',
    date: '11 Sep 2026',
    title: 'Draft KYC Amendment Directions & SOP Annex',
    desc: 'Uniform SOP annexure following Supreme Court directive: 7-day customer explanation, 7-day bank review, 30-day statutory cap, escrow & nodal safeguards.',
    url: 'https://www.rbi.org.in/Scripts/bs_viewcontent.aspx?Id=5170',
  },
  {
    num: '04',
    ref: 'Master Directions (id=13641)',
    date: 'Commercial Banks',
    title: 'Commercial Banks Fraud Risk Management Directions',
    desc: 'Early warning signals, real-time graph & behavioral mule monitoring, FIU-IND STR & NCRP-CFCFRMS reporting obligations.',
    url: 'https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=13641',
  },
  {
    num: '05',
    ref: 'Master Directions (id=13623)',
    date: 'Payments Banks',
    title: 'Payments Banks Fraud Risk Management Directions',
    desc: 'Targeted hold safeguards for MIN_KYC wallets and payments banks sharing cross-bank device/IP fraud telemetry.',
    url: 'https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=13623',
  },
];

export const RbiLegalModal: React.FC<RbiLegalModalProps> = ({ open, onClose, activeCase }) => {
  const [tab, setTab] = useState<'sop' | 'refs'>('sop');
  const [verifyLive, setVerifyLive] = useState(true);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => { if (!nextOpen) onClose(); }}>
      <DialogContent
        role="dialog"
        aria-modal="true"
        aria-labelledby="rbi-modal-title"
        className="p-0"
      >
        {/* Deep RBI Navy Header */}
        <DialogHeader className="bg-[#1D3754] px-6 py-5 text-white">
          <div className="flex items-center gap-1.5 text-[11px] font-medium tracking-[0.14em] text-[#D6B26B] uppercase">
            <Scale className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reserve Bank of India · References</span>
          </div>
          <DialogTitle asChild>
            <h2 id="rbi-modal-title" className="mt-1.5 font-serif text-2xl font-semibold tracking-tight text-white">
              RBI Rules &amp; Legal Reference
            </h2>
          </DialogTitle>
          <DialogDescription className="text-slate-300">
            The safeguards behind every case decision.
          </DialogDescription>
        </DialogHeader>

        {/* Sub-Tabs via shadcn/ui Tabs */}
        <Tabs
          value={tab}
          onValueChange={(v) => setTab(v as 'sop' | 'refs')}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="border-b border-[#E7E3DA] bg-[#FAF9F6] px-6 py-3">
            <TabsList
              role="tablist"
              aria-label="RBI legal reference sections"
              className="border-none bg-transparent p-0 gap-2"
            >
              <TabsTrigger
                value="sop"
                role="tab"
                aria-selected={tab === 'sop'}
                className="gap-2 rounded-lg px-3.5 py-2 data-[state=active]:bg-[#EEF2F7] data-[state=active]:text-[#1D3754] data-[state=active]:ring-1 data-[state=active]:ring-[#D4DCE8]"
              >
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>SOP checklist</span>
                <span className="font-mono text-[11px] opacity-70">05</span>
              </TabsTrigger>
              <TabsTrigger
                value="refs"
                role="tab"
                aria-selected={tab === 'refs'}
                className="gap-2 rounded-lg px-3.5 py-2 data-[state=active]:bg-[#EEF2F7] data-[state=active]:text-[#1D3754] data-[state=active]:ring-1 data-[state=active]:ring-[#D4DCE8]"
              >
                <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                <span>RBI references</span>
                <span className="font-mono text-[11px] opacity-70">05</span>
              </TabsTrigger>
            </TabsList>
          </div>

          <TabsContent value="sop" className="vyuham-scroll flex-1 overflow-y-auto px-6 py-5 space-y-4">
            {/* Verify Against Current Case Toggle */}
            <div className="flex items-center justify-between rounded-xl border border-[#E7E3DA] bg-[#FAF9F6] px-4 py-3">
              <div>
                <div className="text-xs font-semibold text-[#1A2433]">
                  Verify Against Current Case
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500">
                  {activeCase
                    ? `${activeCase.case_id} · Day ${activeCase.days_elapsed} (${activeCase.status.replace('_', ' ')})`
                    : 'Select or score a case to live-verify active rules'}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={verifyLive}
                aria-label="Verify against current case"
                onClick={() => setVerifyLive((v) => !v)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                  verifyLive ? 'bg-[#1D3754]' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                    verifyLive ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {activeCase && verifyLive && (
              <div className="rounded-lg border border-[#D6B26B]/50 bg-[#FBF7EE] px-3.5 py-2.5 text-[11px] text-[#5C4518]">
                Live check for <strong>{activeCase.case_id}</strong>: Day{' '}
                <strong>{activeCase.days_elapsed}</strong> · Proof submitted:{' '}
                <strong>{activeCase.proof ? 'Yes' : 'No'}</strong> · Police escalated:{' '}
                <strong>{activeCase.status === 'POLICE_ESCALATED' ? 'Yes' : 'No'}</strong>
              </div>
            )}

            {/* 5-point Statutory SOP Checklist */}
            <div className="divide-y divide-[#EFECE4]">
              {SOP_ITEMS.map((item) => {
                const isActive = Boolean(verifyLive && activeCase && item.matchRule(activeCase));
                return (
                  <div
                    key={item.num}
                    className={`py-4 px-3 -mx-3 rounded-xl transition ${
                      isActive ? 'bg-[#F0F5FA] ring-1 ring-[#1D3754]/20' : ''
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <span
                        className={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-semibold ${
                          isActive
                            ? 'bg-[#1D3754] text-white'
                            : 'bg-[#F2EFE9] text-slate-600'
                        }`}
                      >
                        {item.num}
                      </span>
                      <div className="flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
                            {item.category}
                          </span>
                          {isActive && (
                            <Badge variant="default" className="bg-[#1D3754] text-white border-[#1D3754]">
                              <CheckCircle2 className="h-3 w-3 text-[#D6B26B]" />
                              {item.badgeText}
                            </Badge>
                          )}
                        </div>
                        <h3 className="mt-1 font-serif text-base font-semibold text-[#1A2433]">
                          {item.title}
                        </h3>
                        <p className="mt-1 text-xs leading-relaxed text-slate-600">{item.desc}</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </TabsContent>

          <TabsContent value="refs" className="vyuham-scroll flex-1 overflow-y-auto px-6 py-5 space-y-4">
            <p className="text-xs text-slate-500">
              Five official Reserve Bank of India regulatory sources governing this workspace:
            </p>
            <div className="divide-y divide-[#EFECE4]">
              {RBI_REFERENCES.map((refItem) => (
                <a
                  key={refItem.num}
                  href={refItem.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group block py-4 px-3 -mx-3 rounded-xl transition hover:bg-[#FAF9F6]"
                >
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span className="font-mono font-medium text-[#1D3754]">
                      {refItem.num} / {refItem.ref}
                    </span>
                    <span>{refItem.date}</span>
                  </div>
                  <div className="mt-1 flex items-start justify-between gap-3">
                    <h3 className="font-serif text-[15px] font-semibold text-[#1A2433] group-hover:text-[#1D3754]">
                      {refItem.title}
                    </h3>
                    <ExternalLink className="mt-0.5 h-4 w-4 shrink-0 text-slate-400 group-hover:text-[#1D3754]" />
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">{refItem.desc}</p>
                </a>
              ))}
            </div>
          </TabsContent>
        </Tabs>

        {/* Footer Disclaimer */}
        <div className="border-t border-[#E7E3DA] bg-[#FAF9F6] px-6 py-3 text-[11px] text-slate-500">
          Reference guidance aligned with RBI/2026-27/311–316 (Nov 27, 2026). Confirm official RBI
          gazette text before binding legal or operational enforcement.
        </div>
      </DialogContent>
    </Dialog>
  );
};
