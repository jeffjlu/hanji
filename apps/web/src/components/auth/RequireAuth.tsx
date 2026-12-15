import { Navigate, Outlet } from 'react-router';
import { useCurrentUser } from '@/lib/queries/auth';
import { SyncProvider } from '@/lib/sync/sync-context';
import { StoreProvider } from '@/lib/store/store-context';

export function RequireAuth() {
  const { data: user, isPending, isError } = useCurrentUser();

  if (isPending) {
    return <p>Loading...</p>;
  }

  if (isError || !user) {
    return <Navigate to="/login" replace />;
  }

  return (
    <StoreProvider key={user.id} userId={user.id}>
      <SyncProvider>
        <Outlet />
      </SyncProvider>
    </StoreProvider>
  );
}
