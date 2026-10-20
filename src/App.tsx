import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect } from 'react';
import { createBrowserRouter, Navigate, Outlet, RouterProvider, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { LoadingBlock } from '@/components/ui/States';
import { ToastProvider } from '@/components/ui/Toast';
import { AuthProvider, useAuth } from '@/hooks/useAuth';
import { AppLayout } from '@/layouts/AppLayout';
import { listRows } from '@/services/api';
import { todayInTz } from '@/utils/time';
import { useSettings } from '@/hooks/useData';
import type { DailyReport } from '@/types/db';
import { DashboardPage } from '@/pages/DashboardPage';
import { LoginPage, NotAuthorizedPage, ResetPasswordPage, StatusScreen } from '@/pages/AuthPages';
import { CaptureDetailPage, CapturesPage } from '@/pages/CapturePages';
import {
  ClockDetailPage, ClockPage, ConfigDetailPage, ConfigPage, DecisionDetailPage, DecisionsPage, DeviceDetailPage, DevicesPage,
  ImpactDetailPage, ImpactPage, ProblemDetailPage, ProblemsPage, RunDetailPage, RunsPage,
} from '@/pages/ModulePages';
import { AuditPage, SearchPage, SettingsPage, TrashPage } from '@/pages/GovernancePages';
import { ReportsPage } from '@/features/reports/ReportsPage';
import { ReportEditorPage } from '@/features/reports/ReportEditorPage';
import { SchedulePage } from '@/features/schedule/SchedulePage';
import { ValidationPage } from '@/features/validation/ValidationPage';
import { ExportsPage } from '@/features/exports/ExportsPage';
import { BackupDetailPage, BackupsPage } from '@/features/backups/BackupsPage';

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false } },
});

/** /reports/today -> today's shared team report (or a new one). */
function TodayReport() {
  const { settings, isLoading } = useSettings();
  const navigate = useNavigate();
  useEffect(() => {
    if (isLoading) return;
    const today = todayInTz(settings.tz);
    listRows<DailyReport>('daily_reports', { eq: { report_date: today } })
      .then((rows) => navigate(rows[0] ? `/reports/${rows[0].id}` : `/reports/new?date=${today}`, { replace: true }))
      .catch(() => navigate('/reports', { replace: true }));
  }, [isLoading, settings.tz, navigate]);
  return <LoadingBlock label="Opening today's report…" />;
}

/** Decides what a visitor may see based on the auth state. */
function Gate() {
  const { status, error, retry, passwordRecovery } = useAuth();
  if (status === 'config_error')
    return <StatusScreen title="Configuration needed">{error}</StatusScreen>;
  if (status === 'loading') return <div className="flex min-h-dvh items-center justify-center"><LoadingBlock label="Checking your session…" /></div>;
  if (passwordRecovery) return <ResetPasswordPage />;
  if (status === 'signed_out') return <LoginPage />;
  if (status === 'unauthorized') return <NotAuthorizedPage />;
  if (status === 'error')
    return (
      <StatusScreen title="Could not check your access" action={<Button onClick={retry} icon="refresh">Try again</Button>}>
        {error}
      </StatusScreen>
    );
  return <Outlet />;
}

const router = createBrowserRouter([
  {
    element: <Gate />,
    children: [
      { path: '/reset-password', element: <ResetPasswordPage /> },
      {
        element: <AppLayout />,
        children: [
          { path: '/', element: <DashboardPage /> },
          { path: '/reports', element: <ReportsPage /> },
          { path: '/reports/today', element: <TodayReport /> },
          { path: '/reports/:id', element: <ReportEditorPage /> },
          { path: '/devices', element: <DevicesPage /> },
          { path: '/devices/:id', element: <DeviceDetailPage /> },
          { path: '/config', element: <ConfigPage /> },
          { path: '/config/:id', element: <ConfigDetailPage /> },
          { path: '/captures', element: <CapturesPage /> },
          { path: '/captures/:id', element: <CaptureDetailPage /> },
          { path: '/runs', element: <RunsPage /> },
          { path: '/runs/:id', element: <RunDetailPage /> },
          { path: '/impact', element: <ImpactPage /> },
          { path: '/impact/:id', element: <ImpactDetailPage /> },
          { path: '/clock', element: <ClockPage /> },
          { path: '/clock/:id', element: <ClockDetailPage /> },
          { path: '/problems', element: <ProblemsPage /> },
          { path: '/problems/:id', element: <ProblemDetailPage /> },
          { path: '/decisions', element: <DecisionsPage /> },
          { path: '/decisions/:id', element: <DecisionDetailPage /> },
          { path: '/schedule', element: <SchedulePage /> },
          { path: '/validation', element: <ValidationPage /> },
          { path: '/exports', element: <ExportsPage /> },
          { path: '/backups', element: <BackupsPage /> },
          { path: '/backups/:id', element: <BackupDetailPage /> },
          { path: '/audit', element: <AuditPage /> },
          { path: '/trash', element: <TrashPage /> },
          { path: '/settings', element: <SettingsPage /> },
          { path: '/search', element: <SearchPage /> },
          { path: '*', element: <Navigate to="/" replace /> },
        ],
      },
    ],
  },
]);

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AuthProvider>
          <RouterProvider router={router} />
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}
