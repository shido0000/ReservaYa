import { useEffect, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { ToastHost } from './components/ui/Toast'
import { AppShell } from './components/layout/AppShell'
import { LoginPage } from './pages/auth/LoginPage'
import { RegisterPage } from './pages/auth/RegisterPage'
import { DashboardPage } from './pages/DashboardPage'
import { SettingsPage } from './pages/SettingsPage'
import { BillingPage } from './pages/BillingPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { AgendaPage } from './pages/agenda/AgendaPage'
import { EmployeesPage } from './pages/employees/EmployeesPage'
import { ServicesPage } from './pages/services/ServicesPage'
import { ClientsPage } from './pages/clients/ClientsPage'
import { ClientDetailPage } from './pages/clients/ClientDetailPage'
import { SchedulesPage } from './pages/settings/SchedulesPage'
import { BlocksPage } from './pages/settings/BlocksPage'
import { ReportsPage } from './pages/reports/ReportsPage'
import { PublicBookingPage } from './pages/public/PublicBookingPage'
import { PublicAppointmentPage } from './pages/public/PublicAppointmentPage'
import { QRPage } from './pages/public/QRPage'
import { OnboardingPage } from './pages/onboarding/OnboardingPage'
import { useAuthStore, selectIsAuthenticated } from './stores/auth.store'
import { useUiStore } from './stores/ui.store'

function RequireAuth({ children }: { children: ReactNode }) {
  const isAuthenticated = useAuthStore(selectIsAuthenticated)
  const location = useLocation()
  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />
  }
  return <>{children}</>
}

function PublicOnly({ children }: { children: ReactNode }) {
  const isAuthenticated = useAuthStore(selectIsAuthenticated)
  if (isAuthenticated) {
    return <Navigate to="/" replace />
  }
  return <>{children}</>
}

function ThemeSync() {
  const theme = useUiStore((state) => state.theme)
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
  }, [theme])
  return null
}

export default function App() {
  return (
    <BrowserRouter>
      <ThemeSync />
      <ToastHost />
      <Routes>
        <Route
          path="/login"
          element={
            <PublicOnly>
              <LoginPage />
            </PublicOnly>
          }
        />
        <Route
          path="/register"
          element={
            <PublicOnly>
              <RegisterPage />
            </PublicOnly>
          }
        />
        <Route path="/r/:slug" element={<PublicBookingPage />} />
        <Route path="/r/:slug/appointment/:code" element={<PublicAppointmentPage />} />
        <Route
          element={
            <RequireAuth>
              <AppShell />
            </RequireAuth>
          }
        >
          <Route path="/" element={<DashboardPage />} />
          <Route path="/onboarding" element={<OnboardingPage />} />
          <Route path="/agenda" element={<AgendaPage />} />
          <Route path="/employees" element={<EmployeesPage />} />
          <Route path="/services" element={<ServicesPage />} />
          <Route path="/clients" element={<ClientsPage />} />
          <Route path="/clients/:id" element={<ClientDetailPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/settings/schedules" element={<SchedulesPage />} />
          <Route path="/settings/blocks" element={<BlocksPage />} />
          <Route path="/reports" element={<ReportsPage />} />
          <Route path="/qr" element={<QRPage />} />
          <Route path="/billing" element={<BillingPage />} />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </BrowserRouter>
  )
}
