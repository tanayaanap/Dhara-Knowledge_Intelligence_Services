"""
DharaAI — Flask Backend
========================
Features:
  - /api/predict         Manual crop prediction (returns top-4 + insights)
  - /api/ocr-scan        OCR → real SHC field extraction + Open-Meteo climate
  - /api/chat            Gemini AI farming assistant
  - /api/history         Per-user prediction history (last 20)
  - /api/export-history  Download history as CSV
  - /api/stats           Dashboard statistics
  - Auth: register / login / logout / user / profile
"""

from flask import Flask, request, session, jsonify, make_response
from flask_cors import CORS
from flask_sqlalchemy import SQLAlchemy
from models import db, User, PredictionHistory, DiseaseHistory, FertilizerHistory
from google import genai
from google.genai import types
from functools import lru_cache
import numpy as np
import joblib
import os
import re
import io
import csv
import json
import datetime
import requests
import torch
import torchvision.transforms as transforms
from PIL import Image as PILImage
from model import load_model, CLASS_NAMES
from dotenv import load_dotenv
from chatbot import match_intent, DEFAULT_RESPONSE
from disease_info import get_disease_info
from fertilizer_details import get_fertilizer_details, offline_details
import schemes_news
from experts_api import bp as experts_bp
from fast_helpers import (timed, start_climate_fetch, ocr_image, call_with_timeout,
                            climate_or_default, safe_gemini, gemini_status, reset_gemini_breaker)
from itsdangerous import URLSafeTimedSerializer


load_dotenv()
os.environ.setdefault("OMP_THREAD_LIMIT", "1")   # Tesseract is often faster single-threaded

# ── optional OCR deps ────────────────────────────────────────────────────────
try:
    import fitz          # PyMuPDF
    import pytesseract
    from PIL import Image
    OCR_AVAILABLE = True
except ImportError:
    OCR_AVAILABLE = False

# ── Gemini client ────────────────────────────────────────────────────────────
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
# Put GEMINI_MODEL=<other model> in .env to switch models (each model has its own free quota)
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")
# The "why this crop" paragraph has a built-in offline version. Gemini for it is OFF by
# default so every prediction is instant and free-tier quota is saved for the chatbot.
# Set USE_GEMINI_EXPLANATION=1 in .env to turn it on.
USE_GEMINI_EXPLANATION = os.getenv("USE_GEMINI_EXPLANATION", "0") == "1"
if not GEMINI_API_KEY:
    raise RuntimeError("GEMINI_API_KEY environment variable is not set")
gemini_client = genai.Client(
    api_key=GEMINI_API_KEY,
    http_options=types.HttpOptions(timeout=30_000),   # ms; allow Gemini enough time to respond
)

def _gemini_text(prompt: str) -> str:
    """Call Gemini and return plain text. Raises on failure so chat can fall back."""
    resp = gemini_client.models.generate_content(
        model=GEMINI_MODEL,
        contents=prompt,
    )
    reply = (getattr(resp, "text", None) or "").strip()
    if not reply:
        raise RuntimeError("Gemini returned an empty response")
    return reply


def _gemini_json(prompt: str) -> str:
    """Gemini call that asks for a JSON reply (used for disease information)."""
    resp = gemini_client.models.generate_content(
        model=GEMINI_MODEL,
        contents=prompt,
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            temperature=0.3,
        ),
    )
    reply = (getattr(resp, "text", None) or "").strip()
    if not reply:
        raise RuntimeError("Gemini returned an empty response")
    return reply


# ── App setup ────────────────────────────────────────────────────────────────
app = Flask(__name__)

CORS(
    app,
    resources={r"/api/*": {"origins": [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:8081",
        "http://127.0.0.1:8081",
    ]}},
    supports_credentials=True,
)

app.register_blueprint(experts_bp)
app.secret_key = os.getenv("SECRET_KEY", "dhara_secret_123")

_ts = URLSafeTimedSerializer(app.secret_key, salt="mobile-auth")

def current_uid():
    uid = session.get("user_id")
    if uid:
        return uid
    h = request.headers.get("Authorization", "")
    if h.startswith("Bearer "):
        try:
            return _ts.loads(h[7:], max_age=60 * 60 * 24 * 30)["uid"]
        except Exception:
            return None
    return None

app.config["SQLALCHEMY_DATABASE_URI"] = "sqlite:///dhara.db"
app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False
db.init_app(app)

with app.app_context():
    db.create_all()

# ── Mobile token auth (lets the React Native app log in without cookies) ──
@app.before_request
def load_user_from_token():
    if "user_id" in session:
        return
    h = request.headers.get("Authorization", "")
    if h.startswith("Bearer "):
        try:
            data = _ts.loads(h[7:], max_age=60 * 60 * 24 * 30)  # 30 days
            session["user_id"] = data["uid"]
        except Exception:
            pass

# ── Tesseract path (Windows) ─────────────────────────────────────────────────
if OCR_AVAILABLE:
    TESSERACT_WIN = r"C:\Program Files\Tesseract-OCR\tesseract.exe"
    if os.path.exists(TESSERACT_WIN):
        pytesseract.pytesseract.tesseract_cmd = TESSERACT_WIN

# ── Load ML model ────────────────────────────────────────────────────────────
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
try:
    ml_model = joblib.load(os.path.join(BASE_DIR, "xgboost_model.pkl"))
    le       = joblib.load(os.path.join(BASE_DIR, "label_encoder.pkl"))
except FileNotFoundError:
    ml_model = None
    le = None
    print("WARNING: crop model files missing — crop prediction route will not work until xgboost_model.pkl and label_encoder.pkl are added.")

fert_model = joblib.load('fertilizer_model.pkl')
le_soil = joblib.load('le_soil.pkl')
le_crop = joblib.load('le_crop.pkl')
le_fert = joblib.load('le_fert.pkl') 

# ── Load plant disease detection model (image → disease class) ──────────────
DISEASE_MODEL_PATH = os.path.join(BASE_DIR, "plant-disease-model.pth")
DISEASE_IMAGE_SIZE = 256
DISEASE_DEVICE = "cuda" if torch.cuda.is_available() else "cpu"
disease_transform = transforms.Compose([
    transforms.Resize((DISEASE_IMAGE_SIZE, DISEASE_IMAGE_SIZE)),
    transforms.ToTensor(),
])
try:
    disease_model = load_model(DISEASE_MODEL_PATH, device=DISEASE_DEVICE)
except FileNotFoundError:
    disease_model = None
    print("WARNING: plant-disease-model.pth missing — /api/predict-disease will not work.")


# ═══════════════════════════════════════════════════════════════════════════════
# HELPERS
# ═══════════════════════════════════════════════════════════════════════════════

def safe_float(val, default=0.0):
    try:
        return float(val)
    except (TypeError, ValueError):
        return default


# ── OCR: real Soil Health Card field extraction ──────────────────────────────
# ── Unit normalization ───────────────────────────────────────────────────────
# Different labs/reports report N/P/K in different units. The model expects
# kg/ha for N/P/K and ppm for micronutrients (S, Zn, Fe, Mn, Cu, B) -- a
# "found" value in the wrong unit is worse than a missing one, since it looks
# confident but silently feeds a wrong number into the model.
#
# CAVEAT: the ppm<->kg/ha conversion factor (~2x) is a common agronomic
# approximation for a standard 0-15cm sampling depth and typical soil bulk
# density -- it is NOT an exact physical conversion (that requires knowing
# actual bulk density and sampling depth, which reports rarely state). Treat
# converted values as approximate, and prefer a report that already states
# kg/ha directly when one is available.
NPK_TO_KGHA = {
    "kg/ha": 1.0, "kg / ha": 1.0, "kgha": 1.0,
    "lbs/a": 1.121, "lbs/acre": 1.121, "lb/a": 1.121, "lb/ac": 1.121,
    "kg/acre": 2.471,
    "ppm": 2.0, "mg/kg": 2.0,   # approximate -- see caveat above
}
MICRO_TO_PPM = {
    "ppm": 1.0, "mg/kg": 1.0,
    "kg/ha": 0.5,   # approximate inverse of NPK_TO_KGHA's ppm factor
}
UNIT_TOKEN_RE = re.compile(
    r"(kg\s*/\s*ha|kg\s*/\s*acre|lbs?\s*/\s*a(?:cre)?|lb\s*/\s*ac|ppm|mg\s*/\s*kg)"
)


def normalize_units(extracted: dict, raw_text: str) -> tuple:
    """
    For each extracted field, look for a unit token near where its label
    appears in the text and convert to the model's expected unit if the
    detected unit differs. Returns (normalized_dict, notes_dict) where
    notes_dict records any conversion applied, for UI transparency.
    """
    t = re.sub(r"\s*\n\s*", " ", raw_text.lower())
    normalized = dict(extracted)
    notes = {}

    npk_fields   = {"nitrogen", "phosphorus", "potassium"}
    micro_fields = {"sulphur", "zinc", "iron", "manganese", "copper", "boron"}

    label_words = {
        "nitrogen": "nitrogen", "phosphorus": "phosphorus", "potassium": "potassium",
        "sulphur": "sulphur", "zinc": "zinc", "iron": "iron",
        "manganese": "manganese", "copper": "copper", "boron": "boron",
    }

    for field, value in extracted.items():
        if field not in npk_fields and field not in micro_fields:
            continue
        label = label_words.get(field)
        if not label:
            continue
        idx = t.find(label)
        if idx == -1:
            continue
        window = t[idx: idx + 60]
        m = UNIT_TOKEN_RE.search(window)
        if not m:
            continue
        unit = re.sub(r"\s+", "", m.group(1))
        table = NPK_TO_KGHA if field in npk_fields else MICRO_TO_PPM
        factor = table.get(unit)
        if factor is not None and factor != 1.0:
            converted = round(value * factor, 3)
            notes[field] = f"converted from {unit} (x{factor}, approximate)"
            normalized[field] = converted

    return normalized, notes


def parse_soil_report(text: str) -> dict:
    """
    Robust extraction of Soil Health Card / soil test report parameters.

    Bugs fixed vs previous version:
      1. \\D{0,20} was too greedy — matched 'Mehlich 3' and returned '3' instead
         of the actual phosphorus value.  Now uses tighter non-digit lookaheads.
      2. Single-letter patterns (p:, k:) caused false positives; removed them.
      3. Range values ("6.3-7.0") were parsed as the actual pH. Added negative
         lookahead (?!\\s*[-]\\d) to skip desirable-range rows.
      4. OCR commonly drops decimal points: "6.3" → "63", "7.0" → "70".
         Post-processing sanity-checks pH (if >14 divide by 10).
      5. "Organic Matter" (OM) is NOT the same as Organic Carbon (OC).
         OC = OM / 1.724  — conversion applied automatically.
      6. O.C. abbreviation pattern escaped correctly.
      7. 'sulphur' pattern was matching random 's' tokens — tightened.
      8. Micronutrient abbreviations (Fe, Mn, Cu, Zn) had no word-boundary
         guards — now wrapped with \\b.

    Supported formats:
      - Indian Soil Health Card (English)
      - US extension service reports (lbs/A, Mehlich 3)
      - Lab printouts with ppm, kg/ha, meq/100g
    """
    # Table-formatted PDFs (native text extraction, pdfplumber, or even
    # clean OCR) put each cell on its own line -- "Available Nitrogen (N)"
    # then "245" on the next line. Collapse newlines to spaces so patterns
    # below can bridge across what were originally separate table cells.
    t = re.sub(r"\s*\n\s*", " ", text.lower())

    # ── Ordered pattern lists (first match wins) ─────────────────────────────
    # CRITICAL: patterns with negative lookahead (?!\\s*[-]\\d) skip range rows
    # like "pH  6.3-7.0" so we don't accidentally read the desirable range.
    PATTERNS = {
        # ── Macronutrients ────────────────────────────────────────────────────
        "nitrogen": [
            r"avail(?:able|\.)\s*nitrogen\s*\(?\s*n\s*\)?\s*[:\-]?\s*(\d+\.?\d*)(?!\s*[-]\d)",
            r"avail(?:able|\.)\s*n(?:itrogen)?\s*[:\-]?\s*(\d+\.?\d*)(?!\s*[-]\d)",
            r"n\s*\(kg/ha\)\s*(\d+\.?\d*)",
            r"nitrogen\s*[^\n\d]{0,20}(\d+\.?\d*)(?!\s*[-]\d)",
            r"(?:^|\s)n\s+(\d{2,4}\.?\d*)(?:\s|$)",
        ],
        "phosphorus": [
            # Handles: "Phosphorus (P)   21 lbs/A"
            # Handles: "Phosphorus ( P )   21 lbs/A"  ← inner-space variant, was broken before
            # Handles: "Phosphorus (P) Mehlich 3   48 ppm"
            r"phosphorus\s*\(?\s*p\s*\)?\s*(?:mehlich\s*\d)?\s*[^\d\n]{0,3}(\d+\.?\d*)(?!\s*[-]\d)",
            r"avail(?:able|\.)\s*p(?:hosphorus)?\s*[:\-]?\s*(\d+\.?\d*)(?!\s*[-]\d)",
            r"\bp\s*\(kg/ha\)\s*(\d+\.?\d*)",
            r"(?:^|\s)p\s+(\d+\.?\d*)(?:\s|$)",
        ],
        "potassium": [
            # "Potassium ( K )   239 lbs/A"  ← inner-space variant, was broken before
            r"potassium\s*\(?\s*k\s*\)?\s*(?:mehlich\s*\d)?\s*[^\d\n]{0,3}(\d+\.?\d*)(?!\s*[-]\d)",
            r"avail(?:able|\.)\s*k(?:potassium)?\s*[:\-]?\s*(\d+\.?\d*)(?!\s*[-]\d)",
            r"k2o\s*[:\-]?\s*(\d+\.?\d*)(?!\s*[-]\d)",
            r"\bk\s*\(kg/ha\)\s*(\d+\.?\d*)",
        ],

        # ── pH ────────────────────────────────────────────────────────────────
        # Pattern priority: "pH in water" > "soil pH" > "pH (salt/water)" > decimal > integer
        #
        # Key fixes:
        #   • (?![-\d]) after the number blocks range rows like "pH  6.3-7.0"
        #     (the '-' immediately follows the digit — no space)
        #   • Separate decimal vs integer patterns handle OCR decimal-drop:
        #     OCR reads "6.3" as "63" → integer pattern catches it → /10 fix applied
        #   • "buffer pH" rows are skipped because they follow "buffer" not word-boundary ph
        "ph": [
            r"phs?\s*\((?:salt|water|h2o)?[^)]*\)\s*(\d+\.?\d*)",
            r"ph\s+in\s+water\s*[:\-]?\s*(\d+\.?\d*)(?![\-\d])",
            r"ph\s*\((?:salt|water|h2o)[^)]*\)\s*[:\-]?\s*(\d+\.?\d*)(?![\-\d])",
            r"soil\s+ph\s*[:\-]?\s*(\d+\.?\d*)(?![\-\d])",
            r"soil\s+reaction\s*[:\-]?\s*(\d+\.?\d*)(?![\-\d])",
            r"\bph\b\s*[:\-]?\s*(\d+\.\d+)(?![\-\d])",   # decimal present — skip ranges
            r"\bph\b\s*[:\-]?\s*(\d+)(?![\-\d.])",        # integer only (OCR dropped decimal)
        ],

        # ── EC ────────────────────────────────────────────────────────────────
        "ec": [
            r"electrical\s+conductivity\s*\(?\s*ec\s*\)?\s*[:\-]?\s*(\d+\.?\d*)",
            r"electrical\s+conductivity\s*[:\-]?\s*(\d+\.?\d*)",
            r"\be\.?c\.?\b\s*[:\-]?\s*(\d+\.?\d*)",
        ],

        # ── Organic Carbon / Organic Matter ───────────────────────────────────
        # NOTE: OC matched first; if "organic matter" hits, flag for OM→OC conv.
        "oc": [
            r"organic\s+carbon\s*\(?\s*oc\s*\)?\s*[:\-]?\s*(\d+\.?\d*)",
            r"organic\s+carbon\s*[:\-]?\s*(\d+\.?\d*)",
            r"\bo\.?\s*c\.?\b\s*[:\-]?\s*(\d+\.?\d*)",    # O.C. / OC
            r"organic\s+matter\s*[:\-]?\s*(\d+\.?\d*)",   # OM → converted below
        ],

        # ── Secondary / Micronutrients ────────────────────────────────────────
        "sulphur": [
            r"sul[fp]h?ur\s*(?:\(so4[^)]*\))?\s*[:\-]?\s*(\d+\.?\d*)(?!\s*[-]\d)",
            r"\bsulphur\b[^\d]{0,10}(\d+\.?\d*)",
            r"\bso4\b[^\d]{0,10}(\d+\.?\d*)",
        ],
        "zinc": [
            r"zinc\s*(?:\(zn\))?\s*[:\-]?\s*(\d+\.?\d*)(?!\s*[-]\d)",
            r"\bzn\b\s*[:\-]?\s*(\d+\.?\d*)",
        ],
        "iron": [
            r"iron\s*(?:\(fe\))?\s*[:\-]?\s*(\d+\.?\d*)(?!\s*[-]\d)",
            r"\bfe\b\s*[:\-]?\s*(\d+\.?\d*)",
        ],
        "manganese": [
            r"manganese\s*(?:\(mn\))?\s*[:\-]?\s*(\d+\.?\d*)(?!\s*[-]\d)",
            r"\bmn\b\s*[:\-]?\s*(\d+\.?\d*)",
        ],
        "copper": [
            r"copper\s*(?:\(cu\))?\s*[:\-]?\s*(\d+\.?\d*)(?!\s*[-]\d)",
            r"\bcu\b\s*[:\-]?\s*(\d+\.?\d*)",
        ],
        "boron": [
            r"boron\s*(?:\(b\))?\s*[:\-]?\s*(\d+\.?\d*)(?!\s*[-]\d)",
            r"\bb\s*[:\-]\s*(\d+\.?\d*)",
        ],
    }

    extracted   = {}
    om_detected = False   # track if we matched "organic matter" (not OC directly)

    for field, pats in PATTERNS.items():
        for pat in pats:
            m = re.search(pat, t, re.MULTILINE)
            if m:
                try:
                    val = float(m.group(1))
                except (ValueError, IndexError):
                    continue

                # ── Sanity fixes ──────────────────────────────────────────────

                # pH: OCR drops decimal → "6.3" becomes "63", "7.0" becomes "70"
                if field == "ph" and val > 14:
                    val = round(val / 10, 1)

                # pH: must be in valid range 0–14 after fix
                if field == "ph" and not (0 < val < 14):
                    continue

                # Organic Matter → Organic Carbon: OC = OM / 1.724
                if field == "oc" and "matter" in pat:
                    val = round(val / 1.724, 3)
                    om_detected = True

                # Skip zero values (OCR read a blank field)
                if val == 0:
                    continue

                extracted[field] = val
                break   # first matching pattern wins

    return extracted


# ── Fallback extraction: Gemini fills gaps the regex patterns miss ──────────
# The regex parser above is tuned for the standard Indian SHC layout and a
# few common lab-report variants. Real-world reports (random formats, odd
# abbreviations, table layouts OCR mangles) will still slip past it. Rather
# than writing an endless list of new regex patterns per format, we send the
# raw OCR text to Gemini as a fallback and let it do the flexible field
# matching — it generalizes across label wording far better than regex.
SOIL_FIELD_KEYS = [
    "nitrogen", "phosphorus", "potassium", "ph", "ec", "oc",
    "sulphur", "zinc", "iron", "manganese", "copper", "boron",
]


def gemini_extract_fields(raw_text: str) -> dict:
    """
    Ask Gemini to extract whatever soil parameters it can find in raw_text.
    Only called when regex extraction found too few fields. Returns a dict
    of {field: float} for fields Gemini was confident it found — anything
    it couldn't find is simply absent from the returned dict (never guessed).
    """
    if not raw_text.strip():
        return {}

    prompt = f"""You are extracting soil test values from OCR'd text of a soil
health report. The report format is unknown and may use any wording, table
layout, or units (kg/ha, ppm, mg/kg, meq/100g, lbs/A, etc).

Return ONLY a raw JSON object (no markdown fences, no explanation) with
exactly these keys: {', '.join(SOIL_FIELD_KEYS)}

Rules:
- Value = the plain number only, with units stripped (e.g. "45.2", not "45.2 kg/ha")
- If a parameter genuinely is not present in the text, use null for that key
- Never guess or estimate a value that isn't actually stated in the text
- If a row shows a range (e.g. "6.3-7.0") rather than a measured value, use null

OCR text:
---
{raw_text[:3000]}
---"""

    try:
        resp = gemini_client.interactions.create(
            model=GEMINI_MODEL, input=prompt
        )
        cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", resp.output_text.strip(), flags=re.MULTILINE)
        data = json.loads(cleaned)
        out = {}
        for k in SOIL_FIELD_KEYS:
            v = data.get(k)
            if v is not None:
                try:
                    out[k] = float(v)
                except (TypeError, ValueError):
                    pass
        return out
    except Exception as e:
        print("Gemini extraction fallback failed:", e)
        return {}


# ── Weather: Open-Meteo (free, no API key) ───────────────────────────────────
def geocode_location(location: str):
    """Return (lat, lon) for a location string using Open-Meteo geocoding."""
    try:
        r = requests.get(
            "https://geocoding-api.open-meteo.com/v1/search",
            params={"name": location, "count": 1, "language": "en", "format": "json"},
            timeout=8
        )
        data = r.json()
        if data.get("results"):
            res = data["results"][0]
            return res["latitude"], res["longitude"]
    except Exception:
        pass
    return None, None


def fetch_climate_data(location: str) -> dict:
    """
    Fetch 30-day average temperature & humidity and 365-day rainfall total
    from Open-Meteo historical archive for a given location string.
    Falls back to neutral defaults if unavailable.
    """
    defaults = {"temperature": 25.0, "humidity": 70.0, "rainfall": 100.0,
                "location_used": None}

    if not location:
        return defaults

    lat, lon = geocode_location(location)
    if lat is None:
        return defaults

    try:
        end   = datetime.date.today() - datetime.timedelta(days=5)   # archive lags ~5 days
        start = end - datetime.timedelta(days=365)

        r = requests.get(
            "https://archive-api.open-meteo.com/v1/archive",
            params={
                "latitude":  lat,
                "longitude": lon,
                "start_date": str(start),
                "end_date":   str(end),
                "daily": "temperature_2m_mean,relative_humidity_2m_mean,precipitation_sum",
                "timezone": "auto",
            },
            timeout=15
        )
        body = r.json()

        # Open-Meteo returns HTTP 400 + {"error": true, "reason": "..."} on a
        # bad param instead of raising - surface that instead of silently
        # falling back to defaults, so a real API issue is visible in logs.
        if body.get("error"):
            print(f"[Climate] Open-Meteo error: {body.get('reason')}")
            return defaults

        d = body.get("daily", {})

        temps     = [x for x in (d.get("temperature_2m_mean") or []) if x is not None]
        hums      = [x for x in (d.get("relative_humidity_2m_mean") or []) if x is not None]
        rains     = [x for x in (d.get("precipitation_sum") or []) if x is not None]

        # Use last 30 days for temp/humidity, full year for rainfall
        return {
            "temperature":    round(float(np.mean(temps[-30:])), 2) if temps else 25.0,
            "humidity":       round(float(np.mean(hums[-30:])),  2) if hums  else 70.0,
            "rainfall":       round(float(np.sum(rains)),         2) if rains else 100.0,
            "location_used":  location,
        }
    except Exception as e:
        print(f"[Climate] fetch_climate_data failed: {e}")
        return defaults


# ── ML Prediction ────────────────────────────────────────────────────────────
def predict_crop(N, P, K, ph, temperature, humidity, rainfall, top_n=4):
    """Run XGBoost and return top-N crops with probabilities."""
    try:
        features = np.array([[N, P, K, temperature, humidity, ph, rainfall]])
        with timed("xgboost"):
            probs = ml_model.predict_proba(features)[0]
        top_idx  = np.argsort(probs)[-top_n:][::-1]
        return [
            {"crop": str(le.inverse_transform([i])[0]),
             "probability": round(float(probs[i]) * 100, 2)}
            for i in top_idx
        ]
    except Exception as e:
        print("Prediction error:", e)
        return []


# ── Soil Insights Engine (ICAR / SHC reference bands) ───────────────────────
INSIGHT_RULES = [
    # (parameter, low_thresh, high_thresh, unit, low_msg, ok_msg, high_msg)
    ("ph", 6.0, 7.5, "",
     "Soil is acidic (pH {v:.1f}). Consider adding agricultural lime (calcium carbonate) to raise pH before sowing.",
     "Soil pH ({v:.1f}) is in the ideal range (6.0–7.5) for most crops.",
     "Soil is alkaline (pH {v:.1f}). Apply gypsum or elemental sulphur to lower pH gradually."),

    ("ec", None, 2.0, "dS/m",
     None,
     "EC ({v:.2f} dS/m) — soil salinity is within safe limits.",
     "High EC ({v:.2f} dS/m) indicates salt stress risk. Flush soil with irrigation water and add organic matter."),

    ("oc", 0.5, 0.75, "%",
     "Organic Carbon is very low ({v:.2f}%). Add FYM, vermicompost, or green manure crops to improve soil health.",
     "Organic Carbon ({v:.2f}%) is in the medium range — maintain with periodic compost applications.",
     "Organic Carbon is high ({v:.2f}%) — excellent soil fertility base."),

    ("nitrogen", 280, 560, "kg/ha",
     "Available Nitrogen is low ({v:.0f} kg/ha). Apply basal dose of urea or DAP before transplanting.",
     "Available Nitrogen ({v:.0f} kg/ha) is adequate.",
     "High Nitrogen ({v:.0f} kg/ha) — reduce N-fertiliser dose; excess N causes lodging and pest susceptibility."),

    ("phosphorus", 10, 25, "kg/ha",
     "Available Phosphorus is low ({v:.1f} kg/ha). Apply SSP or DAP as basal fertiliser.",
     "Available Phosphorus ({v:.1f} kg/ha) is adequate.",
     "High Phosphorus ({v:.1f} kg/ha) — skip P-fertiliser this season."),

    ("potassium", 108, 280, "kg/ha",
     "Available Potassium is low ({v:.0f} kg/ha). Apply MOP (muriate of potash).",
     "Available Potassium ({v:.0f} kg/ha) is adequate.",
     "High Potassium ({v:.0f} kg/ha) — no K-fertiliser needed."),

    ("sulphur", None, 10.0, "ppm",
     None,
     "Sulphur ({v:.1f} ppm) is sufficient.",
     None),

    ("zinc", None, 0.6, "ppm",
     "Zinc deficient ({v:.2f} ppm). Apply zinc sulphate @ 25 kg/ha as basal dose.",
     "Zinc ({v:.2f} ppm) is adequate.",
     None),

    ("iron", None, 4.5, "ppm",
     "Iron deficient ({v:.2f} ppm). Foliar spray of ferrous sulphate (0.5%) recommended.",
     "Iron ({v:.2f} ppm) is sufficient.",
     None),

    ("manganese", None, 2.0, "ppm",
     "Manganese deficient ({v:.2f} ppm). Apply manganese sulphate as foliar spray.",
     "Manganese ({v:.2f} ppm) is sufficient.",
     None),

    ("copper", None, 0.2, "ppm",
     "Copper deficient ({v:.2f} ppm). Apply copper sulphate @ 5 kg/ha.",
     "Copper ({v:.2f} ppm) is adequate.",
     None),

    ("boron", None, 0.5, "ppm",
     "Boron deficient ({v:.2f} ppm). Apply borax @ 10 kg/ha or foliar spray (0.2% boric acid).",
     "Boron ({v:.2f} ppm) is adequate.",
     None),
]

NUTRIENT_STATUS = {
    "nitrogen":   [(0, 280, "Low"), (280, 560, "Medium"), (560, 9999, "High")],
    "phosphorus": [(0, 10,  "Low"), (10,  25,  "Medium"), (25,  9999, "High")],
    "potassium":  [(0, 108, "Low"), (108, 280, "Medium"), (280, 9999, "High")],
    "ph":         [(0, 6.0, "Acidic"), (6.0, 7.5, "Optimal"), (7.5, 14, "Alkaline")],
    "ec":         [(0, 1.0, "Safe"), (1.0, 2.0, "Marginal"), (2.0, 99, "Saline")],
    "oc":         [(0, 0.5, "Low"), (0.5, 0.75, "Medium"), (0.75, 99, "High")],
}


def classify_status(param, value):
    bands = NUTRIENT_STATUS.get(param)
    if bands:
        for lo, hi, label in bands:
            if lo <= value < hi:
                return label
        return bands[-1][2]
    return "Available" if value >= 0.5 else "Deficient"


def generate_soil_insights(extracted: dict) -> list:
    """
    Given extracted SHC values, return a list of dicts:
      { parameter, value, unit, status, advice }
    Only parameters that were actually extracted are returned.
    """
    insights = []
    for rule in INSIGHT_RULES:
        param, low_thresh, high_thresh, unit, low_msg, ok_msg, high_msg = rule
        v = extracted.get(param)
        if v is None:
            continue

        status = classify_status(param, v)

        # Choose advice message
        if low_thresh is not None and v < low_thresh:
            advice = (low_msg or ok_msg).format(v=v)
            severity = "warning"
        elif high_thresh is not None and v >= high_thresh:
            advice = (high_msg or ok_msg).format(v=v)
            severity = "warning" if high_msg else "good"
        else:
            advice = ok_msg.format(v=v)
            severity = "good"

        insights.append({
            "parameter": param.capitalize(),
            "value":     round(v, 3),
            "unit":      unit,
            "status":    status,
            "advice":    advice,
            "severity":  severity,   # "good" | "warning"
        })

    return insights


# ── Crop Recommendation Explanation (grounded in the actual training data) ──
# Loads real per-crop statistics computed from Crop_recommendation.csv (the
# exact CSV the model was trained on) so every claim in the explanation is a
# checkable number, not an LLM guess. Also flags when an input value falls
# outside anything the model has ever seen in training -- this matters more
# than it sounds: real Indian Soil Health Card N/K readings are commonly
# 200-400+ kg/ha, while this dataset's N/K values only ever range 0-140 /
# 5-205. Feeding real SHC numbers into a model trained on that narrower scale
# means it is extrapolating, not reasoning -- the confidence score it returns
# is not trustworthy in that region, and the UI should say so plainly rather
# than present a clean-looking percentage.
try:
    with open(os.path.join(BASE_DIR, "crop_stats.json")) as _f:
        _crop_stats_data = json.load(_f)
    CROP_STATS       = _crop_stats_data["crop_stats"]
    TRAINING_RANGES  = _crop_stats_data["training_ranges"]
except FileNotFoundError:
    print("WARNING: crop_stats.json missing -- crop explanations will be unavailable. "
          "Run generate_crop_stats.py against your training CSV to create it.")
    CROP_STATS, TRAINING_RANGES = {}, {}

EXPLAIN_FEATURES = ["N", "P", "K", "temperature", "humidity", "ph", "rainfall"]
FEATURE_LABELS = {
    "N": "Nitrogen", "P": "Phosphorus", "K": "Potassium",
    "temperature": "Temperature", "humidity": "Humidity",
    "ph": "pH", "rainfall": "Rainfall",
}


def check_out_of_training_range(inputs: dict) -> list:
    """
    Returns a list of {feature, value, training_min, training_max} for any
    input value that falls outside what the model saw during training --
    i.e. the model is extrapolating for this value, not interpolating.
    """
    flags = []
    for feat in EXPLAIN_FEATURES:
        v = inputs.get(feat)
        rng = TRAINING_RANGES.get(feat)
        if v is None or not rng:
            continue
        if v < rng["min"] or v > rng["max"]:
            flags.append({
                "feature": FEATURE_LABELS[feat],
                "value": v,
                "training_min": rng["min"],
                "training_max": rng["max"],
            })
    return flags


def build_crop_factors(crop: str, inputs: dict) -> list:
    """
    Compares the user's actual soil/climate values against the REAL
    quartile range (p25-p75) that crop occupied in the training data, plus
    its absolute min/max. Returns one factor per feature with a checkable
    status -- this is what the explanation narrative is built from, so the
    LLM (if used) can only phrase these facts, not invent new ones.
    """
    stats = CROP_STATS.get(crop)
    if not stats:
        return []

    factors = []
    for feat in EXPLAIN_FEATURES:
        v = inputs.get(feat)
        s = stats.get(feat)
        if v is None or not s:
            continue

        if s["p25"] <= v <= s["p75"]:
            status = "optimal"
        elif s["min"] <= v < s["p25"] or s["p75"] < v <= s["max"]:
            status = "acceptable"
        else:
            status = "below" if v < s["min"] else "above"

        factors.append({
            "feature":       FEATURE_LABELS[feat],
            "value":         v,
            "typical_low":   s["p25"],
            "typical_high":  s["p75"],
            "observed_low":  s["min"],
            "observed_high": s["max"],
            "status":        status,   # optimal | acceptable | below | above
        })
    return factors


def generate_crop_explanation(crop: str, confidence: float, inputs: dict) -> dict:
    """
    Builds the full explanation payload for the top-recommended crop:
      - factors: per-feature comparison against real training-data ranges
      - out_of_range: inputs the model never saw in training (low-trust flag)
      - narrative: short natural-language summary, grounded in the factors
                   above (Gemini phrases the computed facts; it does not
                   invent numbers). Falls back to a templated sentence if
                   Gemini is unavailable.
    """
    factors     = build_crop_factors(crop, inputs)
    out_of_range = check_out_of_training_range(inputs)

    narrative = None
    if factors:
        facts_lines = "\n".join(
            f"- {f['feature']}: your value {f['value']} vs typical {crop} range "
            f"{f['typical_low']}-{f['typical_high']} ({f['status']})"
            for f in factors
        )
        oor_lines = "\n".join(
            f"- {o['feature']}={o['value']} is outside anything the model was "
            f"trained on (training range {o['training_min']}-{o['training_max']})"
            for o in out_of_range
        ) or "None."

        prompt = f"""Write a short (3-4 sentence) farmer-facing explanation of
why "{crop}" was recommended, using ONLY the facts below -- do not invent
any numbers or claims not listed here. Be direct and honest: if there are
out-of-training-range warnings, mention that the recommendation is less
reliable for those specific readings, in plain language, near the end.

Confidence score: {confidence}%

Factors (your soil value vs. typical range for this crop):
{facts_lines}

Values outside the model's training data (lower trust):
{oor_lines}
"""
        if USE_GEMINI_EXPLANATION:
            try:
                narrative = safe_gemini(_gemini_text, 6, prompt).strip()
            except Exception as e:
                print("Gemini explanation skipped:", e)

    if not narrative:
        # Deterministic fallback -- no external dependency, always available.
        optimal_feats = [f["feature"] for f in factors if f["status"] == "optimal"]
        narrative = (
            f"{crop.capitalize()} was the top match at {confidence}% confidence"
            + (f", with {', '.join(optimal_feats)} in the typical range for this crop"
               if optimal_feats else "")
            + "."
        )
        if out_of_range:
            oor_names = ", ".join(o["feature"] for o in out_of_range)
            narrative += (
                f" Note: {oor_names} fall outside the range the model was trained "
                f"on, so this recommendation should be treated as a rough estimate "
                f"for those readings."
            )

    return {
        "narrative":    narrative,
        "factors":      factors,
        "out_of_range": out_of_range,
        "low_confidence_warning": len(out_of_range) > 0,
    }


# ═══════════════════════════════════════════════════════════════════════════════
# AUTH ROUTES
# ═══════════════════════════════════════════════════════════════════════════════

@app.route("/api/ml-options")
def ml_options():
    return jsonify({
        "soil_types": sorted(le_soil.classes_.tolist()),
        "crop_types": sorted(le_crop.classes_.tolist()),
    })

@app.route("/")
def health():
    return jsonify({"status": "DharaAI backend running"})


@app.route("/api/register", methods=["POST"])
def register():
    data = request.get_json() or {}
    email = (data.get("email") or "").strip().lower()
    if not email:
        return jsonify({"success": False, "error": "Email required"}), 400
    if User.query.filter_by(email=email).first():
        return jsonify({"success": False, "error": "Email already registered"}), 409
    u = User(
        name=data.get("name", ""), email=email,
        location=data.get("location", ""), land_size=data.get("land_size", ""),
    )
    u.set_password(data.get("password", ""))
    db.session.add(u)
    db.session.commit()
    return jsonify({"success": True})


@app.route("/api/login", methods=["POST"])
def login():
    data  = request.get_json() or {}
    email = (data.get("email") or "").strip().lower()
    pwd   = (data.get("password") or "").strip()
    user  = User.query.filter_by(email=email).first()
    if not user or not user.check_password(pwd):
        return jsonify({"success": False, "error": "Invalid credentials"}), 401
    
    session["user_id"] = user.id
    session["email"]   = user.email
    return jsonify({
        "success": True,
        "token": _ts.dumps({"uid": user.id}),
        "user": {"id": user.id, "email": user.email, "name": user.name},
    })


@app.route("/api/logout", methods=["POST"])
def logout():
    session.clear()
    return jsonify({"success": True})


@app.route("/api/user")
def current_user():
    if "user_id" not in session:
        return jsonify({"authenticated": False})
    u = User.query.get(session["user_id"])
    if not u:
        return jsonify({"authenticated": False})
    return jsonify({"authenticated": True, "email": u.email, "name": u.name or ""})


@app.route("/api/profile", methods=["GET"])
def get_profile():
    if "user_id" not in session:
        return jsonify({"authenticated": False}), 401
    u = User.query.get(session["user_id"])
    return jsonify({"name": u.name or "", "email": u.email,
                    "location": u.location or "", "land_size": u.land_size or ""})


@app.route("/api/profile", methods=["PUT"])
def update_profile():
    if "user_id" not in session:
        return jsonify({"success": False, "error": "Not authenticated"}), 401
    u    = User.query.get(session["user_id"])
    data = request.get_json() or {}
    for field in ("name", "location", "land_size"):
        if field in data:
            setattr(u, field, data[field])
    db.session.commit()
    return jsonify({"success": True})


# ═══════════════════════════════════════════════════════════════════════════════
# PREDICTION ROUTES
# ═══════════════════════════════════════════════════════════════════════════════

@app.route("/api/predict", methods=["POST"])
def predict():
    """
    Manual prediction.
    Accepts JSON with N, P, K, ph, temperature, humidity, rainfall.
    If temperature/humidity/rainfall are absent, fetches from Open-Meteo
    using the logged-in user's saved location.
    Returns: results, insights, climate (if fetched).
    """
    try:
        data = request.get_json() or {}

        N  = safe_float(data.get("N"))
        P  = safe_float(data.get("P"))
        K  = safe_float(data.get("K"))
        ph = safe_float(data.get("ph"), default=6.5)

        # Climate: use provided values or auto-fetch from Open-Meteo
        # Session user's saved location always takes priority over anything
        # the frontend might send, since the manual form has no location field.
        # Profile location is read first. Climate typed in the browser is used ONLY if
        # the frontend explicitly says "use_manual_climate", or if there is no location
        # to fetch from. This way an old frontend that always sends temperature/humidity/
        # rainfall can no longer block the automatic weather lookup.
        location = ""
        if "user_id" in session:
            u = User.query.get(session["user_id"])
            if u:
                location = (u.location or "").strip()
        if not location:
            location = (data.get("location") or "").strip()

        manual_climate  = bool(data.get("use_manual_climate")) or \
                          (not location and data.get("temperature") is not None)
        climate_fetched = None
        if manual_climate:
            temperature = safe_float(data.get("temperature"), 25.0)
            humidity    = safe_float(data.get("humidity"),    70.0)
            rainfall    = safe_float(data.get("rainfall"),   100.0)
        else:
            with timed("climate"):
                climate = climate_or_default(start_climate_fetch(location, fetch_climate_data))
            temperature     = climate["temperature"]
            humidity        = climate["humidity"]
            rainfall        = climate["rainfall"]
            climate_fetched = climate
            print(f"[Predict] Location: '{location}' → temp={temperature}, hum={humidity}, rain={rainfall}")

        results  = predict_crop(N, P, K, ph, temperature, humidity, rainfall)

        # Build minimal extracted dict for insight engine (manual entry)
        extracted_for_insights = {"nitrogen": N, "phosphorus": P, "potassium": K, "ph": ph}
        insights = generate_soil_insights(extracted_for_insights)

        # Grounded "why this crop" explanation, built from real training-data
        # ranges for the top result -- see generate_crop_explanation() above.
        explanation = None
        if results:
            explanation = generate_crop_explanation(
                results[0]["crop"], results[0]["probability"],
                {"N": N, "P": P, "K": K, "ph": ph,
                 "temperature": temperature, "humidity": humidity, "rainfall": rainfall},
            )

        # Save to history
        if "user_id" in session and results:
            h = PredictionHistory(
                user_id    = session["user_id"],
                source     = "manual",
                n=N, p=P, k=K, ph=ph,
                temperature=temperature, humidity=humidity, rainfall=rainfall,
                top_crop   = results[0]["crop"],
                top_prob   = results[0]["probability"],
            )
            db.session.add(h)
            db.session.commit()

        response = {"results": results, "insights": insights, "explanation": explanation}
        if climate_fetched:
            response["climate"] = climate_fetched
        return jsonify(response)

    except Exception as e:
        print("Predict error:", e)
        return jsonify({"error": str(e)}), 400


@app.route("/api/ocr-scan", methods=["POST"])
def ocr_scan():
    """
    OCR pipeline:
      1. Extract text from uploaded PDF/image (Tesseract / PyMuPDF)
      2. Parse real SHC fields (N, P, K, pH, EC, OC, Zn, Fe, Mn, Cu, B, S)
      3. Fetch climate (temp/humidity/rainfall) from Open-Meteo using user location
      4. Run XGBoost prediction
      5. Generate soil insights
    """
    if not OCR_AVAILABLE:
        return jsonify({"success": False,
                        "error": "OCR libraries not installed (pytesseract, PyMuPDF, Pillow)"}), 500

    if "file" not in request.files:
        return jsonify({"success": False, "error": "No file provided"}), 400

    file     = request.files["file"]
    filename = (file.filename or "").lower()

    try:
        # ── Step 1: Extract text ──────────────────────────────────────────────
        # Read location first and start the weather fetch in the background,
        # so it runs WHILE Tesseract is working (it doesn't depend on the OCR text).
        location = ""
        if "user_id" in session:
            u = User.query.get(session["user_id"])
            if u:
                location = (u.location or "").strip()
        if not location:
            location = (request.form.get("location") or "").strip()
        climate_future = start_climate_fetch(location, fetch_climate_data)

        raw_text = ""
        if filename.endswith(".pdf"):
            pdf_bytes = file.read()
            doc = fitz.open(stream=pdf_bytes, filetype="pdf")
            for page in doc:
                # Try native text first; fall back to OCR
                page_text = page.get_text("text")
                if page_text.strip():
                    raw_text += page_text
                else:
                    # 300 DPI + grayscale is the standard Tesseract accuracy
                    # sweet spot (higher than the default 72 DPI render).
                    pix = page.get_pixmap(dpi=200)   # was 300; 200 is plenty and ~2x faster
                    img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
                    raw_text += ocr_image(img, pytesseract)
        else:
            img      = Image.open(file.stream)
            raw_text = ocr_image(img, pytesseract)

        # ── Step 2: Parse SHC fields ─────────────────────────────────────────
        extracted = parse_soil_report(raw_text)

        # Fallback: a REQUIRED field is missing — let Gemini try the full text.
        # Previously this only fired when len(extracted) < 4 total fields, which
        # could skip Gemini even when nitrogen (a field the model needs) was
        # still missing, as long as 4 *other* fields (e.g. P, K, ph, zinc) had
        # matched. The prediction model specifically needs N/P/K/ph, so check
        # those directly. Gemini only fills keys regex missed; anything regex
        # already found wins, since the regex patterns include OCR-decimal-drop
        # and unit sanity checks that a general-purpose LLM extraction won't
        # reliably apply.
        REQUIRED_CORE_FIELDS = ["nitrogen", "phosphorus", "potassium", "ph"]
        gemini_filled = []
        if any(f not in extracted for f in REQUIRED_CORE_FIELDS):
            with timed("gemini fallback"):
                try:
                    gemini_fields = safe_gemini(gemini_extract_fields, 8, raw_text)
                except Exception as e:
                    print("[OCR] Gemini fallback skipped:", repr(e))
                    gemini_fields = {}
            for k, v in gemini_fields.items():
                if k not in extracted:
                    extracted[k] = v
                    gemini_filled.append(k)
            if gemini_filled:
                print(f"[OCR] Gemini fallback filled: {gemini_filled}")

        # ── Step 3: Fetch climate from Open-Meteo ────────────────────────────
        # Priority: session user's saved location (most reliable).
        # The frontend FormData only contains the file — it never sends a
        # location field — so request.form.get("location") is always empty.
        # We therefore always read from the logged-in user's profile first.
        with timed("climate wait (after OCR)"):
            climate = climate_or_default(climate_future)
        print(f"[OCR] Location used for climate: '{location}' → {climate}")

        # ── Step 3.5: Normalize units (kg/ha for N/P/K, ppm for micronutrients) ──
        extracted, unit_notes = normalize_units(extracted, raw_text)

        # ── Step 4: Build model inputs ───────────────────────────────────────
        N           = extracted.get("nitrogen")   or 50.0
        P           = extracted.get("phosphorus") or 30.0
        K           = extracted.get("potassium")  or 50.0
        ph          = extracted.get("ph")         or 6.5
        temperature = climate["temperature"]
        humidity    = climate["humidity"]
        rainfall    = climate["rainfall"]

        used_defaults = [
            k for k, src in [
                ("nitrogen",   extracted.get("nitrogen")),
                ("phosphorus", extracted.get("phosphorus")),
                ("potassium",  extracted.get("potassium")),
                ("ph",         extracted.get("ph")),
            ] if src is None
        ]

        results  = predict_crop(N, P, K, ph, temperature, humidity, rainfall)
        insights = generate_soil_insights(extracted)

        explanation = None
        if results:
            explanation = generate_crop_explanation(
                results[0]["crop"], results[0]["probability"],
                {"N": N, "P": P, "K": K, "ph": ph,
                 "temperature": temperature, "humidity": humidity, "rainfall": rainfall},
            )

        # ── Step 5: Save to history ──────────────────────────────────────────
        if "user_id" in session and results:
            h = PredictionHistory(
                user_id    = session["user_id"],
                source     = "ocr",
                n=N, p=P, k=K, ph=ph,
                temperature=temperature, humidity=humidity, rainfall=rainfall,
                top_crop   = results[0]["crop"],
                top_prob   = results[0]["probability"],
            )
            db.session.add(h)
            db.session.commit()

        return jsonify({
            "success":      True,
            "extracted":    extracted,
            "used_defaults": used_defaults,
            "gemini_filled": gemini_filled,   # fields the regex missed but Gemini found
            "unit_notes":   unit_notes,       # any unit conversions applied, for transparency
            "climate":      climate,
            "results":      results,
            "insights":     insights,
            "explanation":  explanation,
            "raw_text":     raw_text[:1500],  # first 1500 chars for debug
        })

    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({"success": False, "error": str(e)}), 500


# ═══════════════════════════════════════════════════════════════════════════════
# HISTORY ROUTES
# ═══════════════════════════════════════════════════════════════════════════════

@app.route("/api/history", methods=["GET"])
def get_history():
    if "user_id" not in session:
        return jsonify({"authenticated": False}), 401
    records = (PredictionHistory.query
               .filter_by(user_id=session["user_id"])
               .order_by(PredictionHistory.timestamp.desc())
               .limit(20).all())
    return jsonify([r.to_dict() for r in records])


@app.route("/api/export-history", methods=["GET"])
def export_history():
    if "user_id" not in session:
        return jsonify({"error": "Not authenticated"}), 401

    records = (PredictionHistory.query
               .filter_by(user_id=session["user_id"])
               .order_by(PredictionHistory.timestamp.desc()).all())

    output = io.StringIO()
    writer = csv.DictWriter(output, fieldnames=[
        "id", "timestamp", "source", "N", "P", "K", "ph",
        "temperature", "humidity", "rainfall", "top_crop", "top_prob"
    ])
    writer.writeheader()
    for r in records:
        d = r.to_dict()
        writer.writerow(d)

    csv_data = output.getvalue()
    output.close()

    response = make_response(csv_data)
    response.headers["Content-Disposition"] = "attachment; filename=dhara_history.csv"
    response.headers["Content-Type"] = "text/csv"
    return response


# ═══════════════════════════════════════════════════════════════════════════════
# STATS
# ═══════════════════════════════════════════════════════════════════════════════

@app.route("/api/stats")
def stats():
    # Scoped to the logged-in user -- these are THEIR stats, not site-wide
    # totals. "users" (registered farmers) stays global since that's a
    # legitimate site-wide number, not a per-user one.
    uid = session.get("user_id")
    users = User.query.count()

    if not uid:
        return jsonify({"total": 0, "crop": 0, "disease": 0, "fertilizer": 0,
                        "ocr": 0, "users": users, "authenticated": False})

    crop_manual = PredictionHistory.query.filter_by(user_id=uid, source="manual").count()
    ocr         = PredictionHistory.query.filter_by(user_id=uid, source="ocr").count()
    crop        = crop_manual + ocr
    disease     = DiseaseHistory.query.filter_by(user_id=uid).count()
    fertilizer  = FertilizerHistory.query.filter_by(user_id=uid).count()
    total = crop + disease + fertilizer
    return jsonify({"total": total, "crop": crop, "disease": disease,
                    "fertilizer": fertilizer, "ocr": ocr, "users": users,
                    "authenticated": True})


# ═══════════════════════════════════════════════════════════════════════════════
# WEATHER WIDGET (dashboard popup) -- Open-Meteo, same provider + geocoding + saved
# profile location as the crop-prediction climate lookup, but CURRENT conditions.
# ═══════════════════════════════════════════════════════════════════════════════
import time as _time

_WMO = {   # WMO weather code -> (label, icon)
    0: ("Clear sky", "☀️"), 1: ("Mainly clear", "🌤️"), 2: ("Partly cloudy", "⛅"), 3: ("Overcast", "☁️"),
    45: ("Fog", "🌫️"), 48: ("Freezing fog", "🌫️"),
    51: ("Light drizzle", "🌦️"), 53: ("Drizzle", "🌦️"), 55: ("Heavy drizzle", "🌧️"),
    56: ("Freezing drizzle", "🌧️"), 57: ("Freezing drizzle", "🌧️"),
    61: ("Light rain", "🌦️"), 63: ("Rain", "🌧️"), 65: ("Heavy rain", "🌧️"),
    66: ("Freezing rain", "🌧️"), 67: ("Freezing rain", "🌧️"),
    71: ("Light snow", "🌨️"), 73: ("Snow", "🌨️"), 75: ("Heavy snow", "❄️"), 77: ("Snow grains", "🌨️"),
    80: ("Light showers", "🌦️"), 81: ("Showers", "🌧️"), 82: ("Heavy showers", "⛈️"),
    85: ("Snow showers", "🌨️"), 86: ("Snow showers", "🌨️"),
    95: ("Thunderstorm", "⛈️"), 96: ("Thunderstorm, hail", "⛈️"), 99: ("Thunderstorm, hail", "⛈️"),
}
_WEATHER_CACHE = {}          # location -> (timestamp, data)
_WEATHER_TTL = 600           # seconds; many dashboard loads = one Open-Meteo call per 10 min


def _wmo(code, is_day=True):
    label, icon = _WMO.get(int(code), ("Unknown", "🌡️"))
    if not is_day and int(code) in (0, 1):
        icon = "🌙"
    return label, icon


def _weather_for_location(location: str):
    """Returns a weather dict, None if the location can't be geocoded. Raises on API failure."""
    key = location.strip().lower()
    hit = _WEATHER_CACHE.get(key)
    if hit and _time.time() - hit[0] < _WEATHER_TTL:
        return hit[1]

    lat = lon = None
    # full string first, then the part before the comma ("Pune, Maharashtra" -> "Pune")
    for variant in dict.fromkeys([location.strip(), location.split(",")[0].strip()]):
        if variant:
            lat, lon = geocode_location(variant)
            if lat is not None:
                break
    if lat is None:
        return None

    r = requests.get(
        "https://api.open-meteo.com/v1/forecast",
        params={
            "latitude": lat, "longitude": lon, "timezone": "auto", "forecast_days": 4,
            "current": "temperature_2m,apparent_temperature,relative_humidity_2m,"
                       "precipitation,weather_code,wind_speed_10m,is_day",
            "daily": "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
        },
        timeout=10,
    )
    body = r.json()
    if body.get("error"):
        raise RuntimeError(body.get("reason") or "Open-Meteo error")

    cur, day = body["current"], body["daily"]
    label, icon = _wmo(cur["weather_code"], bool(cur.get("is_day", 1)))
    forecast = []
    for i in range(1, min(4, len(day["time"]))):
        f_label, f_icon = _wmo(day["weather_code"][i])
        forecast.append({
            "day": datetime.date.fromisoformat(day["time"][i]).strftime("%a"),
            "icon": f_icon, "condition": f_label,
            "high": round(day["temperature_2m_max"][i]), "low": round(day["temperature_2m_min"][i]),
            "rain_chance": day["precipitation_probability_max"][i],
        })
    data = {
        "place": location.split(",")[0].strip() or location,
        "temperature": round(cur["temperature_2m"], 1),
        "feels_like": round(cur["apparent_temperature"], 1),
        "humidity": round(cur["relative_humidity_2m"]),
        "wind_kmh": round(cur["wind_speed_10m"]),
        "precipitation_mm": cur.get("precipitation", 0),
        "condition": label, "icon": icon,
        "high": round(day["temperature_2m_max"][0]), "low": round(day["temperature_2m_min"][0]),
        "rain_chance": day["precipitation_probability_max"][0],
        "forecast": forecast,
        "fetched_at": datetime.datetime.now().strftime("%H:%M"),
    }
    _WEATHER_CACHE[key] = (_time.time(), data)
    return data


@app.route("/api/weather")
def weather_widget():
    """Current weather for the logged-in user's saved location (dashboard popup)."""
    if "user_id" not in session:
        return jsonify({"success": False, "reason": "not_logged_in"})
    u = User.query.get(session["user_id"])
    location = ((u.location if u else "") or "").strip()
    if not location:
        return jsonify({"success": False, "reason": "no_location"})
    try:
        with timed("weather widget"):
            data = _weather_for_location(location)
    except Exception as e:
        print(f"[WEATHER] failed: {type(e).__name__}: {e}", flush=True)
        stale = _WEATHER_CACHE.get(location.strip().lower())
        if stale:                                   # show last known values rather than nothing
            return jsonify({"success": True, "stale": True, **stale[1]})
        return jsonify({"success": False, "reason": "unavailable"})
    if data is None:
        return jsonify({"success": False, "reason": "location_not_found", "location": location})
    return jsonify({"success": True, **data})


# ═══════════════════════════════════════════════════════════════════════════════
# CHAT (Gemini) — multilingual + fast/local-first
# ═══════════════════════════════════════════════════════════════════════════════

# True = answer known English questions from the offline knowledge base first
# (instant). Hindi/Marathi questions go to Gemini so the response is returned in
# the selected language instead of accidentally returning an English local reply.
# ══════════════════════════════════════════════════════════════════════════════
# PASTE THIS into app.py, REPLACING everything from the line
#     CHAT_LOCAL_FIRST = True
# down to (and including) the end of the chat() function
# (the line:   }), 200      followed by the FERTILIZER_QUANTITY_GUIDE block below it).
#
# ALSO change the fast_helpers import at the top of app.py to:
#   from fast_helpers import (timed, start_climate_fetch, ocr_image, call_with_timeout,
#                             climate_or_default, safe_gemini, gemini_status, reset_gemini_breaker)
# ══════════════════════════════════════════════════════════════════════════════

CHAT_LOCAL_FIRST = False    # Always try Gemini first; encoded KB is the fallback
GEMINI_CHAT_TIMEOUT = 25    # seconds, hard cap (was 8 -- too tight for a first/cold call)

LANGUAGE_NAMES = {"en": "English", "hi": "Hindi", "mr": "Marathi"}

# Offline replies for Hindi / Marathi, so greetings work and a Gemini outage never
# shows an English menu to a Hindi/Marathi user.
OFFLINE_I18N = {
    "hi": {
        "greeting_kw": ["नमस्ते", "नमस्कार", "हैलो", "हेलो"],
        "farewell_kw": ["धन्यवाद", "शुक्रिया", "अलविदा", "बाय"],
        "greeting": "नमस्ते! 👋 मैं DHARA सहायक हूँ। मैं फसल सुझाव, मिट्टी की सेहत, उर्वरक और मौसम से जुड़ी सलाह में आपकी मदद कर सकता हूँ। आप क्या जानना चाहेंगे?",
        "farewell": "DHARA सहायक का उपयोग करने के लिए धन्यवाद! 🌱 खुशहाल खेती! कभी भी दोबारा आइए। 👋",
        "unavailable": "क्षमा करें, AI सहायक अभी उपलब्ध नहीं है। कृपया कुछ देर बाद फिर कोशिश करें, या अंग्रेज़ी में पूछें — उसके जवाब तुरंत मिलते हैं।",
    },
    "mr": {
        "greeting_kw": ["नमस्कार", "नमस्ते", "हॅलो", "हेलो"],
        "farewell_kw": ["धन्यवाद", "आभार", "बाय", "निरोप"],
        "greeting": "नमस्कार! 👋 मी DHARA सहाय्यक आहे. मी पीक शिफारस, मातीचे आरोग्य, खते आणि हवामानाच्या सल्ल्यात तुम्हाला मदत करू शकतो. तुम्हाला काय जाणून घ्यायचे आहे?",
        "farewell": "DHARA सहाय्यक वापरल्याबद्दल धन्यवाद! 🌱 शेतीसाठी शुभेच्छा! केव्हाही पुन्हा या. 👋",
        "unavailable": "क्षमस्व, AI सहाय्यक सध्या उपलब्ध नाही. कृपया थोड्या वेळाने पुन्हा प्रयत्न करा, किंवा इंग्रजीत विचारा — त्याची उत्तरे लगेच मिळतात.",
    },
}


@lru_cache(maxsize=256)
def _ask_gemini(language_code: str, msg: str) -> str:
    """Cached Gemini chat (language-aware; exceptions are never cached)."""
    lang_name = LANGUAGE_NAMES.get(language_code, "English")
    prompt = (
        "You are DHARA, an expert AI assistant for Indian farmers. "
        "Answer questions about crops, soil health, fertilizers, pests, "
        "irrigation, and sustainable farming. Be concise (under 120 words) and practical. "
        "When relevant, refer to ICAR/SHC recommendations.\n\n"
        f"Respond in {lang_name}, regardless of what language the user wrote in. "
        f"Use simple, everyday {lang_name} a farmer would understand -- avoid "
        "overly formal or literary phrasing.\n\n"
        f"User: {msg}"
    )
    resp = gemini_client.interactions.create(model=GEMINI_MODEL, input=prompt)
    return resp.output_text


@app.route("/api/chat", methods=["POST"])
def chat():
    try:
        body = request.get_json() or {}
        msg = ((body.get("message", "") or "").strip())
        # i18n.language can be "en-US", "hi-IN" etc. -- keep only the base code
        lang_code = str(body.get("language", "en")).lower().replace("_", "-").split("-")[0]
        if lang_code not in LANGUAGE_NAMES:
            lang_code = "en"

        if not msg:
            return jsonify({"reply": "Please type a question.", "source": "local"})

        # Always calculate the encoded answer first, but DO NOT return it yet.
        # Gemini gets the first chance to answer every question.
        intent, local_reply = match_intent(msg)

        # ── Gemini FIRST (hard time cap + circuit breaker) ───────────────────
        try:
            with timed("gemini chat"):
                reply = safe_gemini(_ask_gemini, GEMINI_CHAT_TIMEOUT, lang_code, msg)
            return jsonify({"reply": reply, "source": "gemini", "language": lang_code})
        except Exception as e:
            print(f"[CHAT] Gemini failed: {type(e).__name__}: {e}", flush=True)

            # Gemini unavailable? Now use the encoded chatbot.py response.
            if lang_code == "en":
                fallback = local_reply or DEFAULT_RESPONSE
            else:
                # chatbot.py contains English KB responses, so for Hindi/Marathi
                # use the existing localized offline greeting/farewell where applicable.
                off = OFFLINE_I18N[lang_code]
                low = msg.lower()
                if len(msg.split()) <= 6 and any(k in low for k in off["greeting_kw"]):
                    fallback = off["greeting"]
                elif len(msg.split()) <= 6 and any(k in low for k in off["farewell_kw"]):
                    fallback = off["farewell"]
                elif local_reply:
                    fallback = local_reply
                else:
                    fallback = off["unavailable"]

            return jsonify({"reply": fallback, "source": "fallback", "language": lang_code})

    except Exception as e:
        print(f"[CHAT] Request failed: {type(e).__name__}: {e}", flush=True)
        return jsonify({"reply": "Sorry, the assistant is temporarily unavailable.",
                        "source": "fallback"}), 200


@app.route("/api/chat-status")
def chat_status():
    """
    Open in the browser to see WHY the chatbot falls back:
      http://localhost:5000/api/chat-status            -> breaker state + last Gemini error
      http://localhost:5000/api/chat-status?test=1     -> makes one live Gemini call and shows result/error
      http://localhost:5000/api/chat-status?reset=1    -> clears the "Gemini disabled" cooldown
    """
    if request.args.get("reset"):
        reset_gemini_breaker()
    info = gemini_status()
    info["model"] = GEMINI_MODEL
    if request.args.get("test"):
        try:
            info["test"] = "OK"
            info["test_reply"] = call_with_timeout(_gemini_text, 25, "Say hi in 3 words")
        except Exception as e:
            info["test"] = f"FAILED: {type(e).__name__}: {str(e)[:400]}"
    return jsonify(info)


FERTILIZER_QUANTITY_GUIDE = {
    'Urea': '100-150 kg/acre',
    'DAP': '50-60 kg/acre',
    'Muriate of Potash': '40-50 kg/acre',
    'Balanced NPK Fertilizer': '75-100 kg/acre',
    'Compost': '1000-1500 kg/acre',
    'Organic Fertilizer': '500-800 kg/acre',
    'Water Retaining Fertilizer': '20-30 kg/acre',
    'Gypsum': '200-300 kg/acre',
    'Lime': '150-250 kg/acre',
    'General Purpose Fertilizer': '75-100 kg/acre',
}


@app.route("/api/recommend-fertilizer", methods=["POST"])
def recommend_fertilizer():
    try:
        data = request.get_json() or {}

        temperature = safe_float(data.get("temperature"), 25.0)
        moisture    = safe_float(data.get("moisture"), 40.0)
        rainfall    = safe_float(data.get("rainfall"), 100.0)
        ph          = safe_float(data.get("ph"), 6.5)
        nitrogen    = safe_float(data.get("nitrogen"))
        phosphorous = safe_float(data.get("phosphorous"))
        potassium   = safe_float(data.get("potassium"))
        carbon      = safe_float(data.get("carbon"), 0.5)
        soil_type   = data.get("soil_type", "")
        crop_type   = data.get("crop_type", "")

        try:
            soil_enc = le_soil.transform([soil_type])[0]
        except ValueError:
            return jsonify({"success": False,
                "error": f"Unknown soil type '{soil_type}'. Valid options: {list(le_soil.classes_)}"}), 400

        try:
            crop_enc = le_crop.transform([crop_type])[0]
        except ValueError:
            return jsonify({"success": False,
                "error": f"Unknown crop type '{crop_type}'. Valid options: {list(le_crop.classes_)}"}), 400

        sample = np.array([[temperature, moisture, rainfall, ph,
                             nitrogen, phosphorous, potassium, carbon,
                             soil_enc, crop_enc]])

        probs = fert_model.predict_proba(sample)[0]
        top_idx = int(np.argmax(probs))
        fertilizer = le_fert.inverse_transform([top_idx])[0]
        confidence = round(float(probs[top_idx]) * 100, 2)

        quantity = FERTILIZER_QUANTITY_GUIDE.get(fertilizer, '50-100 kg/acre')

        # Log every successful recommendation (user_id nullable -- see
        # DiseaseHistory logging above for why).
        h = FertilizerHistory(
            user_id=session.get("user_id"),
            crop_type=crop_type, soil_type=soil_type,
            fertilizer=fertilizer, confidence=confidence,
        )
        db.session.add(h)
        db.session.commit()

        return jsonify({
            "success": True,
            "recommended_fertilizer": fertilizer,
            "quantity": quantity,
            "confidence": confidence,
        })

    except Exception as e:
        print("Fertilizer prediction error:", e)
        return jsonify({"success": False, "error": str(e)}), 400


# ═══════════════════════════════════════════════════════════════════════════════
# FERTILIZER DETAILS (Gemini explains the recommended fertilizer, in the user's language)
# ═══════════════════════════════════════════════════════════════════════════════

_FERT_DETAILS_CACHE = {}   # (fertilizer, language) -> details; only successful Gemini answers


@app.route("/api/fertilizer-details", methods=["POST"])
def fertilizer_details_api():
    """
    Body: {"fertilizer": "Urea", "language": "hi"}
    Only fertilizers the model can actually recommend are accepted, and the application
    rate comes from the server's own guide -- nothing typed by the client reaches the prompt.
    Gemini failure / quota -> built-in English details (source: "offline"), so the page never breaks.
    """
    body = request.get_json(silent=True) or {}
    name = str(body.get("fertilizer", "")).strip()
    lang_code = str(body.get("language", "en")).lower().replace("_", "-").split("-")[0]
    if lang_code not in LANGUAGE_NAMES:
        lang_code = "en"

    if name not in set(le_fert.classes_.tolist()):
        return jsonify({"success": False, "error": "Unknown fertilizer."}), 400

    cached = _FERT_DETAILS_CACHE.get((name, lang_code))
    if cached:
        return jsonify({"success": True, "language": lang_code, "source": "gemini", "details": cached})

    quantity = FERTILIZER_QUANTITY_GUIDE.get(name, "as per soil test")
    try:
        with timed("gemini fertilizer details"):
            details = safe_gemini(get_fertilizer_details, GEMINI_CHAT_TIMEOUT,
                                  name, quantity, LANGUAGE_NAMES[lang_code], _gemini_json)
        _FERT_DETAILS_CACHE[(name, lang_code)] = details
        return jsonify({"success": True, "language": lang_code, "source": "gemini", "details": details})
    except Exception as e:
        print(f"[FERT-DETAILS] Gemini failed: {type(e).__name__}: {e}", flush=True)
        offline = offline_details(name)
        if offline:
            return jsonify({"success": True, "language": "en", "source": "offline", "details": offline})
        return jsonify({"success": False, "language": lang_code,
                        "error": "Details are unavailable right now. Please try again shortly."}), 200


# ═══════════════════════════════════════════════════════════════════════════════
# DISEASE PREDICTION (image upload → ResNet9 classification)
# ═══════════════════════════════════════════════════════════════════════════════

@app.route("/api/predict-disease", methods=["POST"])
def predict_disease():
    if disease_model is None:
        return jsonify({"error": "Disease model not loaded on server."}), 503

    if "image" not in request.files:
        return jsonify({"error": "No image file provided. Send it as multipart/form-data under the 'image' field."}), 400

    file = request.files["image"]
    if file.filename == "":
        return jsonify({"error": "Empty filename."}), 400

    try:
        image = PILImage.open(file.stream)
        if image.mode != "RGB":
            image = image.convert("RGB")

        tensor = disease_transform(image).unsqueeze(0).to(DISEASE_DEVICE)

        with torch.no_grad():
            logits = disease_model(tensor)
            probs = torch.softmax(logits, dim=1)
            conf, pred_idx = torch.max(probs, dim=1)

        raw_class = CLASS_NAMES[pred_idx.item()]
        confidence = round(conf.item() * 100, 2)

        parts = raw_class.split("___")
        plant = parts[0].replace("_", " ")
        condition = parts[1].replace("_", " ").strip() if len(parts) > 1 else "Unknown"
        is_healthy = "healthy" in condition.lower()

        disease_label = "Healthy" if is_healthy else condition

        # Log every successful classification (user_id nullable -- counts
        # guest usage too, so /api/stats reflects real total usage).
        h = DiseaseHistory(
            user_id=session.get("user_id"),
            plant=plant, disease=disease_label, confidence=confidence,
        )
        db.session.add(h)
        db.session.commit()

        return jsonify({
            "success": True,
            "plant": plant,
            "disease": disease_label,
            "confidence": confidence,
            "raw_class": raw_class,
            "severity": None,
            "treatment": [],
            "prevention": None,
        })

    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500


@app.route("/api/disease-info", methods=["POST"])
def disease_info():
    """
    Step 2 of disease detection: Gemini explains the predicted disease in the
    user's language.  Body: {"raw_class": "Tomato___Late_blight", "language": "hi"}
    """
    body = request.get_json(silent=True) or {}
    raw_class = str(body.get("raw_class", "")).strip()
    lang_code = str(body.get("language", "en")).lower().replace("_", "-").split("-")[0]
    if lang_code not in LANGUAGE_NAMES:
        lang_code = "en"

    if raw_class not in CLASS_NAMES:
        return jsonify({"success": False, "error": "Unknown disease class."}), 400

    try:
        with timed("gemini disease info"):
            info = safe_gemini(get_disease_info, GEMINI_CHAT_TIMEOUT,
                               raw_class, lang_code, _gemini_json, CLASS_NAMES)
        return jsonify({"success": True, "language": lang_code, "info": info})
    except Exception as e:
        print(f"[DISEASE-INFO] Gemini failed: {type(e).__name__}: {e}", flush=True)
        # 200 + success False so the app still shows the diagnosis and a retry option
        return jsonify({"success": False, "language": lang_code,
                        "error": "Details are unavailable right now. Please try again shortly."}), 200


@app.route("/api/schemes-news")
def schemes_news_api():
    """
    Latest agricultural-scheme headlines.
    GET /api/schemes-news?topic=all&language=hi
    topics: all | pmkisan | insurance | credit | msp | maharashtra
    Headlines come from a live news feed; Gemini only filters, translates and
    summarises them. If Gemini fails, the original headlines are returned.
    """
    topic = request.args.get("topic", "all")
    lang = str(request.args.get("language", "en")).lower().replace("_", "-").split("-")[0]
    if lang not in LANGUAGE_NAMES:
        lang = "en"
    if topic not in schemes_news.TOPICS:
        return jsonify({"success": False, "error": "Unknown topic."}), 400

    cached = schemes_news.cached_result(topic, lang)
    if cached:
        return jsonify({"success": True, "topic": topic, "language": lang,
                        "translated": True, **cached})

    # 1) real headlines (kept outside safe_gemini so feed problems never trip the Gemini breaker)
    try:
        headlines = schemes_news.fetch_headlines(topic)
    except Exception as e:
        print(f"[SCHEMES-NEWS] feed failed: {type(e).__name__}: {e}", flush=True)
        return jsonify({"success": False, "topic": topic, "language": lang,
                        "error": "Could not fetch news right now. Please try again shortly."}), 200
    if not headlines:
        return jsonify({"success": True, "topic": topic, "language": lang,
                        "translated": True, "items": [], "overview": ""})

    # 2) Gemini: filter + translate + overview
    try:
        with timed("gemini schemes news"):
            result = safe_gemini(schemes_news.localize, GEMINI_CHAT_TIMEOUT,
                                 headlines, lang, _gemini_json)
        schemes_news.store_result(topic, lang, result)
        return jsonify({"success": True, "topic": topic, "language": lang,
                        "translated": True, **result})
    except Exception as e:
        print(f"[SCHEMES-NEWS] Gemini failed: {type(e).__name__}: {e}", flush=True)
        # still useful: original (English) headlines, flagged as untranslated, not cached
        return jsonify({"success": True, "topic": topic, "language": lang,
                        "translated": False, **schemes_news.raw_result(headlines)})


if __name__ == "__main__":
    app.run(host="0.0.0.0", debug=False, port=5000)