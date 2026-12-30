from models.conversation_model import ConversationModel
from models.message_model import MessageModel
from prompts.farmer_assistant_prompt import build_chat_messages
from services.embedding_service import EmbeddingService
from services.language_service import (
    get_language_name,
    get_suggested_questions,
    is_hinglish,
)
from services.llm_service import LLMService
from services.rag_service import RAGService
from services.scan_context_service import get_authorized_scan
from utils.validators import is_prompt_injection_attempt


class ChatService:
    """Coordinates AgriMitra conversations, Scan-to-Chat context, RAG, and LLM generation."""

    def __init__(self, db, embedding_service=None, llm_service=None, rag_service=None):
        self.db = db
        self.conversations = ConversationModel(db)
        self.messages = MessageModel(db)
        self.embedding_service = embedding_service or EmbeddingService()
        self.llm_service = llm_service or LLMService()
        self.rag_service = rag_service or RAGService(db)

    def create_conversation(self, user_id, title="New AgriMitra Chat", language="en", scan_id=None):
        scan_context = None
        if scan_id:
            scan_context, err, status = get_authorized_scan(self.db, scan_id, user_id)
            if err:
                return None, err, status
            if title == "New AgriMitra Chat":
                title = f"{scan_context['crop']} - {scan_context['disease']}"

        conv = self.conversations.create_conversation(
            user_id=user_id,
            title=title,
            language=language,
            context_scan_id=scan_id,
        )
        return {"conversation": conv, "scan_context": scan_context}, None, 201

    def list_conversations(self, user_id, page=1, limit=20):
        items, total = self.conversations.get_user_conversations(user_id, page=page, limit=limit)
        return {
            "conversations": items,
            "pagination": {
                "page": page,
                "limit": limit,
                "total": total,
                "pages": max(1, (total + limit - 1) // limit),
            },
        }

    def get_conversation_messages(self, conversation_id, user_id, page=1, limit=50):
        conv = self.conversations.get_conversation_by_id(conversation_id, user_id)
        if not conv:
            return None, "Conversation not found or unauthorized", 404

        scan_context = None
        if conv.get("context_scan_id"):
            scan_context, _, _ = get_authorized_scan(self.db, conv["context_scan_id"], user_id)

        msgs, total = self.messages.get_messages(conversation_id, user_id, page=page, limit=limit)
        return {
            "conversation": conv,
            "scan_context": scan_context,
            "messages": msgs,
            "pagination": {
                "page": page,
                "limit": limit,
                "total": total,
                "pages": max(1, (total + limit - 1) // limit),
            },
        }, None, 200

    def delete_conversation(self, conversation_id, user_id):
        deleted = self.conversations.delete_conversation(conversation_id, user_id)
        if not deleted:
            return False, "Conversation not found or unauthorized", 404
        self.messages.delete_by_conversation(conversation_id, user_id)
        return True, None, 200

    def submit_feedback(self, message_id, user_id, feedback):
        updated = self.messages.set_feedback(message_id, user_id, feedback)
        if not updated:
            return None, "Message not found or unauthorized", 404
        return updated, None, 200

    def get_suggestions(self, user_id, scan_id=None, language="en"):
        scan_context = None
        if scan_id:
            scan_context, err, status = get_authorized_scan(self.db, scan_id, user_id)
            if err:
                return None, err, status
        return {
            "suggestions": get_suggested_questions(language=language, scan_context=scan_context),
            "scan_context": scan_context,
        }, None, 200

    def send_message(self, conversation_id, user_id, content, language=None):
        conv = self.conversations.get_conversation_by_id(conversation_id, user_id)
        if not conv:
            return None, "Conversation not found or unauthorized", 404

        effective_lang = language or conv.get("language", "en")

        if is_prompt_injection_attempt(content):
            return None, "Request rejected: please ask a valid agricultural or crop disease question.", 400

        # Retrieve recent conversation history BEFORE saving current user message
        history = self.messages.get_recent_context(conversation_id, user_id, limit=8)

        # Save user message
        user_msg = self.messages.create_message(
            conversation_id=conversation_id,
            user_id=user_id,
            role="user",
            content=content,
            language=effective_lang,
        )

        # Auto-title new conversations from first user message if still default
        new_title = None
        if conv.get("title") == "New AgriMitra Chat" and not conv.get("context_scan_id"):
            new_title = content[:60] + ("..." if len(content) > 60 else "")
        self.conversations.update_conversation(
            conversation_id, user_id, title=new_title, language=effective_lang
        )

        # Load authorized scan context if linked
        scan_context = None
        crop_filter = None
        disease_filter = None
        if conv.get("context_scan_id"):
            scan_context, err, _ = get_authorized_scan(self.db, conv["context_scan_id"], user_id)
            if scan_context:
                crop_filter = scan_context.get("crop")
                disease_filter = scan_context.get("disease")

        # Build embedding query enriched with scan context if available
        retrieval_query = content
        if scan_context:
            retrieval_query = f"{scan_context['crop']} {scan_context['disease']} {content}"

        query_embedding, _ = self.embedding_service.embed_text(retrieval_query)
        rag_result = self.rag_service.retrieve(
            query_text=retrieval_query,
            query_embedding=query_embedding,
            crop=crop_filter,
            disease=disease_filter,
            top_k=4,
        )

        # Build grounded prompt & call LLM
        llm_messages = build_chat_messages(
            language_label=get_language_name(effective_lang),
            user_question=content,
            rag_chunks=rag_result["chunks"],
            scan_context=scan_context,
            history_messages=history,
            hinglish_detected=is_hinglish(content),
        )

        answer_text, llm_err = self.llm_service.generate_answer(llm_messages)
        if llm_err:
            return None, llm_err, 503

        assistant_msg = self.messages.create_message(
            conversation_id=conversation_id,
            user_id=user_id,
            role="assistant",
            content=answer_text,
            language=effective_lang,
            sources=rag_result["sources"],
        )

        return {
            "user_message": user_msg,
            "assistant_message": assistant_msg,
            "sources": rag_result["sources"],
            "scan_context": scan_context,
            "retrieval_mode": rag_result["retrieval_mode"],
            "vector_search_note": rag_result["vector_search_note"],
        }, None, 200
