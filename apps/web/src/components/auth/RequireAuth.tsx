import { Navigate, Outlet } from 'react-router';
import { Button } from '@/components/ui/Button';
import { readIdentity } from '@/lib/auth/identity';
import { useCurrentUser } from '@/lib/queries/auth';
import { StoreProvider } from '@/lib/store/store-context';
import { SyncProvider } from '@/lib/sync/sync-context';

export default function RequireAuth() {
  const { data, isPending, refetch } = useCurrentUser();

  if (isPending) {
    return (
      <p role="status" className="p-6 text-sm text-muted-foreground">
        Loading…
      </p>
    );
  }

  // null comes only from a 401.
  if (data === null) return <Navigate to="/login" replace />;

  // Any other failure: a remembered learner still gets the app. The server checks every request.
  const user = data ?? readIdentity();
  if (!user) {
    return (
      <div role="alert" className="mx-auto mt-10 max-w-4xl border-t px-6 pt-8">
        <p className="text-base">We couldn't check your sign-in.</p>
        <p className="mt-1 text-sm text-muted-foreground">Check your connection, then try again.</p>
        <Button variant="outline" size="xl" className="mt-6" onClick={() => void refetch()}>
          Try again
        </Button>
      </div>
    );
  }

  return (
    <StoreProvider key={user.id} userId={user.id}>
      <SyncProvider>
        <Outlet />
      </SyncProvider>
    </StoreProvider>
  );
}
