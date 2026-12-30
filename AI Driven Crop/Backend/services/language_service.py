import re

LANGUAGE_NAMES = {
    "en": "English",
    "hi": "Hindi",
    "mr": "Marathi",
    "gu": "Gujarati",
    "pa": "Punjabi",
    "ta": "Tamil",
}

_HINGLISH_MARKERS = {
    "kya", "kaise", "kyu", "kyun", "mera", "mere", "meri", "fasal", "patte",
    "patti", "peele", "pila", "bimari", "rog", "ilaj", "dawai", "dava",
    "karna", "kare", "batao", "bataiye", "tamatar", "aloo", "aalu", "gehu",
    "gehun", "chawal", "dhan", "kapas", "makka", "mirch", "hai", "hain",
    "nahi", "nhi", "chahiye", "lag", "raha", "rahi", "kaun", "konsa",
}

_SUGGESTIONS = {
    "en": {
        "scan": [
            "Explain my disease result.",
            "What are the symptoms?",
            "How can I prevent this disease?",
            "What should I do next?",
        ],
        "general": [
            "What is Early Blight?",
            "Why are my potato leaves turning yellow?",
            "How can I prevent crop diseases?",
            "What are the symptoms of rice blast?",
            "How can I improve crop health?",
        ],
    },
    "hi": {
        "scan": [
            "मेरी फसल के रोग परिणाम को समझाएं।",
            "इसके सामान्य लक्षण क्या हैं?",
            "मैं इस रोग को कैसे रोक सकता हूँ?",
            "मुझे आगे क्या करना चाहिए?",
        ],
        "general": [
            "अर्ली ब्लाइट (Early Blight) क्या है?",
            "मेरे आलू के पत्ते पीले क्यों हो रहे हैं?",
            "फसल रोगों से बचाव कैसे करें?",
            "धान के ब्लास्ट रोग के लक्षण क्या हैं?",
            "फसल का स्वास्थ्य कैसे सुधारें?",
        ],
    },
    "mr": {
        "scan": [
            "माझ्या पीक रोगाचा निकाल समजावून सांगा.",
            "याची लक्षणे काय आहेत?",
            "हा रोग कसा टाळता येईल?",
            "पुढे मी काय करावे?",
        ],
        "general": [
            "अर्ली ब्लाइट म्हणजे काय?",
            "माझ्या बटाट्याची पाने पिवळी का पडत आहेत?",
            "पीक रोग कसे टाळावेत?",
            "भात करपा रोगाची लक्षणे काय आहेत?",
        ],
    },
    "gu": {
        "scan": [
            "મારા પાકના રોગનું પરિણામ સમજાવો.",
            "આના લક્ષણો શું છે?",
            "હું આ રોગને કેવી રીતે અટકાવી શકું?",
            "મારે આગળ શું કરવું જોઈએ?",
        ],
        "general": [
            "અર્લી બ્લાઈટ શું છે?",
            "મારા બટાકાના પાન પીળા કેમ થઈ રહ્યા છે?",
            "પાકના રોગો કેવી રીતે અટકાવવા?",
            "ડાંગરના બ્લાસ્ટ રોગના લક્ષણો શું છે?",
        ],
    },
    "pa": {
        "scan": [
            "ਮੇਰੀ ਫ਼ਸਲ ਦੇ ਰੋਗ ਦੇ ਨਤੀਜੇ ਬਾਰੇ ਦੱਸੋ।",
            "ਇਸ ਦੇ ਲੱਛਣ ਕੀ ਹਨ?",
            "ਮੈਂ ਇਸ ਬਿਮਾਰੀ ਨੂੰ ਕਿਵੇਂ ਰੋਕ ਸਕਦਾ ਹਾਂ?",
            "ਮੈਨੂੰ ਅੱਗੇ ਕੀ ਕਰਨਾ ਚਾਹੀਦਾ ਹੈ?",
        ],
        "general": [
            "ਅਰਲੀ ਬਲਾਈਟ ਕੀ ਹੈ?",
            "ਮੇਰੇ ਆਲੂ ਦੇ ਪੱਤੇ ਪੀਲੇ ਕਿਉਂ ਹੋ ਰਹੇ ਹਨ?",
            "ਫ਼ਸਲਾਂ ਦੀਆਂ ਬਿਮਾਰੀਆਂ ਤੋਂ ਬਚਾਅ ਕਿਵੇਂ ਕਰੀਏ?",
            "ਝੋਨੇ ਦੇ ਬਲਾਸਟ ਰੋਗ ਦੇ ਲੱਛਣ ਕੀ ਹਨ?",
        ],
    },
    "ta": {
        "scan": [
            "என் பயிர் நோய் முடிவை விளக்கவும்.",
            "இதன் அறிகுறிகள் என்ன?",
            "இந்த நோயை எவ்வாறு தடுக்கலாம்?",
            "அடுத்து நான் என்ன செய்ய வேண்டும்?",
        ],
        "general": [
            "ஏர்லி பிளைட் (Early Blight) என்றால் என்ன?",
            "என் உருளைக்கிழங்கு இலைகள் ஏன் மஞ்சள் நிறமாகின்றன?",
            "பயிர் நோய்களை எவ்வாறு தடுக்கலாம்?",
            "நெல் குலைநோய் அறிகுறிகள் என்ன?",
        ],
    },
}


def get_language_name(code):
    return LANGUAGE_NAMES.get((code or "en").lower(), "English")


def is_hinglish(text):
    if not text:
        return False
    tokens = set(re.findall(r"[a-zA-Z]+", text.lower()))
    matches = tokens.intersection(_HINGLISH_MARKERS)
    return len(matches) >= 2


def get_suggested_questions(language="en", scan_context=None):
    lang = (language or "en").lower()
    if lang not in _SUGGESTIONS:
        lang = "en"
    key = "scan" if scan_context else "general"
    return _SUGGESTIONS[lang][key]
