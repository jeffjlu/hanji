import { Link } from 'react-router';
import { buttonVariants } from '@/components/ui/Button';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { SignOut } from '@/components/auth/SignOut';
import { readIdentity } from '@/lib/auth/identity';
import { useCurrentUser } from '@/lib/queries/auth';

const steps = [
  {
    number: '01',
    title: 'Join with your invite code',
    detail: 'Registration is invite-only while Hanji is in early development.',
  },
  {
    number: '02',
    title: 'Run a daily review session',
    detail:
      'Sessions mix due reviews with a daily cap of new vocabulary and kanji. Type readings on desktop, or pick from choices on touch devices.',
  },
  {
    number: '03',
    title: 'Keep studying offline',
    detail:
      'Your cards and pending reviews are stored on this device and sync automatically when you’re back online.',
  },
] as const;

const highlights = [
  {
    label: 'Card types',
    value: 'Recognition (meaning), production (reading), and kanji.',
  },
  {
    label: 'Scheduling',
    value: 'FSRS spaced repetition with immediate feedback after every attempt.',
  },
  {
    label: 'Offline access',
    value: 'Installable web app; works without a connection after your first sync.',
  },
] as const;

export default function HomePage() {
  useDocumentTitle('Hanji | Learn Japanese');

  const { data: user } = useCurrentUser();
  const email = user?.email ?? readIdentity()?.email;
  const isSignedIn = Boolean(user ?? email);

  return (
    <div className="min-h-screen">
      <header className="mx-auto flex w-full max-w-4xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-6 py-4">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            to="/"
            className="rounded-sm text-base font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            Hanji
          </Link>
        </div>
        {isSignedIn && (
          <nav
            aria-label="Account and study tools"
            className="flex flex-wrap items-center gap-1 sm:gap-2"
          >
            <Link
              to="/app/seen"
              className={buttonVariants({ variant: 'ghost', className: 'min-h-11 px-3' })}
            >
              Seen cards
            </Link>
            <Link
              to="/app/offline"
              className={buttonVariants({ variant: 'ghost', className: 'min-h-11 px-3' })}
            >
              Offline audio
            </Link>
            {email && (
              <span className="hidden max-w-60 truncate px-2 text-sm text-muted-foreground md:block">
                {email}
              </span>
            )}
            <SignOut />
          </nav>
        )}
      </header>

      <main className="mx-auto w-full max-w-5xl px-6 pt-8 pb-16 sm:pt-16">
        <section
          aria-labelledby="hero-heading"
          className="grid gap-10 md:grid-cols-12 md:items-start md:gap-12"
        >
          <div className="md:col-span-7">
            <h1
              id="hero-heading"
              className="text-3xl leading-tight font-light tracking-tight sm:text-4xl lg:text-5xl"
            >
              Learn Japanese you can actually recall.
            </h1>
            <p className="mt-4 max-w-prose text-base leading-relaxed text-muted-foreground">
              Hanji is a research-informed spaced-repetition app for English-speaking adults
              building practical Japanese vocabulary and kanji. Instead of passive flashcards, every
              review asks you to recall the answer before showing feedback.
            </p>

            <nav aria-label="Account" className="mt-8 flex flex-wrap gap-3">
              {isSignedIn ? (
                <Link to="/app" className={buttonVariants({ size: 'xl', className: 'min-h-12' })}>
                  Go to Today
                </Link>
              ) : (
                <>
                  <Link
                    to="/login"
                    className={buttonVariants({ size: 'xl', className: 'min-h-12' })}
                  >
                    Sign in
                  </Link>
                  <Link
                    to="/register"
                    className={buttonVariants({
                      variant: 'outline',
                      size: 'xl',
                      className: 'min-h-12',
                    })}
                  >
                    Register
                  </Link>
                </>
              )}
            </nav>
          </div>

          <section aria-labelledby="whats-included" className="rounded-xl border p-6 md:col-span-5">
            <h2 id="whats-included" className="text-sm text-muted-foreground">
              What’s included
            </h2>
            <dl className="mt-4">
              {highlights.map((item) => (
                <div
                  key={item.label}
                  className="flex flex-col gap-1 border-t py-4 first:border-t-0 first:pt-0 last:pb-0"
                >
                  <dt className="text-xs text-muted-foreground">{item.label}</dt>
                  <dd className="text-sm leading-relaxed">{item.value}</dd>
                </div>
              ))}
            </dl>
          </section>
        </section>

        <section aria-labelledby="how-it-works" className="mt-16 border-t pt-8">
          <h2 id="how-it-works" className="text-sm text-muted-foreground">
            How it works
          </h2>
          <ol className="mt-4 grid md:grid-cols-3 md:gap-8">
            {steps.map((step) => (
              <li
                key={step.number}
                className="flex gap-4 border-t py-5 first:border-t-0 md:flex-col md:gap-2 md:border-t-0 md:py-0"
              >
                <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
                  {step.number}
                </span>
                <div>
                  <p className="text-base font-normal">{step.title}</p>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                    {step.detail}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <footer className="mt-14 border-t pt-6 text-xs leading-relaxed text-muted-foreground">
          Early preview — audio, graded reading, and more are planned for later phases.
        </footer>
      </main>
    </div>
  );
}
