import { useLayoutEffect, useRef, useState } from 'react';
import { acceptStep, checklistPatch, deadlineInfo, toggleStep } from '../dashboard';
import { PRIORITY_META, STATUS_META } from './TaskItem';
import StepPreview from './StepPreview';
import TaskLoader from './TaskLoader';

const button = 'inline-flex min-h-11 items-center justify-center gap-xs rounded-md px-sm font-label text-label-lg hover:bg-surface-container focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50';
const chip = 'inline-flex items-center gap-xs rounded-full border px-sm py-xs font-label text-label-md';

function Icon({ children }) {
  return <span aria-hidden="true" className="material-symbols-outlined text-[18px]">{children}</span>;
}

export default function TaskDetailsPanel({ task, initialBreakdown, saving, suggest, onSave, onEdit, onClose }) {
  const dialog = useRef(null);
  const started = useRef(false);
  const [ai, setAi] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');
  const status = STATUS_META[task.status] || STATUS_META.todo;
  const priority = PRIORITY_META[task.priority] || PRIORITY_META.medium;
  const deadline = deadlineInfo(task);
  const steps = task.steps ?? [];

  async function generate() {
    setAi({ loading: true });
    try {
      setAi({ data: await suggest() });
    } catch (err) {
      setAi({ error: err.message || 'Could not generate steps.' });
    }
  }

  useLayoutEffect(() => {
    const node = dialog.current;
    node.showModal();
    if (initialBreakdown && !started.current) {
      started.current = true;
      generate();
    }
    return () => node.close();
  }, []);

  async function save(payload) {
    setError('');
    try {
      await onSave(payload);
      return true;
    } catch (err) {
      setError(err.message || 'Could not save changes. Please try again.');
      return false;
    }
  }

  return (
    <dialog ref={dialog} aria-label="Task details" aria-describedby="details-title"
      className="m-0 ml-auto h-dvh max-h-dvh w-full max-w-none overscroll-contain bg-surface-container-lowest p-0 font-body text-body-md text-on-surface shadow-xl backdrop:bg-on-surface/40 md:w-[440px] md:border-l md:border-outline-variant"
      onCancel={event => {
        event.preventDefault();
        if (!saving) confirmDelete ? setConfirmDelete(false) : onClose();
      }}>
      <fieldset disabled={saving} className="flex min-h-full min-w-0 flex-col justify-between">
        <div className="flex flex-col gap-lg [overflow-wrap:anywhere] p-md sm:p-lg md:p-xl">
          <header className="flex items-center justify-between gap-sm border-b border-outline-variant pb-md">
            <button className={`${button} md:hidden`} onClick={onClose}><Icon>arrow_back</Icon>Back</button>
            <span className={`${chip} ${status.classes}`}><Icon>{status.icon}</Icon>{status.label}</span>
            <button aria-label="Close task details" className="hidden h-11 w-11 items-center justify-center rounded-md hover:bg-surface-container-low md:inline-flex" onClick={onClose}><Icon>close</Icon></button>
          </header>
          <section className="space-y-md">
            <h2 id="details-title" className="font-headline text-headline-md">{task.title}</h2>
            {task.description && <p className="whitespace-pre-wrap text-on-surface-variant">{task.description}</p>}
            <div className="flex flex-wrap items-center gap-sm text-label-md text-on-surface-variant">
              <span className={`${chip} ${priority.classes}`}><Icon>{priority.icon}</Icon>{priority.label}</span>
              <span className={`${chip} border-outline-variant bg-surface-container-low`}><Icon>folder</Icon>{task.category}</span>
              <span className={`inline-flex items-center gap-xs ${deadline.overdue ? 'text-priority-high' : ''}`}>
                <Icon>event</Icon>{deadline.overdue && 'Overdue · '}{deadline.label}
              </span>
            </div>
          </section>
          <section aria-label="AI step breakdown" className="space-y-md border-t border-outline-variant pt-md">
            <div className="flex flex-wrap items-center justify-between gap-sm">
              <h3 className="font-headline text-title-md">Steps</h3>
              <button disabled={ai?.loading} onClick={generate} className={`${button} border border-outline-variant bg-primary-container text-on-primary-container`}>
                <Icon>auto_awesome</Icon>Break into steps
              </button>
            </div>
            {ai?.loading && <TaskLoader>Generating steps…</TaskLoader>}
            {ai?.error && <div role="alert" className="rounded-md bg-priority-high-container p-sm">
              {ai.error} <button className={button} onClick={generate}>Try again</button>
            </div>}
            {ai?.data && <>
              <p role="status" className="text-label-md text-on-surface-variant">Suggested by {ai.data.provider}. Accept to save each step.</p>
              <StepPreview steps={ai.data.steps} onDismiss={() => setAi(null)} onAccept={title => save(acceptStep(steps, title))} />
            </>}
            <ul aria-label="Saved steps" className="space-y-sm">
              {steps.map((step, i) => (
                <li key={i} className="flex items-center gap-xs rounded-md border border-outline-variant px-sm">
                  <label className="flex min-h-11 min-w-0 flex-1 items-center gap-sm">
                    <input className="h-5 w-5 shrink-0 accent-primary" type="checkbox" checked={!!step.done} onChange={() => save(toggleStep(task, i))} />
                    <span className={`min-w-0 ${step.done ? 'text-on-surface-variant line-through' : ''}`}>{step.title}</span>
                  </label>
                  <button aria-label={`Remove saved step ${i + 1}`} className={button} onClick={() => save(checklistPatch(steps.filter((_, j) => j !== i)))}><Icon>close</Icon></button>
                </li>
              ))}
            </ul>
          </section>
        </div>
        <footer className="border-t border-outline-variant bg-surface p-md sm:p-lg md:p-xl">
          {saving && <p role="status">Saving…</p>}
          {error && <p role="alert" className="break-words text-error">{error}</p>}
          {confirmDelete ? (
            <div className="space-y-sm rounded-md bg-priority-high-container p-md">
              <p role="alert">Delete this task permanently?</p>
              <button className={`${button} bg-priority-high text-on-priority-high hover:bg-priority-high`} onClick={() => save(null)}>Delete</button>
              <button autoFocus className={button} onClick={() => setConfirmDelete(false)}>Cancel</button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-sm">
              <button className={`${button} text-priority-high`} onClick={() => setConfirmDelete(true)}><Icon>delete</Icon>Delete task</button>
              <button className={`${button} border border-outline-variant bg-surface-container-lowest`} onClick={onEdit}><Icon>edit</Icon>Edit</button>
            </div>
          )}
        </footer>
      </fieldset>
    </dialog>
  );
}
