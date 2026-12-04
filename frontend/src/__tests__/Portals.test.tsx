import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@xyflow/react', () => ({
  ReactFlow: () => <div data-testid="mock-react-flow" />,
  Background: () => null,
  Controls: () => null,
  MiniMap: () => null,
  Position: { Left: 'left', Right: 'right' },
  MarkerType: { ArrowClosed: 'arrowclosed' },
}));

import {
  FALLBACK_ALERTS,
  FALLBACK_AUDIT_LOG,
  FALLBACK_CASES,
  FALLBACK_METRICS,
  FALLBACK_SCENARIOS,
  buildFallbackBrief,
  buildFallbackReceipt,
  scenarioToScoreResponse,
} from '../fallbackData';
import { RbiLegalModal } from '../components/RbiLegalModal';
import { ComplianceView } from '../views/ComplianceView';
import { CustomerClarityView } from '../views/CustomerClarityView';
import { InvestigatorView } from '../views/InvestigatorView';

describe('Vyuham Portal Views (Investigator, Bank Compliance, Customer Clarity)', () => {
  it('renders InvestigatorView metrics, severity badges, 3-signal breakdown, and actions', () => {
    const scoreResult = scenarioToScoreResponse(FALLBACK_SCENARIOS[0]);
    const brief = buildFallbackBrief(scoreResult);
    const onSelectAlert = vi.fn();
    const onFeedback = vi.fn();
    const onSendToCompliance = vi.fn();

    render(
      <InvestigatorView
        scenarios={FALLBACK_SCENARIOS}
        activeScenarioId="mule_ring"
        onSelectScenario={vi.fn()}
        alerts={FALLBACK_ALERTS}
        onSelectAlert={onSelectAlert}
        scoreResult={scoreResult}
        scoringLoading={false}
        copilotBrief={brief}
        briefLoading={false}
        onGenerateBrief={vi.fn()}
        onFeedback={onFeedback}
        feedbackBanner={null}
        weights={{ behavioral: 0.32, anomaly: 0.33, graph: 0.35 }}
        riskThreshold={50}
        monitoredAccountsCount={150}
        totalTransactionsCount={8900}
        onSendToCompliance={onSendToCompliance}
      />
    );

    expect(screen.getByText('Monitored Accounts / Users')).toBeInTheDocument();
    expect(screen.getByText('150')).toBeInTheDocument();
    expect(screen.getByText('91.4 / 100')).toBeInTheDocument();
    expect(screen.getAllByText('CRITICAL').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Behavioral EWMA / Z-Score')).toBeInTheDocument();
    expect(screen.getByText('IsolationForest + Smurfing')).toBeInTheDocument();
    expect(screen.getByText('NetworkX + Salted HMAC Graph')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Confirm Fraud/i }));
    expect(onFeedback).toHaveBeenCalledWith('CONFIRM_FRAUD');

    fireEvent.click(screen.getByRole('button', { name: /Review Surgical Hold in Compliance/i }));
    expect(onSendToCompliance).toHaveBeenCalledTimes(1);
  });

  it('renders ComplianceView surgical hold balances, 7+7+30 SLA milestones, and audit log', () => {
    const activeCase = FALLBACK_CASES[0];
    const scoreResult = scenarioToScoreResponse(FALLBACK_SCENARIOS[0]);
    const onAdvanceClock = vi.fn();

    render(
      <ComplianceView
        activeCase={activeCase}
        scoreResult={scoreResult}
        currentDay={0}
        auditLog={FALLBACK_AUDIT_LOG}
        metrics={FALLBACK_METRICS}
        onApproveHold={vi.fn()}
        onAdvanceClock={onAdvanceClock}
        onRefreshMetrics={vi.fn()}
        busy={false}
      />
    );

    expect(screen.getByText(/Active Lien: VY-2026-0842 · ACC-1126/i)).toBeInTheDocument();
    expect(screen.getByText('Day 0 Hold')).toBeInTheDocument();
    expect(screen.getByText('7-Day Customer')).toBeInTheDocument();
    expect(screen.getByText('7-Day Bank')).toBeInTheDocument();
    expect(screen.getByText('30-Day Police')).toBeInTheDocument();
    expect(screen.getByText('Day-31 Auto-Release')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /\+8 Days \(Day 7\+ Test\)/i }));
    expect(onAdvanceClock).toHaveBeenCalledWith(8);

    fireEvent.click(screen.getByRole('button', { name: /\+31 Days \(Auto-Release\)/i }));
    expect(onAdvanceClock).toHaveBeenCalledWith(31);

    fireEvent.click(screen.getByRole('button', { name: /04.*30-Day Police/i }));
    expect(onAdvanceClock).toHaveBeenCalledWith(8, undefined, 'pol30');

    expect(screen.getByText('CASE_ESCALATED_DAY7')).toBeInTheDocument();
  });

  it('renders CustomerClarityView clean vs. held split, zero-fee receipt, and copilot Q&A', () => {
    const activeCase = FALLBACK_CASES[0];
    const scoreResult = scenarioToScoreResponse(FALLBACK_SCENARIOS[0]);
    const brief = buildFallbackBrief(scoreResult);
    const receipt = buildFallbackReceipt(activeCase);
    const onAskQuestion = vi.fn();
    const onSelectCaseId = vi.fn();

    render(
      <CustomerClarityView
        activeCase={activeCase}
        cases={FALLBACK_CASES}
        onSelectCaseId={onSelectCaseId}
        scoreResult={scoreResult}
        copilotBrief={brief}
        lang="en-IN"
        onToggleLang={vi.fn()}
        autoSpeak={false}
        onToggleAutoSpeak={vi.fn()}
        chatMessages={[]}
        onAskQuestion={onAskQuestion}
        onSubmitProof={vi.fn()}
        onViewReceipt={vi.fn()}
        receipt={receipt}
        busy={false}
      />
    );

    expect(
      screen.getByText(/Confirmed: RBI Targeted Protection active for VY-2026-0842/i)
    ).toBeInTheDocument();
    expect(screen.getAllByText('₹54,000').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('₹85,000').length).toBeGreaterThanOrEqual(1);

    // Official Zero-Fee Hold Receipt card
    expect(screen.getByText(/Official Zero-Fee Hold Receipt/i)).toBeInTheDocument();
    expect(screen.getByText('₹0.00')).toBeInTheDocument();
    expect(screen.getByText(/SHA-256: OFFLINE-VY20260842-SHA256/i)).toBeInTheDocument();

    // Customer lookup & Copilot prompt
    fireEvent.click(screen.getByRole('button', { name: /VY-2026-0843 · ACC-1132/i }));
    expect(onSelectCaseId).toHaveBeenCalledWith('VY-2026-0843');

    const chatInput = screen.getByPlaceholderText(/Ask Vyuham AI \(gemini-3\.8-flash\)/i);
    fireEvent.change(chatInput, { target: { value: 'Can I pay my house rent today?' } });
    fireEvent.click(screen.getByRole('button', { name: /Ask AI/i }));
    expect(onAskQuestion).toHaveBeenCalledWith('Can I pay my house rent today?', 'en-IN');
  });

  it('handles empty/fallback state safely and renders RBI Legal Reference modal', () => {
    render(
      <InvestigatorView
        scenarios={[]}
        activeScenarioId=""
        onSelectScenario={vi.fn()}
        alerts={[]}
        onSelectAlert={vi.fn()}
        scoreResult={null}
        scoringLoading={false}
        copilotBrief={null}
        briefLoading={false}
        onGenerateBrief={vi.fn()}
        onFeedback={vi.fn()}
        feedbackBanner={null}
        weights={{ behavioral: 0.32, anomaly: 0.33, graph: 0.35 }}
        riskThreshold={50}
        monitoredAccountsCount={0}
        totalTransactionsCount={0}
        onSendToCompliance={vi.fn()}
      />
    );
    expect(screen.getByText(/Scoring transaction across Behavioral/i)).toBeInTheDocument();

    render(<RbiLegalModal open={true} onClose={vi.fn()} activeCase={FALLBACK_CASES[0]} />);
    expect(screen.getByText('RBI Rules & Legal Reference')).toBeInTheDocument();
    expect(screen.getByText('Active Surgical Lien (₹0 Fee)')).toBeInTheDocument();
  });
});
