import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router';
import { RequireSession } from './auth/RequireSession';
import { BookPage } from './booking/BookPage';
import { GuestBookingPage, MyBookingPage } from './booking/BookingPage';
import { MyBookingsPage } from './booking/MyBookingsPage';
import { SalonPage } from './booking/SalonPage';
import { AcceptInvitationPage } from './pages/AcceptInvitationPage';
import { AccountDetailsPage } from './pages/AccountDetailsPage';
import { AccountPage } from './pages/AccountPage';
import { DeleteAccountPage } from './pages/DeleteAccountPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { RegisterPage } from './pages/RegisterPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { VerifyEmailPage } from './pages/VerifyEmailPage';

type ManagePages = typeof import('./manage/pages');
const managePage = (name: keyof ManagePages) => lazy(async () => ({ default: (await import('./manage/pages'))[name] }));
type AdminPages = typeof import('./admin/pages');
const adminPage = (name: keyof AdminPages) => lazy(async () => ({ default: (await import('./admin/pages'))[name] }));
const AdminLayout = adminPage('AdminLayout');
const BusinessesPage = adminPage('BusinessesPage');
const BusinessPage = adminPage('BusinessPage');
const PaymentsPage = adminPage('PaymentsPage');
const PlanFormPage = adminPage('PlanFormPage');
const PlansPage = adminPage('PlansPage');
const PlatformActivityPage = adminPage('PlatformActivityPage');
const PlatformPage = adminPage('PlatformPage');
const SettingsPage = adminPage('SettingsPage');

const PlanPage = managePage('PlanPage');
const ActivityPage = managePage('ActivityPage');
const CustomerPage = managePage('CustomerPage');
const CustomersPage = managePage('CustomersPage');
const ReportsPage = managePage('ReportsPage');
const AppointmentPage = managePage('AppointmentPage');
const AppointmentsPage = managePage('AppointmentsPage');
const BookingSettingsPage = managePage('BookingSettingsPage');
const BranchesPage = managePage('BranchesPage');
const BranchFormPage = managePage('BranchFormPage');
const CategoriesPage = managePage('CategoriesPage');
const ManageLayout = managePage('ManageLayout');
const NewAppointmentPage = managePage('NewAppointmentPage');
const NewBusinessPage = managePage('NewBusinessPage');
const OverviewPage = managePage('OverviewPage');
const PreviewPage = managePage('PreviewPage');
const ProfilePage = managePage('ProfilePage');
const ServiceFormPage = managePage('ServiceFormPage');
const ServicesPage = managePage('ServicesPage');
const MySchedulePage = managePage('MySchedulePage');
const StaffFormPage = managePage('StaffFormPage');
const StaffPage = managePage('StaffPage');
const StaffSchedulePage = managePage('StaffSchedulePage');
const TeamPage = managePage('TeamPage');

export function App() {
  return (
    <Suspense fallback={<p role="status">Loading…</p>}>
      <Routes>
        <Route index element={<HomePage />} />
        <Route path="salons/:slug" element={<SalonPage />} />
        <Route path="salons/:slug/book" element={<BookPage />} />
        <Route path="bookings/:reference" element={<GuestBookingPage />} />
        <Route path="login" element={<LoginPage />} />
        <Route path="register" element={<RegisterPage />} />
        <Route path="forgot-password" element={<ForgotPasswordPage />} />
        <Route path="reset-password" element={<ResetPasswordPage />} />
        <Route path="verify-email" element={<VerifyEmailPage />} />
        <Route path="accept-invitation" element={<AcceptInvitationPage />} />
        <Route
          path="account/delete"
          element={
            <RequireSession>
              <DeleteAccountPage />
            </RequireSession>
          }
        />
        <Route
          path="account/details"
          element={
            <RequireSession>
              <AccountDetailsPage />
            </RequireSession>
          }
        />
        <Route
          path="account/bookings"
          element={
            <RequireSession>
              <MyBookingsPage />
            </RequireSession>
          }
        />
        <Route
          path="account/bookings/:id"
          element={
            <RequireSession>
              <MyBookingPage />
            </RequireSession>
          }
        />
        <Route
          path="account"
          element={
            <RequireSession>
              <AccountPage />
            </RequireSession>
          }
        />
        <Route
          path="businesses/new"
          element={
            <RequireSession>
              <NewBusinessPage />
            </RequireSession>
          }
        />
        <Route
          path="manage/:tenantId"
          element={
            <RequireSession>
              <ManageLayout />
            </RequireSession>
          }
        >
          <Route index element={<OverviewPage />} />
          <Route path="appointments" element={<AppointmentsPage />} />
          <Route path="appointments/new" element={<NewAppointmentPage />} />
          <Route path="appointments/settings" element={<BookingSettingsPage />} />
          <Route path="appointments/:id" element={<AppointmentPage />} />
          <Route path="customers" element={<CustomersPage />} />
          <Route path="customers/:id" element={<CustomerPage />} />
          <Route path="reports" element={<ReportsPage />} />
          <Route path="activity" element={<ActivityPage />} />
          <Route path="plan" element={<PlanPage />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="branches" element={<BranchesPage />} />
          <Route path="branches/new" element={<BranchFormPage />} />
          <Route path="branches/:id" element={<BranchFormPage />} />
          <Route path="services" element={<ServicesPage />} />
          <Route path="services/new" element={<ServiceFormPage />} />
          <Route path="services/categories" element={<CategoriesPage />} />
          <Route path="services/:id" element={<ServiceFormPage />} />
          <Route path="staff" element={<StaffPage />} />
          <Route path="staff/new" element={<StaffFormPage />} />
          <Route path="staff/:id" element={<StaffFormPage />} />
          <Route path="staff/:id/schedule" element={<StaffSchedulePage />} />
          <Route path="team" element={<TeamPage />} />
          <Route path="my-schedule" element={<MySchedulePage />} />
          <Route path="preview" element={<PreviewPage />} />
        </Route>
        <Route
          path="admin"
          element={
            <RequireSession>
              <AdminLayout />
            </RequireSession>
          }
        >
          <Route index element={<PlatformPage />} />
          <Route path="businesses" element={<BusinessesPage />} />
          <Route path="businesses/:id" element={<BusinessPage />} />
          <Route path="plans" element={<PlansPage />} />
          <Route path="plans/new" element={<PlanFormPage />} />
          <Route path="plans/:id" element={<PlanFormPage />} />
          <Route path="payments" element={<PaymentsPage />} />
          <Route path="activity" element={<PlatformActivityPage />} />
          <Route path="settings" element={<SettingsPage />} />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
}
