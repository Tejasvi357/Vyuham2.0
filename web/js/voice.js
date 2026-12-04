export function speakGuidance(text, lang = 'en-IN', rate = 0.94, pitch = 1.0, onStart, onEnd) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    onEnd?.();
    return false;
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = lang;
  utterance.rate = rate;
  utterance.pitch = pitch;

  const voices = window.speechSynthesis.getVoices();
  const match =
    voices.find((v) => v.lang.toLowerCase() === lang.toLowerCase()) ||
    voices.find((v) => v.lang.toLowerCase().startsWith(lang.split('-')[0].toLowerCase()));
  if (match) utterance.voice = match;

  utterance.onstart = () => onStart?.();
  utterance.onend = () => onEnd?.();
  utterance.onerror = () => onEnd?.();

  window.speechSynthesis.speak(utterance);
  return true;
}

export function stopSpeaking() {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

export function startSpeechRecognition(lang, onTranscript, onError, onDone) {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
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
    const t = event.results?.[0]?.[0]?.transcript || '';
    if (t) onTranscript(t);
  };
  rec.onerror = (event) => onError?.(event.error || 'Voice error');
  rec.onend = () => onDone?.();
  rec.start();
  return () => rec.stop();
}
