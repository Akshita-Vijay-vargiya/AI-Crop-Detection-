import React from "react";
import { Bot, Sparkles, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { AgriMitraChat } from "./AgriMitraChat";

export function FloatingAgriMitra({
  isOpen,
  onToggle,
  onClose,
  scanId,
  onClearScanId,
  onRequireLogin,
}) {
  const { t } = useTranslation();

  const handleLauncherClick = () => {
    const token = localStorage.getItem("token") || sessionStorage.getItem("token");
    if (!token) {
      onRequireLogin?.();
      return;
    }
    if (isOpen && typeof window !== "undefined" && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    onToggle();
  };

  return (
    <>
      <button
        type="button"
        onClick={handleLauncherClick}
        aria-label={t("nav.agrimitra", "AgriMitra")}
        title={`${t("nav.agrimitra", "AgriMitra")} — AI Voice & Chat`}
        style={{
          position: "fixed",
          top: "105px",
          left: "20px",
          zIndex: 9999,
          width: "58px",
          height: "58px",
          borderRadius: "50%",
          background: isOpen
            ? "linear-gradient(135deg, #14532d 0%, #166534 100%)"
            : "linear-gradient(135deg, #166534 0%, #15803d 55%, #16a34a 100%)",
          color: "#ffffff",
          border: "2px solid rgba(255, 255, 255, 0.95)",
          boxShadow: "0 8px 22px rgba(21, 128, 61, 0.35), 0 3px 8px rgba(0, 0, 0, 0.14)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          cursor: "pointer",
          transition: "transform 0.2s ease, box-shadow 0.2s ease",
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.transform = "scale(1.07)";
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.transform = "scale(1)";
        }}
      >
        {isOpen ? (
          <X style={{ width: "24px", height: "24px", color: "#ffffff" }} />
        ) : (
          <div style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Bot style={{ width: "26px", height: "26px", color: "#ffffff" }} />
            <Sparkles
              style={{
                width: "13px",
                height: "13px",
                color: "#fde047",
                position: "absolute",
                top: "-7px",
                right: "-8px",
              }}
            />
            <span
              style={{
                position: "absolute",
                bottom: "-4px",
                right: "-6px",
                width: "10px",
                height: "10px",
                borderRadius: "50%",
                backgroundColor: "#4ade80",
                border: "2px solid #166534",
              }}
            />
          </div>
        )}
      </button>

      {isOpen && (
        <div
          style={{
            position: "fixed",
            top: "172px",
            left: "20px",
            zIndex: 9999,
            width: "min(860px, calc(100vw - 40px))",
            height: "min(590px, calc(100vh - 190px))",
            boxShadow: "0 20px 45px rgba(0, 0, 0, 0.25)",
            borderRadius: "16px",
          }}
        >
          <AgriMitraChat
            initialScanId={scanId}
            onClearInitialScan={onClearScanId}
            isWidget={true}
            onCloseWidget={onClose}
          />
        </div>
      )}
    </>
  );
}
