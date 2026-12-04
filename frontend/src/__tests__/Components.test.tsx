import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { BeforeAfterCompare } from '../components/BeforeAfterCompare';
import { ConnectionGraph } from '../components/ConnectionGraph';
import { OrbitLedger3D } from '../components/OrbitLedger3D';
import { FALLBACK_SCENARIOS } from '../fallbackData';
import { speakGuidance, startSpeechRecognition, stopSpeaking } from '../voice';

describe('Interactive UI components & voice fallback coverage', () => {
  it('renders BeforeAfterCompare slider and updates split percentage cleanly', () => {
    render(<BeforeAfterCompare heldAmount={18000} freeBalance={127000} />);

    expect(screen.getByText('₹1,27,000 active')).toBeInTheDocument();
    expect(screen.getByText('₹18,000 held')).toBeInTheDocument();
    expect(screen.getByText('88% Spendable')).toBeInTheDocument();

    const slider = screen.getByLabelText(
      /Compare Legacy Full-Account Freeze vs MicroLien Surgical Hold/i
    );
    fireEvent.change(slider, { target: { value: '70' } });
    expect(screen.getByText(/Drag slider · 70% split/i)).toBeInTheDocument();
  });

  it('renders real ConnectionGraph with downstream drain alert & clean state', () => {
    const muleGraph = FALLBACK_SCENARIOS[0].connection_analyzer;
    const { rerender } = render(<ConnectionGraph graph={muleGraph} />);

    expect(
      screen.getByText('Connection Analyzer (NetworkX + Cross-Bank HMAC)')
    ).toBeInTheDocument();
    expect(screen.getByText(/Downstream Drain Highlighted:/i)).toBeInTheDocument();

    const innocentGraph =
      FALLBACK_SCENARIOS.find((s) => s.typology === 'INNOCENT_SPLIT')!.connection_analyzer;
    rerender(<ConnectionGraph graph={innocentGraph} />);
    expect(screen.getByText('No Downstream Drain Shortfall')).toBeInTheDocument();
  });

  it('renders OrbitLedger3D controls (Pause/Spin, Reset) and risk badge', () => {
    render(
      <OrbitLedger3D
        highRisk={true}
        riskScore={91.4}
        accountId="ACC-1126"
        txId="TXN-19001"
        graph={FALLBACK_SCENARIOS[0].connection_analyzer}
      />
    );

    expect(screen.getByText('HIGH RISK (91.4)')).toBeInTheDocument();

    const pauseBtn = screen.getByRole('button', { name: /Pause/i });
    expect(pauseBtn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(pauseBtn);
    const spinBtn = screen.getByRole('button', { name: /Spin/i });
    expect(spinBtn).toHaveAttribute('aria-pressed', 'true');

    // Keyboard rotation and Space toggle on focusable canvas img landmark
    const canvas = screen.getByRole('img', { name: /Interactive 3D risk and hop projection/i });
    fireEvent.keyDown(canvas, { key: 'ArrowRight' });
    fireEvent.keyDown(canvas, { key: ' ' });
    expect(screen.getByRole('button', { name: /Pause/i })).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(screen.getByRole('button', { name: /Reset/i }));
  });

  it('invokes Web Speech TTS cleanly and reports unsupported SpeechRecognition gracefully', () => {
    const spoken = speakGuidance('Clean balance stays unlocked', 'en-IN', 0.9, 1.0);
    expect(spoken).toBe(true);
    stopSpeaking();

    const onError = vi.fn();
    const onDone = vi.fn();
    const stopper = startSpeechRecognition('ta-IN', vi.fn(), onError, onDone);
    expect(stopper).toBeNull();
    expect(onError).toHaveBeenCalledWith('SpeechRecognition not supported in this browser.');
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});
