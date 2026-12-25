import type { ReactNode } from 'react';
import { AppHeader } from '@/components/layout/AppHeader';

type AuthShellProps = {
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
};

/** Wide header matching other screens, with a calm centred form column. */
export function AuthShell({ title, subtitle, children, footer }: AuthShellProps) {
  return (
    <div className="min-h-screen">
      <AppHeader showNav={false} showSyncStatus={false} />
      <main className="mx-auto w-full max-w-md px-6 pt-8 pb-16 sm:pt-16">
        <h1 className="text-3xl font-light">{title}</h1>
        {subtitle && (
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{subtitle}</p>
        )}
        <div className="mt-10 border-t pt-8">{children}</div>
        {footer && <div className="mt-8 border-t pt-6 text-sm text-muted-foreground">{footer}</div>}
      </main>
    </div>
  );
}
