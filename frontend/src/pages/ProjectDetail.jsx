import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import AppLayout from '../components/AppLayout';
import Avatar from '../components/Avatar';
import Button from '../components/Button';
import TaskModal from '../components/TaskModal';
import { PRIORITY_META, STATUS_META } from '../components/TaskItem';
import Discussions from '../components/discussions/Discussions';
import { useAuth } from '../context/AuthContext';
import { deadlineInfo, suggest, toggleStep } from '../dashboard';
import { getProject, listProjectTasks, listTaskRequests, saveProjectTask, deleteProjectTask, createTaskRequest, reviewTaskRequest, addMember, changeRole, removeMember, resendInvitation, cancelInvitation } from '../services/projects';

const panel = 'rounded-md border border-outline-variant bg-surface-container-lowest p-md shadow-sm wrap-anywhere';
const alertPanel = 'rounded-[2px] border border-outline-variant bg-surface-container-lowest p-md shadow-sm wrap-anywhere';
const input = 'min-h-11 min-w-0 max-w-full rounded-md border-outline-variant bg-surface text-body-md focus:border-primary focus:ring-primary';
const field = 'flex min-w-0 flex-col gap-xs text-label-md text-on-surface-variant';
const tabs = ['tasks', 'members', 'discussions'];

export default function ProjectDetail() {
  const { id, tab } = useParams();
  if (!tabs.includes(tab)) return <Navigate replace to={`/projects/${encodeURIComponent(id)}/tasks`} />;
  return <AppLayout>
    <Link to="/projects" className="inline-flex items-center gap-xs self-start text-primary text-label-lg hover:underline">
      <span aria-hidden="true" className="material-symbols-outlined">arrow_back</span>All Projects
    </Link>
    <Project key={id} id={id} tab={tab} />
  </AppLayout>;
}

function Project({ id, tab }) {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [revision, setRevision] = useState(0);
  const [writing, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [modal, setModal] = useState(null);

  useEffect(() => {
    let active = true;
    Promise.all([getProject(id), tab === 'tasks' ? listProjectTasks(id) : null, listTaskRequests(id)])
      .then(([project, tasks, requests]) => { if (active) setData({ tab, revision, project, tasks, requests }); })
      .catch(err => { if (active) setData({ tab, revision, error: err.message }); });
    return () => { active = false; };
  }, [id, tab, revision]);

  useEffect(() => {
    if (tab !== 'members' || writing || data?.revision !== revision ||
        !data?.project?.invitations?.some(i => i.status === 'pending' && i.delivery === 'pending')) return;
    let active = true;
    let timer;
    async function poll() {
      try {
        const project = await getProject(id);
        if (active) setData(current => current === data ? { ...current, project } : current);
      } catch {
        if (active) timer = setTimeout(poll, 8000);
      }
    }
    timer = setTimeout(poll, 3000);
    return () => { active = false; clearTimeout(timer); };
  }, [id, tab, writing, revision, data]);

  function refresh() {
    setError('');
    setRevision(value => value + 1);
  }

  async function mutate(operation, inDialog = false) {
    setSaving(true);
    setError('');
    try {
      const result = await operation();
      setModal(null);
      if (tab === 'members' && result?.project && !modal) {
        setData(current => ({ ...current, project: result.project }));
      } else refresh();
    } catch (err) {
      if (inDialog) throw err;
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  if (data?.tab !== tab || (data.error && data.revision !== revision)) return <p role="status">Loading project…</p>;
  if (data.error) return <div role="alert" className={`${panel} text-center`}>
    <p className="mb-md">{data.error}</p><Button onClick={refresh}>Retry</Button>
  </div>;

  const { project, tasks } = data;
  const saving = writing || data.revision !== revision;
  const { members, totalTasks, openTasks, progress } = project;
  const me = members.find(member => member.id === user.id || (user.email && member.email === user.email));
  const admin = me?.role === 'admin';
  const counts = { tasks: totalTasks, members: members.length };
  return <>
    <header className={`${panel} sm:p-lg space-y-md`}>
      <div className="flex flex-wrap items-center justify-between gap-md">
        <div className="flex-1 min-w-[min(100%,14rem)]">
          <span className="text-label-md text-primary">{project.category}</span>
          <h1 className="text-headline-lg">{project.name}</h1>
          <p className="text-body-md text-on-surface-variant">{project.description}</p>
        </div>
        <div className="flex flex-wrap items-center gap-md">
          <div className="flex -space-x-2 *:ring-2 *:ring-surface-container-lowest">
            {members.slice(0, 3).map(member => <Avatar key={member.id} name={member.name} />)}
            {members.length > 3 && <span className="grid min-w-9 place-items-center rounded-full bg-surface-container-low">+{members.length - 3}</span>}
          </div>
           {admin ? <Button icon="add" disabled={saving} onClick={() => setModal({ task: null })}>Add task</Button>
             : <Button icon="add" disabled={saving} onClick={() => setModal({ request: true })}>Request task</Button>}
        </div>
      </div>
      <div className="text-label-md text-on-surface-variant">
        <div className="mb-xs flex justify-between">{totalTasks - openTasks} of {totalTasks} tasks completed <span>{progress}%</span></div>
        <div role="progressbar" aria-label="Project progress" aria-valuenow={progress} className="h-2 overflow-hidden rounded-full bg-surface-container">
          <div className="h-full rounded-full bg-primary" style={{ width: `${progress}%` }} />
        </div>
      </div>
    </header>
    <nav aria-label="Project" className="flex flex-wrap border-b border-outline-variant text-label-md sm:text-label-lg">
      {tabs.map(name => <Link key={name} to={`/projects/${project.id}/${name}`} aria-current={tab === name ? 'page' : undefined}
        className={`inline-flex min-h-11 items-center gap-xs border-b-2 px-xs sm:px-md capitalize ${tab === name ? 'border-primary text-primary' : 'border-transparent text-on-surface-variant hover:text-primary'}`}>
        {name}{counts[name] != null && <span className="rounded-full bg-surface-container-low px-sm py-xs text-label-md">{counts[name]}</span>}
      </Link>)}
    </nav>
    {error && <div role="alert" className={`${alertPanel} text-error`}>{error} <button className="underline" onClick={refresh}>Reload</button></div>}
    {tab === 'tasks' && <>
      <TaskRequests requests={data.requests ?? []} admin={admin} saving={saving}
        review={requestId => mutate(() => reviewTaskRequest(project.id, requestId, 'approved'))}
        reject={requestId => mutate(() => reviewTaskRequest(project.id, requestId, 'rejected'))} />
      <Tasks project={project} tasks={tasks} me={me} admin={admin} saving={saving} mutate={mutate} edit={task => setModal({ task })} />
    </>}
    {tab === 'members' && <Members project={project} admin={admin} saving={saving} mutate={mutate} />}
    {tab === 'discussions' && <Discussions key={id} projectId={id} />}
    {modal?.request ? <TaskRequestModal saving={saving} onClose={() => setModal(null)}
      onSave={payload => mutate(() => createTaskRequest(project.id, payload), true)} /> : modal && <TaskModal task={modal.task} suggest={suggest} defaultCategory={project.category}
      assignees={admin ? members : undefined} defaultAssignee={me?.id} onClose={() => setModal(null)}
      onSave={payload => mutate(() => saveProjectTask(project.id, modal.task, payload), true)} />}
  </>;
}

function Tasks({ project, tasks, me, admin, saving, mutate, edit }) {
  const [filters, setFilters] = useState({});
  const people = new Map(project.members.map(member => [member.id, member.name]));
  const visible = tasks.filter(task => Object.entries(filters).every(([key, value]) => !value || task[key] === value));
  const controls = [
    ['assigneeId', 'Assignee', 'All assignees', [...people]],
    ['status', 'Status', 'All statuses', Object.entries(STATUS_META).map(([value, meta]) => [value, meta.label])],
    ['priority', 'Priority', 'All priorities', Object.entries(PRIORITY_META).map(([value, meta]) => [value, meta.label])],
  ];
  return <section aria-label="Project tasks" className="space-y-md">
    <div className={`${panel} flex flex-wrap items-end gap-md`}>
      {controls.map(([key, label, all, options]) => <label key={key} className={`${field} flex-1 basis-36`}>{label}
        <select className={input} value={filters[key] || ''} onChange={event => setFilters({ ...filters, [key]: event.target.value })}>
          <option value="">{all}</option>
          {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
        </select>
      </label>)}
      <span role="status" className="self-center text-label-md">Showing {visible.length} {visible.length === 1 ? 'task' : 'tasks'}</span>
      <Button secondary onClick={() => setFilters({})}>Clear filters</Button>
    </div>
    {!visible.length && <p className={`${panel} text-center text-title-lg`}>{tasks.length ? 'No matching tasks' : 'No tasks yet. Add a task to get started.'}</p>}
    {visible.map(task => {
      const editable = admin;
      const canProgress = admin || (me && me.id === task.assigneeId);
      const done = task.status === 'done';
      const deadline = deadlineInfo(task);
      const assignee = people.get(task.assigneeId);
      const patch = payload => mutate(() => saveProjectTask(project.id, task, payload));
      return <article key={task.id} className={`${panel} hover:border-primary/60`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-md">
          <div className="flex items-start gap-md min-w-0">
            <input type="checkbox" checked={done} disabled={!canProgress || saving} aria-label={`Mark ${task.title} as ${done ? 'open' : 'done'}`}
              className="mt-xs size-6 shrink-0 rounded-sm text-primary" onChange={() => patch({ status: done ? 'in_progress' : 'done' })} />
            <div className="min-w-0 space-y-xs">
              <h2 className={`text-title-md ${done ? 'line-through text-on-surface-variant' : ''}`}>
                {editable ? <button className="text-left hover:text-primary" disabled={saving} onClick={() => edit(task)}>{task.title}</button> : task.title}
              </h2>
              <div className="flex flex-wrap items-center gap-xs text-label-md">
                {[STATUS_META[task.status], PRIORITY_META[task.priority]].map(meta => <span key={meta.label} className={`rounded-full px-sm py-xs ${meta.classes}`}>{meta.label}</span>)}
                <span className={deadline.overdue ? 'text-error' : 'text-on-surface-variant'}>{deadline.label}</span>
              </div>
            </div>
          </div>
          <div className="flex items-center justify-end gap-sm text-label-md">
            {assignee && <><Avatar name={assignee} /><span>{assignee}</span></>}
            {editable && <>
              <button disabled={saving} aria-label={`Edit ${task.title}`} className="size-11 shrink-0 hover:text-primary" onClick={() => edit(task)}><span aria-hidden="true" className="material-symbols-outlined">edit</span></button>
              <button disabled={saving} aria-label={`Delete ${task.title}`} className="size-11 shrink-0 hover:text-error" onClick={() => {
                if (window.confirm(`Delete “${task.title}”? This cannot be undone.`)) mutate(() => deleteProjectTask(project.id, task.id));
              }}><span aria-hidden="true" className="material-symbols-outlined">delete</span></button>
            </>}
          </div>
        </div>
        {(task.description || !!task.steps?.length) && <details className="mt-sm text-body-md">
          <summary className="cursor-pointer text-primary">Details {task.steps?.length > 0 && `· ${task.steps.filter(step => step.done).length}/${task.steps.length} steps`}</summary>
          <p className="whitespace-pre-wrap">{task.description}</p>
           {task.steps?.map((step, index) => <label key={index} className="flex items-center gap-sm min-h-11">
             <input type="checkbox" checked={!!step.done} disabled={!canProgress || saving} onChange={() => patch(toggleStep(task, index))} />{step.title}
          </label>)}
        </details>}
      </article>;
    })}
  </section>;
}

function TaskRequests({ requests, admin, saving, review, reject }) {
  if (!requests.length) return null;
  return <section aria-label="Task requests" className={`${panel} space-y-sm`}>
    <h2 className="text-title-lg">Task requests ({requests.length})</h2>
    {requests.map(item => <article key={item.id} className="rounded-sm border border-outline-variant p-sm">
      <div className="flex flex-wrap items-start justify-between gap-sm">
        <div className="min-w-0">
          <h3 className="text-title-md">{item.title}</h3>
          <p className="text-body-md text-on-surface-variant">Requested by {item.requester} · {item.priority}</p>
          {item.description && <p className="mt-xs whitespace-pre-wrap text-body-md">{item.description}</p>}
        </div>
        <span className="rounded-sm bg-surface-container-low px-sm py-xs text-label-md capitalize">{item.status}</span>
      </div>
      {admin && item.status === 'pending' && <div className="mt-sm flex flex-wrap gap-sm">
        <Button disabled={saving} onClick={() => review(item.id)}>Approve</Button>
        <Button secondary disabled={saving} onClick={() => reject(item.id)}>Reject</Button>
      </div>}
    </article>)}
  </section>;
}

function TaskRequestModal({ saving, onClose, onSave }) {
  const dialog = useRef(null);
  const [error, setError] = useState('');
  useEffect(() => {
    dialog.current.showModal();
    dialog.current.querySelector('[name="title"]').focus();
    return () => dialog.current?.close();
  }, []);
  async function submit(event) {
    event.preventDefault();
    setError('');
    const data = Object.fromEntries(new FormData(event.currentTarget));
    try { await onSave(data); } catch (err) { setError(err.message); }
  }
  return <dialog ref={dialog} aria-labelledby="request-title"
    onCancel={event => { event.preventDefault(); if (!saving) onClose(); }}
    className="m-auto w-full max-w-md rounded-md border border-outline-variant bg-surface-container-lowest p-lg text-on-surface shadow-xl backdrop:bg-on-surface/40">
    <form onSubmit={submit}>
      <fieldset disabled={saving} className="flex flex-col gap-md">
        <header className="flex items-center justify-between gap-md">
          <div><h2 id="request-title" className="text-headline-md">Request a task</h2>
            <p className="mt-xs text-body-md text-on-surface-variant">Ask an admin to add work to this project.</p></div>
          <button type="button" aria-label="Close request dialog" className="h-11 w-11 rounded-md hover:bg-surface-container-low" onClick={onClose}>×</button>
        </header>
        <label className={field}>Title<input name="title" required pattern=".*\S.*" maxLength="200" className={input} /></label>
        <label className={field}>Description<textarea name="description" maxLength="2000" rows="4" className={input} /></label>
        <label className={field}>Priority<select name="priority" className={input} defaultValue="medium"><option>low</option><option>medium</option><option>high</option></select></label>
        <label className={field}>Category<select name="category" className={input} defaultValue="Personal"><option>Product</option><option>Design</option><option>Engineering</option><option>Personal</option></select></label>
        {error && <p role="alert" className="text-error">{error}</p>}
        <footer className="flex justify-end gap-sm border-t border-outline-variant pt-md">
          <Button secondary type="button" onClick={onClose}>Cancel</Button>
          <Button type="submit">{saving ? 'Sending…' : 'Send request'}</Button>
        </footer>
      </fieldset>
    </form>
  </dialog>;
}

const roles = <><option value="member">Member</option><option value="admin">Admin</option></>;

function Invitation({ invite, projectId, saving, mutate }) {
  const { id, email, role, status, delivery, expiresAt, link } = invite;
  const emailStatus = { pending: 'Sending…', sent: 'Sent', failed: 'Failed', unconfirmed: 'Delivery unconfirmed' };
  const [copy, setCopy] = useState('');
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      setCopy('copied');
    } catch {
      setCopy('manual');
    }
  }

  return <article className={`${panel} space-y-sm`}>
    <h3 className="text-title-md">{email} · {role}</h3>
    <p className="text-body-md text-on-surface-variant" aria-live="polite">Status: {status} · Email: {emailStatus[delivery] ?? delivery}
      {status === 'pending' && <> · Expires <time dateTime={expiresAt}>{new Date(expiresAt).toLocaleString()}</time></>}
    </p>
    {status !== 'accepted' && <>
      <div role="group" aria-label={`Invitation for ${email}`} className="flex flex-wrap gap-sm">
        {status === 'pending' && link && <Button secondary disabled={saving} onClick={copyLink}>Copy link</Button>}
        <Button secondary disabled={saving || delivery === 'pending'} onClick={() => {
          if (window.confirm(`Resend to ${email}? The previous link will stop working.`)) mutate(() => resendInvitation(projectId, id));
        }}>Resend</Button>
        <button className="min-h-11 px-sm text-label-lg text-error" disabled={saving} onClick={() => {
          if (window.confirm(`Cancel the invitation for ${email}?`)) mutate(() => cancelInvitation(projectId, id));
        }}>Cancel invitation</button>
      </div>
      {copy === 'copied' && <p role="status">Invitation link copied.</p>}
      {copy === 'manual' && <label className={field}>Clipboard unavailable. Copy this link manually:
        <input className={input} readOnly value={link} onFocus={event => event.target.select()} />
      </label>}
    </>}
  </article>;
}

function Members({ project, admin, saving, mutate }) {
  const dialog = useRef(null);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    const { email, role } = Object.fromEntries(new FormData(event.currentTarget));
    setError('');
    try {
      await mutate(() => addMember(project.id, email, role), true);
      dialog.current?.close();
    } catch (err) {
      setError(err.message);
    }
  }

  return <section aria-label="Project members" className="space-y-md">
    <header className="flex flex-wrap items-center justify-between gap-md">
      <h2 className="text-title-lg">Project members ({project.members.length})</h2>
      {admin && <Button icon="person_add" aria-haspopup="dialog" disabled={saving} onClick={() => dialog.current.showModal()}>Add people</Button>}
    </header>
      {admin && project.invitations?.some(i => i.delivery === 'failed' && i.status === 'pending') &&
      <p role="alert" className={`${alertPanel} text-error`}>Invitation saved, but email delivery failed. Under Invitations, resend or copy the link to share privately.</p>}
    {project.members.map(member => <article key={member.id} className={`${panel} flex flex-wrap items-center gap-md`}>
      <Avatar name={member.name} />
      <div className="flex-1 min-w-[min(100%,10rem)]">
        <h3 className="text-title-md">{member.name}{member.creator && ' · Creator'}</h3>
        <p className="text-body-md text-on-surface-variant">{member.email}</p>
      </div>
      {admin && !member.creator ? <div className="flex flex-wrap items-center gap-sm">
        <select aria-label={`Role for ${member.name}`} className={input} disabled={saving} value={member.role} onChange={event => {
          const role = event.target.value;
          mutate(() => changeRole(project.id, member.id, role));
        }}>{roles}</select>
        <button className="min-h-11 px-sm text-label-lg text-error" disabled={saving} aria-label={`Remove ${member.name}`} onClick={() => {
          if (window.confirm(`Remove ${member.name} from this project?`)) mutate(() => removeMember(project.id, member.id));
        }}>Remove</button>
      </div> : <span className="rounded-full bg-primary-container px-sm py-xs text-label-md capitalize">{member.role}</span>}
    </article>)}
    {admin && !!project.invitations?.length && <>
      <h2 className="text-title-lg">Invitations ({project.invitations.length})</h2>
      {project.invitations.map(invite => <Invitation key={invite.link || invite.id} invite={invite} projectId={project.id} saving={saving} mutate={mutate} />)}
    </>}
    {admin && <dialog ref={dialog} aria-labelledby="add-title" onCancel={event => { if (saving) event.preventDefault(); }}
      onClose={event => { event.currentTarget.querySelector('form').reset(); setError(''); }}
      className="m-auto w-full max-w-md rounded-md p-lg text-on-surface bg-surface-container-lowest shadow-xl backdrop:bg-on-surface/40">
      <form onSubmit={submit}>
        <fieldset disabled={saving} className="flex min-w-0 flex-col gap-md">
          <h2 id="add-title" className="text-headline-md">Add people</h2>
          <p className="text-body-md text-on-surface-variant">Invitees can sign up later. They join only after accepting the invitation.</p>
          <label className={field}>Email address<input className={input} name="email" type="email" required /></label>
          <label className={field}>Role<select className={input} name="role">{roles}</select></label>
          {error && <p role="alert" className="wrap-anywhere text-error">{error}</p>}
          <footer className="flex flex-wrap justify-end gap-sm">
            <Button secondary onClick={() => dialog.current.close()}>Cancel</Button>
            <Button type="submit">{saving ? 'Inviting…' : 'Send invitation'}</Button>
          </footer>
        </fieldset>
      </form>
    </dialog>}
  </section>;
}
