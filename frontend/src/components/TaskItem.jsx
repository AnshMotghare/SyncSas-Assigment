import { useEffect, useRef } from 'react';
import { deadlineInfo } from '../dashboard';

export const PRIORITY_META = {
  high: { label: 'High', icon: 'flag', classes: 'bg-priority-high-container text-on-priority-high-container border-priority-high/20' },
  medium: { label: 'Medium', icon: 'remove', classes: 'bg-priority-medium-container text-on-priority-medium-container border-priority-medium/20' },
  low: { label: 'Low', icon: 'arrow_downward', classes: 'bg-priority-low-container text-on-priority-low-container border-priority-low/20' },
};
export const STATUS_META = {
  todo: { label: 'To Do', icon: 'radio_button_unchecked', classes: 'bg-surface-container-low text-on-surface-variant border-outline-variant' },
  in_progress: { label: 'In Progress', icon: 'pending', classes: 'bg-primary-container text-on-primary-container border-primary/20' },
  done: { label: 'Done', icon: 'check_circle', classes: 'bg-primary-container text-primary border-primary/20' },
};

/**
 * Reusable task row card with completion checkbox, status/priority/category badges,
 * expandable AI subtask checklist, and row actions menu.
 */
export default function TaskItem({
  task,
  expanded,
  isMenuOpen,
  onToggleTask,
  onToggleExpand,
  onToggleStep,
  onToggleMenu,
  onCloseMenu,
  onViewDetails,
  onEditTask,
  onDeleteTask,
}) {
  const menuRef = useRef(null);
  const isDone = task.status === 'done';
  const { label, overdue: isOverdue } = deadlineInfo(task);
  const priority = PRIORITY_META[task.priority] || PRIORITY_META.medium;
  const status = STATUS_META[task.status] || STATUS_META.todo;

  const steps = task.steps || [];
  const stepsDone = steps.filter((s) => s.done).length;
  const stepsTotal = steps.length;
  const stepPct = stepsTotal > 0 ? Math.round((stepsDone / stepsTotal) * 100) : 0;

  useEffect(() => {
    if (!isMenuOpen) return;
    function handleOutsideClick(e) {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        onCloseMenu?.();
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [isMenuOpen, onCloseMenu]);

  return (
    <article
      className={`bg-surface-container-lowest border border-outline-variant ${
        isOverdue ? 'border-l-4 border-l-priority-high' : ''
      } rounded-md px-md py-sm shadow-[0_2px_8px_-2px_rgba(20,33,26,0.04)] hover:border-primary/50 transition-colors duration-state-change ease-state-change flex flex-col gap-sm`}
    >
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-md">
        {/* Left: Checkbox + Title + Step Toggle */}
        <div className="flex items-start md:items-center gap-sm min-w-0 flex-1">
          <button
            type="button"
            onClick={() => onToggleTask(task.id)}
            aria-label={`${isDone ? 'Mark as incomplete' : 'Mark as complete'}: ${task.title}`}
            aria-pressed={isDone}
            className="w-[44px] h-[44px] -ml-sm flex items-center justify-center rounded-md shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <span
              className={`w-[22px] h-[22px] rounded-sm border flex items-center justify-center transition-colors duration-state-change ease-state-change ${
                isDone
                  ? 'bg-primary border-primary text-on-primary animate-check-pop'
                  : 'bg-surface-container-lowest border-outline text-transparent hover:border-primary'
              }`}
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                check
              </span>
            </span>
          </button>

          <div className="flex flex-col gap-xs min-w-0 py-xs flex-1">
            <div className="flex items-center gap-sm">
              <button type="button" aria-haspopup="dialog" onClick={onViewDetails}
                className={`text-left hover:underline focus-visible:ring-2 focus-visible:ring-primary font-title text-title-md break-words min-w-0 ${
                  isDone ? 'line-through text-on-surface-variant' : 'text-on-surface'
                }`}
              >
                {task.title}
              </button>
            </div>

            {stepsTotal > 0 && (
              <button
                type="button"
                onClick={() => onToggleExpand(task.id)}
                aria-expanded={expanded}
                className="self-start inline-flex items-center gap-xs font-label text-label-md text-on-surface-variant hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  {expanded ? 'expand_less' : 'expand_more'}
                </span>
                <span className="tabular-nums">
                  {stepsDone} of {stepsTotal} steps
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Right: Metadata Tags + Row Menu */}
        <div className="flex flex-wrap items-center justify-between xl:justify-end gap-sm sm:pl-[36px] xl:pl-0 xl:max-w-[60%]">
          <div className="flex flex-wrap items-center gap-sm">
            {/* Status Tag */}
            <span
              className={`inline-flex items-center gap-xs px-sm py-xs rounded-full border font-label text-label-md ${status.classes}`}
            >
              <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                {status.icon}
              </span>
              <span>{status.label}</span>
            </span>

            {/* Priority Tag */}
            <span
              className={`inline-flex items-center gap-xs px-sm py-xs rounded-full border font-label text-label-md ${priority.classes}`}
            >
              <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                {priority.icon}
              </span>
              <span>{priority.label}</span>
            </span>

            {/* Category Chip */}
            <span className="inline-flex items-center gap-xs px-sm py-xs rounded-full bg-surface-container-low text-on-surface-variant border border-outline-variant font-label text-label-md">
              <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                folder
              </span>
              <span>{task.category}</span>
            </span>

            {/* Deadline */}
            <span
              className={`inline-flex items-center gap-xs font-label text-label-md tabular-nums ${
                isOverdue ? 'text-priority-high font-semibold' : 'text-on-surface-variant'
              }`}
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                {isOverdue ? 'warning' : 'event'}
              </span>
              <span>{isOverdue && 'Overdue · '}{label}</span>
            </span>
          </div>

          {/* Row Menu */}
          <div className="relative ml-auto" ref={menuRef}>
            <button
              type="button"
              onClick={() => onToggleMenu(task.id)}
              aria-label={`More options for ${task.title}`}
              aria-expanded={isMenuOpen}
              className="w-[44px] h-[44px] inline-flex items-center justify-center rounded-md text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                more_horiz
              </span>
            </button>

            {isMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-[48px] z-20 w-48 bg-surface-container-lowest border border-outline-variant rounded-md shadow-lg p-xs flex flex-col"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onCloseMenu?.();
                    menuRef.current.querySelector('button').focus();
                    onViewDetails();
                  }}
                  className="flex items-center gap-sm min-h-[40px] px-sm rounded-sm text-left font-label text-label-lg hover:bg-surface-container-low"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">visibility</span>
                  View details
                </button>
                <button type="button" role="menuitem" onClick={() => { onCloseMenu(); onEditTask(); }}
                  className="flex items-center gap-sm min-h-[40px] px-sm rounded-sm text-left font-label text-label-lg text-on-surface hover:bg-surface-container-low"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    edit
                  </span>
                  <span>Edit task</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => onDeleteTask(task.id)}
                  className="flex items-center gap-sm min-h-[40px] px-sm rounded-sm text-left font-label text-label-lg text-priority-high hover:bg-priority-high-container"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    delete
                  </span>
                  <span>Delete task</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Expandable Steps Checklist */}
      {expanded && stepsTotal > 0 && (
        <div className="sm:ml-[36px] sm:mr-md mb-xs p-md rounded-md bg-surface border border-outline-variant flex flex-col gap-sm">
          <div className="flex items-center justify-between gap-md">
            <span className="font-label text-label-md text-on-surface-variant">
              Checklist progress
            </span>
            <span className="font-label text-label-md text-on-surface tabular-nums">
              {stepsDone}/{stepsTotal} ({stepPct}%)
            </span>
          </div>

          <div
            className="w-full h-2 rounded-full bg-surface-container overflow-hidden"
            role="progressbar"
            aria-valuenow={stepPct}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="h-full rounded-full bg-primary transition-[width] duration-progress-update ease-progress-update"
              style={{ width: `${stepPct}%` }}
            />
          </div>

          <ul className="flex flex-col gap-xs pt-xs">
            {steps.map((step, index) => (
              <li key={index} className="flex items-center gap-sm">
                <button
                  type="button"
                  onClick={() => onToggleStep(index)}
                  aria-pressed={step.done}
                  className={`inline-flex items-center gap-sm min-h-[36px] text-left font-body text-body-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm ${
                    step.done ? 'line-through text-on-surface-variant' : 'text-on-surface'
                  }`}
                >
                  <span
                    className={`w-[18px] h-[18px] rounded-sm border flex items-center justify-center shrink-0 ${
                      step.done
                        ? 'bg-primary border-primary text-on-primary'
                        : 'bg-surface-container-lowest border-outline text-transparent'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                      check
                    </span>
                  </span>
                  <span className="min-w-0 [overflow-wrap:anywhere]">{step.title}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </article>
  );
}
