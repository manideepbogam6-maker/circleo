import { createBrowserRouter } from 'react-router-dom';
import { ProtectedRoute } from '@/components/common/ProtectedRoute';
import { AppLayout } from '@/layouts/AppLayout';
import { AuthLayout } from '@/layouts/AuthLayout';
import { CircleDetailPage } from '@/pages/CircleDetailPage';
import { CirclesPage } from '@/pages/CirclesPage';
import { ComposePage } from '@/pages/ComposePage';
import { EventsPage } from '@/pages/EventsPage';
import { ForgotPasswordPage } from '@/pages/ForgotPasswordPage';
import { FriendsPage } from '@/pages/FriendsPage';
import { HomePage } from '@/pages/HomePage';
import { IdeasPage } from '@/pages/IdeasPage';
import { InvitePage } from '@/pages/InvitePage';
import { MemoriesPage } from '@/pages/MemoriesPage';
import { MessagesPage } from '@/pages/MessagesPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { NotificationsPage } from '@/pages/NotificationsPage';
import { OnboardingPage } from '@/pages/OnboardingPage';
import { ProfilePage } from '@/pages/ProfilePage';
import { ProjectsPage } from '@/pages/ProjectsPage';
import { ResetPasswordPage } from '@/pages/ResetPasswordPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { SignInPage } from '@/pages/SignInPage';
import { SignUpPage } from '@/pages/SignUpPage';
import { TasksPage } from '@/pages/TasksPage';
import { TimeCapsulePage } from '@/pages/TimeCapsulePage';
import { WelcomePage } from '@/pages/WelcomePage';

export const router = createBrowserRouter([
  {
    path: 'welcome',
    element: <WelcomePage />,
  },
  {
    element: <AuthLayout />,
    children: [
      { path: 'sign-in', element: <SignInPage /> },
      { path: 'sign-up', element: <SignUpPage /> },
      { path: 'invite', element: <InvitePage /> },
      { path: 'forgot-password', element: <ForgotPasswordPage /> },
      { path: 'reset-password', element: <ResetPasswordPage /> },
    ],
  },
  {
    element: <ProtectedRoute />,
    children: [
      {
        element: <AuthLayout />,
        children: [{ path: 'onboarding', element: <OnboardingPage /> }],
      },
      {
        element: <AppLayout />,
        children: [
          { index: true, element: <HomePage /> },
          { path: 'circles', element: <CirclesPage /> },
          { path: 'circles/:circleId', element: <CircleDetailPage /> },
          { path: 'friends', element: <FriendsPage /> },
          { path: 'memories', element: <MemoriesPage /> },
          { path: 'compose', element: <ComposePage /> },
          { path: 'messages', element: <MessagesPage /> },
          { path: 'ideas', element: <IdeasPage /> },
          { path: 'projects', element: <ProjectsPage /> },
          { path: 'tasks', element: <TasksPage /> },
          { path: 'capsules', element: <TimeCapsulePage /> },
          { path: 'events', element: <EventsPage /> },
          { path: 'notifications', element: <NotificationsPage /> },
          { path: 'profile', element: <ProfilePage /> },
          { path: 'settings', element: <SettingsPage /> },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
]);
