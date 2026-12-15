import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import Button from '../components/Button';
import { useAuth } from '../context/AuthContext';
import { acceptInvitation } from '../services/projects';
import AuthPage from './AuthPage';

export default function Join({ register, login }) {
  const { hash } = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const valid = /^#[A-Za-z0-9_-]+$/.test(hash);
  if (valid && (register || login)) {
    if (user) return <Navigate replace to={`/join${hash}`} />;
    return <AuthPage key={register ? 'register' : 'login'} register={register} invitation={hash} />;
  }

  return <main className="min-h-screen flex items-center justify-center p-md">
    <section className="w-full max-w-md rounded-md border border-outline-variant bg-surface-container-lowest p-lg shadow-sm space-y-md wrap-anywhere">
      <div className="flex items-center gap-sm text-primary font-label text-label-lg">
        <span className="material-symbols-outlined" aria-hidden="true">eco</span> Sprout
      </div>
      <h1 className="font-headline text-headline-md">{valid && !user ? 'Welcome to Sprout!' : 'Project invitation'}</h1>
      {!valid ? <p role="alert" className="text-error">Invalid invitation. Open the full link from your email or ask the project admin for a new one.</p>
        : user ? <Invitation key={hash} token={hash.slice(1)} /> : <>
          <p>You’ve been invited to join a project. Your link expires 48 hours after it was sent.</p>
          <ol className="list-decimal pl-lg space-y-sm text-body-md text-on-surface-variant">
            <li>Create an account or log in with <strong>the email address that received this invitation</strong>.</li>
            <li>Select <strong>Accept invitation</strong> to join the team.</li>
            <li>You’ll go straight to the project’s tasks.</li>
          </ol>
          <div className="flex flex-col gap-sm">
            <Button onClick={() => navigate(`/join/register${hash}`)}>Create account</Button>
            <Button secondary onClick={() => navigate(`/join/login${hash}`)}>Log in</Button>
          </div>
        </>}
      {(!valid || user) && <Link className="inline-block text-primary underline" replace to={user ? '/projects' : '/login'}>{user ? 'Go to projects' : 'Log in'}</Link>}
    </section>
  </main>;
}

function Invitation({ token }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function accept() {
    const { projectId } = await acceptInvitation(token);
    navigate(`/projects/${encodeURIComponent(projectId)}/tasks`, { replace: true });
  }

  async function run(action) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return <>
    <p>Signed in as <strong>{user.email}</strong>. If the invitation went to another email, switch accounts before accepting.</p>
    {error && <p role="alert" className="text-error">{error} If the link expired, ask the project admin to resend it.</p>}
    <div className="flex flex-wrap gap-sm" aria-busy={busy}>
      <Button disabled={busy} onClick={() => run(accept)}>Accept invitation</Button>
      <Button secondary disabled={busy} onClick={() => run(logout)}>Log out to switch accounts</Button>
    </div>
  </>;
}
