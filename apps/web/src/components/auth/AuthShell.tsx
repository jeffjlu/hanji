import type { ReactNode } from 'react';
import { Link } from 'react-router';

type AuthShellProps = {
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
};

/** Same frame as Home and Session: a slim header, then one centred column. */
export function AuthShell({ title, subtitle, children, footer }: AuthShellProps) {
  return (
    <div className="min-h-screen">
      <header className="mx-auto flex w-full max-w-xl items-center justify-between gap-4 px-6 py-4">
        <Link
          to="/"
          className="rounded-sm text-base font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          Hanji
        </Link>
      </header>
      <main className="mx-auto w-full max-w-xl px-6 pt-8 pb-16 sm:pt-16">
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
