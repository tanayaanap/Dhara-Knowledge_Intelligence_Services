import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { useTranslation } from 'react-i18next';

// Same convention as the other pages: blank = go through the CRA proxy (keeps the login cookie).
const BACKEND_URL = process.env.REACT_APP_BACKEND_URL || '';

// Headings are built in (en / hi / mr) so this works without touching the locale JSON files.
const LABELS = {
  en: {
    title: 'About this fertilizer',
    overview: 'Overview', composition: 'Composition', nutrients: 'Nutrients supplied',
    apply: 'How to apply', time: 'Best time', benefits: 'Benefits', precautions: 'Precautions',
    crops: 'Suitable crops', alternatives: 'Alternatives', storage: 'Storage',
    loading: 'Loading fertilizer details…',
    error: 'Details are unavailable right now.', retry: 'Try again',
    ai: 'AI-generated guidance. Please confirm doses with your local agriculture officer or KVK.',
    offline: 'General information (AI assistant unavailable right now). Confirm doses with your local agriculture officer or KVK.',
  },
  hi: {
    title: 'इस उर्वरक के बारे में',
    overview: 'परिचय', composition: 'संरचना', nutrients: 'मिलने वाले पोषक तत्व',
    apply: 'उपयोग कैसे करें', time: 'सर्वोत्तम समय', benefits: 'फायदे', precautions: 'सावधानियाँ',
    crops: 'उपयुक्त फसलें', alternatives: 'विकल्प', storage: 'भंडारण',
    loading: 'उर्वरक की जानकारी लोड हो रही है…',
    error: 'जानकारी अभी उपलब्ध नहीं है।', retry: 'फिर कोशिश करें',
    ai: 'AI द्वारा तैयार मार्गदर्शन। मात्रा की पुष्टि अपने स्थानीय कृषि अधिकारी या KVK से करें।',
    offline: 'सामान्य जानकारी (AI सहायक अभी उपलब्ध नहीं, अंग्रेज़ी में)। मात्रा की पुष्टि अपने स्थानीय कृषि अधिकारी या KVK से करें।',
  },
  mr: {
    title: 'या खताबद्दल माहिती',
    overview: 'ओळख', composition: 'घटक', nutrients: 'मिळणारी पोषकतत्त्वे',
    apply: 'वापर कसा करावा', time: 'सर्वोत्तम वेळ', benefits: 'फायदे', precautions: 'खबरदारी',
    crops: 'योग्य पिके', alternatives: 'पर्याय', storage: 'साठवण',
    loading: 'खताची माहिती लोड होत आहे…',
    error: 'माहिती सध्या उपलब्ध नाही.', retry: 'पुन्हा प्रयत्न करा',
    ai: 'AI ने तयार केलेले मार्गदर्शन. मात्रेची खात्री स्थानिक कृषी अधिकारी किंवा KVK कडे करा.',
    offline: 'सामान्य माहिती (AI सहाय्यक सध्या उपलब्ध नाही, इंग्रजीत). मात्रेची खात्री स्थानिक कृषी अधिकारी किंवा KVK कडे करा.',
  },
};

const card = 'rounded-xl p-4 bg-green-50/70 dark:bg-slate-700/50';
const heading = 'text-sm font-semibold text-gray-800 dark:text-gray-100 mb-2';
const body = 'text-sm text-gray-600 dark:text-gray-300';

function Bullets({ items }) {
  return (
    <ul className="space-y-1.5">
      {items.map((it, i) => (
        <li key={i} className={`${body} flex gap-2`}>
          <span className="text-green-500 mt-0.5">•</span>
          <span>{it}</span>
        </li>
      ))}
    </ul>
  );
}

function Chips({ items, tone }) {
  const color = tone === 'blue'
    ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-200'
    : 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-200';
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((it, i) => (
        <span key={i} className={`px-3 py-1 rounded-full text-xs font-medium ${color}`}>{it}</span>
      ))}
    </div>
  );
}

function FertilizerDetails({ fertilizer }) {
  const { i18n } = useTranslation();
  const base = String(i18n.language || 'en').toLowerCase().split('-')[0];
  const lang = LABELS[base] ? base : 'en';
  const L = LABELS[lang];

  const [state, setState] = useState({ status: 'loading', details: null, source: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!fertilizer) return undefined;
    let cancelled = false;
    setState({ status: 'loading', details: null, source: null });

    axios
      .post(
        `${BACKEND_URL}/api/fertilizer-details`,
        { fertilizer, language: lang },
        { withCredentials: true, timeout: 45000 }
      )
      .then((res) => {
        if (cancelled) return;
        if (res.data && res.data.success && res.data.details) {
          setState({ status: 'ok', details: res.data.details, source: res.data.source });
        } else {
          setState({ status: 'error', details: null, source: null });
        }
      })
      .catch(() => {
        if (!cancelled) setState({ status: 'error', details: null, source: null });
      });

    return () => { cancelled = true; };
  }, [fertilizer, lang, attempt]);

  if (!fertilizer) return null;

  const shell = 'mt-6 rounded-2xl p-6 bg-white/95 dark:bg-slate-800/95 backdrop-blur-sm shadow-lg border border-white/50 dark:border-slate-700/50 animate-fade-in';

  if (state.status === 'loading') {
    return (
      <div className={shell} data-testid="fertilizer-details-loading">
        <div className="flex items-center gap-3 text-gray-600 dark:text-gray-300">
          <span className="animate-pulse text-2xl">🧪</span>
          <span>{L.loading}</span>
        </div>
      </div>
    );
  }

  if (state.status === 'error') {
    return (
      <div className={shell} data-testid="fertilizer-details-error">
        <div className="flex items-center justify-between gap-3">
          <span className="text-red-600 dark:text-red-400 text-sm">{L.error}</span>
          <button
            onClick={() => setAttempt((n) => n + 1)}
            className="px-4 py-1.5 rounded-lg bg-green-500 text-white text-sm font-medium hover:bg-green-600"
          >
            {L.retry}
          </button>
        </div>
      </div>
    );
  }

  const d = state.details;
  return (
    <div className={shell} data-testid="fertilizer-details">
      <h3 className="text-xl font-bold text-gray-800 dark:text-white mb-1">🧪 {L.title}: {fertilizer}</h3>
      {d.overview && <p className={`${body} mb-4`}>{d.overview}</p>}

      <div className="grid md:grid-cols-2 gap-4">
        {d.composition && (
          <div className={card}><h4 className={heading}>⚗️ {L.composition}</h4><p className={body}>{d.composition}</p></div>
        )}
        {d.nutrients_supplied && (
          <div className={card}><h4 className={heading}>🌱 {L.nutrients}</h4><p className={body}>{d.nutrients_supplied}</p></div>
        )}
        {d.how_to_apply?.length > 0 && (
          <div className={card}><h4 className={heading}>🚜 {L.apply}</h4><Bullets items={d.how_to_apply} /></div>
        )}
        {d.best_time && (
          <div className={card}><h4 className={heading}>📅 {L.time}</h4><p className={body}>{d.best_time}</p></div>
        )}
        {d.benefits?.length > 0 && (
          <div className={card}><h4 className={heading}>✅ {L.benefits}</h4><Bullets items={d.benefits} /></div>
        )}
        {d.precautions?.length > 0 && (
          <div className="rounded-xl p-4 bg-amber-50 dark:bg-amber-900/20">
            <h4 className={heading}>⚠️ {L.precautions}</h4><Bullets items={d.precautions} />
          </div>
        )}
      </div>

      {d.suitable_crops?.length > 0 && (
        <div className="mt-4"><h4 className={heading}>🌾 {L.crops}</h4><Chips items={d.suitable_crops} /></div>
      )}
      {d.alternatives?.length > 0 && (
        <div className="mt-4"><h4 className={heading}>🔁 {L.alternatives}</h4><Chips items={d.alternatives} tone="blue" /></div>
      )}
      {d.storage && (
        <div className="mt-4"><h4 className={heading}>📦 {L.storage}</h4><p className={body}>{d.storage}</p></div>
      )}

      <p className="mt-5 text-xs text-gray-400 dark:text-gray-500">
        {state.source === 'offline' ? L.offline : L.ai}
      </p>
    </div>
  );
}

export default FertilizerDetails;