import json
from datetime import datetime, timezone
from types import SimpleNamespace
from bson.objectid import ObjectId
from flask import Flask
from flask_jwt_extended import JWTManager, create_access_token
from pymongo.errors import ServerSelectionTimeoutError

from config import TestingConfig
from routes.chat_routes import chat_bp
from services.chat_service import ChatService
from services.rag_service import RAGService


class _FakeCursor:
    def __init__(self, docs):
        self._docs = list(docs)

    def sort(self, field, direction=1):
        reverse = direction == -1
        self._docs.sort(key=lambda d: d.get(field) or datetime.min.replace(tzinfo=timezone.utc), reverse=reverse)
        return self

    def skip(self, n):
        self._docs = self._docs[n:]
        return self

    def limit(self, n):
        self._docs = self._docs[:n]
        return self

    def __iter__(self):
        return iter(self._docs)


def _match_query(doc, query):
    for k, v in query.items():
        val = doc.get(k)
        if isinstance(v, dict):
            if "$regex" in v:
                import re
                flags = re.IGNORECASE if "i" in v.get("$options", "") else 0
                if not re.search(v["$regex"], str(val or ""), flags):
                    return False
        elif val != v:
            return False
    return True


class _FakeCollection:
    def __init__(self):
        self.docs = []

    def create_index(self, *args, **kwargs):
        return None

    def insert_one(self, doc):
        copy = dict(doc)
        copy.setdefault("_id", ObjectId())
        self.docs.append(copy)
        return SimpleNamespace(inserted_id=copy["_id"])

    def find_one(self, query):
        for doc in self.docs:
            if _match_query(doc, query):
                return dict(doc)
        return None

    def find(self, query=None):
        query = query or {}
        return _FakeCursor([dict(d) for d in self.docs if _match_query(d, query)])

    def count_documents(self, query=None):
        query = query or {}
        return sum(1 for d in self.docs if _match_query(d, query))

    def update_one(self, query, update):
        for doc in self.docs:
            if _match_query(doc, query):
                if "$set" in update:
                    doc.update(update["$set"])
                return SimpleNamespace(matched_count=1)
        return SimpleNamespace(matched_count=0)

    def find_one_and_update(self, query, update, return_document=True):
        for doc in self.docs:
            if _match_query(doc, query):
                if "$set" in update:
                    doc.update(update["$set"])
                return dict(doc)
        return None

    def delete_one(self, query):
        for idx, doc in enumerate(self.docs):
            if _match_query(doc, query):
                self.docs.pop(idx)
                return SimpleNamespace(deleted_count=1)
        return SimpleNamespace(deleted_count=0)

    def delete_many(self, query):
        before = len(self.docs)
        self.docs = [d for d in self.docs if not _match_query(d, query)]
        return SimpleNamespace(deleted_count=before - len(self.docs))

    def aggregate(self, pipeline):
        raise RuntimeError("Atlas vectorSearch not active in unit test")


class _FakeDB:
    def __init__(self):
        self._cols = {
            "users": _FakeCollection(),
            "scans": _FakeCollection(),
            "conversations": _FakeCollection(),
            "messages": _FakeCollection(),
            "knowledge_chunks": _FakeCollection(),
        }

    def __getitem__(self, name):
        if name not in self._cols:
            self._cols[name] = _FakeCollection()
        return self._cols[name]


class _FakeEmbeddingService:
    def __init__(self, fail=False):
        self.fail = fail

    def is_configured(self):
        return not self.fail

    def embed_text(self, text):
        if self.fail:
            return None, "OPENAI_API_KEY missing"
        if "potato" in text.lower() or "early blight" in text.lower():
            return [1.0, 0.0, 0.0], None
        if "rice" in text.lower() or "blast" in text.lower():
            return [0.0, 1.0, 0.0], None
        return [0.0, 0.0, 1.0], None


class _FakeLLMService:
    def __init__(self, fail=False):
        self.fail = fail
        self.calls = []

    def generate_answer(self, messages):
        self.calls.append(messages)
        if self.fail:
            return None, "AI provider unavailable (APIConnectionError). Please try again."

        sys_context = messages[1]["content"]
        user_q = messages[-1]["content"]

        if "Retrieved Verified Agricultural Knowledge: NONE FOUND" in sys_context:
            return (
                "I do not have enough verified agricultural information to answer this reliably. "
                "Please consult your local Krishi Vigyan Kendra (KVK) or agricultural expert."
            ), None

        if "Respond clearly in Hindi" in sys_context:
            return "अर्ली ब्लाइट (Alternaria solani) आलू और टमाटर की पत्तियों पर गहरे भूरे धब्बे पैदा करता है। [Source 1]", None

        return f"Based on verified ICAR guidance for '{user_q}': manage leaf moisture and consult KVK if needed. [Source 1]", None


def _build_test_app(fake_db, embedder=None, llm=None):
    app = Flask(__name__)
    app.config.from_object(TestingConfig)
    JWTManager(app)
    app.db = fake_db
    app.register_blueprint(chat_bp, url_prefix="/api/chat")

    service = ChatService(
        fake_db,
        embedding_service=embedder or _FakeEmbeddingService(),
        llm_service=llm or _FakeLLMService(),
        rag_service=RAGService(fake_db),
    )

    import routes.chat_routes as chat_routes_mod
    chat_routes_mod._get_chat_service = lambda: service
    return app, service


def _seed_knowledge(db):
    db["knowledge_chunks"].insert_one({
        "crop": "Potato",
        "disease": "Early Blight",
        "language": "en",
        "content": "Early Blight of potato is caused by Alternaria solani with dark concentric rings on lower leaves.",
        "source_name": "ICAR - Central Potato Research Institute (CPRI)",
        "source_url": "https://cpri.icar.gov.in/",
        "verified": True,
        "embedding": [1.0, 0.0, 0.0],
        "created_at": datetime.now(timezone.utc),
        "updated_at": datetime.now(timezone.utc),
    })


def test_agrimitra_end_to_end_suite():
    db = _FakeDB()
    _seed_knowledge(db)

    farmer_1 = ObjectId()
    farmer_2 = ObjectId()
    db["users"].insert_one({"_id": farmer_1, "name": "Farmer One", "email": "f1@example.com", "role": "farmer"})
    db["users"].insert_one({"_id": farmer_2, "name": "Farmer Two", "email": "f2@example.com", "role": "farmer"})

    scan_1 = db["scans"].insert_one({
        "user_id": farmer_1,
        "crop": "Potato",
        "disease": "Early Blight",
        "severity": "High",
        "confidence": 0.94,
        "timestamp": datetime.now(timezone.utc),
    }).inserted_id

    llm = _FakeLLMService()
    app, _ = _build_test_app(db, llm=llm)
    client = app.test_client()

    with app.app_context():
        token_1 = create_access_token(identity=str(farmer_1))
        token_2 = create_access_token(identity=str(farmer_2))

    h1 = {"Authorization": f"Bearer {token_1}"}
    h2 = {"Authorization": f"Bearer {token_2}"}

    # 10. Invalid / missing JWT
    assert client.get("/api/chat/conversations").status_code == 401
    assert client.get("/api/chat/conversations", headers={"Authorization": "Bearer invalid.jwt.token"}).status_code == 422

    # 6. Unauthorized scan access (farmer 2 tries farmer 1's scan)
    r_unauth_scan = client.post(
        "/api/chat/conversations",
        headers=h2,
        json={"language": "en", "scan_id": str(scan_1)},
    )
    assert r_unauth_scan.status_code == 403

    # 5. Scan-to-Chat integration (farmer 1)
    r_conv = client.post(
        "/api/chat/conversations",
        headers=h1,
        json={"language": "en", "scan_id": str(scan_1)},
    )
    assert r_conv.status_code == 201
    conv_data = r_conv.get_json()
    conv_id = conv_data["conversation"]["_id"]
    assert conv_data["scan_context"]["crop"] == "Potato"
    assert conv_data["scan_context"]["disease"] == "Early Blight"

    # 1 & 8. English Q&A + RAG retrieval & source citations
    r_en = client.post(
        f"/api/chat/conversations/{conv_id}/messages",
        headers=h1,
        json={"content": "What is Early Blight?", "language": "en"},
    )
    assert r_en.status_code == 200
    en_data = r_en.get_json()
    assert "ICAR" in en_data["assistant_message"]["content"]
    assert len(en_data["sources"]) == 1
    assert en_data["sources"][0]["source_name"] == "ICAR - Central Potato Research Institute (CPRI)"
    msg_id = en_data["assistant_message"]["_id"]

    # 2. Hindi Q&A
    r_hi = client.post(
        f"/api/chat/conversations/{conv_id}/messages",
        headers=h1,
        json={"content": "अर्ली ब्लाइट क्या है?", "language": "hi"},
    )
    assert r_hi.status_code == 200
    assert "अर्ली ब्लाइट" in r_hi.get_json()["assistant_message"]["content"]

    # 3 & 4. Hinglish Q&A + Previous message context passed to LLM
    r_hinglish = client.post(
        f"/api/chat/conversations/{conv_id}/messages",
        headers=h1,
        json={"content": "Mera potato patte peele kyu ho rahe hai?", "language": "hi"},
    )
    assert r_hinglish.status_code == 200
    last_llm_messages = llm.calls[-1]
    assert any("What is Early Blight?" in m["content"] for m in last_llm_messages if m["role"] == "user")
    assert "Hinglish" in last_llm_messages[1]["content"]

    # 7. Unauthorized conversation access (farmer 2 tries farmer 1's conversation)
    assert client.get(f"/api/chat/conversations/{conv_id}/messages", headers=h2).status_code == 404
    assert client.delete(f"/api/chat/conversations/{conv_id}", headers=h2).status_code == 404

    # 13. Empty message validation
    assert client.post(f"/api/chat/conversations/{conv_id}/messages", headers=h1, json={"content": "   "}).status_code == 400

    # 14. Chat history persistence
    r_hist = client.get(f"/api/chat/conversations/{conv_id}/messages", headers=h1)
    assert r_hist.status_code == 200
    assert len(r_hist.get_json()["messages"]) == 6

    # 15. Helpful / Not Helpful feedback
    r_fb1 = client.post(f"/api/chat/messages/{msg_id}/feedback", headers=h1, json={"feedback": "helpful"})
    assert r_fb1.status_code == 200
    assert r_fb1.get_json()["message"]["feedback"] == "helpful"

    r_fb2 = client.post(f"/api/chat/messages/{msg_id}/feedback", headers=h1, json={"feedback": "not_helpful"})
    assert r_fb2.status_code == 200
    assert r_fb2.get_json()["message"]["feedback"] == "not_helpful"

    # 9. Insufficient knowledge response (unmatched crop/topic)
    r_gen = client.post("/api/chat/conversations", headers=h1, json={"language": "en"})
    gen_conv_id = r_gen.get_json()["conversation"]["_id"]
    r_insuff = client.post(
        f"/api/chat/conversations/{gen_conv_id}/messages",
        headers=h1,
        json={"content": "Tell me about quantum computing on Mars.", "language": "en"},
    )
    assert r_insuff.status_code == 200
    assert "do not have enough verified" in r_insuff.get_json()["assistant_message"]["content"].lower()


def test_ai_provider_failure():
    db = _FakeDB()
    _seed_knowledge(db)
    farmer = ObjectId()
    app, _ = _build_test_app(db, llm=_FakeLLMService(fail=True))
    client = app.test_client()
    with app.app_context():
        token = create_access_token(identity=str(farmer))
    headers = {"Authorization": f"Bearer {token}"}

    conv_id = client.post("/api/chat/conversations", headers=headers, json={"language": "en"}).get_json()["conversation"]["_id"]
    res = client.post(f"/api/chat/conversations/{conv_id}/messages", headers=headers, json={"content": "What is Early Blight?"})
    assert res.status_code == 503
    assert "unavailable" in res.get_json()["error"].lower()


def test_mongodb_connection_failure():
    class _BrokenCollection:
        def create_index(self, *a, **kw):
            pass

        def find(self, *a, **kw):
            raise ServerSelectionTimeoutError("MongoDB unreachable")

        def count_documents(self, *a, **kw):
            raise ServerSelectionTimeoutError("MongoDB unreachable")

    class _BrokenDB:
        def __getitem__(self, name):
            return _BrokenCollection()

    app, _ = _build_test_app(_BrokenDB())
    client = app.test_client()
    with app.app_context():
        token = create_access_token(identity=str(ObjectId()))
    res = client.get("/api/chat/conversations", headers={"Authorization": f"Bearer {token}"})
    assert res.status_code == 500
    assert "failed to fetch conversations" in res.get_json()["error"].lower()
