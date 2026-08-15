/**
 * Tests for the TTS 402 (Pollinations balance exhausted) handling in
 * use-text-to-speech.ts.
 *
 * Verifies that when /api/generate-audio returns HTTP 402:
 *   1. Playback surfaces a clear "credits exhausted" message via onError with
 *      isQuota=true, and falls back to browser SpeechSynthesis.
 *   2. Download surfaces the same quota message (no fallback is possible).
 */
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { useTextToSpeech } from '@/hooks/use-text-to-speech';

// ── Mocks ──────────────────────────────────────────────────────────────

// Mock AI config: premium voice enabled + a Pollinations key present,
// so generateAndPlay takes the server (premium) path instead of browser speech.
jest.mock('@/contexts/ai-config-context', () => ({
  useAIConfig: () => ({
    config: {
      provider: 'pollinations',
      apiKey: '',
      pollinationsApiKey: 'test-pollinations-key',
      openrouterApiKey: '',
      nvidiaApiKey: '',
      usePremiumVoice: true,
    },
    updateConfig: jest.fn(),
    resetConfig: jest.fn(),
    pollenBalance: 0,
    isBalanceLoading: false,
    refreshBalance: jest.fn(),
  }),
}));

// jsdom does not implement SpeechSynthesis — mock it so the browser-voice
// fallback path can be exercised.
const speechSpeakMock = jest.fn();
const speechCancelMock = jest.fn();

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
    // Non-empty voice list: voices are "loaded", so the fallback speaks immediately
    getVoices: () => [{ name: 'Google US English', lang: 'en-US' }],
    speak: speechSpeakMock,
    speaking: false,
  };
  (window as any).SpeechSynthesisUtterance = MockSpeechSynthesisUtterance;
});

// Mock fetch: /api/generate-audio always returns 402.
const fetchMock = jest.fn(async () => ({
  ok: false,
  status: 402,
  json: async () => ({ error: 'AI Voice quota limit reached (402).' }),
  blob: async () => new Blob(),
}));

beforeEach(() => {
  (global as any).fetch = fetchMock;
  speechSpeakMock.mockClear();
  speechCancelMock.mockClear();
});

// ── Harness ────────────────────────────────────────────────────────────

function TtsStopHarness() {
  const { generateAndPlay, stop } = useTextToSpeech({
    onError: () => {},
  });

  return (
    <div>
      <button onClick={() => generateAndPlay('Hello world', 'alloy')}>Play</button>
      <button onClick={stop}>Stop</button>
    </div>
  );
}

function TtsHarness() {
  const [lastError, setLastError] = React.useState<string | null>(null);
  const [lastFlags, setLastFlags] = React.useState<string>('');
  const { generateAndPlay, downloadAudio } = useTextToSpeech({
    onError: (error, isFallback, isQuota) => {
      setLastError(error);
      setLastFlags(JSON.stringify({ isFallback: !!isFallback, isQuota: !!isQuota }));
    },
  });

  return (
    <div>
      <button onClick={() => generateAndPlay('Hello world', 'alloy')}>Play</button>
      <button onClick={() => downloadAudio('Hello world', 'summary')}>Download</button>
      <span data-testid="err">{lastError || ''}</span>
      <span data-testid="flags">{lastFlags}</span>
    </div>
  );
}

// ── Tests ──────────────────────────────────────────────────────────────

describe('useTextToSpeech — 402 handling', () => {
  it('surfaces a clear quota error and falls back to browser speech on 402 during playback', async () => {
    render(<TtsHarness />);

    fireEvent.click(screen.getByText('Play'));

    await waitFor(() => {
      expect(screen.getByTestId('err').textContent).toContain('credits');
    });

    // Clear quota message, flagged as both fallback and quota
    expect(screen.getByTestId('err').textContent).toContain(
      'Your Pollinations voice credits are exhausted'
    );
    expect(screen.getByTestId('flags').textContent).toBe(
      JSON.stringify({ isFallback: true, isQuota: true })
    );

    // Browser SpeechSynthesis fallback actually kicked in (speak() is
    // deferred a tick to dodge the Chrome/Windows cancel+speak quirk)
    expect(speechCancelMock).toHaveBeenCalled();
    await waitFor(() => expect(speechSpeakMock).toHaveBeenCalledTimes(1));
  });

  it('does not fall back to browser speech if the user stopped while the server request was in flight', async () => {
    let resolveFetch!: (value: any) => void;
    const controllableFetch = jest.fn(
      () => new Promise((resolve) => {
        resolveFetch = resolve;
      })
    );
    (global as any).fetch = controllableFetch;

    render(<TtsStopHarness />);

    fireEvent.click(screen.getByText('Play')); // starts the server fetch (premium path)
    fireEvent.click(screen.getByText('Stop')); // user stops while the request is in flight

    // Resolve the in-flight request with a 402
    resolveFetch({
      ok: false,
      status: 402,
      json: async () => ({ error: 'AI Voice quota limit reached (402).' }),
      blob: async () => new Blob(),
    });

    // Let the catch handler (a microtask after the fetch resolves) run
    await new Promise((r) => setTimeout(r, 0));

    // Honor the stop: no browser-speech fallback audio after the user asked for silence
    expect(speechSpeakMock).not.toHaveBeenCalled();
  });

  it('keeps callbacks referentially stable across re-renders (so consumer cleanup effects keyed on `stop` do not run every render)', () => {
    // Regression guard: SummaryDialog passes an inline options object to
    // useTextToSpeech. If the hook recreated its callbacks whenever that
    // object changed identity, `stop` would be a new function every render —
    // and the dialog's `useEffect(..., [stop])` cleanup (which cancels
    // speech) would run after every render, killing playback instantly.
    const captured: Record<string, any> = {};
    function Harness({ n }: { n: number }) {
      const { stop, generateAndPlay, downloadAudio } = useTextToSpeech({
        onError: () => {},
        onEnd: () => {},
      });
      // Capture inside an effect (not during render) to satisfy the
      // react-hooks/immutability lint rule.
      React.useEffect(() => {
        captured[`stop${n}`] = stop;
        captured[`generateAndPlay${n}`] = generateAndPlay;
        captured[`downloadAudio${n}`] = downloadAudio;
      });
      return null;
    }
    const { rerender } = render(<Harness n={1} />);
    rerender(<Harness n={2} />);
    rerender(<Harness n={3} />);
    expect(captured.stop1).toBe(captured.stop2);
    expect(captured.stop2).toBe(captured.stop3);
    expect(captured.generateAndPlay1).toBe(captured.generateAndPlay2);
    expect(captured.downloadAudio1).toBe(captured.downloadAudio3);
  });

  it('surfaces the quota error for downloads on 402 without a speech fallback', async () => {
    render(<TtsHarness />);

    fireEvent.click(screen.getByText('Download'));

    await waitFor(() => {
      expect(screen.getByTestId('err').textContent).toContain('credits');
    });

    expect(screen.getByTestId('flags').textContent).toBe(
      JSON.stringify({ isFallback: false, isQuota: true })
    );

    // Downloads can't fall back to browser speech
    expect(speechSpeakMock).not.toHaveBeenCalled();
  });
});
