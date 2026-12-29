import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import { AppProvider } from '@/app/AppProvider';
import { AppShell } from '@/components/layout/AppShell';
import { OverviewPage } from '@/pages/OverviewPage';
import { ApplicationsPage } from '@/pages/ApplicationsPage';
import { UpdatesPage } from '@/pages/UpdatesPage';
import { EnvironmentDetailsPage, EnvironmentsPage } from '@/pages/EnvironmentsPage';
import { BackupsPage } from '@/pages/BackupsPage';
import { RestoreWizardPage } from '@/pages/RestoreWizardPage';
import { DevicesPage } from '@/pages/DevicesPage';
import { TroubleshooterPage } from '@/pages/TroubleshooterPage';
import { SystemHealthPage } from '@/pages/SystemHealthPage';
import { ActivityHistoryPage } from '@/pages/ActivityHistoryPage';
import { SettingsPage } from '@/pages/SettingsPage';
import {
  ForgotPasswordPage,
  LoginPage,
  RegisterDevicePage,
  RegisterPage,
  VerifyEmailPage,
  WelcomePage,
} from '@/pages/AuthPages';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AppProvider>
        <BrowserRouter>
          <Routes>
            {/* Authentication & Onboarding Screens */}
            <Route path="/welcome" element={<WelcomePage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/verify-email" element={<VerifyEmailPage />} />
            <Route path="/register-device" element={<RegisterDevicePage />} />

            {/* Main Desktop Shell */}
            <Route element={<AppShell />}>
              <Route path="/" element={<OverviewPage />} />
              <Route path="/applications" element={<ApplicationsPage />} />
              <Route path="/updates" element={<UpdatesPage />} />
              <Route path="/environments" element={<EnvironmentsPage />} />
              <Route path="/environments/:runtime/:id" element={<EnvironmentDetailsPage />} />
              <Route path="/backups" element={<BackupsPage />} />
              <Route path="/restore" element={<RestoreWizardPage />} />
              <Route path="/devices" element={<DevicesPage />} />
              <Route path="/troubleshooter" element={<TroubleshooterPage />} />
              <Route path="/health" element={<SystemHealthPage />} />
              <Route path="/activity" element={<ActivityHistoryPage />} />
              <Route path="/settings" element={<SettingsPage />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
        <Toaster position="bottom-right" richColors closeButton />
      </AppProvider>
    </QueryClientProvider>
  );
}

export default App;
