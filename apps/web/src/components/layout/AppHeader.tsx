import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { ChevronDown } from 'lucide-react';
import { SignOut } from '@/components/auth/SignOut';
import { SyncStatusChip } from '@/components/sync/SyncStatusChip';
import { Button, buttonVariants } from '@/components/ui/button';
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
  { to: '/app/stats', label: 'Stats' },
  { to: '/app/read', label: 'Read' },
] as const;

const ACCOUNT_PATHS = ['/app/settings', '/app/offline'];

export function AppHeader({ showSyncStatus = true, showNav = true }: AppHeaderProps) {
  const { pathname } = useLocation();
  const { data: user } = useCurrentUser();
  const email = user?.email ?? readIdentity()?.email;
  const [menuOpen, setMenuOpen] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return;

    function handlePointerDown(event: PointerEvent) {
      if (
        menuContainerRef.current &&
        event.target instanceof Node &&
        !menuContainerRef.current.contains(event.target)
      ) {
        setMenuOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        triggerRef.current?.focus();
      }
    }

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  return (
    <header className="mx-auto flex w-full max-w-4xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-6 py-2">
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
          {NAV_ITEMS.map(({ to, label }) => {
            const isCurrent =
              to === '/app/read'
                ? pathname === to || pathname.startsWith(`${to}/`)
                : pathname === to;

            return (
              <Link
                key={to}
                to={to}
                aria-current={isCurrent ? 'page' : undefined}
                className={buttonVariants({
                  variant: 'ghost',
                  className:
                    'min-h-11 px-3 aria-[current=page]:font-medium aria-[current=page]:text-foreground aria-[current=page]:underline aria-[current=page]:underline-offset-4',
                })}
              >
                {label}
              </Link>
            );
          })}

          <div ref={menuContainerRef} className="relative">
            <Button
              ref={triggerRef}
              type="button"
              variant="ghost"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-controls="account-menu"
              onClick={() => setMenuOpen((open) => !open)}
              className={`min-h-11 gap-1.5 px-3 ${menuOpen ? 'bg-muted text-foreground' : ''} ${
                ACCOUNT_PATHS.includes(pathname)
                  ? 'font-medium text-foreground underline underline-offset-4'
                  : ''
              }`}
            >
              <span>Account</span>
              <ChevronDown
                aria-hidden="true"
                className={`size-4 text-muted-foreground transition-transform duration-150 ${
                  menuOpen ? 'rotate-180' : ''
                }`}
              />
            </Button>

            {menuOpen && (
              <div
                id="account-menu"
                role="menu"
                aria-label="Account menu"
                className="absolute left-0 top-full z-20 w-48 overflow-hidden rounded-lg border bg-background p-1 shadow-xs sm:left-auto sm:right-0"
              >
                {email && (
                  <div className="border-b px-3 py-2">
                    <p className="text-[11px] text-muted-foreground">Signed in as</p>
                    <p className="truncate text-xs font-medium text-foreground">{email}</p>
                  </div>
                )}

                <Link
                  role="menuitem"
                  to="/app/offline"
                  onClick={() => setMenuOpen(false)}
                  className={buttonVariants({
                    variant: 'ghost',
                    className:
                      'mt-1 min-h-10 w-full justify-start rounded-md px-3 text-sm font-normal',
                  })}
                >
                  Offline audio
                </Link>

                <Link
                  role="menuitem"
                  to="/app/settings"
                  aria-current={pathname === '/app/settings' ? 'page' : undefined}
                  onClick={() => setMenuOpen(false)}
                  className={buttonVariants({
                    variant: 'ghost',
                    className:
                      'min-h-10 w-full justify-start rounded-md px-3 text-sm font-normal aria-[current=page]:bg-muted aria-[current=page]:font-medium aria-[current=page]:text-foreground',
                  })}
                >
                  Settings
                </Link>

                <SignOut menuItem />
              </div>
            )}
          </div>
        </nav>
      )}
    </header>
  );
}
