import os
import json
import numpy as np
import tensorflow as tf
from tensorflow.keras.preprocessing import image

# Suppress TF logs
os.environ['TF_CPP_MIN_LOG_LEVEL'] = '2'

BASE_DIR = os.path.dirname(__file__)
MODELS_DIR = os.path.join(BASE_DIR, "models")
MODEL_PATH = os.path.join(MODELS_DIR, "crop_disease_model_final.h5")
CLASS_NAMES_PATH = os.path.join(MODELS_DIR, "class_names.json")
DATASET_PATH = os.path.join(BASE_DIR, "dataset.json")

# Global variables for caching
_MODEL = None
_CLASS_NAMES = None
_DATASET = None

# Exact mapping from trained model class labels to (dataset crop name, dataset disease name)
CLASS_LABEL_MAP = {
    "Corn___Common_Rust": ("Corn", "Common Rust"),
    "Corn___Gray_Leaf_Spot": ("Corn", "Gray Leaf Spot"),
    "Corn___Healthy": ("Corn", "Healthy"),
    "Corn___Northern_Leaf_Blight": ("Corn", "Northern Leaf Blight"),
    "Cotton___Bacterial_Blight": ("Cotton", "Bacterial Blight"),
    "Cotton___Curl_Virus": ("Cotton", "Cotton Leaf Curl Virus (CLCuV)"),
    "Cotton___Fusarium_Wilt": ("Cotton", "Fusarium Wilt"),
    "Cotton___Healthy": ("Cotton", "Healthy"),
    "Pepper__bell___Bacterial_spot": ("Bell Pepper", "Bacterial Spot"),
    "Pepper__bell___healthy": ("Bell Pepper", "Healthy"),
    "Potato___Early_blight": ("Potato", "Early Blight"),
    "Potato___Late_blight": ("Potato", "Late Blight"),
    "Potato___healthy": ("Potato", "Healthy"),
    "Rice_Variety___Arborio": ("Rice", "Healthy (Arborio Grain Variety)"),
    "Rice_Variety___Basmati": ("Rice", "Healthy (Basmati Grain Variety)"),
    "Rice_Variety___Ipsala": ("Rice", "Healthy (Ipsala Grain Variety)"),
    "Rice_Variety___Jasmine": ("Rice", "Healthy (Jasmine Grain Variety)"),
    "Rice_Variety___Karacadag": ("Rice", "Healthy (Karacadag Grain Variety)"),
    "Tomato_Bacterial_spot": ("Tomato", "Bacterial Spot"),
    "Tomato_Early_blight": ("Tomato", "Early Blight"),
    "Tomato_Late_blight": ("Tomato", "Late Blight"),
    "Tomato_Leaf_Mold": ("Tomato", "Leaf Mold"),
    "Tomato_Septoria_leaf_spot": ("Tomato", "Septoria Leaf Spot"),
    "Tomato_Spider_mites_Two_spotted_spider_mite": ("Tomato", "Spider Mites (Two-Spotted Spider Mite)"),
    "Tomato__Target_Spot": ("Tomato", "Target Spot"),
    "Tomato__Tomato_YellowLeaf__Curl_Virus": ("Tomato", "Tomato Yellow Leaf Curl Virus (TYLCV)"),
    "Tomato__Tomato_mosaic_virus": ("Tomato", "Tomato Mosaic Virus (ToMV)"),
    "Tomato_healthy": ("Tomato", "Healthy"),
    "Wheat___BrownRust": ("Wheat", "Wheat Leaf Rust (Brown Rust)"),
    "Wheat___Healthy": ("Wheat", "Healthy"),
    "Wheat___Mildew": ("Wheat", "Powdery Mildew"),
    "Wheat___Septoria": ("Wheat", "Septoria Tritici Blotch"),
    "Wheat___YellowRust": ("Wheat", "Wheat Stripe Rust (Yellow Rust)"),
}


def _load_resources():
    global _MODEL, _CLASS_NAMES, _DATASET

    if _CLASS_NAMES is None:
        with open(CLASS_NAMES_PATH, "r", encoding="utf-8") as f:
            _CLASS_NAMES = json.load(f)

    if _MODEL is None:
        _MODEL = tf.keras.models.load_model(MODEL_PATH, compile=False)

    if _DATASET is None:
        with open(DATASET_PATH, "r", encoding="utf-8") as f:
            _DATASET = json.load(f)


def _format_class_label(predicted_class):
    if predicted_class in CLASS_LABEL_MAP:
        return CLASS_LABEL_MAP[predicted_class]
    parts = [p for p in predicted_class.replace("___", "_").replace("__", "_").split("_") if p]
    crop_name = parts[0] if parts else "Unknown"
    disease_name = " ".join(parts[1:]) if len(parts) > 1 else "Healthy"
    return crop_name, disease_name


def predict_disease(img_path):
    try:
        _load_resources()

        # Load and preprocess image (model includes Rescaling for MobileNetV2 internally)
        img = image.load_img(img_path, target_size=(224, 224))
        img_array = image.img_to_array(img)
        img_array = tf.expand_dims(img_array, 0)

        # Predict
        predictions = _MODEL.predict(img_array, verbose=0)

        # Check if predictions are logits or probabilities
        if np.max(predictions[0]) > 1.0 or np.min(predictions[0]) < 0.0:
            score = tf.nn.softmax(predictions[0]).numpy()
        else:
            score = predictions[0]

        predicted_class = _CLASS_NAMES[int(np.argmax(score))]
        confidence = float(np.max(score))

        crop_name, disease_name = _format_class_label(predicted_class)

        # Search dataset for exact crop + disease match first
        matched_item = None
        for item in _DATASET:
            if (
                item["name"].strip().lower() == crop_name.strip().lower()
                and item["disease"].strip().lower() == disease_name.strip().lower()
            ):
                matched_item = item
                break

        # Fallback: loose match inside the same crop (avoid single generic word mismatches like "leaf")
        if matched_item is None and disease_name.lower() != "healthy":
            pred_norm = disease_name.lower()
            for item in _DATASET:
                if item["name"].strip().lower() == crop_name.strip().lower():
                    ds_norm = item["disease"].lower()
                    if pred_norm in ds_norm or ds_norm in pred_norm:
                        matched_item = item
                        break

        if matched_item:
            return {
                "error": None,
                "data": {
                    "crop": matched_item["name"],
                    "scientific_name": matched_item["scientific_name"],
                    "disease": matched_item["disease"],
                    "confidence": round(confidence, 2),
                    "common_symptoms": matched_item["common_symptoms"],
                    "immediate_action": matched_item["immediate_action"],
                    "organic_solution": matched_item["organic_solution"],
                    "chemical_solution": matched_item["chemical_solution"],
                    "preventive_measures": matched_item["preventive_measures"],
                },
            }

        if disease_name.lower() == "healthy":
            return {
                "error": None,
                "data": {
                    "crop": crop_name,
                    "scientific_name": "Unknown",
                    "disease": "Healthy",
                    "confidence": round(confidence, 2),
                    "common_symptoms": ["None"],
                    "immediate_action": ["Continue regular monitoring"],
                    "organic_solution": ["Maintain healthy soil with compost and mulching"],
                    "chemical_solution": ["None required"],
                    "preventive_measures": ["Maintain good farming practices"],
                },
            }

        return {
            "error": None,
            "data": {
                "crop": crop_name,
                "scientific_name": "Unknown",
                "disease": disease_name,
                "confidence": round(confidence, 2),
                "common_symptoms": ["Specific symptoms not listed in database."],
                "immediate_action": ["Consult a local agricultural expert."],
                "organic_solution": ["Implement general crop rotation and organic soil management."],
                "chemical_solution": ["Use appropriate fungicides/pesticides for this crop and disease."],
                "preventive_measures": ["Use disease-resistant seeds and maintain field sanitation."],
            },
        }

    except Exception as e:
        return {
            "error": str(e),
            "data": None,
        }
