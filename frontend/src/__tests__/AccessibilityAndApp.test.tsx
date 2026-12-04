import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from 'firebase/auth';

const firebaseMocks = vi.hoisted(() => ({
  auth: { currentUser: null as User | null },
  googleProvider: { providerId: 'google.com' },
  signInWithPopup: vi.fn(),
  signInWithEmailAndPassword: vi.fn(),
  createUserWithEmailAndPassword: vi.fn(),
  signOut: vi.fn(),
  onAuthStateChanged: vi.fn((_auth: unknown, cb: (user: User | null) => void) => {
    cb(null);
    return () => {};
  }),
}));

vi.mock('../firebase', () => firebaseMocks);

vi.mock('../api', () => ({
  API_BASE: 'http://localhost:8000',
  api: {
    health: vi.fn().mockRejectedValue(new Error('offline')),
    getScenarios: vi.fn().mockRejectedValue(new Error('offline')),
    getAlerts: vi.fn().mockRejectedValue(new Error('offline')),
    getCases: vi.fn().mockRejectedValue(new Error('offline')),
    getMetrics: vi.fn().mockRejectedValue(new Error('offline')),
    scoreTransaction: vi.fn().mockRejectedValue(new Error('offline')),
    getCopilotBrief: vi.fn().mockRejectedValue(new Error('offline')),
    askCopilot: vi.fn().mockRejectedValue(new Error('offline')),
    submitFeedback: vi.fn().mockRejectedValue(new Error('offline')),
    createHold: vi.fn().mockRejectedValue(new Error('offline')),
    submitProof: vi.fn().mockRejectedValue(new Error('offline')),
    advanceHold: vi.fn().mockRejectedValue(new Error('offline')),
    getReceipt: vi.fn().mockRejectedValue(new Error('offline')),
  },
}));

vi.mock('@xyflow/react', () => ({
  ReactFlow: () => <div data-testid="mock-react-flow" />,
  Background: () => null,
  Controls: () => null,
  MiniMap: () => null,
  Position: { Left: 'left', Right: 'right' },
  MarkerType: { ArrowClosed: 'arrowclosed' },
}));

import { App } from '../App';
import { RbiLegalModal } from '../components/RbiLegalModal';
import { SAMPLE_HOLD_CASES } from '../constants/cases';

describe('WCAG 2.1 AA Accessibility landmarks, roles, and portal switching', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('exposes skip link, landmarks, lang attributes, aria-live toast, and portal tab switching', async () => {
    render(<App />);

    // Skip link & main landmark
    const skipLink = screen.getByRole('link', { name: /Skip to main workspace/i });
    expect(skipLink).toHaveAttribute('href', '#main-workspace');

    const mainWorkspace = document.getElementById('main-workspace');
    expect(mainWorkspace).toBeInTheDocument();
    expect(mainWorkspace).toHaveAttribute('tabindex', '-1');
    expect(mainWorkspace).toHaveAttribute('lang', 'en-IN');

    // Hindi Devanagari lang attribute & screen-reader case counter
    const devText = screen.getByText('व्युहम् · बैंकिंग अनुपालन');
    expect(devText).toHaveAttribute('lang', 'hi');
    expect(screen.getByText('Sample Cases (04)')).toBeInTheDocument();

    // Navigation & active case select accessibility
    const nav = screen.getByRole('navigation', { name: /Case workspace navigation/i });
    expect(nav).toBeInTheDocument();

    const activeCaseSelect = screen.getByLabelText('Select active case');
    expect(activeCaseSelect).toHaveAttribute('id', 'active-case-select');

    fireEvent.change(activeCaseSelect, { target: { value: 'VY-2026-0843' } });
    expect((activeCaseSelect as HTMLSelectElement).value).toBe('VY-2026-0843');
    expect(screen.getByText(/7-Day Bank Review \/ Day 5/i)).toBeInTheDocument();

    // Bottom prompt input accessibility label
    expect(
      screen.getByLabelText('Ask about this case or an RBI safeguard')
    ).toBeInTheDocument();

    // Status toast uses aria-live="polite"
    await waitFor(() => {
      const statusRegions = screen.getAllByRole('status');
      expect(statusRegions.some((el) => el.getAttribute('aria-live') === 'polite')).toBe(true);
    });

    // Portal switcher tablist & switching directly to public Customer Clarity portal
    const tablist = screen.getByRole('tablist', { name: /Vyuham workspaces/i });
    expect(tablist).toBeInTheDocument();

    const customerNavBtn = screen.getByRole('button', { name: /Customer Clarity/i });
    fireEvent.click(customerNavBtn);

    expect(
      await screen.findByText(/Your daily salary & essential payments stay protected/i)
    ).toBeInTheDocument();
    expect(customerNavBtn).toHaveAttribute('aria-current', 'page');
  });

  it('configures RbiLegalModal with dialog semantics, Escape close, and accessible tabs', () => {
    const onClose = vi.fn();

    render(<RbiLegalModal open={true} onClose={onClose} activeCase={SAMPLE_HOLD_CASES[0]} />);

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAttribute('aria-labelledby', 'rbi-modal-title');

    const title = document.getElementById('rbi-modal-title');
    expect(title?.tagName).toBe('H2');
    expect(title).toHaveTextContent('RBI Rules & Legal Reference');

    const tablist = screen.getByRole('tablist', { name: /RBI legal reference sections/i });
    expect(tablist).toBeInTheDocument();

    const sopTab = screen.getByRole('tab', { name: /SOP checklist/i });
    const refsTab = screen.getByRole('tab', { name: /RBI references/i });
    expect(sopTab).toHaveAttribute('aria-selected', 'true');
    expect(refsTab).toHaveAttribute('aria-selected', 'false');

    // Escape closes the modal
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });
});
