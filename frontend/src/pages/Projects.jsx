import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import AppLayout from '../components/AppLayout';
import Avatar from '../components/Avatar';
import Button from '../components/Button';
import { categories, suggest } from '../dashboard';
import { createProject, listProjects } from '../services/projects';

const panel = 'bg-surface-container-lowest border border-outline-variant rounded-md shadow-sm';
const input = 'w-full min-h-[44px] rounded-md border-outline-variant text-body-md focus:border-primary focus:ring-primary';
const field = 'flex flex-col gap-xs text-label-lg';
const categoryNames = categories.map(category => category.name);

function ProjectCard({ project }) {
  const { name, description, category, members, progress, openTasks, totalTasks } = project;
  return (
    <Link to={`/projects/${project.id}/tasks`} aria-label={name} className={`${panel} p-lg flex flex-col justify-between gap-lg wrap-anywhere hover:border-primary focus-visible:ring-2 focus-visible:ring-primary`}>
      <div>
        <div className="flex items-start justify-between flex-wrap gap-sm">
          <h2 className="text-title-lg">{name}</h2>
          <span className="rounded-full px-sm py-xs bg-surface-container-low text-on-surface-variant text-label-md">{category}</span>
        </div>
        <p className="mt-sm text-body-md text-on-surface-variant">{description || 'No description added yet.'}</p>
      </div>
      <div className="text-label-md text-on-surface-variant tabular-nums">
        <div className="flex justify-between mb-xs">Progress <span>{progress}%</span></div>
        <div role="progressbar" aria-label={`${name} progress`} aria-valuenow={progress} className="h-2 rounded-full bg-surface-container overflow-hidden">
          <div className="h-full rounded-full bg-primary" style={{ width: `${progress}%` }} />
        </div>
        <footer className="mt-md pt-sm border-t border-outline-variant flex flex-wrap items-center justify-between gap-sm">
          <div role="group" aria-label="Project members" className="flex -space-x-2 *:ring-2 *:ring-surface-container-lowest">
            {members.slice(0, 3).map(member => <Avatar key={member.id} name={member.name} />)}
            {members.length > 3 && <span className="rounded-full bg-surface-container-low min-w-9 grid place-items-center"
              title={members.slice(3).map(member => member.name).join(', ')}>+{members.length - 3}</span>}
          </div>
          <span>{openTasks} open · {totalTasks} total {totalTasks === 1 ? 'task' : 'tasks'}</span>
        </footer>
      </div>
    </Link>
  );
}

function NewProject({ onCreated }) {
  const dialog = useRef(null);
  const generation = useRef(0);
  const [name, setName] = useState('');
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function generate(event) {
    const { description } = event.currentTarget.form.elements;
    const previous = description.value;
    const id = ++generation.current;
    setGenerating(true);
    setError('');
    try {
      const data = await suggest('description', { title: name.trim() });
      if (typeof data?.description !== 'string' || !data.description.trim()) throw new Error('No description returned. Please try again.');
      if (id === generation.current && description.value === previous) description.value = data.description;
    } catch (err) {
      if (id === generation.current) setError(err.message);
    } finally {
      if (id === generation.current) setGenerating(false);
    }
  }

  function resetGeneration() {
    generation.current++;
    setGenerating(false);
    setError('');
  }

  async function submit(event) {
    event.preventDefault();
    if (saving) return;
    const values = Object.fromEntries(new FormData(event.currentTarget));
    values.memberEmails = values.memberEmails.split(',').map(email => email.trim()).filter(Boolean);
    setSaving(true);
    resetGeneration();
    try {
      const project = await createProject(values);
      dialog.current?.close();
      onCreated(project);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return <>
    <Button icon="add" aria-haspopup="dialog" onClick={() => {
      dialog.current.showModal();
      dialog.current.querySelector('[name="name"]').focus();
    }}>New project</Button>
    <dialog ref={dialog} aria-labelledby="project-title" onCancel={event => { if (saving) event.preventDefault(); }}
      onClose={() => { dialog.current.querySelector('form').reset(); setName(''); resetGeneration(); }}
      className="m-auto h-dvh max-h-dvh w-full max-w-none overflow-y-auto overscroll-contain bg-surface-container-lowest text-on-surface p-md shadow-xl backdrop:bg-on-surface/40 md:h-fit md:max-h-[92dvh] md:max-w-lg md:rounded-md md:p-lg">
      <form onSubmit={submit} className="max-md:h-full">
        <fieldset disabled={saving} className="flex min-w-0 flex-col gap-md max-md:h-full">
          <header className="flex items-center justify-between">
            <h2 id="project-title" className="text-headline-md">New project</h2>
            <button type="button" aria-label="Close dialog" className="h-11 w-11 rounded-md hover:bg-surface-container-low" onClick={() => dialog.current.close()}>
              <span className="material-symbols-outlined" aria-hidden="true">close</span>
            </button>
          </header>
          <label className={field}>Project name *
            <input className={input} name="name" required pattern=".*\S.*"
              onChange={event => { setName(event.target.value); resetGeneration(); }} />
          </label>
          <div className={field}>
            <div className="flex flex-wrap items-center justify-between gap-xs">
              <label htmlFor="project-description">Description</label>
              <Button secondary disabled={!name.trim() || generating} onClick={generate}>
                Generate description
              </Button>
            </div>
            <textarea id="project-description" className={input} name="description" rows={3} aria-busy={generating} />
            <span role="status">{generating && 'Generating description…'}</span>
          </div>
          <label className={field}>Category
            <select className={input} name="category">
              {categoryNames.map(name => <option key={name}>{name}</option>)}
            </select>
          </label>
          <div className="flex flex-col gap-xs">
            <label className={field}>Invite by email (optional)
              <input className={input} name="memberEmails" type="email" multiple aria-describedby="email-help" />
            </label>
            <p id="email-help" className="text-body-md text-on-surface-variant">Separate addresses with commas. Invitees can sign up later and join only after accepting.</p>
          </div>
          {error && <p role="alert" className="text-error wrap-anywhere">{error}</p>}
          <footer className="mt-auto flex flex-wrap justify-end gap-sm pt-md border-t border-outline-variant">
            <Button secondary onClick={() => dialog.current.close()}>Cancel</Button>
            <Button type="submit">{saving ? 'Creating…' : 'Create project'}</Button>
          </footer>
        </fieldset>
      </form>
    </dialog>
  </>;
}

export default function Projects() {
  const [projects, setProjects] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [created, setCreated] = useState(null);

  useEffect(() => {
    let active = true;
    listProjects().then(data => { if (active) setProjects(data); })
      .catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [attempt]);

  const deliveryFailed = created?.invitations?.some(invite => invite.delivery === 'failed');
  useEffect(() => {
    if (!created || deliveryFailed) return;
    const timer = setTimeout(() => setCreated(null), 3200);
    return () => clearTimeout(timer);
  }, [created, deliveryFailed]);

  function clearFilters() {
    setSearch('');
    setCategory('All');
  }

  const query = search.trim().toLowerCase();
  const visible = projects?.filter(project => (category === 'All' || category === project.category) &&
    (project.name.toLowerCase().includes(query) || project.description?.toLowerCase().includes(query)));
  const open = projects?.reduce((sum, project) => sum + project.openTasks, 0);

  return (
    <AppLayout projectCount={projects?.length}>
      <header className={`${panel} p-lg flex flex-col sm:flex-row sm:items-center justify-between gap-md`}>
        <div>
          <h1 className="text-headline-lg">Projects</h1>
          {projects && <p className="text-body-lg text-on-surface-variant">{projects.length} active {projects.length === 1 ? 'project' : 'projects'} · {open} open {open === 1 ? 'task' : 'tasks'}</p>}
        </div>
        {projects && <NewProject onCreated={project => {
          setProjects(current => [project, ...current]);
          clearFilters();
          setCreated(project);
        }} />}
      </header>
      {deliveryFailed && <p role="alert" className={`${panel} p-md wrap-anywhere`}>
        Project “{created.name}” saved, but some invitation emails failed.{' '}
        <Link className="text-primary underline" to={`/projects/${created.id}/members`}>Resend or copy links in Members</Link>
      </p>}
      {error ? <div role="alert" className={`${panel} p-lg text-center`}>
        <p className="mb-md">{error}</p>
        <Button onClick={() => { setError(''); setAttempt(attempt + 1); }}>Retry</Button>
      </div> : !projects ? <p role="status">Loading projects…</p> : <>
        <section aria-label="Project controls" className={`${panel} p-md flex flex-wrap items-center justify-between gap-md`}>
          <label className="relative flex items-center flex-1 min-w-[min(100%,14rem)] max-w-md">
            <span className="sr-only">Search projects</span>
            <span className="material-symbols-outlined absolute left-3 pointer-events-none" aria-hidden="true">search</span>
            <input type="search" className={`${input} pl-10 bg-surface`} placeholder="Search projects…" value={search} onChange={event => setSearch(event.target.value)} />
          </label>
          <div role="group" aria-label="Filter by category" className="flex flex-wrap gap-xs">
            {['All', ...categoryNames].map(name => <button key={name} aria-pressed={category === name} onClick={() => setCategory(name)}
              className="min-h-[44px] rounded-md px-md text-label-lg bg-surface-container-low text-on-surface-variant aria-pressed:bg-primary-container aria-pressed:text-on-primary-container">{name}</button>)}
          </div>
        </section>
        {visible.length ? <section aria-label="Project list" className="grid md:grid-cols-2 xl:grid-cols-3 gap-md">
          {visible.map(project => <ProjectCard key={project.id} project={project} />)}
        </section> : <section role="status" className={`${panel} p-xl text-center`}>
          <h2 className="text-title-lg mb-sm">{projects.length ? 'No matching projects' : 'No projects yet'}</h2>
          {projects.length ? <Button secondary onClick={clearFilters}>Clear filters</Button> : <p>Create your first project to organize tasks and track progress.</p>}
        </section>}
      </>}
      <div role="status">
        {created && !deliveryFailed && <p className="fixed bottom-[80px] md:bottom-lg right-md z-40 bg-on-surface text-surface-container-lowest rounded-md px-md py-sm shadow-lg">Project created{created.invitations?.length > 0 && ' · Invitations in Members'}</p>}
      </div>
    </AppLayout>
  );
}
