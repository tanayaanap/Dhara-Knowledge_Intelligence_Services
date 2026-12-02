import React, { useState, useRef } from 'react'
import axios from 'axios';

// Relative path (routed through the CRA dev-server proxy) instead of an
// absolute URL -- an absolute URL makes every request cross-origin, and the
// browser then refuses to attach the Flask session cookie, so the backend
// never knows who's logged in (breaks location lookup + history saving).
const BACKEND_URL = process.env.REACT_APP_BACKEND_URL || "";

const INPUT_FIELDS = [
  { name: 'nitrogen', label: 'Nitrogen (N)', unit: 'kg/ha', icon: '🔵' },
  { name: 'phosphorus', label: 'Phosphorus (P)', unit: 'kg/ha', icon: '🟠' },
  { name: 'potassium', label: 'Potassium (K)', unit: 'kg/ha', icon: '🟣' },
  { name: 'temperature', label: 'Temperature', unit: '°C', icon: '🌡️', optional: true },
  { name: 'humidity', label: 'Humidity', unit: '%', icon: '💧', optional: true },
  { name: 'ph', label: 'pH Level', unit: '', icon: '⚗️' },
  { name: 'rainfall', label: 'Rainfall', unit: 'mm', icon: '🌧️', optional: true },
];

// The 12 Soil Health Card parameters the backend's OCR pipeline extracts.
const SHC_FIELDS = [
  { key: 'nitrogen', label: 'Nitrogen (N)', unit: 'kg/ha', icon: '🌱' },
  { key: 'phosphorus', label: 'Phosphorus (P)', unit: 'kg/ha', icon: '🧪' },
  { key: 'potassium', label: 'Potassium (K)', unit: 'kg/ha', icon: '💊' },
  { key: 'ph', label: 'pH', unit: '', icon: '⚗️' },
  { key: 'ec', label: 'Electrical Conductivity', unit: 'dS/m', icon: '⚡' },
  { key: 'oc', label: 'Organic Carbon', unit: '%', icon: '🌿' },
  { key: 'sulphur', label: 'Sulphur (S)', unit: 'ppm', icon: '🟡' },
  { key: 'zinc', label: 'Zinc (Zn)', unit: 'ppm', icon: '🔘' },
  { key: 'iron', label: 'Iron (Fe)', unit: 'ppm', icon: '⚙️' },
  { key: 'manganese', label: 'Manganese (Mn)', unit: 'ppm', icon: '🔩' },
  { key: 'copper', label: 'Copper (Cu)', unit: 'ppm', icon: '🟠' },
  { key: 'boron', label: 'Boron (B)', unit: 'ppm', icon: '🔸' },
];

const STATUS_STYLES = {
  optimal: { text: 'Optimal for this crop', className: 'bg-green-100 text-green-700' },
  acceptable: { text: 'Acceptable', className: 'bg-blue-100 text-blue-700' },
  below: { text: 'Below typical range', className: 'bg-amber-100 text-amber-700' },
  above: { text: 'Above typical range', className: 'bg-amber-100 text-amber-700' },
};

function StatusBadge({ status }) {
  const s = STATUS_STYLES[status] || STATUS_STYLES.acceptable;
  return (
    <span className={`px-2.5 py-1 rounded-full text-xs font-semibold whitespace-nowrap ${s.className}`}>
      {s.text}
    </span>
  );
}

function OutOfRangeWarning({ items }) {
  if (!items || items.length === 0) return null;
  return (
    <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 mb-6 text-sm text-amber-800">
      <div className="font-semibold mb-1 flex items-center gap-1.5">
        <span>⚠️</span> Lower-confidence result
      </div>
      <p>
        {items.map((o, i) => (
          <span key={o.feature}>
            {i > 0 && ', '}
            <strong>{o.feature}</strong> ({o.value}, model was trained on {o.training_min}–{o.training_max})
          </span>
        ))}
        {' '}fall{items.length === 1 ? 's' : ''} outside the range this model has ever seen in training.
        Treat this recommendation as a rough estimate rather than a precise result.
      </p>
    </div>
  );
}

function ExplanationFactors({ factors }) {
  if (!factors || factors.length === 0) return null;
  return (
    <div className="bg-white rounded-xl p-6 shadow-md">
      <h3 className="text-sm font-semibold text-gray-500 mb-4 uppercase tracking-wider">
        Why this crop — factor breakdown
      </h3>
      <div className="space-y-3">
        {factors.map((f) => (
          <div key={f.feature} className="flex items-center justify-between gap-3 border-b border-gray-100 pb-3 last:border-0 last:pb-0">
            <div className="min-w-0">
              <div className="font-medium text-gray-800">{f.feature}</div>
              <div className="text-xs text-gray-500 mt-0.5">
                Your value: <span className="font-medium text-gray-700">{f.value}</span>
                {' · '}Typical range for this crop: {f.typical_low}–{f.typical_high}
              </div>
            </div>
            <StatusBadge status={f.status} />
          </div>
        ))}
      </div>
      <p className="text-xs text-gray-400 mt-4">
        Ranges are computed directly from the model's training data (real min–max and typical values seen for this crop), not estimated.
      </p>
    </div>
  );
}

function ResultBlock({ results, insights, explanation }) {
  if (!results || results.length === 0) return null;
  const top = results[0];
  const alternatives = results.slice(1);

  return (
    <div className="bg-gradient-to-br from-green-50 to-emerald-50 rounded-2xl shadow-xl p-8 animate-fade-in mt-8" data-testid="crop-result">
      <OutOfRangeWarning items={explanation?.out_of_range} />

      <div className="text-center mb-6">
        <div className="inline-block p-6 bg-white rounded-full shadow-lg mb-4">
          <span className="text-6xl">🎉</span>
        </div>
        <h2 className="text-3xl font-bold text-gray-800 mb-3">Prediction Result</h2>
        <div className={`inline-block px-6 py-2 rounded-full text-sm font-semibold shadow-sm ${
          explanation?.low_confidence_warning ? 'bg-amber-500 text-white' : 'bg-green-500 text-white'
        }`}>
          {top.probability}% Confidence {explanation?.low_confidence_warning && '(use with caution)'}
        </div>
      </div>

      <div className="bg-white rounded-xl p-6 mb-6 shadow-md">
        <h3 className="text-sm font-semibold text-gray-500 mb-2 uppercase tracking-wider">Recommended Crop</h3>
        <p className="text-4xl font-bold text-green-600 capitalize mb-4" data-testid="predicted-crop">
          {top.crop}
        </p>
        {explanation?.narrative && (
          <p className="text-gray-700 leading-relaxed border-t border-gray-100 pt-4">
            {explanation.narrative}
          </p>
        )}
      </div>

      <div className="mb-6">
        <ExplanationFactors factors={explanation?.factors} />
      </div>

      {insights && insights.length > 0 && (
        <div className="bg-white rounded-xl p-6 shadow-md mb-6">
          <h3 className="text-sm font-semibold text-gray-500 mb-4 uppercase tracking-wider">
            Soil Health Insights <span className="normal-case font-normal text-gray-400">(ICAR / SHC reference bands)</span>
          </h3>
          <div className="space-y-2">
            {insights.map((ins, i) => (
              <div
                key={i}
                className={`p-3 rounded-lg text-sm ${
                  ins.severity === 'warning' ? 'bg-amber-50 text-amber-800' : 'bg-green-50 text-green-800'
                }`}
              >
                <span className="font-semibold">{ins.parameter}:</span> {ins.advice}
              </div>
            ))}
          </div>
        </div>
      )}

      {alternatives.length > 0 && (
        <div className="bg-white rounded-xl p-6 shadow-md">
          <h3 className="text-sm font-semibold text-gray-500 mb-4 uppercase tracking-wider">Alternative Crops</h3>
          <div className="flex flex-wrap gap-2">
            {alternatives.map((alt, index) => (
              <span
                key={index}
                className="bg-green-100 text-green-700 px-4 py-2 rounded-full text-sm font-medium capitalize flex items-center gap-1"
              >
                {alt.crop}
                <span className="text-green-500 text-xs">({alt.probability}%)</span>
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function CropPrediction() {
  const [activeTab, setActiveTab] = useState('manual');

  // Manual form state
  const [formData, setFormData] = useState({
    nitrogen: '', phosphorus: '', potassium: '',
    temperature: '', humidity: '', ph: '', rainfall: '',
  });
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // OCR upload state
  const [uploadFile, setUploadFile] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanResult, setScanResult] = useState(null);
  const [scanError, setScanError] = useState(null);
  const fileInputRef = useRef(null);

  // --- Manual Form Handlers ---
  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  // Core prediction function — accepts formData directly so we can call it
  // from both the submit button AND from useExtractedValues without a stale
  // closure on the state setter.
  const runPrediction = async (data) => {
    const CLIMATE_KEYS = ['temperature', 'humidity', 'rainfall'];

    // Climate is sent only if ALL THREE are filled. Otherwise omitted so the
    // backend fetches it from the logged-in user's saved location (Open-Meteo).
    const climateFilled = CLIMATE_KEYS.every((k) => data[k] !== "");

    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const response = await axios.post(
        `${BACKEND_URL}/api/predict`,
        {
          N: Number(data.nitrogen),
          P: Number(data.phosphorus),
          K: Number(data.potassium),
          ph: Number(data.ph),
          ...(climateFilled && {
            use_manual_climate: true,
            temperature: Number(data.temperature),
            humidity: Number(data.humidity),
            rainfall: Number(data.rainfall),
          }),
        },
        { withCredentials: true }
      );
      setResult(response.data);
    } catch (err) {
      console.log("ERROR:", err.response?.data || err.message);
      setError("Failed to get prediction. Check inputs.");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const CLIMATE_KEYS = ['temperature', 'humidity', 'rainfall'];
    for (let key in formData) {
      if (!CLIMATE_KEYS.includes(key) && formData[key] === "") {
        setError("Please fill N, P, K and pH!");
        return;
      }
    }
    await runPrediction(formData);
  };

  // --- OCR Upload Handlers ---
  const acceptFile = (file) => {
    const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'application/pdf'];
    if (!allowed.includes(file.type)) {
      setScanError('Please upload a JPG, PNG, or PDF file.');
      return;
    }
    setUploadFile(file);
    setScanResult(null);
    setScanError(null);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => setIsDragging(false);

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) acceptFile(file);
  };

  const handleFileSelect = (e) => {
    const file = e.target.files[0];
    if (file) acceptFile(file);
    e.target.value = '';
  };

  const handleScan = async () => {
    if (!uploadFile) return;

    setScanning(true);
    setScanError(null);
    setScanResult(null);

    const fd = new FormData();
    fd.append('file', uploadFile);

    try {
      const res = await fetch(`${BACKEND_URL}/api/ocr-scan`, {
        method: 'POST',
        credentials: 'include',
        body: fd,
      });

      const data = await res.json();

      if (data.success) {
        setScanResult(data);
      } else {
        setScanError(data.error || 'Failed to extract data. Please try a clearer image.');
      }
    } catch (e) {
      setScanError('Could not connect to the server. Please try again.');
    } finally {
      setScanning(false);
    }
  };

  // Maps extracted SHC fields onto the form AND immediately runs prediction.
  // Key: we build the payload locally and pass it directly to runPrediction
  // so we never depend on React state being flushed before the API call fires.
  // Tab switch happens AFTER prediction returns so the result is visible
  // immediately when the manual tab renders — no second button press needed.
  const useExtractedValues = async () => {
    if (!scanResult?.extracted) return;

    // Build the form values locally — don't rely on setFormData flushing first
    const updated = {
      nitrogen:    '',
      phosphorus:  '',
      potassium:   '',
      ph:          '',
      temperature: '',
      humidity:    '',
      rainfall:    '',
    };

    ['nitrogen', 'phosphorus', 'potassium', 'ph'].forEach((key) => {
      const value = scanResult.extracted?.[key];
      updated[key] = value !== undefined && value !== null ? String(value) : '';
    });

    // Use real climate only if the backend actually fetched it from the user's
    // saved location. If location_used is falsy, omit climate so /api/predict
    // re-fetches fresh data server-side rather than using stale defaults.
    if (scanResult.climate?.location_used) {
      updated.temperature = String(scanResult.climate.temperature);
      updated.humidity    = String(scanResult.climate.humidity);
      updated.rainfall    = String(scanResult.climate.rainfall);
    }

    // Check required fields before doing anything visible
    const required = ['nitrogen', 'phosphorus', 'potassium', 'ph'];
    const missing = required.filter((k) => !updated[k] && updated[k] !== '0');
    if (missing.length > 0) {
      setError(`Please fill missing required fields: ${missing.join(', ')}`);
      setActiveTab('manual');
      setFormData(updated);
      return;
    }

    setError(null);
    // Update form state so the manual tab shows the filled values
    setFormData(updated);

    // Run prediction with the locally-built values — no state flush needed
    await runPrediction(updated);

    // Switch to manual tab AFTER prediction completes so result is already set
    // when the tab renders. This prevents the "blank manual tab" flash.
    setActiveTab('manual');
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-green-50 to-white dark:from-slate-900 dark:to-slate-800 py-12">
      <div className="container mx-auto px-6">
        <div className="max-w-4xl mx-auto">

          {/* Header */}
          <div className="text-center mb-10 animate-fade-in">
            <div className="inline-block p-4 bg-gradient-to-br from-green-200 to-emerald-200 dark:from-green-900 dark:to-emerald-900 rounded-full mb-4 shadow-lg">
              <span className="text-5xl animate-float">🌾</span>
            </div>
            <h1 className="text-4xl font-bold bg-gradient-to-r from-green-600 to-emerald-600 dark:from-green-400 dark:to-emerald-400 bg-clip-text text-transparent mb-4" data-testid="crop-prediction-title">
              Crop Prediction
            </h1>
            <p className="text-lg text-gray-600 dark:text-gray-300">
              Enter soil &amp; climate parameters manually, or upload a soil test report for auto-fill
            </p>
          </div>

          {/* Tab Switcher */}
          <div className="flex gap-1.5 p-1.5 bg-gray-100 dark:bg-slate-800 rounded-xl mb-8 max-w-xs mx-auto">
            {[
              { id: 'manual', label: '✏️ Manual Entry' },
              { id: 'upload', label: '📄 Upload Report' },
            ].map(tab => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex-1 py-2 px-3 rounded-lg text-sm font-medium transition-all ${
                  activeTab === tab.id
                    ? 'bg-white shadow-sm text-green-700'
                    : 'text-gray-500 hover:text-gray-700'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* ── Manual Entry Tab ── */}
          {activeTab === 'manual' && (
            <div className="bg-white rounded-2xl shadow-xl p-8 mb-8 dark:bg-slate-600/80 dark:backdrop-blur-sm">
              <form onSubmit={handleSubmit}>
                <div className="grid md:grid-cols-2 gap-6 mb-8">
                  {INPUT_FIELDS.map((field) => (
                    <div key={field.name}>
                      <label className="block text-sm font-semibold text-gray-700 mb-2 dark:text-gray-200">
                        {field.icon} {field.label} {field.unit && `(${field.unit})`}
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        name={field.name}
                        value={formData[field.name]}
                        onChange={handleChange}
                        required={!field.optional}
                        className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-green-500 focus:border-transparent transition-all text-gray-800 dark:text-gray-500 bg-white/80 dark:bg-slate-700/75 focus:bg-white/90 dark:focus:bg-slate-700/90"
                        placeholder={field.optional ? 'Leave blank to auto-fetch' : `Enter ${field.label.toLowerCase()}`}
                        data-testid={`input-${field.name}`}
                      />
                    </div>
                  ))}
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full bg-gradient-to-r from-green-500 to-emerald-600 text-white py-4 rounded-xl font-semibold text-lg hover:from-green-600 hover:to-emerald-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-lg hover:shadow-xl"
                  data-testid="predict-crop-button"
                >
                  {loading ? (
                    <span className="flex items-center justify-center">
                      <svg className="animate-spin h-5 w-5 mr-3" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                      </svg>
                      Analyzing...
                    </span>
                  ) : 'Predict Best Crop'}
                </button>
              </form>

              {error && (
                <div className="bg-red-50 border-l-4 border-red-500 p-4 mt-6 rounded-xl" data-testid="error-message">
                  <p className="text-red-700">{error}</p>
                </div>
              )}

              {result?.climate && (
                <p className="text-sm text-gray-600 dark:text-gray-300 mt-4">
                  🌦️ Climate {result.climate.location_used
                    ? `auto-fetched for ${result.climate.location_used}`
                    : 'defaults used (save your location in Profile for real data)'}
                  : {result.climate.temperature}°C, {result.climate.humidity}% humidity, {result.climate.rainfall}mm annual rain
                </p>
              )}

              <ResultBlock
                results={result?.results}
                insights={result?.insights}
                explanation={result?.explanation}
              />
            </div>
          )}
          {/* END Manual Entry Tab */}

          {/* ── Upload Report Tab ── */}
          {activeTab === 'upload' && (
            <div className="bg-white rounded-2xl shadow-xl p-8 mb-8 dark:bg-gray-600/80 backdrop-blur-sm">
              <h2 className="text-lg font-bold text-gray-800 mb-1 dark:text-gray-200">
                Upload Soil Test Report
              </h2>

              <p className="text-sm text-gray-500 mb-6">
                Upload an image or PDF of your soil test report — we'll extract the values and predict the best crop automatically.
              </p>

              {/* Drop Zone */}
              <div
                className={`border-2 border-dashed rounded-2xl p-10 text-center cursor-pointer transition-all select-none ${
                  isDragging
                    ? 'border-green-400 bg-green-50 scale-[1.01] dark:border-green-600 dark:bg-green-900/50 dark:text-gray-200'
                    : 'border-gray-300 hover:border-green-400 hover:bg-gray-50 dark:border-slate-600 dark:hover:border-green-400 dark:hover:bg-slate-700/50 dark:text-gray-200'
                }`}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  className="hidden"
                  accept=".jpg,.jpeg,.png,.pdf"
                  onChange={handleFileSelect}
                />
                <div className="text-5xl mb-4">📤</div>
                <p className="text-gray-700 font-medium mb-1 dark:text-gray-300">
                  Drag &amp; drop your soil report here
                </p>
                <p className="text-gray-400 text-sm mb-4 dark:text-gray-300">
                  or click to browse files
                </p>
                <span className="inline-block px-4 py-1.5 bg-green-100 text-green-700 rounded-full text-xs font-medium dark:bg-green-900/50 dark:text-gray-300">
                  Supports: JPG, PNG, PDF
                </span>
              </div>

              {/* Selected File Preview */}
              {uploadFile && (
                <div className="mt-4 flex items-center gap-3 p-4 bg-green-50 rounded-xl border border-green-200">
                  <span className="text-3xl flex-shrink-0">
                    {uploadFile.type === 'application/pdf' ? '📄' : '🖼️'}
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-gray-800 truncate text-sm">
                      {uploadFile.name}
                    </p>
                    <p className="text-xs text-gray-500">
                      {(uploadFile.size / 1024).toFixed(1)} KB
                    </p>
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setUploadFile(null);
                      setScanResult(null);
                      setScanError(null);
                    }}
                    className="text-gray-400 hover:text-red-500 transition-colors p-1 flex-shrink-0"
                    aria-label="Remove file"
                  >
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
              )}

              {/* Scan Error */}
              {scanError && (
                <div className="mt-4 p-4 bg-red-50 rounded-xl border border-red-200 text-sm text-red-700 flex items-start gap-2">
                  <span className="flex-shrink-0">❌</span>
                  <span>{scanError}</span>
                </div>
              )}

              {/* Scan Button */}
              <button
                onClick={handleScan}
                disabled={!uploadFile || scanning}
                className="w-full mt-5 bg-gradient-to-r from-green-500 to-emerald-600 text-white py-4 rounded-xl font-semibold text-lg hover:from-green-600 hover:to-emerald-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-lg"
              >
                {scanning ? (
                  <span className="flex items-center justify-center">
                    <svg className="animate-spin h-5 w-5 mr-3" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                    </svg>
                    Scanning Document...
                  </span>
                ) : '🔍 Extract Data from Report'}
              </button>

              {/* Extraction Results */}
              {scanResult && (
                <div className="mt-6 p-4 bg-white rounded-xl shadow">

                  <div className="flex items-center justify-between mb-3">
                    <h3 className="font-bold text-lg">Extracted Parameters</h3>
                    <span className="text-xs font-medium text-gray-500">
                      {Object.keys(scanResult.extracted || {}).length} of {SHC_FIELDS.length} found
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-sm border rounded-xl overflow-hidden">
                      <thead className="bg-green-100 text-gray-700">
                        <tr>
                          <th className="p-2 text-left">Parameter</th>
                          <th className="p-2 text-left">Value</th>
                          <th className="p-2 text-left">Unit</th>
                        </tr>
                      </thead>
                      <tbody>
                        {SHC_FIELDS.map((item) => {
                          const value = scanResult.extracted[item.key];
                          const missing = value === null || value === undefined;
                          const fromGemini = scanResult.gemini_filled?.includes(item.key);
                          const unitNote = scanResult.unit_notes?.[item.key];

                          return (
                            <tr key={item.key} className="border-t">
                              <td className="p-2">{item.icon} {item.label}</td>
                              <td className={`p-2 ${missing ? "text-gray-400" : "text-gray-800 font-medium"}`}>
                                {missing ? "Not found" : value}
                                {fromGemini && (
                                  <span className="ml-2 text-xs px-1.5 py-0.5 rounded bg-purple-100 text-purple-600">
                                    AI-assisted
                                  </span>
                                )}
                                {unitNote && (
                                  <div className="text-xs text-gray-400 mt-0.5">
                                    {unitNote}
                                  </div>
                                )}
                              </td>
                              <td className="p-2 text-gray-500">{item.unit || '—'}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {scanResult.missing_required?.length > 0 && (
                    <div className="mt-4 p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-800">
                      <p className="font-semibold mb-1">
                        ⚠️ Some required soil parameters are missing
                      </p>
                      <p className="text-sm">
                        Please enter the missing values manually before generating your crop recommendation.
                      </p>
                      <p className="text-sm mt-2 font-medium">
                        Missing: {scanResult.missing_required.join(', ')}
                      </p>
                    </div>
                  )}

                  {/* Climate data */}
                  {scanResult.climate && (
                    <div className="mt-4 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-800">
                      <div className="font-semibold mb-1">
                        🌦️ Climate data {scanResult.climate.location_used
                          ? `for ${scanResult.climate.location_used}`
                          : '— using defaults (add your location in Profile for accurate results)'}
                      </div>
                      <div className="flex gap-4 flex-wrap mt-1 text-xs">
                        <span>🌡️ {scanResult.climate.temperature}°C avg temp</span>
                        <span>💧 {scanResult.climate.humidity}% avg humidity</span>
                        <span>🌧️ {scanResult.climate.rainfall}mm annual rain</span>
                      </div>
                    </div>
                  )}

                  {/* Auto-predict button — now triggers prediction directly */}
                  <button
                    onClick={useExtractedValues}
                    disabled={loading}
                    className="w-full mt-4 py-3 bg-green-500 text-white rounded-lg font-medium hover:bg-green-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                  >
                    {loading ? (
                      <>
                        <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                        </svg>
                        Predicting Crop...
                      </>
                    ) : '🌾 Use Values & Predict Crop'}
                  </button>

                  {scanResult.insights?.length > 0 && (
                    <div className="mt-4 space-y-2">
                      <h4 className="font-semibold text-gray-700">Initial Soil Insights</h4>
                      {scanResult.insights.map((ins, i) => (
                        <div
                          key={i}
                          className={`p-3 rounded-lg text-sm ${
                            ins.severity === 'warning'
                              ? 'bg-amber-50 text-amber-800'
                              : 'bg-green-50 text-green-800'
                          }`}
                        >
                          <span className="font-semibold">{ins.parameter}:</span> {ins.advice}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {/* END Extraction Results */}

            </div>
          )}
          {/* END Upload Report Tab */}

        </div>
      </div>
    </div>
  );
}

export default CropPrediction;