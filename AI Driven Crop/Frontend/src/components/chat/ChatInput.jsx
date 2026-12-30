import React, { useEffect, useRef, useState } from "react";
import { Send, Loader2, Mic, MicOff } from "lucide-react";
import { useTranslation } from "react-i18next";

const SPEECH_LANG_MAP = {
  en: "en-IN",
  hi: "hi-IN",
  mr: "mr-IN",
  gu: "gu-IN",
  pa: "pa-IN",
  ta: "ta-IN",
};

export function ChatInput({ onSend, disabled = false, sending = false, language = "en" }) {
  const { t } = useTranslation();
  const [text, setText] = useState("");
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState("");
  const usedVoiceRef = useRef(false);
  const recognitionRef = useRef(null);

  const SpeechRecognition =
    typeof window !== "undefined"
      ? window.SpeechRecognition || window.webkitSpeechRecognition
      : null;

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const toggleVoiceInput = () => {
    setVoiceError("");
    if (!SpeechRecognition) {
      setVoiceError("Voice input is not supported in this browser. Please use Chrome or Edge.");
      return;
    }

    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = SPEECH_LANG_MAP[language] || "en-IN";
    recognition.interimResults = true;
    recognition.continuous = false;

    recognition.onstart = () => {
      setListening(true);
      setVoiceError("");
    };

    recognition.onresult = (event) => {
      let transcript = "";
      for (let i = 0; i < event.results.length; i += 1) {
        transcript += event.results[i][0].transcript;
      }
      if (transcript.trim()) {
        usedVoiceRef.current = true;
        setText(transcript);
      }
    };

    recognition.onerror = (event) => {
      setListening(false);
      const code = event?.error || "unknown";
      if (code === "not-allowed" || code === "service-not-allowed") {
        setVoiceError("Microphone permission denied. Please allow mic access in browser settings.");
      } else if (code === "no-speech") {
        setVoiceError("No speech detected. Please speak closer to the microphone and try again.");
      } else if (code === "network") {
        setVoiceError("Browser speech service network error. Please check internet or try Chrome.");
      } else if (code === "language-not-supported") {
        setVoiceError("Selected voice language is not supported by this browser; try English (EN).");
      } else if (code !== "aborted") {
        setVoiceError(`Voice input error (${code}). Please try again.`);
      }
    };

    recognition.onend = () => setListening(false);

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch (err) {
      setListening(false);
      setVoiceError("Could not start microphone. Please try again.");
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || disabled || sending) return;
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
    }
    const fromVoice = usedVoiceRef.current;
    usedVoiceRef.current = false;
    onSend(trimmed, { fromVoice });
    setText("");
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="p-3 sm:p-4 bg-white border-t border-green-100 rounded-b-2xl">
      {voiceError && (
        <div className="mb-2 px-3 py-1.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
          {voiceError}
        </div>
      )}
      {listening && (
        <div className="mb-2 px-3 py-1.5 rounded-lg bg-green-50 border border-green-200 text-xs text-green-800 font-medium">
          🎤 {t("agrimitra.listening", "Listening... speak now, then press Send")}
        </div>
      )}
      <div className="flex items-end gap-2">
        <textarea
          rows={1}
          maxLength={2000}
          value={text}
          onChange={(e) => {
            usedVoiceRef.current = false;
            setText(e.target.value);
          }}
          onKeyDown={handleKeyDown}
          disabled={disabled || sending}
          placeholder={
            listening
              ? t("agrimitra.listening", "Listening... speak now")
              : t("agrimitra.input_placeholder", "Ask or speak to AgriMitra...")
          }
          className="flex-1 resize-none rounded-xl border border-green-200 px-3.5 py-2.5 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-green-600 focus:border-transparent disabled:bg-gray-50"
        />

        <button
          type="button"
          onClick={toggleVoiceInput}
          disabled={disabled || sending}
          title={listening ? "Stop listening" : "Speak your question"}
          aria-label={listening ? "Stop voice input" : "Start voice input"}
          style={{
            backgroundColor: listening ? "#dc2626" : "#ecfdf5",
            color: listening ? "#ffffff" : "#15803d",
            border: listening ? "1px solid #dc2626" : "1px solid #bbf7d0",
          }}
          className="p-2.5 rounded-xl transition-colors flex items-center justify-center disabled:opacity-50"
        >
          {listening ? <MicOff className="size-4" /> : <Mic className="size-4" />}
        </button>

        <button
          type="submit"
          disabled={!text.trim() || disabled || sending}
          style={{ backgroundColor: "#15803d", color: "#ffffff" }}
          className="px-4 py-2.5 rounded-xl hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5 text-sm font-medium"
        >
          {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
          <span className="hidden sm:inline">{t("agrimitra.send", "Send")}</span>
        </button>
      </div>
    </form>
  );
}
