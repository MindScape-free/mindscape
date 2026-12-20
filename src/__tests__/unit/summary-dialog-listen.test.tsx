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
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { SummaryDialog } from '@/components/summary-dialog';

jest.setTimeout(15000);

// ── Configurable module mocks ─────────────────────────────────────────

let mockPollenBalance: number | null = null;
let mockUsePremiumVoice = false;
let mockPackStatus = 'idle';
const mockPackGenerate = jest.fn();
const mockPreload = jest.fn();
jest.mock('@/hooks/use-summary-voice-pack', () => ({
  useSummaryVoicePack: () => ({ status: mockPackStatus, progress: 35, generate: mockPackGenerate, preload: mockPreload }),
}));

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

jest.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: jest.fn(), dismiss: jest.fn(), toasts: [] }),
}));

// ── SpeechSynthesis mock (records call order) ─────────────────────────

const callLog: string[] = [];
const speechSpeakMock = jest.fn((_utterance: MockSpeechSynthesisUtterance) => callLog.push('speak'));
const speechPauseMock = jest.fn();
const speechResumeMock = jest.fn();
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
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
    // Non-empty voice list: voices are "loaded", so speak proceeds immediately
    getVoices: () => [{ name: 'Google US English', lang: 'en-US' }],
    speak: speechSpeakMock,
    get speaking() { return speechSpeakMock.mock.calls.length > 0; },
    get paused() { return speechPauseMock.mock.calls.length > speechResumeMock.mock.calls.length; },
    pause: speechPauseMock,
    resume: speechResumeMock,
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
  speechPauseMock.mockClear();
  speechResumeMock.mockClear();
  mockPollenBalance = null;
  mockUsePremiumVoice = false;
  mockPackStatus = 'idle';
  mockPackGenerate.mockReset();
  mockPreload.mockClear();
});

/** Cancels that happened AFTER speech started — the bug signature. */
const cancelsAfterSpeak = () => {
  const lastSpeak = callLog.lastIndexOf('speak');
  return callLog.slice(lastSpeak + 1).filter((c) => c === 'cancel');
};

function renderDialog(onReload?: () => void) {
  return render(
    <SummaryDialog
      isOpen
      onClose={() => {}}
      onReload={onReload}
      title="Quantum Computing"
      summary="Quantum computing uses qubits. Superposition allows multiple states. Entanglement links particles."
    />
  );
}

describe('SummaryDialog Listen button', () => {
  it('starts browser speech on click and does not cancel it on re-render', async () => {
    renderDialog();

    fireEvent.click(screen.getByRole('button', { name: 'Listen' }));

    // Exactly one utterance is queued (speak() is deferred a tick to dodge
    // the Chrome/Windows cancel+speak quirk, so wait for it)
    await waitFor(() => expect(speechSpeakMock).toHaveBeenCalledTimes(1));
    // ...and nothing cancels it after it started (regression: the
    // [stop]-keyed cleanup used to call cancel() on every re-render)
    expect(cancelsAfterSpeak()).toHaveLength(0);

    // Button reflects the playing state
    expect(screen.getByRole('button', { name: 'Pause' })).toBeTruthy();
  });


  it('pauses and resumes the same utterance without restarting it', async () => {
    renderDialog();
    fireEvent.click(screen.getByRole('button', { name: 'Listen' }));
    await waitFor(() => expect(speechSpeakMock).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    expect(speechPauseMock).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    expect(speechResumeMock).toHaveBeenCalledTimes(1);
    expect(speechSpeakMock).toHaveBeenCalledTimes(1);
    expect(cancelsAfterSpeak()).toHaveLength(0);
  });

  it('opens separate keyboard-accessible cards without replacing the reading content', async () => {
    const reload = jest.fn();
    renderDialog(reload);
    const point = screen.getByText('Superposition allows multiple states.');
    const speed = screen.getByRole('button', { name: 'Playback speed' });
    fireEvent.keyDown(speed, { key: 'Enter' });
    const menu = screen.getByRole('menu');
    expect(menu.contains(point)).toBe(false);
    expect(screen.getByText('Superposition allows multiple states.')).toBe(point);
    fireEvent.click(screen.getByRole('menuitemradio', { name: '1.25×' }));
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());

    fireEvent.keyDown(screen.getByRole('button', { name: 'Voice' }), { key: 'Enter' });
    const voice = screen.getByRole('menuitemradio', { name: 'Browser voice' });
    expect(voice.getAttribute('aria-checked')).toBe('true');
    expect(screen.queryByRole('menuitemradio', { name: '1.25×' })).toBeNull();
    fireEvent.keyDown(voice, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(screen.getByRole('dialog')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Listen' }));
    await waitFor(() => expect(speechSpeakMock).toHaveBeenCalledTimes(1));
    expect(speechSpeakMock.mock.calls[0]).toEqual([expect.objectContaining({ rate: 1.25 })]);

    fireEvent.keyDown(screen.getByRole('button', { name: 'Save summary' }), { key: 'Enter' });
    expect(screen.getByRole('menuitem', { name: 'Save TXT' })).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('menuitem', { name: 'Save TXT' }), { key: 'Escape' });
    fireEvent.keyDown(screen.getByRole('button', { name: 'Regenerate summary' }), { key: 'Enter' });
    expect(reload).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Generate again' }));
    expect(reload).toHaveBeenCalledTimes(1);
  });


  it('uses the exact same on-device voice for playback and the MP3 export', async () => {
    mockPackStatus = 'ready';
    const mp3 = new Blob(['voice fixture'], { type: 'audio/mpeg' });
    mockPackGenerate.mockResolvedValue(mp3);
    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    const origAudio = window.Audio;
    const create = jest.fn((_blob: Blob) => 'blob:free-voice');
    const play = jest.fn(() => Promise.resolve());
    const clickLink = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    URL.createObjectURL = create;
    URL.revokeObjectURL = jest.fn();
    window.Audio = jest.fn(() => ({ src: 'blob:free-voice', play, pause: jest.fn() })) as unknown as typeof Audio;

    const originalFetch = globalThis.fetch;
    const fetchMock = jest.fn().mockRejectedValue(new Error('No API requests allowed'));
    globalThis.fetch = fetchMock;
    const { unmount } = renderDialog();
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Listen' }));
      await waitFor(() => expect(play).toHaveBeenCalledTimes(1));
      expect(speechSpeakMock).not.toHaveBeenCalled();
      fireEvent.keyDown(screen.getByRole('button', { name: 'Save summary' }), { key: 'Enter' });
      fireEvent.click(screen.getByRole('menuitem', { name: 'Save MP3' }));
      await waitFor(() => expect(clickLink).toHaveBeenCalledTimes(1));
      expect(clickLink.mock.contexts[0]).toMatchObject({ download: 'Quantum_Computing_Summary.mp3' });
      expect(mockPackGenerate.mock.calls[1]).toEqual(mockPackGenerate.mock.calls[0]);
      expect(create.mock.calls).toEqual([[mp3], [mp3]]);
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      unmount();
      globalThis.fetch = originalFetch;
      clickLink.mockRestore();
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
      window.Audio = origAudio;
    }
  });

  it('keeps Browser Voice available and disables MP3 while the pack downloads', () => {
    mockPackStatus = 'loading';
    renderDialog();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Voice' }), { key: 'Enter' });
    expect(screen.getByRole('status').textContent).toContain('35%');
    expect(screen.queryByRole('menuitemradio', { name: 'AI voice' })).toBeNull();
    fireEvent.keyDown(screen.getByRole('menuitemradio', { name: 'Browser voice' }), { key: 'Escape' });
    fireEvent.keyDown(screen.getByRole('button', { name: 'Save summary' }), { key: 'Enter' });
    expect(screen.getByRole('menuitem', { name: 'Save MP3' }).getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByRole('menuitem', { name: 'Save TXT' }).getAttribute('aria-disabled')).toBeNull();
  });

  it('starts native speech via the browser-voice path when credits are exhausted', async () => {
    mockPollenBalance = 0; // balance exhausted → AI Voice forced off

    renderDialog();

    // The deferred effect that flips useAdvancedTTS to false needs a tick
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });

    fireEvent.click(screen.getByRole('button', { name: 'Listen' }));

    await waitFor(() => expect(speechSpeakMock).toHaveBeenCalledTimes(1));
    expect(cancelsAfterSpeak()).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Pause' })).toBeTruthy();
  });

  it('waits for voices to load, then retries speak when voiceschanged fires', async () => {
    // Override the mock: getVoices() is empty until voices "load" asynchronously
    let voicesChangedHandler: (() => void) | null = null;
    let voicesLoaded = false;
    (window as any).speechSynthesis = {
      cancel: speechCancelMock,
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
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
    fireEvent.click(screen.getByRole('button', { name: 'Listen' }));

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

  it('does not speak if the user pauses while voices are still loading', async () => {
    let voicesChangedHandler: (() => void) | null = null;
    (window as any).speechSynthesis = {
      cancel: speechCancelMock,
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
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
    fireEvent.click(screen.getByRole('button', { name: 'Listen' })); // deferred, waiting for voices
    fireEvent.click(screen.getByRole('button', { name: 'Pause' })); // user pauses while waiting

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
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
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

    fireEvent.click(screen.getByRole('button', { name: 'Listen' }));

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

it('keeps existing punctuation on summary bullets and completes fragments', () => {
  render(<SummaryDialog isOpen onClose={() => {}} title="Water" summary={'- What changes?\n- Water moves.\n- It becomes vapor'} />);
  expect(screen.getByText('What changes?')).toBeInTheDocument();
  expect(screen.getByText('Water moves.')).toBeInTheDocument();
  expect(screen.getByText('It becomes vapor.')).toBeInTheDocument();
});
