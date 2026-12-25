import { Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import HomePage from '@/pages/Home';
import LoginPage from '@/pages/Login';
import RegisterPage from '@/pages/Register';
import AppPage from '@/pages/App';
import SessionPage from '@/pages/Session';
import SeenCardsPage from '@/pages/SeenCards';
import NotFoundPage from '@/pages/NotFound';
import { RequireAuth } from './components/auth/RequireAuth';
import OfflinePage from './pages/Offline';

const queryClient = new QueryClient();
export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route element={<RequireAuth />}>
          <Route path="/app" element={<AppPage />} />
          <Route path="/app/session" element={<SessionPage />} />
          <Route path="/app/seen" element={<SeenCardsPage />} />
          <Route path="/app/offline" element={<OfflinePage />} />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </QueryClientProvider>
  );
}
