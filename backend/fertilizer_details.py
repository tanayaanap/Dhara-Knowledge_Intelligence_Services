"""
fertilizer_details.py -- "about this fertilizer" information for the Fertilizer page.

get_fertilizer_details()  asks Gemini (through the caller's JSON helper) for structured
                          information in the user's language.
offline_details()         built-in English fallback, so the page still shows useful
                          information when Gemini is rate-limited / offline (e.g. during a demo).

Drop next to app.py. Used by the /api/fertilizer-details route in app.py.
"""
import json
import re

TEXT_KEYS = ["overview", "composition", "nutrients_supplied", "best_time", "storage"]
LIST_KEYS = ["how_to_apply", "benefits", "precautions", "suitable_crops", "alternatives"]

PROMPT = """You are an agronomy expert helping Indian farmers.
Give practical information about the fertilizer "{name}" (recommended rate for this farmer: {quantity}).

Respond in {language}. Use simple, everyday {language} a farmer would understand.
Keep every item short (one sentence or less). Do not invent brand names or prices.
Reply ONLY with a JSON object with exactly these keys:
  "overview": string,
  "composition": string (nutrient percentages / what it is made of),
  "nutrients_supplied": string,
  "how_to_apply": array of 3 to 5 short steps,
  "best_time": string,
  "benefits": array of 3 to 4 short items,
  "precautions": array of 3 to 4 short items,
  "suitable_crops": array of up to 6 crop names,
  "alternatives": array of 2 to 3 fertilizer names,
  "storage": string
"""


def _normalize(d: dict) -> dict:
    """Force the exact shape the frontend expects, whatever the model returned."""
    out = {}
    for k in TEXT_KEYS:
        v = d.get(k)
        out[k] = str(v).strip() if v else ""
    for k in LIST_KEYS:
        v = d.get(k)
        if isinstance(v, str):
            v = [v]
        out[k] = [str(x).strip() for x in (v or []) if str(x).strip()][:8]
    return out


def get_fertilizer_details(name: str, quantity: str, language_name: str, gemini_json_fn) -> dict:
    """Ask Gemini for details. Raises on any failure so the caller can fall back."""
    raw = gemini_json_fn(PROMPT.format(name=name, quantity=quantity, language=language_name))
    raw = re.sub(r"^```(?:json)?\s*|\s*```$", "", (raw or "").strip(), flags=re.MULTILINE)
    data = json.loads(raw)
    if isinstance(data, list) and data:
        data = data[0]
    if not isinstance(data, dict):
        raise ValueError("Gemini returned an unexpected JSON shape")
    out = _normalize(data)
    if not out["overview"]:
        raise ValueError("Gemini returned empty details")
    return out


# ── Offline fallback (English). Keys match FERTILIZER_QUANTITY_GUIDE in app.py ──────────
OFFLINE_DETAILS = {
    "Urea": {
        "overview": "Urea is the most widely used nitrogen fertilizer. It gives quick green growth to leaves and stems.",
        "composition": "About 46% nitrogen (N).",
        "nutrients_supplied": "Nitrogen only.",
        "how_to_apply": [
            "Apply in 2-3 split doses instead of all at once.",
            "Spread on moist soil, or place near the root zone and cover lightly.",
            "Give a light irrigation after applying so nitrogen reaches the roots.",
            "Use a soil test to fix the exact dose.",
        ],
        "best_time": "A small dose at sowing or transplanting, and again during active leafy growth.",
        "benefits": ["Fast greening and leaf growth", "Improves tillering and vegetative growth", "Cheap and easy to find"],
        "precautions": [
            "Too much urea burns plants and makes crops fall over.",
            "Avoid applying just before heavy rain; nitrogen is washed away.",
            "Do not let seeds touch urea.",
            "Keep away from children and food.",
        ],
        "suitable_crops": ["Rice", "Wheat", "Maize", "Sugarcane", "Cotton", "Vegetables"],
        "alternatives": ["Ammonium sulphate", "Calcium ammonium nitrate (CAN)", "Compost"],
        "storage": "Keep in a cool, dry place in a sealed bag; it absorbs moisture easily.",
    },
    "DAP": {
        "overview": "DAP (Diammonium Phosphate) gives phosphorus for strong roots and nitrogen for early growth.",
        "composition": "About 18% nitrogen (N) and 46% phosphorus (P2O5).",
        "nutrients_supplied": "Nitrogen and phosphorus.",
        "how_to_apply": [
            "Apply as a basal dose at sowing.",
            "Place it in the soil beside or below the seed row, not touching the seed.",
            "Mix well into the topsoil before sowing if broadcasting.",
            "Cut down extra urea at sowing, since DAP already gives nitrogen.",
        ],
        "best_time": "At sowing or planting (basal dose).",
        "benefits": ["Stronger root development", "Better early crop establishment", "Supports flowering and grain formation"],
        "precautions": [
            "Do not let the fertilizer touch the seed.",
            "Do not over-apply; extra phosphorus is wasted.",
            "Keep it dry and away from children and food.",
        ],
        "suitable_crops": ["Wheat", "Rice", "Pulses", "Oilseeds", "Maize", "Vegetables"],
        "alternatives": ["Single super phosphate (SSP)", "NPK complex fertilizer", "Organic phosphate sources"],
        "storage": "Store in a dry place, off the floor, in a tightly closed bag.",
    },
    "Muriate of Potash": {
        "overview": "Muriate of Potash (MOP) is the common potassium fertilizer. It helps plants handle drought and disease.",
        "composition": "About 60% potassium (K2O); contains chloride.",
        "nutrients_supplied": "Potassium.",
        "how_to_apply": [
            "Apply as a basal dose, or split into two doses for long-duration crops.",
            "Mix into the topsoil before sowing or place near the root zone.",
            "Irrigate lightly after applying.",
        ],
        "best_time": "At sowing or planting, and again at fruit or tuber development for long crops.",
        "benefits": ["Stronger stems and less lodging", "Better fruit and grain quality", "More tolerance to drought and disease"],
        "precautions": [
            "It contains chloride; avoid heavy use on chloride-sensitive crops such as tobacco and grapes.",
            "Do not let it touch seeds.",
            "Skip it if the soil test shows high potassium.",
        ],
        "suitable_crops": ["Potato", "Banana", "Sugarcane", "Cotton", "Vegetables", "Fruit crops"],
        "alternatives": ["Sulphate of potash (SOP)", "Potassium nitrate", "Compost"],
        "storage": "Store dry in a closed bag; it clumps if it gets damp.",
    },
    "Balanced NPK Fertilizer": {
        "overview": "A balanced NPK fertilizer supplies nitrogen, phosphorus and potassium together in one application.",
        "composition": "Nitrogen, phosphorus and potassium in a fixed ratio (for example 19:19:19; check the bag label).",
        "nutrients_supplied": "Nitrogen, phosphorus and potassium.",
        "how_to_apply": [
            "Apply as a basal dose, mixed into the topsoil before sowing.",
            "Top up with extra nitrogen later if the crop needs it.",
            "Follow the dose on the bag label or your soil test report.",
        ],
        "best_time": "At sowing or planting; top-dress during active growth if needed.",
        "benefits": ["One product covers all three main nutrients", "Good for soils low in more than one nutrient", "Convenient to apply"],
        "precautions": [
            "Do not exceed the recommended dose.",
            "Keep fertilizer away from seeds and stems.",
            "Check the soil test; skip nutrients that are already high.",
        ],
        "suitable_crops": ["Vegetables", "Cereals", "Pulses", "Fruit crops", "Cotton", "Sugarcane"],
        "alternatives": ["Separate urea + DAP + MOP", "Compost with a smaller NPK dose", "Organic fertilizer"],
        "storage": "Keep dry, off the floor, in a closed bag.",
    },
    "Compost": {
        "overview": "Compost is decomposed organic matter. It feeds the soil, not just the plant.",
        "composition": "Decomposed plant and animal waste; low in nutrients per kg but rich in organic matter.",
        "nutrients_supplied": "Small amounts of nitrogen, phosphorus, potassium and micronutrients.",
        "how_to_apply": [
            "Spread evenly on the field before sowing.",
            "Mix well into the topsoil.",
            "Use only fully decomposed compost.",
        ],
        "best_time": "2-3 weeks before sowing or planting.",
        "benefits": ["Improves soil structure and water holding", "Feeds helpful soil organisms", "Releases nutrients slowly"],
        "precautions": [
            "Do not use half-decomposed material; it can harm seedlings.",
            "Do not rely on it alone for high-demand crops.",
            "Keep it moist but not waterlogged while stored.",
        ],
        "suitable_crops": ["Vegetables", "Fruit trees", "Cereals", "Pulses", "Sugarcane", "Flowers"],
        "alternatives": ["Farmyard manure (FYM)", "Vermicompost", "Green manure crops"],
        "storage": "Keep covered in a shaded, damp-but-not-wet heap.",
    },
    "Organic Fertilizer": {
        "overview": "Organic fertilizers come from plant or animal sources and release nutrients slowly while improving the soil.",
        "composition": "Varies by source, for example farmyard manure, vermicompost, neem cake or bone meal.",
        "nutrients_supplied": "A mix of nitrogen, phosphorus, potassium and micronutrients; amounts vary.",
        "how_to_apply": [
            "Spread evenly and mix into the topsoil.",
            "Apply well before sowing so it can break down.",
            "Add a small dose of chemical fertilizer if the soil test shows a big deficiency.",
        ],
        "best_time": "2-3 weeks before sowing or planting.",
        "benefits": ["Builds long-term soil health", "Improves water holding", "Safer for soil life"],
        "precautions": [
            "Use only well-decomposed material.",
            "Nutrient content varies; do not expect instant results.",
            "Cover it, or it may attract pests and smell.",
        ],
        "suitable_crops": ["Vegetables", "Fruit trees", "Pulses", "Cereals", "Spices", "Flowers"],
        "alternatives": ["Compost", "Vermicompost", "Neem cake"],
        "storage": "Store covered in a dry, shaded place.",
    },
    "Water Retaining Fertilizer": {
        "overview": "A fertilizer paired with a moisture-holding material that keeps water near the roots longer.",
        "composition": "Varies by product: plant nutrients plus a water-absorbing material. Check the product label.",
        "nutrients_supplied": "Depends on the product; see the label.",
        "how_to_apply": [
            "Mix it into the root zone at planting, not on the surface.",
            "Follow the label dose exactly.",
            "Water the field after application.",
        ],
        "best_time": "At sowing or planting.",
        "benefits": ["Less frequent irrigation", "Helpful in dry or sandy soils", "Keeps soil moisture steadier"],
        "precautions": [
            "Too much can make soil soggy.",
            "Check the label for the composition and dose.",
            "Do not apply on the surface where it dries out.",
        ],
        "suitable_crops": ["Vegetables", "Fruit trees", "Cotton", "Pulses", "Nursery plants"],
        "alternatives": ["Mulching with crop residue", "Compost", "Drip irrigation"],
        "storage": "Keep sealed and dry; moisture makes it swell.",
    },
    "Gypsum": {
        "overview": "Gypsum supplies calcium and sulphur and helps loosen hard or salty (sodic) soils.",
        "composition": "Calcium sulphate; roughly 23% calcium and 17-18% sulphur.",
        "nutrients_supplied": "Calcium and sulphur.",
        "how_to_apply": [
            "Spread evenly and mix into the topsoil.",
            "Irrigate after applying so it dissolves and moves into the soil.",
            "For groundnut, apply near flowering and pegging time.",
        ],
        "best_time": "Before sowing, or at flowering for groundnut.",
        "benefits": ["Improves hard or sodic soil structure", "Adds calcium and sulphur", "Helps pods and seeds fill in oilseed crops"],
        "precautions": [
            "It does not raise soil pH, so it will not fix acidic soil.",
            "Do not over-apply; extra is wasted.",
            "Keep it dry while storing.",
        ],
        "suitable_crops": ["Groundnut", "Oilseeds", "Pulses", "Sugarcane", "Vegetables"],
        "alternatives": ["Elemental sulphur", "Single super phosphate (SSP)", "Lime (for acidic soil)"],
        "storage": "Store in a dry place in a closed bag.",
    },
    "Lime": {
        "overview": "Lime raises the pH of acidic soil and adds calcium, so crops can use nutrients better.",
        "composition": "Mostly calcium carbonate.",
        "nutrients_supplied": "Calcium (and sometimes magnesium).",
        "how_to_apply": [
            "Spread evenly over the field.",
            "Mix thoroughly into the topsoil.",
            "Apply well before sowing and let it react with the soil.",
        ],
        "best_time": "2-4 weeks before sowing.",
        "benefits": ["Reduces soil acidity", "Improves nutrient availability", "Adds calcium"],
        "precautions": [
            "Do not use on alkaline soils.",
            "Do not apply on the same day as urea or other ammonium fertilizers.",
            "Use a soil pH test to decide the dose.",
        ],
        "suitable_crops": ["Rice", "Maize", "Pulses", "Vegetables", "Tea"],
        "alternatives": ["Dolomite (also gives magnesium)", "Compost", "Wood ash (small amounts)"],
        "storage": "Store dry; it hardens when it gets wet.",
    },
    "General Purpose Fertilizer": {
        "overview": "An all-round fertilizer mix for general crop nutrition when no single nutrient is badly lacking.",
        "composition": "Nitrogen, phosphorus and potassium in a balanced mix; check the bag label for the ratio.",
        "nutrients_supplied": "Nitrogen, phosphorus and potassium.",
        "how_to_apply": [
            "Apply as a basal dose, mixed into the topsoil before sowing.",
            "Follow the label dose or your soil test report.",
            "Top-dress with extra nitrogen later if needed.",
        ],
        "best_time": "At sowing or planting.",
        "benefits": ["Covers the three main nutrients in one product", "Easy to use", "Suits many crops"],
        "precautions": [
            "Do not exceed the label dose.",
            "Keep it away from seeds and stems.",
            "Get a soil test for exact needs.",
        ],
        "suitable_crops": ["Vegetables", "Cereals", "Pulses", "Fruit crops", "Cotton"],
        "alternatives": ["Balanced NPK fertilizer", "Compost", "Organic fertilizer"],
        "storage": "Keep dry, off the floor, in a closed bag.",
    },
}


def offline_details(name: str):
    """Built-in English details for a fertilizer, or None if we don't have it."""
    d = OFFLINE_DETAILS.get(name)
    return json.loads(json.dumps(d)) if d else None   # deep copy