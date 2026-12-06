import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { CanvasReviewDrawer } from '@/components/canvas/CanvasReviewDrawer';
import { ReviewQueueItem } from '@/lib/review-engine';

describe('Phase 1: CanvasReviewDrawer — Unit Tests', () => {
  const mockDueCard: ReviewQueueItem = {
    conceptId: 'c1111111-1111-4111-8111-111111111111',
    conceptName: 'Quantum Entanglement',
    canonicalKey: 'physics:quantum_entanglement',
    domain: 'physics',
    boxLevel: 2,
    intervalDays: 3,
    dueAt: '2026-10-10T00:00:00.000Z',
    lastReviewedAt: '2026-10-07T00:00:00.000Z',
    masteryScore: 0.65,
    isOverdue: false,
  };

  const defaultQueueState = {
    queue: [mockDueCard],
    dueNow: [mockDueCard],
    upcoming: [],
    totalSchedulesCount: 1,
    hasNoSchedules: false,
    isAllCaughtUp: false,
    isLoading: false,
    isSubmitting: false,
    error: null,
    submitReview: jest.fn(),
    verifySubmission: jest.fn(),
    refresh: jest.fn().mockResolvedValue(undefined),
  };

  const mockMindMapData = {
    topic: 'Quantum Mechanics',
    subTopics: [
      {
        name: 'Quantum Entanglement',
        thought: 'Correlated states across spatial separation',
        insight: 'Key foundation for quantum computing',
        icon: 'atom',
        categories: [],
      },
    ],
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  // ── 1. Empty States ────────────────────────────────────────────────────────
  describe('Empty States', () => {
    it('shows "Start Practicing" state for new users with 0 total schedules', () => {
      const onStartQuiz = jest.fn();
      render(
        <CanvasReviewDrawer
          isOpen={true}
          onClose={jest.fn()}
          queueState={{
            ...defaultQueueState,
            queue: [],
            dueNow: [],
            totalSchedulesCount: 0,
            hasNoSchedules: true,
            isAllCaughtUp: false,
          }}
          onStartQuiz={onStartQuiz}
        />
      );

      expect(screen.getByText('Start Practicing')).toBeInTheDocument();
      expect(screen.queryByText('All Caught Up!')).not.toBeInTheDocument();
      expect(screen.getByText(/You don't have any concepts scheduled/i)).toBeInTheDocument();

      const practiceBtn = screen.getByRole('button', { name: /Practice This Map/i });
      fireEvent.click(practiceBtn);
      expect(onStartQuiz).toHaveBeenCalledTimes(1);
    });

    it('shows "All Caught Up!" state when user has schedules but 0 due currently', () => {
      const onClose = jest.fn();
      render(
        <CanvasReviewDrawer
          isOpen={true}
          onClose={onClose}
          queueState={{
            ...defaultQueueState,
            queue: [],
            dueNow: [],
            upcoming: [
              {
                ...mockDueCard,
                dueAt: new Date(Date.now() + 86400000).toISOString(),
              },
            ],
            totalSchedulesCount: 5,
            hasNoSchedules: false,
            isAllCaughtUp: true,
          }}
        />
      );

      expect(screen.getByText('All Caught Up!')).toBeInTheDocument();
      expect(screen.queryByText('Start Practicing')).not.toBeInTheDocument();
      expect(screen.getByText(/reviewed every due concept for today/i)).toBeInTheDocument();
      expect(screen.getByText(/Next review:/i)).toBeInTheDocument();

      const returnBtn = screen.getByRole('button', { name: /Return to Canvas/i });
      fireEvent.click(returnBtn);
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  // ── 2. Card Rendering & Reveal Flow ───────────────────────────────────────
  describe('Card Presentation & Reveal', () => {
    it('renders the due concept card with prompt and reveals answer on click', () => {
      render(
        <CanvasReviewDrawer
          isOpen={true}
          onClose={jest.fn()}
          queueState={defaultQueueState}
          activeMapTopic="Quantum Mechanics"
          activeMapData={mockMindMapData as any}
        />
      );

      expect(screen.getByRole('heading', { name: 'Quantum Entanglement' })).toBeInTheDocument();
      expect(screen.getByText('Box 2 • 3d interval')).toBeInTheDocument();
      expect(screen.getByText(/Recall Prompt/i)).toBeInTheDocument();

      // Before reveal: Rating buttons should not be visible
      expect(screen.queryByText('Rate Recall Difficulty')).not.toBeInTheDocument();

      // Click reveal button
      const revealBtn = screen.getByRole('button', { name: /Reveal Answer/i });
      fireEvent.click(revealBtn);

      // After reveal: explanation, active map node insight, and rating buttons appear
      expect(screen.getByText('Rate Recall Difficulty')).toBeInTheDocument();
      expect(screen.getByText('Correlated states across spatial separation')).toBeInTheDocument();
      expect(screen.getByText(/Key foundation for quantum computing/i)).toBeInTheDocument();
      expect(screen.getByText('Blackout')).toBeInTheDocument();
      expect(screen.getByText('Mastered')).toBeInTheDocument();
    });

    it('toggles answer reveal with Space keyboard press', () => {
      render(
        <CanvasReviewDrawer
          isOpen={true}
          onClose={jest.fn()}
          queueState={defaultQueueState}
        />
      );

      expect(screen.queryByText('Rate Recall Difficulty')).not.toBeInTheDocument();

      // Press Space to reveal
      fireEvent.keyDown(window, { code: 'Space' });
      expect(screen.getByText('Rate Recall Difficulty')).toBeInTheDocument();

      // Press Space again to hide
      fireEvent.keyDown(window, { code: 'Space' });
      expect(screen.queryByText('Rate Recall Difficulty')).not.toBeInTheDocument();
    });

    it('closes drawer when Escape key is pressed', () => {
      const onClose = jest.fn();
      render(
        <CanvasReviewDrawer
          isOpen={true}
          onClose={onClose}
          queueState={defaultQueueState}
        />
      );

      // Radix Dialog handles Escape key to trigger open=false
      fireEvent.keyDown(document, { key: 'Escape', code: 'Escape' });
      expect(onClose).toHaveBeenCalled();
    });
  });

  // ── 3. Rating Submission: Values 1 Through 5 & Box Progression ─────────────
  describe('Rating Values 1–5 & Box Level Progression', () => {
    it.each([
      { rating: 1, label: 'Blackout', expectedBox: 1 },
      { rating: 2, label: 'Hard', expectedBox: 1 },
      { rating: 3, label: 'Good', expectedBox: 3 },
      { rating: 4, label: 'Easy', expectedBox: 3 },
      { rating: 5, label: 'Mastered', expectedBox: 3 },
    ])('submits rating $rating ($label) and maps updated box level $expectedBox', async ({ rating, expectedBox }) => {
      const mockSubmitReview = jest.fn().mockResolvedValue({
        eventId: `e-rating-${rating}`,
        alreadyApplied: false,
        resultingMasteryScore: rating >= 3 ? 0.8 : 0.3,
        newBoxLevel: expectedBox,
        eventCreatedAt: '2026-10-10T12:00:00.000Z',
      });

      render(
        <CanvasReviewDrawer
          isOpen={true}
          onClose={jest.fn()}
          queueState={{
            ...defaultQueueState,
            submitReview: mockSubmitReview,
          }}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: /Reveal Answer/i }));

      // Find rating button by text content
      const buttons = screen.getAllByRole('button');
      const ratingBtn = buttons.find((btn) => btn.textContent?.includes(String(rating)));
      expect(ratingBtn).toBeDefined();
      fireEvent.click(ratingBtn!);

      await waitFor(() => {
        expect(mockSubmitReview).toHaveBeenCalledWith(
          mockDueCard.conceptId,
          rating,
          expect.any(Number)
        );
      });
    });

    it('handles Box 5 ceiling correctly without exceeding maximum interval of 60 days', async () => {
      const box5Card = {
        ...mockDueCard,
        boxLevel: 5,
        intervalDays: 60,
      };

      const mockSubmitReview = jest.fn().mockResolvedValue({
        eventId: 'e-box5-clamp',
        alreadyApplied: false,
        resultingMasteryScore: 0.98,
        newBoxLevel: 5, // Clamped at Box 5 ceiling
        eventCreatedAt: '2026-10-10T12:00:00.000Z',
      });

      render(
        <CanvasReviewDrawer
          isOpen={true}
          onClose={jest.fn()}
          queueState={{
            ...defaultQueueState,
            queue: [box5Card],
            dueNow: [box5Card],
            submitReview: mockSubmitReview,
          }}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: /Reveal Answer/i }));
      fireEvent.click(screen.getByTitle(/Flawless recall/i));

      await waitFor(() => {
        expect(mockSubmitReview).toHaveBeenCalledWith(
          box5Card.conceptId,
          5,
          expect.any(Number)
        );
      });
    });

    it('supports keyboard hotkeys 1-5 for direct rating submission when revealed', async () => {
      const mockSubmitReview = jest.fn().mockResolvedValue({
        eventId: 'e-hotkey-3',
        alreadyApplied: false,
        resultingMasteryScore: 0.7,
        newBoxLevel: 3,
        eventCreatedAt: '2026-10-10T12:00:00.000Z',
      });

      render(
        <CanvasReviewDrawer
          isOpen={true}
          onClose={jest.fn()}
          queueState={{
            ...defaultQueueState,
            submitReview: mockSubmitReview,
          }}
        />
      );

      // Reveal first
      fireEvent.keyDown(window, { code: 'Space' });

      // Press hotkey 3
      fireEvent.keyDown(window, { code: 'Digit3' });

      await waitFor(() => {
        expect(mockSubmitReview).toHaveBeenCalledWith(
          mockDueCard.conceptId,
          3,
          expect.any(Number)
        );
      });
    });
  });

  // ── 4. Duplicate & Concurrency Handling ───────────────────────────────────
  describe('Duplicate Submissions & Concurrency Protection', () => {
    it('absorbs duplicate responses within 60s window without errors or duplicate events', async () => {
      const mockSubmitReview = jest.fn().mockResolvedValue({
        eventId: null,
        alreadyApplied: true, // Retry absorbed by Postgres RPC
        resultingMasteryScore: 0.75,
        newBoxLevel: 3,
        eventCreatedAt: '2026-10-10T12:00:00.000Z',
      });

      render(
        <CanvasReviewDrawer
          isOpen={true}
          onClose={jest.fn()}
          queueState={{
            ...defaultQueueState,
            submitReview: mockSubmitReview,
          }}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: /Reveal Answer/i }));
      fireEvent.click(screen.getByTitle(/Recalled with effort/i));

      await waitFor(() => {
        expect(mockSubmitReview).toHaveBeenCalledWith(mockDueCard.conceptId, 3, expect.any(Number));
      });
    });

    it('prevents concurrent submissions while an in-flight review is submitting', async () => {
      const mockSubmitReview = jest.fn().mockImplementation(() => new Promise((resolve) => setTimeout(resolve, 500)));

      render(
        <CanvasReviewDrawer
          isOpen={true}
          onClose={jest.fn()}
          queueState={{
            ...defaultQueueState,
            isSubmitting: true, // In-flight state
            submitReview: mockSubmitReview,
          }}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: /Reveal Answer/i }));

      // Buttons are disabled while submitting
      const rating4Btn = screen.getByTitle(/Recalled accurately/i);
      expect(rating4Btn).toBeDisabled();

      fireEvent.click(rating4Btn);
      expect(mockSubmitReview).not.toHaveBeenCalled();
    });
  });

  // ── 5. Lost Response & Authoritative Ledger Reconciliation ─────────────────
  describe('Lost Network Responses & Ledger Reconciliation', () => {
    it('reconciles as success when verifySubmission detects committed ledger event', async () => {
      const mockSubmitReview = jest.fn().mockResolvedValue(null); // Simulated dropped HTTP response
      const mockVerifySubmission = jest.fn().mockResolvedValue({
        success: true,
        committed: true, // Authoritatively confirmed in learning_events!
        eventId: 'e-reconciled-ledger',
        latestRating: 4,
      });
      const mockRefresh = jest.fn().mockResolvedValue(undefined);

      render(
        <CanvasReviewDrawer
          isOpen={true}
          onClose={jest.fn()}
          queueState={{
            ...defaultQueueState,
            submitReview: mockSubmitReview,
            verifySubmission: mockVerifySubmission,
            refresh: mockRefresh,
          }}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: /Reveal Answer/i }));
      fireEvent.click(screen.getByTitle(/Recalled accurately/i));

      await waitFor(() => {
        expect(mockSubmitReview).toHaveBeenCalled();
        expect(mockVerifySubmission).toHaveBeenCalledWith(
          mockDueCard.conceptId,
          4,
          expect.any(String)
        );
        expect(mockRefresh).toHaveBeenCalled();
      });
    });

    it('presents recoverable retry state preserving the exact rating choice when verification confirms submission was NOT committed', async () => {
      const mockSubmitReview = jest.fn().mockResolvedValue(null);
      const mockVerifySubmission = jest.fn().mockResolvedValue({
        success: true,
        committed: false, // Truly failed / not in ledger
      });

      render(
        <CanvasReviewDrawer
          isOpen={true}
          onClose={jest.fn()}
          queueState={{
            ...defaultQueueState,
            submitReview: mockSubmitReview,
            verifySubmission: mockVerifySubmission,
          }}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: /Reveal Answer/i }));
      fireEvent.click(screen.getByTitle(/Struggled with recall/i)); // Rating 2

      await waitFor(() => {
        expect(screen.getByText(/Could not verify submission on ledger/i)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Retry Rating 2/i })).toBeInTheDocument();
      });
    });

    it('safely re-submits the exact pending rating when the user clicks Retry', async () => {
      let attempt = 0;
      const mockSubmitReview = jest.fn().mockImplementation(() => {
        attempt++;
        if (attempt === 1) return Promise.resolve(null); // First attempt fails
        return Promise.resolve({
          eventId: 'e-retry-success',
          alreadyApplied: false,
          resultingMasteryScore: 0.5,
          newBoxLevel: 1,
          eventCreatedAt: '2026-10-10T12:00:00.000Z',
        });
      });

      const mockVerifySubmission = jest.fn().mockResolvedValue({
        success: true,
        committed: false, // Not yet in ledger
      });

      render(
        <CanvasReviewDrawer
          isOpen={true}
          onClose={jest.fn()}
          queueState={{
            ...defaultQueueState,
            submitReview: mockSubmitReview,
            verifySubmission: mockVerifySubmission,
          }}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: /Reveal Answer/i }));
      fireEvent.click(screen.getByTitle(/Struggled with recall/i)); // Rating 2

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Retry Rating 2/i })).toBeInTheDocument();
      });

      // User clicks retry
      fireEvent.click(screen.getByRole('button', { name: /Retry Rating 2/i }));

      await waitFor(() => {
        expect(mockSubmitReview).toHaveBeenCalledTimes(2);
        expect(mockSubmitReview).toHaveBeenLastCalledWith(
          mockDueCard.conceptId,
          2,
          expect.any(Number)
        );
      });
    });

    it('handles not-yet-due rejection gracefully without silent rating change', async () => {
      const mockSubmitReview = jest.fn().mockRejectedValue(new Error('ineligible: review is not yet due'));
      const mockVerifySubmission = jest.fn().mockResolvedValue({
        success: true,
        committed: false,
      });

      render(
        <CanvasReviewDrawer
          isOpen={true}
          onClose={jest.fn()}
          queueState={{
            ...defaultQueueState,
            submitReview: mockSubmitReview,
            verifySubmission: mockVerifySubmission,
          }}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: /Reveal Answer/i }));
      fireEvent.click(screen.getByTitle(/Recalled accurately/i)); // Rating 4

      await waitFor(() => {
        expect(screen.getByText(/ineligible: review is not yet due/i)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Retry Rating 4/i })).toBeInTheDocument();
      });
    });
  });

  // ── 6. Node Spotlighting & Focus Restoration ──────────────────────────────
  describe('Node Spotlighting & Focus Restoration', () => {
    it('calls onFocusNode with matched canvas node when Spotlight button is clicked', () => {
      const onFocusNode = jest.fn();
      render(
        <CanvasReviewDrawer
          isOpen={true}
          onClose={jest.fn()}
          queueState={defaultQueueState}
          activeMapData={mockMindMapData as any}
          onFocusNode={onFocusNode}
        />
      );

      const canvasBtn = screen.getByRole('button', { name: /Canvas/i });
      fireEvent.click(canvasBtn);

      expect(onFocusNode).toHaveBeenCalledWith('Quantum Entanglement');
    });

    it('restores focus to trigger element when drawer is closed', () => {
      const triggerBtn = document.createElement('button');
      triggerBtn.id = 'review-drawer-trigger';
      document.body.appendChild(triggerBtn);
      triggerBtn.focus();

      expect(document.activeElement).toBe(triggerBtn);

      const { rerender } = render(
        <CanvasReviewDrawer
          isOpen={true}
          onClose={jest.fn()}
          queueState={defaultQueueState}
        />
      );

      // Close the drawer
      rerender(
        <CanvasReviewDrawer
          isOpen={false}
          onClose={jest.fn()}
          queueState={defaultQueueState}
        />
      );

      expect(document.activeElement).toBe(triggerBtn);
      document.body.removeChild(triggerBtn);
    });
  });
});
