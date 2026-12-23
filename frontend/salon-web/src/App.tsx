import { Route, Routes } from 'react-router';
import { RequireSession } from './auth/RequireSession';
import { BranchesPage } from './manage/BranchesPage';
import { BranchFormPage } from './manage/BranchFormPage';
import { CategoriesPage } from './manage/CategoriesPage';
import { ManageLayout } from './manage/ManageLayout';
import { NewBusinessPage } from './manage/NewBusinessPage';
import { OverviewPage } from './manage/OverviewPage';
import { PreviewPage } from './manage/PreviewPage';
import { ProfilePage } from './manage/ProfilePage';
import { ServiceFormPage } from './manage/ServiceFormPage';
import { ServicesPage } from './manage/ServicesPage';
import { AccountPage } from './pages/AccountPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { RegisterPage } from './pages/RegisterPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { VerifyEmailPage } from './pages/VerifyEmailPage';

export function App() {
  return (
    <Routes>
      <Route index element={<HomePage />} />
      <Route path="login" element={<LoginPage />} />
      <Route path="register" element={<RegisterPage />} />
      <Route path="forgot-password" element={<ForgotPasswordPage />} />
      <Route path="reset-password" element={<ResetPasswordPage />} />
      <Route path="verify-email" element={<VerifyEmailPage />} />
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
        <Route path="profile" element={<ProfilePage />} />
        <Route path="branches" element={<BranchesPage />} />
        <Route path="branches/new" element={<BranchFormPage />} />
        <Route path="branches/:id" element={<BranchFormPage />} />
        <Route path="services" element={<ServicesPage />} />
        <Route path="services/new" element={<ServiceFormPage />} />
        <Route path="services/categories" element={<CategoriesPage />} />
        <Route path="services/:id" element={<ServiceFormPage />} />
        <Route path="preview" element={<PreviewPage />} />
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
