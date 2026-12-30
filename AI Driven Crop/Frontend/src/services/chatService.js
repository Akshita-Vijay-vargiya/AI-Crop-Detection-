import apiClient from "./apiClient";

export const createConversation = async ({ title, language, scanId } = {}) => {
  const payload = {};
  if (title) payload.title = title;
  if (language) payload.language = language;
  if (scanId) payload.scan_id = scanId;
  const res = await apiClient.post("/chat/conversations", payload);
  return res.data;
};

export const getConversations = async (page = 1, limit = 20) => {
  const res = await apiClient.get("/chat/conversations", {
    params: { page, limit },
  });
  return res.data;
};

export const getConversationMessages = async (conversationId, page = 1, limit = 50) => {
  const res = await apiClient.get(`/chat/conversations/${conversationId}/messages`, {
    params: { page, limit },
  });
  return res.data;
};

export const sendMessage = async (conversationId, content, language) => {
  const res = await apiClient.post(
    `/chat/conversations/${conversationId}/messages`,
    { content, language },
    { timeout: 45000 }
  );
  return res.data;
};

export const deleteConversation = async (conversationId) => {
  const res = await apiClient.delete(`/chat/conversations/${conversationId}`);
  return res.data;
};

export const submitMessageFeedback = async (messageId, feedback) => {
  const res = await apiClient.post(`/chat/messages/${messageId}/feedback`, {
    feedback,
  });
  return res.data;
};

export const getSuggestedQuestions = async (language = "en", scanId = null) => {
  const params = { language };
  if (scanId) params.scan_id = scanId;
  const res = await apiClient.get("/chat/suggestions", { params });
  return res.data;
};
