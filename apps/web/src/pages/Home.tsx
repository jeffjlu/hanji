import { Link } from 'react-router';
import { buttonVariants } from '@/components/ui/Button';
import { useDocumentTitle } from '@/lib/useDocumentTitle';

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
        <section aria-labelledby="hero-heading">
          <h1
            id="hero-heading"
            className="text-3xl leading-tight font-light tracking-tight sm:text-4xl"
          >
            Learn Japanese you can actually recall.
          </h1>
          <p className="mt-4 text-base leading-relaxed text-muted-foreground">
            Hanji is a research-informed spaced-repetition app for English-speaking adults building
            practical Japanese vocabulary and kanji. Instead of passive flashcards, every review
            asks you to recall the answer before showing feedback.
          </p>

          <nav aria-label="Account" className="mt-8 flex flex-wrap gap-3">
            <Link to="/login" className={buttonVariants({ size: 'xl', className: 'min-h-12' })}>
              Sign in
            </Link>
            <Link
              to="/register"
              className={buttonVariants({ variant: 'outline', size: 'xl', className: 'min-h-12' })}
            >
              Register
            </Link>
          </nav>
        </section>

        <section aria-labelledby="how-it-works" className="mt-14 border-t pt-8">
          <h2 id="how-it-works" className="text-sm text-muted-foreground">
            How it works
          </h2>
          <ol className="mt-4">
            {steps.map((step) => (
              <li key={step.number} className="flex gap-4 border-t py-5 first:border-t-0">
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

        <section aria-labelledby="whats-included" className="mt-8 border-t pt-8">
          <h2 id="whats-included" className="text-sm text-muted-foreground">
            What’s included
          </h2>
          <dl className="mt-4">
            {highlights.map((item) => (
              <div
                key={item.label}
                className="flex flex-col gap-1 border-t py-4 first:border-t-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6"
              >
                <dt className="shrink-0 text-sm text-muted-foreground">{item.label}</dt>
                <dd className="text-sm leading-relaxed sm:text-right">{item.value}</dd>
              </div>
            ))}
          </dl>
        </section>

        <footer className="mt-12 border-t pt-6 text-xs leading-relaxed text-muted-foreground">
          Early preview — audio, graded reading, and more are planned for later phases.
        </footer>
      </main>
    </div>
  );
}
