import { useState } from 'react';

export default function StepPreview({ steps, onAccept, onDismiss }) {
  const [drafts, setDrafts] = useState(() => steps.map(({ title }, id) => ({ id, title })));

  function remove(id) {
    if (drafts.length === 1) onDismiss();
    else setDrafts(drafts.filter(draft => draft.id !== id));
  }

  return (
    <ul aria-label="Suggested steps" className="space-y-sm">
      {drafts.map(({ id, title, editing }, index) => {
        const update = patch => setDrafts(drafts.map(draft => draft.id === id ? { ...draft, ...patch } : draft));
        return (
          <li key={id} className="space-y-sm rounded-md border border-outline-variant bg-primary-container/50 p-sm">
            {editing ? (
              <input autoFocus aria-label={`Edit suggested step ${index + 1}`} value={title}
                className="min-h-11 w-full rounded-md border border-primary bg-surface-container-lowest px-sm"
                onChange={e => update({ title: e.target.value })}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); update({ editing: false }); } }} />
            ) : <p className="break-words">{title || 'Enter a step title'}</p>}
            <div className="flex flex-wrap items-center gap-sm font-label text-label-md">
              <button type="button" disabled={!title.trim()} aria-label={`Accept suggested step ${index + 1}`}
                className="min-h-10 rounded-sm bg-primary px-sm text-on-primary disabled:opacity-50"
                onClick={async () => { if (await onAccept(title)) remove(id); }}>Accept</button>
              <button type="button" className="min-h-10 rounded-sm border border-outline-variant bg-surface-container-lowest px-sm"
                onClick={() => update({ editing: !editing })}>{editing ? 'Done editing' : 'Edit'}</button>
              <button type="button" aria-label={`Remove suggested step ${index + 1}`} className="ml-auto min-h-10 px-xs text-priority-high"
                onClick={() => remove(id)}>Remove</button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
