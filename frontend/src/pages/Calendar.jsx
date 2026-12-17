import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import AppLayout from '../components/AppLayout';
import { Options, Select, person, usePlanner } from '../components/Planner';
import { dayKey, dateAt, formatDay, shift, monthStart, monday, daysBetween, stateOf, labels, calendarEvents } from '../calendar';

const weekdays = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
const modes = { mine:'My Calendar', team:'Team Calendar' };
const views = { month:'Month', week:'Week', agenda:'Agenda' };
const fullDay = { weekday:'short', day:'numeric', month:'short', year:'numeric' };

function EventCard({ event, people, projects, now }) {
  const { task, kind, owner, by, at } = event;
  const state = stateOf(task, now);
  const latest = task.assignments?.at(-1);
  return <details className="plan-event">
    <summary>
      <span className={'plan-badge ' + state}>{labels[state]}</span>
      <strong>{task.title}</strong>
      <span className="plan-muted">{kind} · {kind === 'Assigned' ? 'To ' : 'Owner: '}{person(people, owner)} · {projects[task.projectId] || 'Personal'}</span>
    </summary>
    <dl>
      <dt>Current owner</dt><dd>{person(people, task.owner)}</dd>
      {task.projectId && <>
        <dt>Assigned by</dt><dd>{by || latest ? person(people, by || latest.by) : 'Not recorded'}</dd>
        <dt>Assigned on</dt><dd>{latest ? formatDay(dayKey(at || latest.at)) : 'Not recorded'}</dd>
      </>}
      <dt>Priority</dt><dd className="capitalize">{task.priority}</dd>
      <dt>Deadline</dt><dd>{!task.dueDate ? 'No deadline' : task.dueDate.length === 10
        ? formatDay(task.dueDate) : new Date(task.dueDate).toLocaleString()}</dd>
      {task.status === 'done' && <><dt>Completed</dt><dd>{task.completedAt ? formatDay(dayKey(task.completedAt)) : 'Not recorded'}</dd></>}
    </dl>
    <Link className="text-primary underline" to={task.projectId ? '/projects/' + task.projectId + '/tasks' : '/my-tasks'}>
      {task.projectId ? 'View project tasks' : 'View my tasks'}
    </Link>
  </details>;
}

export default function Calendar() {
  const [params] = useSearchParams();
  const [now, setNow] = useState(() => new Date());
  const today = dayKey(now);
  const requested = params.get('date') || '';
  const [day, setDay] = useState(() => /^\d{4}-\d{2}-\d{2}$/.test(requested) && dayKey(dateAt(requested)) === requested ? requested : today);
  const [scope, setScope] = useState(params.get('scope') === 'team' ? 'team' : 'mine');
  const [view, setView] = useState('month');
  const [project, setProject] = useState('');
  const [member, setMember] = useState('');
  const [priority, setPriority] = useState('');
  const [status, setStatus] = useState(['done','in_progress','overdue'].includes(params.get('filter')) ? params.get('filter') : '');
  const { data, notice } = usePlanner(scope);
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);
  const week = view === 'week';
  const start = week ? monday(day) : monthStart(day);
  const end = week ? shift(start,6) : shift(monthStart(day,1),-1);
  const days = daysBetween(week ? start : monday(start), shift(monday(end),6));
  const people = data?.people || {};
  const projects = Object.fromEntries((data?.projects || []).map(p => [p.id,p.name]));
  const tasks = (data?.tasks || []).filter(t =>
    (!project || (t.projectId || 'personal') === project) && (!priority || t.priority === priority) &&
    (!status || (status === 'overdue' ? stateOf(t, now) === status : t.status === status)));
  const events = calendarEvents(tasks, member);
  const dates = view === 'agenda' ? days.filter(d => d >= start && d <= end && events.has(d)) : [day];
  const title = week ? formatDay(start) + ' – ' + formatDay(end) : formatDay(start, {month:'long',year:'numeric'});
  function move(n) {
    setDay(week ? shift(day,7*n) : monthStart(day,n));
  }
  return <AppLayout>
    <div className="planner">
      <header className="plan-row">
        <h1 className="font-headline text-2xl font-bold">Calendar</h1>
        <Options label="Calendar scope" options={modes} value={scope} onChange={s => {
          setScope(s); setProject(''); setMember('');
        }} />
      </header>
      <div className="plan-filters">
        <Select label="Project" options={{ '':'All projects', ...(scope === 'mine' && {personal:'Personal tasks'}), ...projects }} value={project} onChange={setProject} />
        {scope === 'team' && <Select label="Member" options={{ '':'All members', ...people }} value={member} onChange={setMember} />}
        <Select label="Priority" options={{ '':'All priorities', high:'High', medium:'Medium', low:'Low' }} value={priority} onChange={setPriority} />
        <Select label="Status" options={{ '':'All statuses', todo:'To do', in_progress:'In progress', done:'Completed', overdue:'Overdue' }} value={status} onChange={setStatus} />
      </div>
      <section className="plan-panel">
        <div className="plan-row">
          <div className="plan-nav">
            <button aria-label="Previous period" onClick={() => move(-1)}>‹</button>
            <button onClick={() => setDay(today)}>Today</button>
            <button aria-label="Next period" onClick={() => move(1)}>›</button>
            <h2 aria-live="polite">{title}</h2>
          </div>
          <Options label="Calendar view" options={views} value={view} onChange={setView} />
        </div>
        {notice}
        {data && <>
          <div className="plan-key">{Object.entries(labels).map(([id,label]) =>
            <span key={id}><i className={'plan-dot ' + id} />{label}</span>)}</div>
          {view !== 'agenda' && <div className="plan-grid">
            {weekdays.map(w => <strong key={w}>{w}</strong>)}
            {days.map(d => {
              const list = events.get(d) || [];
              return <button key={d} aria-label={formatDay(d, fullDay) + ', ' + list.length + ' events'}
                aria-pressed={d === day} aria-current={d === today ? 'date' : undefined}
                className={d < start || d > end ? 'plan-other' : ''} onClick={() => setDay(d)}>
                <b>{Number(d.slice(-2))}</b>
                <span className="plan-marks">{list.slice(0,2).map(({task,kind},i) =>
                  <span key={i} className={'plan-mark ' + stateOf(task, now)}><span>{kind} · {task.title}</span></span>)}
                  {list.length > 2 && <small>+{list.length - 2}</small>}
                </span>
              </button>;
            })}
          </div>}
          {!dates.length && <p className="plan-muted">No matching events this month.</p>}
          {dates.map(d => <section key={d} className="plan-day">
            <h2>{formatDay(d, fullDay)} · {events.get(d)?.length || 0} {events.get(d)?.length === 1 ? 'event' : 'events'}</h2>
            {!events.has(d) && <p className="plan-muted">No matching events on this day.</p>}
            {events.get(d)?.map((event,i) => <EventCard key={event.task.id + event.kind + i}
              event={event} now={now} people={people} projects={projects} />)}
          </section>)}
        </>}
      </section>
    </div>
  </AppLayout>;
}
