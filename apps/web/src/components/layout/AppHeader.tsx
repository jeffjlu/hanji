import { Link, useLocation } from 'react-router';
import { SignOut } from '@/components/auth/SignOut';
import { SyncStatusChip } from '@/components/sync/SyncStatusChip';
import { buttonVariants } from '@/components/ui/Button';
import { readIdentity } from '@/lib/auth/identity';
import { useCurrentUser } from '@/lib/queries/auth';

type AppHeaderProps = {
  /** Defaults to true. Set to false on routes outside <SyncProvider> (like /). */
  showSyncStatus?: boolean;
  /** Defaults to true. Set to false when signed out on /. */
  showNav?: boolean;
};

const NAV_ITEMS = [
  { to: '/app', label: 'Today' },
  { to: '/app/seen', label: 'Seen cards' },
  { to: '/app/offline', label: 'Offline audio' },
] as const;

export function AppHeader({ showSyncStatus = true, showNav = true }: AppHeaderProps) {
  const { pathname } = useLocation();
  const { data: user } = useCurrentUser();
  const email = user?.email ?? readIdentity()?.email;

  return (
    <header className="mx-auto flex w-full max-w-4xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-6 py-4">
      <div className="flex min-w-0 items-center gap-3">
        <Link
          to="/"
          className="rounded-sm text-base font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          Hanji
        </Link>
        {showSyncStatus && <SyncStatusChip />}
      </div>

      {showNav && (
        <nav
          aria-label="Account and study tools"
          className="flex flex-wrap items-center gap-1 sm:gap-2"
        >
          {NAV_ITEMS.map(({ to, label }) => (
            <Link
              key={to}
              to={to}
              aria-current={pathname === to ? 'page' : undefined}
              className={buttonVariants({
                variant: 'ghost',
                className:
                  'min-h-11 px-3 aria-[current=page]:font-medium aria-[current=page]:text-foreground aria-[current=page]:underline aria-[current=page]:underline-offset-4',
              })}
            >
              {label}
            </Link>
          ))}
          <details className="relative">
            <summary
              className={buttonVariants({
                variant: 'ghost',
                className: 'min-h-11 cursor-pointer list-none px-3',
              })}
            >
              Account
            </summary>
            <div className="absolute right-0 z-20 mt-1 flex min-w-52 flex-col gap-1 rounded-lg border bg-background p-2 shadow-sm">
              {email && (
                <p className="truncate border-b px-2 pt-1 pb-2 text-xs text-muted-foreground">
                  {email}
                </p>
              )}
              <div className="flex flex-col items-stretch">
                <SignOut />
              </div>
            </div>
          </details>
        </nav>
      )}
    </header>
  );
}
