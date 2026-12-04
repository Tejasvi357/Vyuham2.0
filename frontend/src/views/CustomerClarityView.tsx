import React, { useState } from 'react';
import {
  CheckCircle2,
  FileCheck2,
  Mic,
  MicOff,
  PhoneCall,
  Printer,
  Receipt,
  Search,
  ShieldCheck,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { speakGuidance, startSpeechRecognition, stopSpeaking } from '../voice';
import type { CopilotBriefResponse, HoldCase, ReceiptResponse, ScoreResponse } from '../types';

interface CustomerClarityViewProps {
  activeCase: HoldCase | null;
  cases: HoldCase[];
  onSelectCaseId: (caseId: string) => void;
  scoreResult: ScoreResponse | null;
  copilotBrief: CopilotBriefResponse | null;
  lang: 'en-IN' | 'ta-IN';
  onToggleLang: (lang: 'en-IN' | 'ta-IN') => void;
  chatMessages: Array<{ role: 'user' | 'assistant'; text: string; lang?: string }>;
  onAskQuestion: (q: string, overrideLang?: 'en-IN' | 'ta-IN') => void;
  onSubmitProof: (payload: {
    doc_type: string;
    filename: string;
    explanation: string;
    voice_transcript: string;
  }) => void;
  onViewReceipt: () => void;
  receipt: ReceiptResponse | null;
  busy: boolean;
}

export const CustomerClarityView: React.FC<CustomerClarityViewProps> = ({
  activeCase,
  cases,
  onSelectCaseId,
  scoreResult,
  copilotBrief,
  lang,
  onToggleLang,
  chatMessages,
  onAskQuestion,
  onSubmitProof,
  onViewReceipt,
  receipt,
  busy,
}) => {
  const [lookupQuery, setLookupQuery] = useState('');
  const [lookupStatus, setLookupStatus] = useState<string | null>(null);
  const [speakingLang, setSpeakingLang] = useState<'en-IN' | 'ta-IN' | null>(null);
  const [listening, setListening] = useState(false);
  const [docType, setDocType] = useState('Salary Slip / Employment Proof');
  const [filename, setFilename] = useState('november_salary_slip.pdf');
  const [explanation, setExplanation] = useState(
    'Legitimate salary credit and verified freelance invoice settlement.'
  );
  const [voiceTranscript, setVoiceTranscript] = useState('');

  const heldAmt = activeCase ? activeCase.held_amount : scoreResult?.held_amount ?? 85000;
  const freeAmt = activeCase ? activeCase.free_balance : scoreResult?.free_balance ?? 65000;
  const caseLabel = activeCase?.case_id || scoreResult?.tx_id || 'VY-2026-0842';

  const enMessage =
    copilotBrief?.brief?.customer_message_en ||
    scoreResult?.voice_guidance?.en_IN?.customer_script ||
    `Important RBI Notice: Only ₹${heldAmt.toLocaleString('en-IN')} is on a temporary zero-fee hold. Your salary and clean balance of ₹${freeAmt.toLocaleString('en-IN')} remain completely free for rent, groceries, and EMIs.`;

  const taMessage =
    copilotBrief?.brief?.customer_message_ta ||
    scoreResult?.voice_guidance?.ta_IN?.customer_script ||
    `முக்கிய RBI அறிவிப்பு: ₹${heldAmt.toLocaleString('en-IN')} மட்டுமே தற்காலிக கட்டணமில்லா நிறுத்தத்தில் உள்ளது. உங்கள் சுத்தமான இருப்பு ₹${freeAmt.toLocaleString('en-IN')} வாடகை, மளிகை மற்றும் EMI-க்கு தடையின்றி பயன்படுத்தலாம்.`;

  const handleListen = (targetLang: 'en-IN' | 'ta-IN') => {
    if (speakingLang === targetLang) {
      stopSpeaking();
      setSpeakingLang(null);
      return;
    }
    const vg = scoreResult?.voice_guidance;
    const text = targetLang === 'ta-IN' ? taMessage : enMessage;
    const rate =
      targetLang === 'ta-IN'
        ? vg?.ta_IN?.rate ?? 0.88
        : vg?.en_IN?.customer_rate ?? 0.9;
    const pitch =
      targetLang === 'ta-IN'
        ? vg?.ta_IN?.pitch ?? 0.98
        : vg?.en_IN?.customer_pitch ?? 0.98;

    const ok = speakGuidance(
      text,
      targetLang,
      rate,
      pitch,
      () => setSpeakingLang(targetLang),
      () => setSpeakingLang(null)
    );
    if (!ok) setSpeakingLang(null);
  };

  const handleMic = () => {
    if (listening) return;
    setListening(true);
    startSpeechRecognition(
      lang,
      (transcript) => {
        setVoiceTranscript(transcript);
        onAskQuestion(transcript, lang);
      },
      () => setListening(false),
      () => setListening(false)
    );
  };

  const handleLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const q = lookupQuery.trim().toLowerCase();
    if (!q) {
      setLookupStatus('Enter an Account ID (e.g. ACC-1126) or Case ID (e.g. VY-2026-0842).');
      return;
    }
    const match = cases.find(
      (c) => c.case_id.toLowerCase() === q || c.account_id.toLowerCase() === q
    );
    if (match) {
      onSelectCaseId(match.case_id);
      setLookupStatus(`Loaded case ${match.case_id} for account ${match.account_id}.`);
    } else {
      setLookupStatus(`No active hold case matched "${lookupQuery.trim()}". Available: ${cases.map((c) => `${c.case_id} (${c.account_id})`).join(', ')}`);
    }
  };

  return (
    <div className="space-y-5">
      {/* 0. Public Account / Case ID Lookup (No Investigator Sign-In Required) */}
      <form
        onSubmit={handleLookup}
        className="rounded-2xl border border-[#E7E3DA] bg-white p-4 flex flex-wrap items-center justify-between gap-3"
      >
        <div className="min-w-[220px] flex-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#1D3754]">
            Customer Self-Service Lookup (No Login Required)
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={lookupQuery}
              onChange={(e) => setLookupQuery(e.target.value)}
              placeholder="Lookup by Case ID or Account ID (e.g., ACC-1126, VY-2026-0842)…"
              className="min-w-[240px] flex-1 rounded-xl border border-[#E7E3DA] bg-[#FAF9F6] px-3 py-2 text-xs text-[#1A2433] focus:border-[#1D3754] focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1D3754] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#162C44]"
            >
              <Search className="h-3.5 w-3.5" />
              Find Case
            </button>
          </div>
          {lookupStatus && (
            <div className="mt-1.5 text-[11px] text-slate-600">{lookupStatus}</div>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {cases.slice(0, 3).map((c) => (
            <button
              key={c.case_id}
              type="button"
              onClick={() => {
                setLookupQuery(c.account_id);
                onSelectCaseId(c.case_id);
                setLookupStatus(`Viewing ${c.case_id} (${c.account_id}).`);
              }}
              className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] transition ${
                activeCase?.case_id === c.case_id
                  ? 'border-[#1D3754] bg-[#EEF2F7] font-semibold text-[#1D3754]'
                  : 'border-[#E7E3DA] bg-[#FAF9F6] text-slate-600 hover:bg-white'
              }`}
            >
              {c.case_id} · {c.account_id}
            </button>
          ))}
        </div>
      </form>

      {/* 1. Calm Balance Split Banner */}
      <div className="rounded-2xl border border-[#E7E3DA] bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EEF2F7] px-2.5 py-0.5 text-[11px] font-medium text-[#1D3754]">
              <ShieldCheck className="h-3.5 w-3.5" />
              RBI Customer Clarity · Zero-Fee Protection ({caseLabel})
            </span>
            <h3 className="mt-2 font-serif text-2xl font-semibold text-[#1A2433]">
              Your daily salary &amp; essential payments stay protected.
            </h3>
            <p className="mt-0.5 text-xs text-slate-600">
              Only the disputed inflow is temporarily segregated. Rent, groceries, medical bills,
              and EMIs continue uninterrupted.
            </p>
          </div>

          <div className="rounded-xl border border-[#E7E3DA] bg-[#FAF9F6] px-4 py-2.5 text-xs">
            <div className="flex items-center gap-1.5 font-semibold text-[#1D3754]">
              <PhoneCall className="h-3.5 w-3.5" />
              Nodal Officer Desk
            </div>
            <div className="mt-0.5 text-slate-600">R. Venkataraman · 1800-22-0311</div>
            <div className="text-[11px] text-slate-500">nodal.rbi311@vyuham-bank.in</div>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/75 p-4">
            <div className="text-xs font-medium text-emerald-800">
              Free-to-Spend Salary &amp; Clean Balance
            </div>
            <div className="mt-1 font-serif text-3xl font-semibold text-emerald-950">
              ₹{freeAmt.toLocaleString('en-IN')}
            </div>
            <div className="mt-1 text-xs text-emerald-800">
              100% spendable immediately via UPI, NEFT, Debit Card &amp; Auto-EMI
            </div>
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50/75 p-4">
            <div className="text-xs font-medium text-amber-900">
              Temporary Targeted Hold (₹0 Hold Fee)
            </div>
            <div className="mt-1 font-serif text-3xl font-semibold text-amber-950">
              ₹{heldAmt.toLocaleString('en-IN')}
            </div>
            <div className="mt-1 text-xs text-amber-900">
              {activeCase?.status === 'CLEARED'
                ? 'Cleared & released to your available balance'
                : `7-day proof window · Statutory cap: 30 days`}
            </div>
          </div>
        </div>
      </div>

      {/* 2. ChatGPT-Style Bilingual Voice & Chat Assistant + 7-Day Proof Uploader */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Assistant Bubble */}
        <div className="lg:col-span-7 rounded-2xl border border-[#E7E3DA] bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFECE4] pb-3">
            <div>
              <h4 className="font-serif text-lg font-semibold text-[#1A2433]">
                Calm Voice &amp; Chat Assistant (English / தமிழ்)
              </h4>
              <p className="text-xs text-slate-500">
                Uses Web Speech API (`en-IN` / `ta-IN`) with calm pitch &amp; pace modulation.
              </p>
            </div>
            <div className="inline-flex rounded-lg border border-[#E7E3DA] bg-[#FAF9F6] p-0.5 text-xs">
              <button
                onClick={() => onToggleLang('en-IN')}
                className={`rounded-md px-2.5 py-1 font-medium ${
                  lang === 'en-IN' ? 'bg-[#1D3754] text-white' : 'text-slate-600'
                }`}
              >
                English
              </button>
              <button
                onClick={() => onToggleLang('ta-IN')}
                className={`rounded-md px-2.5 py-1 font-medium ${
                  lang === 'ta-IN' ? 'bg-[#1D3754] text-white' : 'text-slate-600'
                }`}
              >
                தமிழ்
              </button>
            </div>
          </div>

          {/* Primary Bilingual Explanation Bubbles */}
          <div className="space-y-3">
            <div className="rounded-xl border border-[#EFECE4] bg-[#FAF9F6] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#1D3754]">
                  English Explanation (en-IN)
                </span>
                <button
                  onClick={() => handleListen('en-IN')}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#D4DCE8] bg-white px-3 py-1 text-[11px] font-medium text-[#1D3754] hover:bg-[#EEF2F7]"
                >
                  {speakingLang === 'en-IN' ? (
                    <VolumeX className="h-3.5 w-3.5 text-rose-600" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5" />
                  )}
                  {speakingLang === 'en-IN' ? 'Stop' : 'Listen in English'}
                </button>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[#1A2433]">{enMessage}</p>
            </div>

            <div className="rounded-xl border border-[#EFECE4] bg-[#FAF9F6] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#1D3754]">
                  தமிழ் விளக்கம் (ta-IN)
                </span>
                <button
                  onClick={() => handleListen('ta-IN')}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#D4DCE8] bg-white px-3 py-1 text-[11px] font-medium text-[#1D3754] hover:bg-[#EEF2F7]"
                >
                  {speakingLang === 'ta-IN' ? (
                    <VolumeX className="h-3.5 w-3.5 text-rose-600" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5" />
                  )}
                  {speakingLang === 'ta-IN' ? 'நிறுத்து' : 'தமிழில் கேட்க'}
                </button>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[#1A2433]">{taMessage}</p>
            </div>
          </div>

          {/* Quick Questions & Voice Mic */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleMic}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                listening
                  ? 'border-rose-300 bg-rose-50 text-rose-800'
                  : 'border-[#1D3754] bg-[#1D3754] text-white hover:bg-[#162C44]'
              }`}
            >
              {listening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
              {listening ? 'Listening…' : `Voice Ask (${lang})`}
            </button>
            <button
              onClick={() => onAskQuestion('Can I still pay my rent and EMIs?', 'en-IN')}
              className="rounded-full border border-[#E7E3DA] bg-[#FAF9F6] px-3 py-1.5 text-xs text-slate-700 hover:bg-white"
            >
              Can I pay rent &amp; EMIs?
            </button>
            <button
              onClick={() => onAskQuestion('என் சம்பள பணத்தை எடுக்க முடியுமா?', 'ta-IN')}
              className="rounded-full border border-[#E7E3DA] bg-[#FAF9F6] px-3 py-1.5 text-xs text-slate-700 hover:bg-white"
            >
              தமிழில் கேட்க
            </button>
          </div>

          {/* Conversation Thread */}
          {chatMessages.length > 0 && (
            <div className="vyuham-scroll max-h-48 space-y-2 overflow-y-auto border-t border-[#EFECE4] pt-3">
              {chatMessages.map((m, idx) => (
                <div
                  key={idx}
                  className={`rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                    m.role === 'user'
                      ? 'ml-8 bg-[#EEF2F7] text-[#1D3754]'
                      : 'mr-4 border border-[#EFECE4] bg-[#FAF9F6] text-[#1A2433]'
                  }`}
                >
                  {m.text}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 3. 7-Day Proof Uploader & Official Receipt Card */}
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-2xl border border-[#E7E3DA] bg-white p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="font-serif text-lg font-semibold text-[#1A2433]">
                7-Day Proof Uploader
              </h4>
              {activeCase?.proof && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800">
                  <CheckCircle2 className="h-3 w-3" />
                  Submitted
                </span>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600">Document Type</label>
              <select
                value={docType}
                onChange={(e) => setDocType(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#E7E3DA] bg-[#FAF9F6] px-3 py-2 text-xs text-[#1A2433] focus:border-[#1D3754] focus:outline-none"
              >
                <option>Salary Slip / Employment Proof</option>
                <option>Freelance Consulting Invoice &amp; GST Receipt</option>
                <option>UPI / NEFT Source-of-Funds Statement</option>
                <option>Signed Customer Declaration</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600">
                Attach Document
              </label>
              <input
                type="file"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) setFilename(file.name);
                }}
                className="mt-1 block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border file:border-[#E7E3DA] file:bg-[#FAF9F6] file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-[#1D3754]"
              />
              <div className="mt-1 font-mono text-[10px] text-slate-500">Selected: {filename}</div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600">
                Explanation / Voice Statement
              </label>
              <textarea
                rows={3}
                value={explanation}
                onChange={(e) => setExplanation(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#E7E3DA] bg-[#FAF9F6] px-3 py-2 text-xs text-[#1A2433] focus:border-[#1D3754] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                disabled={busy}
                onClick={() =>
                  onSubmitProof({
                    doc_type: docType,
                    filename,
                    explanation,
                    voice_transcript: voiceTranscript,
                  })
                }
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#1D3754] px-4 py-2 text-xs font-medium text-white hover:bg-[#162C44] disabled:opacity-60"
              >
                <Upload className="h-3.5 w-3.5" />
                Submit Proof (7-Day Window)
              </button>
              <button
                disabled={busy}
                onClick={onViewReceipt}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E7E3DA] bg-[#FAF9F6] px-3.5 py-2 text-xs font-medium text-[#1D3754] hover:bg-white"
              >
                <Receipt className="h-3.5 w-3.5" />
                View Official Receipt
              </button>
            </div>
          </div>

          {/* Official Receipt Viewer */}
          {receipt && (
            <div className="rounded-2xl border border-[#D4DCE8] bg-[#F7F9FC] p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#1D3754]">
                  <FileCheck2 className="h-4 w-4" />
                  <span>{String(receipt.payload.document_type || receipt.doc_type).replace('_', ' ')}</span>
                </div>
                <button
                  onClick={() => {
                    const win = window.open('', '_blank', 'width=720,height=560');
                    if (win) {
                      win.document.write(receipt.html);
                      win.document.close();
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#D4DCE8] bg-white px-2.5 py-1 text-[11px] font-medium text-[#1D3754]"
                >
                  <Printer className="h-3 w-3" />
                  Print HTML
                </button>
              </div>
              <div className="text-xs text-slate-700 space-y-1">
                <div>
                  Case: <strong>{receipt.case_id}</strong> · Account:{' '}
                  <strong>{receipt.case.account_id}</strong> · Status:{' '}
                  <strong>{receipt.case.status}</strong>
                </div>
                <div>
                  Held: <strong>₹{receipt.case.held_amount.toLocaleString('en-IN')}</strong> · Free:{' '}
                  <strong>₹{receipt.case.free_balance.toLocaleString('en-IN')}</strong> · Fee:{' '}
                  <strong>₹0.00</strong>
                </div>
                <div className="break-all rounded-lg bg-white border border-[#E2E8F0] px-2.5 py-1.5 font-mono text-[10px] text-slate-600">
                  SHA-256: {receipt.sha256_hash}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
