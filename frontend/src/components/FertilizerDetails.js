import { useEffect, useState } from 'react';

function List({ items }) {
  return (
    <ul className="list-disc pl-5 space-y-1 text-gray-700">
      {(items || []).map((t, i) => <li key={i}>{t}</li>)}
    </ul>
  );
}

function Section({ title, children }) {
  return (
    <div className="bg-white rounded-xl p-5 shadow-sm">
      <h4 className="text-sm font-semibold text-purple-600 uppercase tracking-wide mb-2">{title}</h4>
      {children}
    </div>
  );
}

function FertilizerDetails({ fertilizer, quantity }) {
  const [details, setDetails] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!fertilizer) return;
    let cancelled = false;
    setLoading(true);
    setError('');
    setDetails(null);
    fetch('/api/fertilizer-details', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fertilizer, quantity }),
    })
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        if (d.details) setDetails(d.details);
        else setError(d.error || 'Could not load details');
      })
      .catch(() => !cancelled && setError('Could not load details'))
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
  }, [fertilizer, quantity]);

  if (loading) return <p className="mt-6 text-center text-gray-500">Loading fertilizer details...</p>;
  if (error) return <p className="mt-6 text-center text-red-500">{error}</p>;
  if (!details) return null;

  return (
    <div className="mt-6 space-y-4">
      <h3 className="text-xl font-bold text-gray-800">About {fertilizer}</h3>
      <Section title="Overview"><p className="text-gray-700">{details.overview}</p></Section>
      <div className="grid md:grid-cols-2 gap-4">
        <Section title="Composition"><p className="text-gray-700">{details.composition}</p></Section>
        <Section title="Nutrients supplied"><p className="text-gray-700">{details.nutrients_supplied}</p></Section>
      </div>
      <Section title="How to apply"><List items={details.how_to_apply} /></Section>
      <Section title="Best time"><p className="text-gray-700">{details.best_time}</p></Section>
      <div className="grid md:grid-cols-2 gap-4">
        <Section title="Benefits"><List items={details.benefits} /></Section>
        <Section title="Precautions"><List items={details.precautions} /></Section>
      </div>
      <div className="grid md:grid-cols-2 gap-4">
        <Section title="Suitable crops"><List items={details.suitable_crops} /></Section>
        <Section title="Alternatives"><List items={details.alternatives} /></Section>
      </div>
      <Section title="Storage"><p className="text-gray-700">{details.storage}</p></Section>
      <p className="text-xs text-gray-400 text-center">AI-generated guidance. Confirm with a local agronomist or soil test.</p>
    </div>
  );
}

export default FertilizerDetails;
