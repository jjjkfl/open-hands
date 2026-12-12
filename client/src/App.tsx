import { Component, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import AppShell from './components/AppShell';
import { useAuth, HR_ROLES, MANAGER_ROLES } from './lib/auth';
import { Button, Spinner } from './components/ui';
import type { Role } from './lib/types';

import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Attendance from './pages/Attendance';
import TeamAttendance from './pages/TeamAttendance';
import Approvals from './pages/Approvals';
import Leave from './pages/Leave';
import LeaveTypes from './pages/LeaveTypes';
import Employees from './pages/Employees';
import EmployeeProfile from './pages/EmployeeProfile';
import OnboardEmployee from './pages/OnboardEmployee';
import Departments from './pages/Departments';
import Schedule from './pages/Schedule';
import Holidays from './pages/Holidays';
import Announcements from './pages/Announcements';
import Reports from './pages/Reports';
import SettingsPage from './pages/Settings';
import UsersPage from './pages/Users';
import AuditPage from './pages/Audit';
import Profile from './pages/Profile';
import NotFound from './pages/NotFound';

function Splash() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas">
      <div className="flex flex-col items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-ink-900 text-white">
          <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5">
            <path d="M6 4v16M18 4l-8 8 8 8" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
        <Spinner />
      </div>
    </div>
  );
}

function Protected() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <Splash />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  return <AppShell />;
}

function Forbidden() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-500">
        <ShieldAlert className="h-6 w-6" />
      </div>
      <h1 className="font-display text-2xl font-semibold text-slate-900">You don't have access to this page</h1>
      <p className="mt-2 max-w-md text-[13.5px] text-slate-500">
        This area is limited to a different role. If you believe this is a mistake, contact your HR administrator.
      </p>
      <Button className="mt-5" variant="secondary" onClick={() => window.history.back()}>
        Go back
      </Button>
    </div>
  );
}

function RoleGate({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { user } = useAuth();
  if (!user) return null;
  if (!roles.includes(user.role)) return <Forbidden />;
  return <>{children}</>;
}

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-canvas px-6 text-center">
          <h1 className="font-display text-2xl font-semibold text-slate-900">Something went wrong</h1>
          <p className="mt-2 max-w-md text-[13.5px] text-slate-500">
            An unexpected error occurred while rendering this page. Reloading usually fixes it.
          </p>
          <Button className="mt-5" onClick={() => window.location.reload()}>
            Reload application
          </Button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <ErrorBoundary>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route element={<Protected />}>
          <Route index element={<Dashboard />} />
          <Route path="attendance" element={<Attendance />} />
          <Route path="leave" element={<Leave />} />
          <Route path="announcements" element={<Announcements />} />
          <Route path="holidays" element={<Holidays />} />
          <Route path="employees" element={<Employees />} />
          <Route path="employees/new" element={<RoleGate roles={HR_ROLES}><OnboardEmployee /></RoleGate>} />
          <Route path="employees/:id" element={<EmployeeProfile />} />
          <Route path="profile" element={<Profile />} />
          <Route path="team/attendance" element={<RoleGate roles={MANAGER_ROLES}><TeamAttendance /></RoleGate>} />
          <Route path="approvals" element={<RoleGate roles={MANAGER_ROLES}><Approvals /></RoleGate>} />
          <Route path="schedule" element={<RoleGate roles={MANAGER_ROLES}><Schedule /></RoleGate>} />
          <Route path="departments" element={<RoleGate roles={HR_ROLES}><Departments /></RoleGate>} />
          <Route path="leave/types" element={<RoleGate roles={HR_ROLES}><LeaveTypes /></RoleGate>} />
          <Route path="reports" element={<RoleGate roles={MANAGER_ROLES}><Reports /></RoleGate>} />
          <Route path="settings" element={<RoleGate roles={['super_admin']}><SettingsPage /></RoleGate>} />
          <Route path="users" element={<RoleGate roles={['super_admin']}><UsersPage /></RoleGate>} />
          <Route path="audit" element={<RoleGate roles={['super_admin']}><AuditPage /></RoleGate>} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </ErrorBoundary>
  );
}
