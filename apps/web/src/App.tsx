import { Link, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import HomePage from '@/pages/Home';
import LoginPage from '@/pages/Login';
import RegisterPage from '@/pages/Register';
import AppPage from '@/pages/App';
import SessionPage from '@/pages/Session';
import SeenCardsPage from '@/pages/SeenCards';
import NotFoundPage from '@/pages/NotFound';
import RequireAuth from '@/components/auth/RequireAuth';
import OfflinePage from '@/pages/Offline';
import Credits from '@/pages/Credits';
import StatsPage from '@/pages/Stats';
import SettingsPage from '@/pages/Settings';
import ReadPage from '@/pages/Read';
import ReaderPage from '@/pages/Reader';

const queryClient = new QueryClient();

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/credits" element={<Credits />} />
        <Route element={<RequireAuth />}>
          <Route path="/app" element={<AppPage />} />
          <Route path="/app/session" element={<SessionPage />} />
          <Route path="/app/seen" element={<SeenCardsPage />} />
          <Route path="/app/offline" element={<OfflinePage />} />
          <Route path="/app/stats" element={<StatsPage />} />
          <Route path="/app/settings" element={<SettingsPage />} />
          <Route path="/app/read" element={<ReadPage />} />
          <Route path="/app/read/:id" element={<ReaderPage />} />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
      <footer className="border-t border-neutral-200 px-4 py-4 text-center text-xs text-neutral-600">
        <Link
          to="/credits"
          className="underline underline-offset-2 focus:outline-none focus:ring-2 focus:ring-neutral-900 focus:ring-offset-2"
        >
          Credits &amp; attribution
        </Link>
      </footer>
    </QueryClientProvider>
  );
}
