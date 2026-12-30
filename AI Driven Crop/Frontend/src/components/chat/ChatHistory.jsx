import React from "react";
import { MessageSquare, Trash2, Plus, X } from "lucide-react";
import { useTranslation } from "react-i18next";

export function ChatHistory({
  conversations = [],
  activeId,
  onSelect,
  onDelete,
  onNewChat,
  isOpenMobile,
  onCloseMobile,
}) {
  const { t } = useTranslation();

  const content = (
    <div className="h-full flex flex-col bg-white border-r border-green-100">
      <div className="p-3.5 border-b border-green-100 flex items-center justify-between">
        <span className="font-semibold text-sm text-green-900">
          {t("agrimitra.history", "Conversations")}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onNewChat}
            className="p-1.5 text-green-700 hover:bg-green-50 rounded-lg"
            title={t("agrimitra.new_chat", "New Chat")}
          >
            <Plus className="size-4" />
          </button>
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              className="lg:hidden p-1.5 text-gray-500 hover:bg-gray-100 rounded-lg"
              aria-label="Close history"
            >
              <X className="size-4" />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {conversations.length === 0 ? (
          <p className="text-xs text-gray-400 text-center py-8 px-3">
            {t("agrimitra.no_history", "No previous conversations yet.")}
          </p>
        ) : (
          conversations.map((conv) => {
            const isActive = conv._id === activeId;
            return (
              <div
                key={conv._id}
                className={`group flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl cursor-pointer transition-colors ${
                  isActive
                    ? "bg-green-100 text-green-900 font-medium"
                    : "hover:bg-green-50 text-gray-700"
                }`}
                onClick={() => onSelect(conv._id)}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <MessageSquare className="size-4 flex-shrink-0 text-green-700" />
                  <span className="text-xs sm:text-sm truncate">{conv.title}</span>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDelete(conv._id);
                  }}
                  className="opacity-70 group-hover:opacity-100 p-1 text-gray-400 hover:text-red-600 rounded"
                  aria-label="Delete conversation"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside
        style={{ width: "210px" }}
        className="hidden lg:block flex-shrink-0 rounded-l-2xl overflow-hidden"
      >
        {content}
      </aside>

      {/* Mobile drawer */}
      {isOpenMobile && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-72 max-w-[85vw] h-full shadow-2xl">{content}</div>
          <div className="flex-1 bg-black/40" onClick={onCloseMobile} />
        </div>
      )}
    </>
  );
}
