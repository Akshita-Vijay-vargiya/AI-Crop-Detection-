import React from "react";
import { Leaf, Plus, PanelLeft, Globe, X, Volume2, VolumeX } from "lucide-react";
import { useTranslation } from "react-i18next";

const LANGUAGES = [
  { code: "en", label: "English" },
  { code: "hi", label: "हिन्दी (Hindi)" },
  { code: "mr", label: "मराठी (Marathi)" },
  { code: "gu", label: "ગુજરાતી (Gujarati)" },
  { code: "pa", label: "ਪੰਜਾਬੀ (Punjabi)" },
  { code: "ta", label: "தமிழ் (Tamil)" },
];

export function ChatHeader({
  language,
  onLanguageChange,
  onNewChat,
  onToggleHistory,
  onCloseWidget,
  autoSpeak = false,
  onToggleAutoSpeak,
}) {
  const { t } = useTranslation();

  return (
    <div
      style={{
        background: "linear-gradient(135deg, #166534 0%, #15803d 100%)",
        color: "#ffffff",
      }}
      className="px-4 py-3.5 flex items-center justify-between gap-3 rounded-t-2xl"
    >
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onToggleHistory}
          className="lg:hidden p-2 rounded-lg bg-white/10 hover:bg-white/20 transition-colors"
          aria-label={t("agrimitra.toggle_history", "Toggle chat history")}
        >
          <PanelLeft className="size-5" />
        </button>
        <div className="bg-white/15 p-2 rounded-xl flex-shrink-0">
          <Leaf className="size-6 text-green-100" />
        </div>
        <div className="min-w-0">
          <h1 className="text-lg font-semibold leading-tight truncate">
            {t("agrimitra.title", "AgriMitra")}
          </h1>
          <p className="text-xs text-green-100 truncate">
            {t("agrimitra.subtitle_short", "AI Farmer Assistant")}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 flex-shrink-0">
        <div
          style={{
            backgroundColor: "rgba(255, 255, 255, 0.14)",
            border: "1px solid rgba(255, 255, 255, 0.28)",
          }}
          className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5"
        >
          <Globe className="size-4" style={{ color: "#dcfce7" }} />
          <select
            aria-label={t("agrimitra.language", "Chat language")}
            value={language}
            onChange={(e) => onLanguageChange(e.target.value)}
            style={{ color: "#ffffff", backgroundColor: "transparent" }}
            className="text-sm outline-none cursor-pointer"
          >
            {LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code} className="text-gray-900">
                {lang.label}
              </option>
            ))}
          </select>
        </div>

        {onToggleAutoSpeak && (
          <button
            type="button"
            onClick={onToggleAutoSpeak}
            title={autoSpeak ? "Auto-speak ON (click to mute)" : "Auto-speak OFF (click to enable)"}
            aria-label="Toggle auto speak"
            style={{
              backgroundColor: "rgba(255, 255, 255, 0.14)",
              color: "#ffffff",
              border: "1px solid rgba(255, 255, 255, 0.25)",
            }}
            className="p-1.5 rounded-lg transition-colors"
          >
            {autoSpeak ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
          </button>
        )}

        <button
          type="button"
          onClick={onNewChat}
          style={{ backgroundColor: "#ffffff", color: "#166534" }}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors"
        >
          <Plus className="size-4" style={{ color: "#166534" }} />
          <span className="hidden sm:inline" style={{ color: "#166534" }}>
            {t("agrimitra.new_chat", "New Chat")}
          </span>
        </button>

        {onCloseWidget && (
          <button
            type="button"
            onClick={onCloseWidget}
            style={{
              backgroundColor: "rgba(255, 255, 255, 0.14)",
              color: "#ffffff",
            }}
            className="p-1.5 rounded-lg transition-colors"
            aria-label={t("agrimitra.close", "Close AgriMitra")}
          >
            <X className="size-5" />
          </button>
        )}
      </div>
    </div>
  );
}
