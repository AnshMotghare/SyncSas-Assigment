import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useAuth } from '../context/AuthContext';
import AppLayout from '../components/AppLayout';
import Button from '../components/Button';
import StatCard from '../components/StatCard';
import Analytics from '../components/Analytics';
import TaskModal from '../components/TaskModal';
import { Options, usePlanner } from '../components/Planner';
import { saveTask, suggest, deadlineInfo } from '../dashboard';

export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [scope, setScope] = useState('mine');
  const [revision, setRevision] = useState(0);
  const [adding, setAdding] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const { data, notice } = usePlanner(scope, revision);
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);
  const team = scope === 'team';
  const hour = now.getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const tasks = data?.tasks || [];
  const completed = tasks.filter(t => t.status === 'done').length;
  const cards = [
    ['Total', 'all', 'list_alt', tasks.length],
    ['In Progress', 'in_progress', 'pending_actions', tasks.filter(t => t.status === 'in_progress').length],
    ['Completed', 'done', 'check_circle', completed],
    ['Overdue', 'overdue', 'schedule', tasks.filter(t => deadlineInfo(t,now).overdue).length],
  ];

  function openTasks(filter) {
    const target = team ? '/calendar?scope=team&filter=' : '/my-tasks?filter=';
    navigate(target + filter);
  }

  async function create(payload) {
    await saveTask(null, payload);
    setAdding(false);
    setRevision(n => n+1);
  }

  return <AppLayout openCount={data ? tasks.length - completed : undefined}>
    <header className="planner plan-panel">
      <div className="plan-row">
        <div>
          <h1 className="font-headline text-headline-lg text-on-surface">
            {team ? 'Team overview' : greeting + ', ' + user.name.trim().split(/\s+/)[0]}
          </h1>
          <p className="text-on-surface-variant">{team ? 'All tasks across your shared projects' : 'Your personal tasks and project assignments'}</p>
        </div>
        <div className="plan-tools">
          <Options label="Dashboard scope" options={{ mine:'My tasks', team:'Team' }} value={scope} onChange={setScope} />
          {team ? <Button icon="folder_open" onClick={() => navigate('/projects')}>Projects</Button>
            : <Button icon="add" onClick={() => setAdding(true)}>Add task</Button>}
        </div>
      </div>
    </header>
    {notice}
    {data && <section aria-label="Task summary metrics" className="grid grid-cols-2 lg:grid-cols-4 gap-md items-stretch">
      {cards.map(([label,filter,icon,count]) => <StatCard key={filter} label={label} value={count} icon={icon}
        iconClassName={filter === 'overdue' ? 'text-priority-high' : 'text-primary'}
        valueClassName={filter === 'overdue' ? 'text-priority-high' : 'text-on-surface'}
        onClick={() => openTasks(filter)} />)}
    </section>}
    <Analytics data={data} scope={scope} now={now} />
    {adding && <TaskModal task={null} onClose={() => setAdding(false)} onSave={create} suggest={suggest} />}
  </AppLayout>;
}
