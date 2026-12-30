import React, { useState } from "react";
import { Bot, User, Volume2, Square } from "lucide-react";
import { SourceReferences } from "./SourceReferences";
import { FeedbackActions } from "./FeedbackActions";

const TTS_LANG_MAP = {
  en: "en-IN",
  hi: "hi-IN",
  mr: "mr-IN",
  gu: "gu-IN",
  pa: "pa-IN",
  ta: "ta-IN",
};

export function speakText(text, language = "en", onEnd) {
  if (typeof window === "undefined" || !window.speechSynthesis || !text) return;
  window.speechSynthesis.cancel();
  const cleanText = text
    .replace(/\[Source\s*\d+\]/gi, "")
    .replace(/[#*_`]/g, "")
    .trim();
  const utterance = new SpeechSynthesisUtterance(cleanText);
  utterance.lang = TTS_LANG_MAP[language] || "en-IN";
  utterance.rate = 0.98;
  if (onEnd) utterance.onend = onEnd;
  if (onEnd) utterance.onerror = onEnd;
  window.speechSynthesis.speak(utterance);
}

function renderInlineBold(text) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} style={{ fontWeight: 600 }}>
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function FormattedMessageBody({ content }) {
  if (!content) return null;

  // Normalize inline "### " or " 1. " / " * " breaks if model collapsed lines
  const normalized = content
    .replace(/\s+(#{2,4}\s+)/g, "\n\n$1")
    .replace(/:\s+(\d+\.\s+\*\*)/g, ":\n$1")
    .replace(/\s+(\*\s+\*\*)/g, "\n$1");

  const lines = normalized.split(/\r?\n/);
  const blocks = [];
  let listItems = [];
  let listType = null;

  const flushList = () => {
    if (!listItems.length) return;
    if (listType === "ol") {
      blocks.push(
        <ol key={`ol-${blocks.length}`} style={{ paddingLeft: "18px", margin: "6px 0", listStyleType: "decimal" }}>
          {listItems.map((item, i) => (
            <li key={i} style={{ marginBottom: "4px" }}>
              {renderInlineBold(item)}
            </li>
          ))}
        </ol>
      );
    } else {
      blocks.push(
        <ul key={`ul-${blocks.length}`} style={{ paddingLeft: "18px", margin: "6px 0", listStyleType: "disc" }}>
          {listItems.map((item, i) => (
            <li key={i} style={{ marginBottom: "4px" }}>
              {renderInlineBold(item)}
            </li>
          ))}
        </ul>
      );
    }
    listItems = [];
    listType = null;
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      flushList();
      return;
    }

    const headingMatch = line.match(/^#{1,4}\s+(.+)$/);
    if (headingMatch) {
      flushList();
      const headingText = headingMatch[1].replace(/\*\*/g, "");
      blocks.push(
        <h4
          key={`h-${idx}`}
          style={{
            fontWeight: 700,
            fontSize: "14px",
            color: "#14532d",
            marginTop: blocks.length ? "10px" : "2px",
            marginBottom: "4px",
          }}
        >
          {headingText}
        </h4>
      );
      return;
    }

    const olMatch = line.match(/^\d+\.\s+(.+)$/);
    if (olMatch) {
      if (listType !== "ol") flushList();
      listType = "ol";
      listItems.push(olMatch[1]);
      return;
    }

    const ulMatch = line.match(/^[-*•]\s+(.+)$/);
    if (ulMatch) {
      if (listType !== "ul") flushList();
      listType = "ul";
      listItems.push(ulMatch[1]);
      return;
    }

    flushList();
    blocks.push(
      <p key={`p-${idx}`} style={{ marginBottom: "6px" }}>
        {renderInlineBold(line)}
      </p>
    );
  });

  flushList();
  return <div className="text-sm leading-relaxed">{blocks}</div>;
}

export function ChatMessage({ message, onFeedback }) {
  const isUser = message.role === "user";
  const [speaking, setSpeaking] = useState(false);

  const handleToggleSpeak = () => {
    if (typeof window === "undefined" || !window.speechSynthesis) return;
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    setSpeaking(true);
    speakText(message.content, message.language || "en", () => setSpeaking(false));
  };

  return (
    <div className={`flex items-start gap-3 ${isUser ? "flex-row-reverse" : ""}`}>
      <div
        style={{
          backgroundColor: isUser ? "#15803d" : "#dcfce7",
          color: isUser ? "#ffffff" : "#166534",
        }}
        className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 shadow-sm border border-green-200"
      >
        {isUser ? <User className="size-4" /> : <Bot className="size-4" />}
      </div>

      <div
        style={
          isUser
            ? { backgroundColor: "#15803d", color: "#ffffff" }
            : { backgroundColor: "#ffffff", color: "#1f2937" }
        }
        className="max-w-[85%] sm:max-w-[80%] rounded-2xl px-4 py-3 shadow-sm border border-green-100"
      >
        {isUser ? (
          <div className="text-sm whitespace-pre-wrap leading-relaxed">{message.content}</div>
        ) : (
          <FormattedMessageBody content={message.content} />
        )}

        {!isUser && (
          <>
            <div className="mt-2 flex items-center gap-2">
              <button
                type="button"
                onClick={handleToggleSpeak}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs border border-green-200 bg-green-50 text-green-800 hover:bg-green-100 transition-colors"
                title={speaking ? "Stop speaking" : "Listen to answer"}
              >
                {speaking ? (
                  <>
                    <Square className="size-3" />
                    <span>Stop</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="size-3.5" />
                    <span>Listen</span>
                  </>
                )}
              </button>
            </div>
            <SourceReferences sources={message.sources} />
            {message._id && (
              <FeedbackActions
                messageId={message._id}
                currentFeedback={message.feedback}
                onFeedback={onFeedback}
              />
            )}
          </>
        )}
      </div>
    </div>
  );
}
