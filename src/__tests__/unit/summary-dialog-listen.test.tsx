/**
 * Regression test: clicking the SummaryDialog "Listen" button must actually
 * start speech, and the audio must NOT be canceled by React re-running
 * effect cleanups.
 *
 * Root cause this guards against: SummaryDialog passes an inline options
 * object to useTextToSpeech. Before useTextToSpeech kept its callbacks
 * stable via refs, `stop` received a fresh identity on every render, so the
 * dialog's unmount-cleanup effect (`useEffect(..., [stop])`) re-ran its
 * cleanup after EVERY render — calling speechSynthesis.cancel() + stop()
 * and killing the utterance the moment it started.
 */
import React from 'react';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { SummaryDialog } from '@/components/summary-dialog';

jest.setTimeout(15000);

// ── Configurable module mocks ─────────────────────────────────────────

let mockPollenBalance: number | null = null;
let mockUsePremiumVoice = false;

jest.mock('@/contexts/ai-config-context', () => ({
  useAIConfig: () => ({
    config: {
      provider: 'pollinations',
      apiKey: '',
      pollinationsApiKey: '',
      openrouterApiKey: '',
      nvidiaApiKey: '',
      usePremiumVoice: mockUsePremiumVoice,
    },
    updateConfig: jest.fn(),
    resetConfig: jest.fn(),
    pollenBalance: mockPollenBalance,
    isBalanceLoading: false,
    refreshBalance: jest.fn(),
  }),
}));

jest.mock('@/contexts/xp-context', () => ({
  useXP: () => ({
    awardXP: jest.fn().mockResolvedValue({ awarded: false, points: 0, level: 1 }),
  }),
}));

jest.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: jest.fn(), dismiss: jest.fn(), toasts: [] }),
}));

// ── SpeechSynthesis mock (records call order) ─────────────────────────

const callLog: string[] = [];
const speechSpeakMock = jest.fn(() => callLog.push('speak'));
const speechCancelMock = jest.fn(() => callLog.push('cancel'));

class MockSpeechSynthesisUtterance {
  text: string;
  voice: any = null;
  rate = 1;
  onboundary: any = null;
  onend: any = null;
  onerror: any = null;
  constructor(text: string) {
    this.text = text;
  }
}

beforeAll(() => {
  (window as any).speechSynthesis = {
    cancel: speechCancelMock,
    // Non-empty voice list: voices are "loaded", so speak proceeds immediately
    getVoices: () => [{ name: 'Google US English', lang: 'en-US' }],
    speak: speechSpeakMock,
    speaking: false,
    paused: false,
  };
  (window as any).SpeechSynthesisUtterance = MockSpeechSynthesisUtterance;
  // Radix ScrollArea requires ResizeObserver, which jsdom does not provide
  (global as any).ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

beforeEach(() => {
  callLog.length = 0;
  speechSpeakMock.mockClear();
  speechCancelMock.mockClear();
  mockPollenBalance = null;
  mockUsePremiumVoice = false;
});

/** Cancels that happened AFTER speech started — the bug signature. */
const cancelsAfterSpeak = () => {
  const lastSpeak = callLog.lastIndexOf('speak');
  return callLog.slice(lastSpeak + 1).filter((c) => c === 'cancel');
};

function renderDialog() {
  return render(
    <SummaryDialog
      isOpen
      onClose={() => {}}
      title="Quantum Computing"
      summary="Quantum computing uses qubits. Superposition allows multiple states. Entanglement links particles."
    />
  );
}

describe('SummaryDialog Listen button', () => {
  it('starts browser speech on click and does not cancel it on re-render', async () => {
    renderDialog();

    fireEvent.click(screen.getByText('Listen'));

    // Exactly one utterance is queued (speak() is deferred a tick to dodge
    // the Chrome/Windows cancel+speak quirk, so wait for it)
    await waitFor(() => expect(speechSpeakMock).toHaveBeenCalledTimes(1));
    // ...and nothing cancels it after it started (regression: the
    // [stop]-keyed cleanup used to call cancel() on every re-render)
    expect(cancelsAfterSpeak()).toHaveLength(0);

    // Button reflects the playing state
    expect(screen.getByText('Stop')).toBeTruthy();
  });

  it('starts native speech via the browser-voice path when credits are exhausted', async () => {
    mockPollenBalance = 0; // balance exhausted → AI Voice forced off

    renderDialog();

    // The deferred effect that flips useAdvancedTTS to false needs a tick
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });

    fireEvent.click(screen.getByText('Listen'));

    await waitFor(() => expect(speechSpeakMock).toHaveBeenCalledTimes(1));
    expect(cancelsAfterSpeak()).toHaveLength(0);
    expect(screen.getByText('Stop')).toBeTruthy();
  });

  it('waits for voices to load, then retries speak when voiceschanged fires', async () => {
    // Override the mock: getVoices() is empty until voices "load" asynchronously
    let voicesChangedHandler: (() => void) | null = null;
    let voicesLoaded = false;
    (window as any).speechSynthesis = {
      cancel: speechCancelMock,
      getVoices: () => (voicesLoaded ? [{ name: 'Google US English', lang: 'en-US' }] : []),
      speak: speechSpeakMock,
      speaking: false,
      paused: false,
      get onvoiceschanged() {
        return voicesChangedHandler;
      },
      set onvoiceschanged(h: (() => void) | null) {
        voicesChangedHandler = h;
      },
    };

    renderDialog();
    fireEvent.click(screen.getByText('Listen'));

    // Voices not loaded yet → speak must be deferred (Chrome would silently
    // drop an utterance started before the voice list is populated)
    expect(speechSpeakMock).not.toHaveBeenCalled();

    // Simulate Chrome finishing the async voice load
    act(() => {
      voicesLoaded = true;
      voicesChangedHandler?.();
    });

    await waitFor(() => expect(speechSpeakMock).toHaveBeenCalledTimes(1));
    expect(cancelsAfterSpeak()).toHaveLength(0);
  });

  it('does not speak if the user clicks stop while voices are still loading', async () => {
    let voicesChangedHandler: (() => void) | null = null;
    (window as any).speechSynthesis = {
      cancel: speechCancelMock,
      getVoices: () => [],
      speak: speechSpeakMock,
      speaking: false,
      paused: false,
      get onvoiceschanged() {
        return voicesChangedHandler;
      },
      set onvoiceschanged(h: (() => void) | null) {
        voicesChangedHandler = h;
      },
    };

    renderDialog();
    fireEvent.click(screen.getByText('Listen')); // deferred, waiting for voices
    fireEvent.click(screen.getByText('Stop')); // user stops while waiting

    // Voices load afterwards — the pending speak must NOT fire
    act(() => {
      voicesChangedHandler?.();
    });
    await new Promise((r) => setTimeout(r, 0));

    expect(speechSpeakMock).not.toHaveBeenCalled();
  });

  it('retries native speech after voices load when credits are exhausted (startSpeech path)', async () => {
    mockPollenBalance = 0; // forces the browser-voice (startSpeech) path
    let voicesChangedHandler: (() => void) | null = null;
    let voicesLoaded = false;
    (window as any).speechSynthesis = {
      cancel: speechCancelMock,
      getVoices: () => (voicesLoaded ? [{ name: 'Google US English', lang: 'en-US' }] : []),
      speak: speechSpeakMock,
      speaking: false,
      paused: false,
      get onvoiceschanged() {
        return voicesChangedHandler;
      },
      set onvoiceschanged(h: (() => void) | null) {
        voicesChangedHandler = h;
      },
    };

    renderDialog();

    // The deferred effect that flips useAdvancedTTS to false needs a tick
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });

    fireEvent.click(screen.getByText('Listen'));

    // Voices not loaded yet → startSpeech must defer the native speak
    expect(speechSpeakMock).not.toHaveBeenCalled();

    act(() => {
      voicesLoaded = true;
      voicesChangedHandler?.();
    });

    await waitFor(() => expect(speechSpeakMock).toHaveBeenCalledTimes(1));
    expect(cancelsAfterSpeak()).toHaveLength(0);
  });
});
