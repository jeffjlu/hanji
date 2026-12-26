import type { ReactNode } from 'react';
import { AppHeader } from '@/components/layout/AppHeader';
import { StorageNotice } from '@/components/StorageNotice';

type PageShellProps = {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  /** Defaults to false. Set to true on pages that display storage notices. */
  showStorageNotice?: boolean;
  /** Aligns title row with actions at the bottom (e.g., Offline audio button). */
  alignActions?: 'center' | 'end';
  children: ReactNode;
};

export function PageShell({
  title,
  subtitle,
  actions,
  showStorageNotice = false,
  alignActions = 'center',
  children,
}: PageShellProps) {
  const alignment =
    alignActions === 'end' ? 'sm:flex-row sm:items-end' : 'sm:flex-row sm:items-center';

  return (
    <div className="min-h-screen overflow-x-hidden">
      <AppHeader />
      <main className="mx-auto w-full max-w-4xl px-6 pt-8 pb-16 sm:pt-12">
        {showStorageNotice && <StorageNotice />}
        <div className={`flex flex-col gap-4 ${actions ? `${alignment} sm:justify-between` : ''}`}>
          <div>
            <h1 className="text-3xl font-light">{title}</h1>
            {subtitle && (
              <p className="mt-2 max-w-prose text-sm leading-relaxed text-muted-foreground">
                {subtitle}
              </p>
            )}
          </div>
          {actions}
        </div>
        {children}
      </main>
    </div>
  );
}
