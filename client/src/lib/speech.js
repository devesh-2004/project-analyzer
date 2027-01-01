export function isSpeechRecognitionSupported() {
  if (typeof window === "undefined") return false;
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export function isSpeechSynthesisSupported() {
  if (typeof window === "undefined") return false;
  return Boolean(window.speechSynthesis && typeof window.SpeechSynthesisUtterance !== "undefined");
}

function mapRecognitionError(code) {
  switch (code) {
    case "not-allowed":
    case "service-not-allowed":
      return "Microphone permission was denied. You can enable it in browser settings or type your answer below.";
    case "no-speech":
      return "No speech detected. Speak clearly or type your answer below.";
    case "audio-capture":
      return "No microphone was found on this device. Please use the text input below.";
    case "network":
      return "Speech recognition network error. You can type your answer below.";
    case "aborted":
      return "";
    default:
      return "Voice input stopped unexpectedly. Please use the text input or retry.";
  }
}

export function createSpeechRecognizer({ onInterim, onFinal, onError, onStateChange }) {
  if (!isSpeechRecognitionSupported()) {
    return {
      supported: false,
      start() {
        if (onError) {
          onError("Speech recognition is not supported in this browser. Please use Chrome/Edge or type below.");
        }
      },
      stop() {},
      destroy() {},
    };
  }

  const SpeechRecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition;
  let recognition = null;
  let listening = false;

  const start = () => {
    if (listening) return;
    recognition = new SpeechRecognitionCtor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = "en-US";

    recognition.onstart = () => {
      listening = true;
      if (onStateChange) onStateChange(true);
    };

    recognition.onresult = (event) => {
      let interimTranscript = "";
      let finalTranscript = "";

      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const transcript = result[0]?.transcript || "";
        if (result.isFinal) {
          finalTranscript += transcript;
        } else {
          interimTranscript += transcript;
        }
      }

      if (finalTranscript && onFinal) {
        onFinal(finalTranscript.trim());
      }
      if (onInterim) {
        onInterim(interimTranscript.trim());
      }
    };

    recognition.onerror = (event) => {
      const message = mapRecognitionError(event.error);
      if (message && onError) {
        onError(message);
      }
      listening = false;
      if (onStateChange) onStateChange(false);
    };

    recognition.onend = () => {
      listening = false;
      if (onInterim) onInterim("");
      if (onStateChange) onStateChange(false);
    };

    try {
      recognition.start();
    } catch {
      listening = false;
      if (onStateChange) onStateChange(false);
    }
  };

  const stop = () => {
    if (recognition && listening) {
      try {
        recognition.stop();
      } catch {
        // ignore stop errors
      }
    }
    listening = false;
    if (onStateChange) onStateChange(false);
  };

  const destroy = () => {
    if (recognition) {
      try {
        recognition.onresult = null;
        recognition.onerror = null;
        recognition.onend = null;
        recognition.abort();
      } catch {
        // ignore
      }
      recognition = null;
    }
    listening = false;
  };

  return {
    supported: true,
    start,
    stop,
    destroy,
  };
}

export function createSpeechSynthesizer() {
  const supported = isSpeechSynthesisSupported();
  let muted = false;
  let voices = [];

  const loadVoices = () => {
    if (!supported) return;
    voices = window.speechSynthesis.getVoices() || [];
  };

  if (supported) {
    loadVoices();
    if (typeof window.speechSynthesis.addEventListener === "function") {
      window.speechSynthesis.addEventListener("voiceschanged", loadVoices);
    } else {
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }
  }

  const stop = () => {
    if (!supported) return;
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  };

  const pickPreferredVoice = () => {
    if (voices.length === 0 && supported) {
      voices = window.speechSynthesis.getVoices() || [];
    }
    return (
      voices.find((v) => v.lang?.startsWith("en") && v.localService) ||
      voices.find((v) => v.lang?.startsWith("en")) ||
      null
    );
  };

  const speak = (text, { onStart, onEnd } = {}) => {
    if (!supported || muted || !text) {
      if (onEnd) onEnd();
      return;
    }

    stop();
    const utterance = new window.SpeechSynthesisUtterance(text);
    const voice = pickPreferredVoice();
    if (voice) utterance.voice = voice;
    utterance.rate = 1.02;
    utterance.pitch = 1;

    utterance.onstart = () => {
      if (onStart) onStart();
    };
    utterance.onend = () => {
      if (onEnd) onEnd();
    };
    utterance.onerror = () => {
      if (onEnd) onEnd();
    };

    try {
      window.speechSynthesis.speak(utterance);
    } catch {
      if (onEnd) onEnd();
    }
  };

  const setMuted = (nextMuted) => {
    muted = Boolean(nextMuted);
    if (muted) stop();
    return muted;
  };

  const destroy = () => {
    stop();
    if (supported && typeof window.speechSynthesis.removeEventListener === "function") {
      window.speechSynthesis.removeEventListener("voiceschanged", loadVoices);
    }
  };

  return {
    supported,
    speak,
    stop,
    setMuted,
    isMuted: () => muted,
    destroy,
  };
}
