import { useEffect, useState } from 'react';
import { request } from '../services/api';
import '../planner.css';

export function usePlanner(scope, revision = 0) {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState(null);
  const key = [scope, revision, version].join('/');
  useEffect(() => {
    const controller = new AbortController();
    request('tasks/calendar?scope=' + scope, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setResult({ key, data }); })
      .catch(error => { if (!controller.signal.aborted) setResult({ key, error }); });
    return () => controller.abort();
  }, [key, scope]);
  const data = result?.key === key ? result.data : null;
  const notice = data ? null : result?.key === key && result.error
    ? <p role="alert">Could not load tasks. <button className="text-primary underline" onClick={() => setVersion(v => v+1)}>Retry</button></p>
    : <p role="status">Loading tasks…</p>;
  return { data, notice };
}

export function Options({ label, options, value, onChange }) {
  return <div className="plan-options" role="group" aria-label={label}>
    {Object.entries(options).map(([id, title]) => <button type="button" key={id}
      aria-pressed={value === id} onClick={() => onChange(id)}>{title}</button>)}
  </div>;
}

export function Select({ label, value, onChange, options }) {
  return <select aria-label={label} value={value} onChange={e => onChange(e.target.value)}>
    {Object.entries(options).map(([id,title]) => <option key={id} value={id}>{title}</option>)}
  </select>;
}

export const person = (people, id) => people[id] || 'Former member';
