import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from 'firebase/auth';

const firebaseMocks = vi.hoisted(() => {
  let observer: ((user: User | null) => void) | null = null;
  const authObj = { currentUser: null as User | null };

  return {
    auth: authObj,
    googleProvider: { providerId: 'google.com' },
    signInWithPopup: vi.fn(),
    signInWithEmailAndPassword: vi.fn(),
    createUserWithEmailAndPassword: vi.fn(),
    signOut: vi.fn(),
    onAuthStateChanged: vi.fn((_auth: unknown, cb: (user: User | null) => void) => {
      observer = cb;
      cb(authObj.currentUser);
      return () => {
        observer = null;
      };
    }),
    emitAuthUser(user: User | null) {
      authObj.currentUser = user;
      if (observer) observer(user);
    },
    reset() {
      authObj.currentUser = null;
      observer = null;
      this.signInWithPopup.mockReset();
      this.signInWithEmailAndPassword.mockReset();
      this.createUserWithEmailAndPassword.mockReset();
      this.signOut.mockReset();
      this.onAuthStateChanged.mockClear();
    },
  };
});

vi.mock('../firebase', () => ({
  auth: firebaseMocks.auth,
  googleProvider: firebaseMocks.googleProvider,
  signInWithPopup: firebaseMocks.signInWithPopup,
  signInWithEmailAndPassword: firebaseMocks.signInWithEmailAndPassword,
  createUserWithEmailAndPassword: firebaseMocks.createUserWithEmailAndPassword,
  signOut: firebaseMocks.signOut,
  onAuthStateChanged: firebaseMocks.onAuthStateChanged,
}));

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

import { InvestigatorAuthGate } from '../components/InvestigatorAuthGate';
import { App } from '../App';

describe('Investigator Forensics officer sign-in & registration', () => {
  beforeEach(() => {
    firebaseMocks.reset();
  });

  it('signs in with officer test credentials 123456@gmail.com / 123456 and unlocks Investigator workspace', async () => {
    const fakeOfficer = {
      uid: 'officer-123456',
      email: '123456@gmail.com',
      displayName: 'Officer 123456',
    } as unknown as User;

    firebaseMocks.signInWithEmailAndPassword.mockImplementation(async () => {
      firebaseMocks.emitAuthUser(fakeOfficer);
      return { user: fakeOfficer };
    });

    render(<App />);

    // Gate is shown initially for 1. Investigator Forensics
    expect(await screen.findByText(/Sign in for 1\. Investigator Forensics/i)).toBeInTheDocument();

    const emailInput = screen.getByPlaceholderText('officer@vyuham-bank.in');
    const passwordInput = screen.getByPlaceholderText('••••••••');

    fireEvent.change(emailInput, { target: { value: '123456@gmail.com' } });
    fireEvent.change(passwordInput, { target: { value: '123456' } });

    const signInBtn = screen.getByRole('button', { name: /Sign in to Officer Workspace/i });
    await act(async () => {
      fireEvent.click(signInBtn);
    });

    expect(firebaseMocks.signInWithEmailAndPassword).toHaveBeenCalledTimes(1);
    expect(firebaseMocks.signInWithEmailAndPassword).toHaveBeenCalledWith(
      firebaseMocks.auth,
      '123456@gmail.com',
      '123456'
    );

    // Investigator workspace is now unlocked and visible
    await waitFor(() => {
      expect(screen.queryByText(/Sign in for 1\. Investigator Forensics/i)).not.toBeInTheDocument();
    });
    expect(screen.getByText(/Prioritized Alert Queue/i)).toBeInTheDocument();
    expect(screen.getByText(/Monitored Accounts \/ Users/i)).toBeInTheDocument();
    expect(screen.getByText(/Active Risk Score/i)).toBeInTheDocument();
  });

  it('validates missing credentials and surfaces Firebase sign-in errors', async () => {
    firebaseMocks.signInWithEmailAndPassword.mockRejectedValueOnce(
      new Error('Firebase: Error (auth/invalid-credential).')
    );

    render(
      <InvestigatorAuthGate
        targetPortalLabel="1. Investigator Forensics"
        onSwitchToCustomer={vi.fn()}
      />
    );

    // Submitting blank form shows client validation error without calling Firebase
    fireEvent.click(screen.getByRole('button', { name: /Sign in to Officer Workspace/i }));
    expect(screen.getByText('Enter your officer email and password.')).toBeInTheDocument();
    expect(firebaseMocks.signInWithEmailAndPassword).not.toHaveBeenCalled();

    // Submitting invalid credentials surfaces Firebase error message
    fireEvent.change(screen.getByPlaceholderText('officer@vyuham-bank.in'), {
      target: { value: '123456@gmail.com' },
    });
    fireEvent.change(screen.getByPlaceholderText('••••••••'), {
      target: { value: 'wrong-pass' },
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Sign in to Officer Workspace/i }));
    });

    expect(
      await screen.findByText('Firebase: Error (auth/invalid-credential).')
    ).toBeInTheDocument();
  });

  it('supports switching to Register new officer credentials flow and toggling back', async () => {
    firebaseMocks.createUserWithEmailAndPassword.mockResolvedValueOnce({
      user: { uid: 'new-officer', email: '123456@gmail.com' },
    });

    render(
      <InvestigatorAuthGate
        targetPortalLabel="1. Investigator Forensics"
        onSwitchToCustomer={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Register new officer credentials/i }));

    expect(screen.getByRole('button', { name: /Create Officer Account/i })).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('officer@vyuham-bank.in'), {
      target: { value: '123456@gmail.com' },
    });
    fireEvent.change(screen.getByPlaceholderText('••••••••'), {
      target: { value: '123456' },
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Create Officer Account/i }));
    });

    expect(firebaseMocks.createUserWithEmailAndPassword).toHaveBeenCalledWith(
      firebaseMocks.auth,
      '123456@gmail.com',
      '123456'
    );

    fireEvent.click(screen.getByRole('button', { name: /Back to officer sign in/i }));
    expect(screen.getByRole('button', { name: /Sign in to Officer Workspace/i })).toBeInTheDocument();
  });
});
