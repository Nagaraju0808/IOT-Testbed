import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createBrowserRouter, Navigate, Outlet, RouterProvider } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { LoadingBlock } from '@/components/ui/States';
import { ToastProvider } from '@/components/ui/Toast';
import { AuthProvider, useAuth } from '@/hooks/useAuth';
import { AppLayout } from '@/layouts/AppLayout';
import { LoginPage, NotAuthorizedPage, ResetPasswordPage, StatusScreen } from '@/pages/AuthPages';
import {
  CapturesPage, ChecklistDetail, ChecklistPage, DeviceMapDetail, DeviceMapPage, DeviceTrackerDetail, DeviceTrackerPage, HelpPage,
  ProgressPage, RunLogDetail, RunLogPage, ScheduleDetail, SchedulePage, TodayPage,
} from '@/features/sheets/pages';

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false } },
});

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
          { path: '/', element: <TodayPage /> },
          { path: '/run-log', element: <RunLogPage /> },
          { path: '/run-log/:id', element: <RunLogDetail /> },
          { path: '/checklist', element: <ChecklistPage /> },
          { path: '/checklist/:id', element: <ChecklistDetail /> },
          { path: '/schedule', element: <SchedulePage /> },
          { path: '/schedule/:id', element: <ScheduleDetail /> },
          { path: '/progress', element: <ProgressPage /> },
          { path: '/captures', element: <CapturesPage /> },
          { path: '/device-map', element: <DeviceMapPage /> },
          { path: '/device-map/:id', element: <DeviceMapDetail /> },
          { path: '/devices', element: <DeviceTrackerPage /> },
          { path: '/devices/:id', element: <DeviceTrackerDetail /> },
          { path: '/help', element: <HelpPage /> },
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
