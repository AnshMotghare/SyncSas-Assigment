import { useState } from 'react';
import { Link } from 'react-router';
import { dayKey, shift, monday, monthStart, formatDay, summarize } from '../calendar';
import { Options, Select, person } from './Planner';

function Trend({ start, end, finishes }) {
  // Both keys are ISO calendar dates. UTC avoids losing a day at a DST boundary.
  const length = (Date.parse(end) - Date.parse(start)) / 86400000 + 1;
  const size = Math.ceil(length / 7);
  const bars = Array.from({length: Math.ceil(length/size)}, (_,i) => {
    const first = shift(start, i*size);
    const last = shift(first, size-1);
    const stop = last > end ? end : last;
    const count = [...finishes].reduce((n,[day,value]) => day >= first && day <= stop ? n+value : n,0);
    return { first, stop, count };
  });
  const peak = Math.max(1,...bars.map(b => b.count));
  if (!finishes.size) return <div className="insight-empty">
    <span className="material-symbols-outlined" aria-hidden="true">monitoring</span>
    No completions recorded for these dates.
  </div>;
  return <div className="plan-trend">
    {bars.map(({first,stop,count}) => {
      const caption = formatDay(first) + (first !== stop ? ' – ' + formatDay(stop) : '') + ': ' + count + ' completed';
      return <div key={first} tabIndex={0} data-tip={caption} aria-label={caption} role="img">
        <b>{count}</b>
        <i style={{height:(count / peak * 155 + 3) + 'px'}} />
        <small>{formatDay(first, size === 1 ? {weekday:'short'} : {day:'numeric',month:'short'})}</small>
      </div>;
    })}
  </div>;
}


function Workload({ tasks, people }) {
  const rows = new Map();
  for (const task of tasks) {
    const row = rows.get(task.owner) || { assigned:0, done:0 };
    row.assigned++;
    if (task.status === 'done') row.done++;
    rows.set(task.owner,row);
  }
  const max = Math.max(1,...Array.from(rows.values(),row => row.assigned));
  return <section className="plan-panel insight-workload">
    <h3>Team workload</h3>
    <p className="plan-muted">All assigned tasks, including those without deadlines</p>
    {!rows.size && <p>No project tasks assigned.</p>}
    <div className="plan-bars">
      {[...rows].sort((a,b) => b[1].assigned - a[1].assigned).map(([id,row]) =>
        <div className="work-row" key={id}>
          <strong>{person(people,id)}</strong>
          <span className="plan-track"><i style={{width:row.assigned/max*100+'%'}}>
            <i style={{width:row.done/row.assigned*100+'%'}} /></i></span>
          <span>{row.assigned} assigned · {row.done} completed · {row.assigned-row.done} pending</span>
        </div>)}
    </div>
  </section>;
}

export default function Analytics({ data, scope, now }) {
  const today = dayKey(now);
  const [period, setPeriod] = useState('month');
  const [from, setFrom] = useState(monthStart(today));
  const [to, setTo] = useState(today);
  const [start,end] = {
    today:[today,today], week:[monday(today),shift(monday(today),6)],
    month:[monthStart(today),shift(monthStart(today,1),-1)], custom:[from,to],
  }[period];
  const valid = start && end && start <= end && start.length === 10 && end.length === 10;
  const { due, completed, finishes, priority } = summarize(data?.tasks || [], start, end);
  const pct = due.length ? Math.round(100*completed/due.length) : 0;
  const deadline = t => Date.parse(t.dueDate.length === 10 ? t.dueDate + 'T23:59:59.999' : t.dueDate);
  const upcoming = due.filter(t => t.status !== 'done' && deadline(t) >= now)
    .sort((a,b) => deadline(a) - deadline(b)).slice(0,5);
  const calendar = '/calendar?scope=' + scope;
  const focus = upcoming.length ? dayKey(upcoming[0].dueDate) : today >= start && today <= end ? today : start;
  const totalFinished = [...finishes.values()].reduce((sum,n) => sum+n,0);
  return <section className="planner insights" aria-label="Task analytics">
    <div className="plan-row">
      <h2>Task analytics</h2>
      <div className="plan-tools">
        <Select label="Analytics period" options={{today:'Today',week:'This week',month:'This month',custom:'Custom dates'}}
          value={period} onChange={setPeriod} />
      </div>
    </div>
    {period === 'custom' && <div className="plan-tools">
      <label>From <input type="date" value={from} onChange={e => setFrom(e.target.value)} /></label>
      <label>To <input type="date" value={to} onChange={e => setTo(e.target.value)} /></label>
    </div>}
    {!valid ? <p role="alert">Choose a valid start and end date.</p> : data && <div className="plan-insights">
      <section className="plan-panel">
        <h3>Task completion</h3>
        <p className="plan-muted">Tasks due in this period</p>
        <div className="plan-ring" style={{ '--progress': pct + '%' }}>
          <b>{due.length ? pct+'%' : '—'}</b>
        </div>
        <p className="text-center">{due.length ? <><strong>{completed} of {due.length}</strong> completed</> : 'No tasks due in this period'}</p>
      </section>
      <section className="plan-panel">
        <h3>Productivity overview</h3>
        <p className="plan-muted">{totalFinished} completed · {formatDay(start)}{start !== end && ' – '+formatDay(end)}</p>
        <Trend start={start} end={end} finishes={finishes} />
        {data.tasks.some(t => t.status === 'done' && !t.completedAt) &&
          <small className="plan-muted">Only tasks with recorded completion dates appear here.</small>}
      </section>
      <section className="plan-panel">
        <h3>Priority breakdown</h3>
        <p className="plan-muted">Tasks due in this period</p>
        <div className="priority-bars">
          {Object.entries(priority).map(([label,count]) => <div className={label} key={label}>
            <div className="plan-row"><strong className="capitalize">{label}</strong><span>{count}</span></div>
            <span className="plan-track"><i style={{width:count/(due.length || 1)*100+'%'}} /></span>
          </div>)}
        </div>
      </section>
      <section className="plan-panel">
        <div className="plan-row"><h3>Upcoming deadlines</h3>
          <Link className="text-primary font-semibold" to={calendar + '&date=' + focus}>View calendar →</Link>
        </div>
        {!upcoming.length && <p className="insight-empty">No upcoming deadlines in this period.</p>}
        <div>{upcoming.map(task => <Link key={task.id} className="deadline-row" to={calendar+'&date='+dayKey(task.dueDate)}>
          <div><strong>{task.title}</strong>{scope === 'team' && <p className="plan-muted">{person(data.people,task.owner)}</p>}</div>
          <time dateTime={task.dueDate}>{dayKey(task.dueDate) === today ? 'Today' : formatDay(dayKey(task.dueDate),{day:'numeric',month:'short'})}
            {task.dueDate.length > 10 && ' · '+new Date(task.dueDate).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})}</time>
        </Link>)}</div>
      </section>
      {scope === 'team' && <Workload tasks={data.tasks} people={data.people} />}
    </div>}
  </section>;
}
