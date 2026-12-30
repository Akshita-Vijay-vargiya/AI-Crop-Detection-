import React, { useEffect, useRef } from "react";
import { Bot, AlertCircle, RotateCcw, Loader2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { ChatMessage } from "./ChatMessage";

export function ChatWindow({
  messages = [],
  loadingMessages = false,
  sending = false,
  error = "",
  onRetry,
  onFeedback,
}) {
  const { t } = useTranslation();
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  return (
    <div className="flex-1 overflow-y-auto px-4 py-5 space-y-4 bg-gradient-to-b from-green-50/40 to-white">
      {loadingMessages ? (
        <div className="h-full flex items-center justify-center text-green-700 gap-2 py-12">
          <Loader2 className="size-5 animate-spin" />
          <span className="text-sm">{t("agrimitra.loading_messages", "Loading conversation...")}</span>
        </div>
      ) : messages.length === 0 ? (
        <div className="h-full flex flex-col items-center justify-center text-center py-12 px-4">
          <div className="w-14 h-14 rounded-2xl bg-green-100 text-green-700 flex items-center justify-center mb-3 shadow-sm">
            <Bot className="size-7" />
          </div>
          <h2 className="text-lg font-semibold text-gray-900 mb-1">
            {t("agrimitra.empty_title", "Namaste! I am AgriMitra")}
          </h2>
          <p className="text-sm text-gray-600 max-w-md">
            {t(
              "agrimitra.empty_subtitle",
              "Ask me about crop diseases, symptoms, prevention, or your latest leaf scan in English, Hindi, Hinglish, Marathi, Gujarati, Punjabi, or Tamil."
            )}
          </p>
        </div>
      ) : (
        messages.map((msg) => (
          <ChatMessage key={msg._id || msg.tempId} message={msg} onFeedback={onFeedback} />
        ))
      )}

      {sending && (
        <div className="flex items-start gap-3">
          <div className="w-8 h-8 rounded-full bg-green-100 text-green-800 border border-green-200 flex items-center justify-center flex-shrink-0">
            <Bot className="size-4" />
          </div>
          <div className="bg-white border border-green-100 rounded-2xl rounded-tl-sm px-4 py-3 shadow-sm">
            <div className="flex items-center gap-1.5 text-sm text-green-700">
              <span className="w-2 h-2 bg-green-600 rounded-full animate-bounce" />
              <span className="w-2 h-2 bg-green-600 rounded-full animate-bounce [animation-delay:150ms]" />
              <span className="w-2 h-2 bg-green-600 rounded-full animate-bounce [animation-delay:300ms]" />
              <span className="ml-1 text-xs text-gray-500">
                {t("agrimitra.typing", "AgriMitra is thinking...")}
              </span>
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm text-red-700">
            <AlertCircle className="size-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              style={{ backgroundColor: "#dc2626", color: "#ffffff" }}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs rounded-lg hover:opacity-90 transition-opacity flex-shrink-0"
            >
              <RotateCcw className="size-3.5" />
              <span>{t("agrimitra.retry", "Retry")}</span>
            </button>
          )}
        </div>
      )}

      <div ref={bottomRef} />
    </div>
  );
}
