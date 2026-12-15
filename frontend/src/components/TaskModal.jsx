import { useEffect, useRef, useState } from 'react';
import TaskLoader from './TaskLoader';
import StepPreview from './StepPreview';
import { acceptStep, checklistPatch } from '../dashboard';

const field = 'flex min-w-0 flex-col gap-xs font-label text-label-md';
const input = 'min-h-[44px] min-w-0 rounded-md border border-outline-variant bg-surface-container-lowest px-md py-sm font-body text-body-md focus:border-primary focus:ring-2 focus:ring-primary/20';
const action = 'inline-flex min-h-[36px] items-center justify-center gap-xs rounded-md bg-primary-container px-sm text-label-md text-on-primary-container hover:bg-surface-container disabled:opacity-50';

function localDeadline(value) {
  if (!value?.includes('T')) return [value ?? '', ''];
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16).split('T');
}

export default function TaskModal({ task, onClose, onSave, suggest, assignees, defaultAssignee, defaultCategory = 'Personal' }) {
  const dialog = useRef(null);
  const [title, setTitle] = useState(task?.title ?? '');
  const [description, setDescription] = useState(task?.description ?? '');
  const originalSteps = task?.steps ?? [];
  const [steps, setSteps] = useState(originalSteps);
  const [manualStatus, setManualStatus] = useState(task?.status ?? 'todo');
  const progressChanged = steps.length !== originalSteps.length ||
    steps.some((step, i) => !!step.done !== !!originalSteps[i].done);
  const status = progressChanged ? checklistPatch(steps).status : manualStatus;
  const [ai, setAi] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [initialDate, initialTime] = localDeadline(task?.dueDate);

  async function generate(kind) {
    if (!title.trim()) {
      setAi({ kind, error: 'Enter a task title first.' });
      dialog.current.querySelector('[name="title"]').focus();
      return;
    }
    if (title.trim().length > 200 || description.length > 2000) {
      setAi({ kind, error: 'AI suggestions require a title of up to 200 characters and a description of up to 2,000.' });
      return;
    }
    setAi({ kind, loading: true });
    try {
      const data = await suggest(kind, { title: title.trim(), description });
      setAi({ kind, data });
    } catch (err) {
      setAi({ kind, error: err?.message || 'Sprout AI could not generate a draft.' });
    }
  }

  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    node.querySelector('[name="title"]').focus();
    return () => node.close();
  }, []);

  function updateStep(index, patch) {
    setSteps(steps.map((step, i) => i === index ? { ...step, ...patch } : step));
  }

  async function save(event) {
    event.preventDefault();
    if (saving) return;
    const { date, time, priority, category, assigneeId } = Object.fromEntries(new FormData(event.currentTarget));
    if (time && !date) return setError('Choose a deadline or clear the due time.');
    let dueDate = date || null;
    if (time) {
      // Keep the original instant, including seconds and any repeated DST hour.
      if (date === initialDate && time === initialTime) dueDate = task.dueDate;
      else {
        dueDate = new Date(`${date}T${time}`).toISOString();
        if (localDeadline(dueDate).join('T') !== `${date}T${time}`) {
          return setError('That time does not exist on this date in your time zone.');
        }
      }
    }
    setError('');
    setSaving(true);
    try {
      await onSave({ title: title.trim(), description, priority, category, status, dueDate,
        ...(assigneeId && assigneeId !== task?.assigneeId ? { assigneeId } : {}),
        steps: steps.map(step => ({ title: step.title.trim(), done: step.done ?? false })) });
    } catch (err) {
      setError(err?.message || 'Could not save the task. Please try again.');
      setSaving(false);
    }
  }

  function aiButton(kind, label) {
    return (
      <button type="button" className={action} disabled={ai?.loading} onClick={() => generate(kind)}>
        <span aria-hidden="true" className="material-symbols-outlined text-primary">auto_awesome</span>
        {label}
      </button>
    );
  }

  return (
    <dialog ref={dialog} aria-labelledby="task-modal-title" onCancel={event => {
      event.preventDefault();
      if (!saving) onClose();
      }} className="m-auto h-dvh max-h-dvh w-full max-w-none overflow-y-auto overscroll-contain bg-surface-container-lowest p-md sm:p-lg font-body text-on-surface shadow-xl backdrop:bg-on-surface/40 md:h-auto md:max-h-[92dvh] md:w-[min(42rem,92vw)] md:max-w-[min(42rem,92vw)] md:rounded-md md:border md:border-outline-variant md:p-xl">
      <form onSubmit={save}>
        <fieldset disabled={saving} className="flex min-w-0 flex-col gap-md">
          <header className="flex items-center justify-between gap-md">
            <div>
              <h2 id="task-modal-title" className="font-headline text-headline-md">{task ? 'Edit task' : 'Add new task'}</h2>
              <p className="mt-xs text-body-md text-on-surface-variant">Capture the details or let Sprout AI draft them for you.</p>
            </div>
            <button type="button" aria-label="Close modal" onClick={onClose} className="h-11 w-11 shrink-0 rounded-md hover:bg-surface-container-low">
              <span aria-hidden="true" className="material-symbols-outlined">close</span>
            </button>
          </header>

          <label className={field}>
            <span>Title <span aria-hidden="true" className="text-priority-high">*</span></span>
            <input name="title" required pattern=".*\S.*" className={input} value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g., Prepare Q4 product launch checklist" />
          </label>
          <div className={field}>
            <div className="flex flex-wrap items-center justify-between gap-sm">
              <label htmlFor="task-desc">Description</label>
              {aiButton('description', 'Generate with AI')}
            </div>
            <textarea id="task-desc" rows={3} className={input} value={description} onChange={e => setDescription(e.target.value)} placeholder="Add context, links, or notes..." />
          </div>

          {ai && (
            <section className="space-y-sm break-words rounded-md bg-primary-container/50 p-md text-body-md" aria-live="polite">
              {ai.loading && <TaskLoader>Generating {ai.kind === 'description' ? 'description' : 'steps'}…</TaskLoader>}
              {ai.error && <p role="alert" className="text-error">{ai.error}</p>}
              {ai.data && <>
                <strong>Suggested by {ai.data.provider}</strong>
                {ai.kind === 'description' ? <p className="whitespace-pre-wrap">{ai.data.description}</p> : (
                  <StepPreview steps={ai.data.steps} onDismiss={() => setAi(null)}
                    onAccept={title => { setSteps(acceptStep(steps, title).steps); return true; }} />
                )}
              </>}
              {!ai.loading && <div className="flex flex-wrap gap-sm">
                {ai.data && ai.kind === 'description' && <button type="button" className={action} onClick={() => { setDescription(ai.data.description); setAi(null); }}>Accept description</button>}
                <button type="button" className={action} onClick={() => generate(ai.kind)}>Try again</button>
                <button type="button" className={action} onClick={() => setAi(null)}>Dismiss</button>
              </div>}
            </section>
          )}

          <div className="grid grid-cols-1 gap-md md:grid-cols-2">
            <label className={field}>Priority
              <select name="priority" className={input} defaultValue={task?.priority ?? 'medium'}>
                <option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option>
              </select>
            </label>
            <label className={field}>Status
              <select name="status" className={input} value={status} disabled={progressChanged} onChange={e => setManualStatus(e.target.value)}>
                <option value="todo">To Do</option><option value="in_progress">In Progress</option><option value="done">Done</option>
              </select>
            </label>
            <label className={field}>Deadline
              <input type="date" name="date" max="9999-12-31" className={input} defaultValue={initialDate} />
            </label>
            <label className={field}>Due time (optional)
              <input type="time" name="time" className={input} defaultValue={initialTime} />
            </label>
          </div>
          <div className="grid grid-cols-1 gap-md md:grid-cols-2">
            {assignees && <label className={field}>Assignee
              <select name="assigneeId" required className={input} defaultValue={task?.assigneeId ?? defaultAssignee}>
                {assignees.map(member => <option key={member.id} value={member.id}>{member.name} ({member.email})</option>)}
              </select>
            </label>}
            <label className={field}>Category
              <select name="category" className={input} defaultValue={task?.category ?? defaultCategory}>
                {['Product', 'Design', 'Engineering', 'Personal'].map(category => <option key={category}>{category}</option>)}
              </select>
            </label>
          </div>

          <section aria-label="Steps" className={field}>
            <div className="flex flex-wrap items-center justify-between gap-sm">
              <h3>Steps</h3>
              {aiButton('breakdown', 'Break into steps')}
            </div>
            {steps.map((step, i) => (
              <div key={i} className="flex items-center gap-sm">
                <input type="checkbox" aria-label={`Step ${i + 1} completed`} checked={step.done ?? false} onChange={e => updateStep(i, { done: e.target.checked })} className="h-5 w-5 accent-primary" />
                <input aria-label={`Step ${i + 1}`} required pattern=".*\S.*" className={`${input} flex-1`} value={step.title} onChange={e => updateStep(i, { title: e.target.value })} />
                <button type="button" aria-label={`Remove step ${i + 1}`} className="h-11 w-11" onClick={() => setSteps(steps.filter((_, j) => j !== i))}>
                  <span aria-hidden="true" className="material-symbols-outlined">delete</span>
                </button>
              </div>
            ))}
            <button type="button" className="min-h-[36px] self-start text-primary" onClick={() => setSteps([...steps, { title: '', done: false }])}>Add step</button>
          </section>

          {error && <p role="alert" className="text-body-md text-error">{error}</p>}
          <footer className="flex flex-col-reverse justify-end gap-sm border-t border-outline-variant pt-md font-label text-label-lg md:flex-row">
            <button type="button" className="min-h-[44px] rounded-md border border-outline-variant px-lg hover:bg-surface-container-low" onClick={onClose}>Cancel</button>
            <button type="submit" className="min-h-[44px] rounded-md bg-primary px-lg text-on-primary shadow-sm hover:bg-primary-hover disabled:opacity-60">{saving ? 'Saving…' : 'Save task'}</button>
          </footer>
        </fieldset>
      </form>
    </dialog>
  );
}
