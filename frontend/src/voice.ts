export function speakGuidance(
  text: string,
  lang: 'en-IN' | 'ta-IN' = 'en-IN',
  rate = 0.94,
  pitch = 1.0,
  onStart?: () => void,
  onEnd?: () => void
): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return false;
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = lang;
  utterance.rate = rate;
  utterance.pitch = pitch;

  const voices = window.speechSynthesis.getVoices();
  const exactVoice =
    voices.find((v) => v.lang.toLowerCase() === lang.toLowerCase()) ||
    voices.find((v) => v.lang.toLowerCase().startsWith(lang.split('-')[0].toLowerCase()));
  if (exactVoice) {
    utterance.voice = exactVoice;
  }

  utterance.onstart = () => onStart?.();
  utterance.onend = () => onEnd?.();
  utterance.onerror = () => onEnd?.();

  window.speechSynthesis.speak(utterance);
  return true;
}

export function stopSpeaking(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function startSpeechRecognition(
  lang: 'en-IN' | 'ta-IN',
  onTranscript: (text: string) => void,
  onError?: (err: string) => void,
  onDone?: () => void
): (() => void) | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  };
  const Recognition = win.SpeechRecognition || win.webkitSpeechRecognition;
  if (!Recognition) {
    onError?.('SpeechRecognition not supported in this browser.');
    onDone?.();
    return null;
  }
  const rec = new Recognition();
  rec.lang = lang;
  rec.interimResults = false;
  rec.maxAlternatives = 1;
  rec.onresult = (event) => {
    const transcript = event.results?.[0]?.[0]?.transcript || '';
    if (transcript) onTranscript(transcript);
  };
  rec.onerror = (event) => {
    onError?.(event.error || 'Voice recognition error');
  };
  rec.onend = () => onDone?.();
  rec.start();
  return () => rec.stop();
}
