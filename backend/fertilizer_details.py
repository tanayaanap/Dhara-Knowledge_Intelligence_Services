import json
from flask import request, jsonify

MODEL = "gemini-3.5-flash"

PROMPT = """You are an agronomy expert helping Indian farmers.
Give practical details about the fertilizer "{name}" (recommended application rate: {quantity}).
Reply ONLY with JSON using exactly these keys:
{{
  "overview": "2-3 sentence plain-language description",
  "composition": "nutrient content, e.g. N-P-K percentages",
  "nutrients_supplied": "what it supplies to the crop",
  "how_to_apply": ["step", "step", "step"],
  "best_time": "when to apply",
  "benefits": ["point", "point", "point"],
  "precautions": ["point", "point", "point"],
  "suitable_crops": ["crop", "crop", "crop"],
  "alternatives": ["alternative fertilizer", "alternative fertilizer"],
  "storage": "storage advice"
}}
Keep every item short and simple."""


def register(app, gemini_client):
    @app.route("/api/fertilizer-details", methods=["POST"])
    def fertilizer_details():
        data = request.get_json(silent=True) or {}
        name = (data.get("fertilizer") or "").strip()
        quantity = data.get("quantity") or "as per soil test"
        if not name:
            return jsonify({"error": "fertilizer is required"}), 400
        try:
            resp = gemini_client.models.generate_content(
                model=MODEL,
                contents=PROMPT.format(name=name, quantity=quantity),
                config={"response_mime_type": "application/json"},
            )
            text = (resp.text or "").strip()
            if text.startswith("```"):
                text = text.strip("`").replace("json", "", 1).strip()
            return jsonify({"details": json.loads(text)})
        except Exception as e:
            print("Fertilizer details error:", e)
            return jsonify({"error": "Could not load details"}), 500
