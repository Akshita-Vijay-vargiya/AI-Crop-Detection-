import React, { useEffect, useState, useCallback } from "react";
import { useTranslation } from "react-i18next";
import {
  createConversation,
  deleteConversation,
  getConversationMessages,
  getConversations,
  getSuggestedQuestions,
  sendMessage,
  submitMessageFeedback,
} from "../../services/chatService";
import { ChatHeader } from "./ChatHeader";
import { ChatHistory } from "./ChatHistory";
import { ChatWindow } from "./ChatWindow";
import { ChatInput } from "./ChatInput";
import { SuggestedQuestions } from "./SuggestedQuestions";
import { ScanContextBadge } from "./ScanContextBadge";
import { speakText } from "./ChatMessage";

const SUPPORTED_LANGS = new Set(["en", "hi", "mr", "gu", "pa", "ta"]);

function normalizeLang(lang) {
  const code = (lang || "en").toLowerCase().split("-")[0];
  return SUPPORTED_LANGS.has(code) ? code : "en";
}

export function AgriMitraChat({
  initialScanId = null,
  onClearInitialScan,
  isWidget = false,
  onCloseWidget,
}) {
  const { i18n } = useTranslation();
  const [language, setLanguage] = useState(() => normalizeLang(i18n.language));
  const [conversations, setConversations] = useState([]);
  const [activeConvId, setActiveConvId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [scanContext, setScanContext] = useState(null);
  const [suggestions, setSuggestions] = useState([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [lastFailedText, setLastFailedText] = useState("");
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(false);

  // Sync with header i18n language changes
  useEffect(() => {
    setLanguage(normalizeLang(i18n.language));
  }, [i18n.language]);

  const loadConversations = useCallback(async () => {
    try {
      const data = await getConversations(1, 30);
      setConversations(data.conversations || []);
      return data.conversations || [];
    } catch {
      return [];
    }
  }, []);

  const loadSuggestions = useCallback(async (lang, scanId) => {
    try {
      const data = await getSuggestedQuestions(lang, scanId);
      setSuggestions(data.suggestions || []);
      if (data.scan_context && !scanContext) {
        setScanContext(data.scan_context);
      }
    } catch {
      setSuggestions([]);
    }
  }, [scanContext]);

  const openConversation = useCallback(async (convId) => {
    setLoadingMessages(true);
    setError("");
    try {
      const data = await getConversationMessages(convId, 1, 50);
      setActiveConvId(convId);
      setMessages(data.messages || []);
      setScanContext(data.scan_context || null);
      setMobileHistoryOpen(false);
    } catch (err) {
      setError(err?.response?.data?.error || "Could not load conversation.");
    } finally {
      setLoadingMessages(false);
    }
  }, []);

  const startNewChat = useCallback(
    async (scanIdOverride = null) => {
      setError("");
      setMessages([]);
      setActiveConvId(null);
      setScanContext(null);
      if (scanIdOverride) {
        try {
          const data = await createConversation({
            language,
            scanId: scanIdOverride,
          });
          setActiveConvId(data.conversation._id);
          setScanContext(data.scan_context || null);
          await loadConversations();
        } catch (err) {
          setError(err?.response?.data?.error || "Could not load scan context.");
        }
      }
      setMobileHistoryOpen(false);
    },
    [language, loadConversations]
  );

  // Initial load & Scan-to-Chat trigger
  useEffect(() => {
    let mounted = true;
    (async () => {
      const list = await loadConversations();
      if (!mounted) return;
      if (initialScanId) {
        await startNewChat(initialScanId);
        onClearInitialScan?.();
      } else if (list.length > 0 && !activeConvId) {
        await openConversation(list[0]._id);
      }
    })();
    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialScanId]);

  useEffect(() => {
    loadSuggestions(language, scanContext?.scan_id || null);
  }, [language, scanContext?.scan_id, loadSuggestions]);

  const handleLanguageChange = (newLang) => {
    const normalized = normalizeLang(newLang);
    setLanguage(normalized);
    i18n.changeLanguage(normalized);
  };

  const handleSend = async (text, options = {}) => {
    const { fromVoice = false } = options;
    setError("");
    setLastFailedText("");
    setSending(true);

    let convId = activeConvId;
    try {
      if (!convId) {
        const created = await createConversation({
          language,
          scanId: scanContext?.scan_id || null,
        });
        convId = created.conversation._id;
        setActiveConvId(convId);
        if (created.scan_context) setScanContext(created.scan_context);
      }

      const tempUserMsg = {
        tempId: `temp-${Date.now()}`,
        role: "user",
        content: text,
      };
      setMessages((prev) => [...prev, tempUserMsg]);

      const res = await sendMessage(convId, text, language);
      setMessages((prev) => [
        ...prev.filter((m) => m.tempId !== tempUserMsg.tempId),
        res.user_message,
        res.assistant_message,
      ]);
      if ((autoSpeak || fromVoice) && res.assistant_message?.content) {
        speakText(res.assistant_message.content, language);
      }
      await loadConversations();
    } catch (err) {
      setLastFailedText(text);
      setError(
        err?.response?.data?.error ||
          err?.message ||
          "AgriMitra could not respond. Please try again."
      );
    } finally {
      setSending(false);
    }
  };

  const handleRetry = () => {
    if (lastFailedText) {
      handleSend(lastFailedText);
    }
  };

  const handleDelete = async (convId) => {
    try {
      await deleteConversation(convId);
      const updated = conversations.filter((c) => c._id !== convId);
      setConversations(updated);
      if (convId === activeConvId) {
        setActiveConvId(null);
        setMessages([]);
        setScanContext(null);
      }
    } catch (err) {
      setError(err?.response?.data?.error || "Could not delete conversation.");
    }
  };

  const handleFeedback = async (messageId, feedback) => {
    try {
      await submitMessageFeedback(messageId, feedback);
      setMessages((prev) =>
        prev.map((m) => (m._id === messageId ? { ...m, feedback } : m))
      );
    } catch {
      // non-fatal
    }
  };

  return (
    <div className={isWidget ? "h-full w-full flex" : "container mx-auto px-3 sm:px-4 py-6 max-w-6xl"}>
      <div
        className={
          isWidget
            ? "h-full w-full bg-white rounded-2xl shadow-2xl border border-green-200 flex overflow-hidden"
            : "h-[78vh] min-h-[540px] bg-white rounded-2xl shadow-xl border border-green-100 flex overflow-hidden"
        }
      >
        <ChatHistory
          conversations={conversations}
          activeId={activeConvId}
          onSelect={openConversation}
          onDelete={handleDelete}
          onNewChat={() => startNewChat(null)}
          isOpenMobile={mobileHistoryOpen}
          onCloseMobile={() => setMobileHistoryOpen(false)}
        />

        <div className="flex-1 flex flex-col min-w-0">
          <ChatHeader
            language={language}
            onLanguageChange={handleLanguageChange}
            onNewChat={() => startNewChat(null)}
            onToggleHistory={() => setMobileHistoryOpen(true)}
            onCloseWidget={onCloseWidget}
            autoSpeak={autoSpeak}
            onToggleAutoSpeak={() => {
              if (autoSpeak && typeof window !== "undefined" && window.speechSynthesis) {
                window.speechSynthesis.cancel();
              }
              setAutoSpeak((prev) => !prev);
            }}
          />

          <ScanContextBadge
            scanContext={scanContext}
            onClear={activeConvId ? null : () => setScanContext(null)}
          />

          <ChatWindow
            messages={messages}
            loadingMessages={loadingMessages}
            sending={sending}
            error={error}
            onRetry={lastFailedText ? handleRetry : null}
            onFeedback={handleFeedback}
          />

          <SuggestedQuestions
            suggestions={suggestions}
            onSelect={handleSend}
            disabled={sending}
          />

          <ChatInput onSend={handleSend} sending={sending} language={language} />
        </div>
      </div>
    </div>
  );
}
