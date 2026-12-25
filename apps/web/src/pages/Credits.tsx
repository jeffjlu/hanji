import type { MouseEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import seed from '../../../../packages/db/seed/seed.json';

type HandWrittenSource = {
  id: string;
  kind: 'hand-written';
  author: string;
  description: string;
};

type DatasetSource = {
  id: string;
  kind: 'dataset';
  name: string;
  version: string;
  date: string;
  licence: string;
  url: string;
  attribution: string;
};

type SeedSource = HandWrittenSource | DatasetSource;

const sources = (seed.sources ?? []) as SeedSource[];

export default function Credits() {
  const navigate = useNavigate();

  const handleBack = (event: MouseEvent<HTMLAnchorElement>) => {
    if (
      event.button === 0 &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.shiftKey &&
      !event.altKey &&
      window.history.state?.idx > 0
    ) {
      event.preventDefault();
      navigate(-1);
    }
  };

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-8">
      <div className="mb-6">
        <Link
          to="/"
          onClick={handleBack}
          className="rounded-sm text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          ← Back
        </Link>
      </div>

      <header className="mb-8">
        <h1 className="text-2xl font-semibold tracking-tight">Credits &amp; attribution</h1>
        <p className="mt-2 text-sm text-neutral-600">
          Third-party datasets and pronunciation audio sources bundled with Hanji.
        </p>
      </header>

      {sources.length === 0 ? (
        <section
          aria-label="No sources listed"
          className="rounded-lg border border-neutral-200 bg-neutral-50 p-6 text-sm text-neutral-700"
        >
          No source attribution entries were found in the current seed file.
        </section>
      ) : (
        <ul className="space-y-4">
          {sources.map((source) => (
            <li
              key={source.id}
              className="rounded-lg border border-neutral-200 bg-white p-5 shadow-xs"
            >
              {source.kind === 'dataset' ? (
                <article className="space-y-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h2 className="text-base font-medium text-neutral-900">{source.name}</h2>
                    <span className="rounded border border-neutral-200 bg-neutral-50 px-2 py-0.5 text-xs font-medium text-neutral-700 tabular-nums">
                      {source.version}
                    </span>
                  </div>

                  <dl className="grid grid-cols-1 gap-x-4 gap-y-2 text-sm sm:grid-cols-2">
                    <div>
                      <dt className="text-neutral-500">Date</dt>
                      <dd className="text-neutral-900 tabular-nums">{source.date}</dd>
                    </div>
                    <div>
                      <dt className="text-neutral-500">Licence</dt>
                      <dd className="text-neutral-900">{source.licence}</dd>
                    </div>
                  </dl>

                  <p className="text-sm leading-relaxed text-neutral-700">{source.attribution}</p>

                  <p className="text-sm">
                    <a
                      href={source.url}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="font-medium underline underline-offset-2 focus:outline-none focus:ring-2 focus:ring-neutral-900 focus:ring-offset-2"
                    >
                      Source website
                    </a>
                  </p>
                </article>
              ) : (
                <article className="space-y-2">
                  <h2 className="text-base font-medium text-neutral-900">{source.id}</h2>
                  <p className="text-sm text-neutral-700">{source.description}</p>
                  <p className="text-xs text-neutral-500">Author: {source.author}</p>
                </article>
              )}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
