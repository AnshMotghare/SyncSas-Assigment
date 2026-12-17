import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { AuthProvider, useAuth } from './context/AuthContext';
import AuthPage from './pages/AuthPage';
import Join from './pages/Join';
import Dashboard from './pages/Dashboard';
import MyTasks from './pages/MyTasks';
import Calendar from './pages/Calendar';
import Projects from './pages/Projects';
import ProjectDetail from './pages/ProjectDetail';

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider><AppRoutes /></AuthProvider>
    </BrowserRouter>
  );
}

function AppRoutes() {
  const { user, loading, error, retry } = useAuth();

  if (loading || error) {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center gap-md p-lg">
        {error ? <>
          <p role="alert">{error}</p>
          <button className="rounded-md bg-primary text-on-primary px-lg min-h-[44px]" onClick={retry}>Retry</button>
        </> : <p role="status">Checking your session…</p>}
      </main>
    );
  }

  return (
    <Routes>
      <Route path="/join" element={<Join />} />
      <Route path="/join/login" element={<Join login />} />
      <Route path="/join/register" element={<Join register />} />
      {user ? <>
        <Route path="/dashboard" element={<Dashboard key="dashboard" />} />
        <Route path="/my-tasks" element={<MyTasks />} />
        <Route path="/projects" element={<Projects />} />
        <Route path="/calendar" element={<Calendar />} />
        <Route path="/projects/:id/:tab?" element={<ProjectDetail />} />
      </> : <>
        <Route path="/login" element={<AuthPage key="login" />} />
        <Route path="/register" element={<AuthPage key="register" register />} />
      </>}
      <Route path="*" element={<Navigate to={user ? '/dashboard' : '/login'} replace />} />
    </Routes>
  );
}
