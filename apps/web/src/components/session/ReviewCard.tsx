import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Check, X } from 'lucide-react';
import { checkReading, type RunnerState } from '@hanji/core';
import { Rating, type CardDto } from '@hanji/schemas';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { hintEliminated, type ChoiceSet } from '@/lib/session/choices';
import { readingToRomaji, formatReadings } from '@/lib/romaji';
import { PitchContour } from './PitchContour';

type Runner = Extract<RunnerState, { state: 'answering' | 'feedback' }>;

export type ReviewCardProps = {
  card: CardDto;
  runner: Runner;
  choices: ChoiceSet | null;
  onAnswer: (correct: boolean) => void;
  onHint: () => void;
  onEasy: () => void;
  onContinue: () => void;
  audioControl?: ReactNode;
};

const OPTION_CLASS =
  'flex h-auto min-h-[68px] w-full items-center justify-start gap-3 rounded-lg border px-4 py-3 text-left text-base whitespace-normal';

function shortLabel(label: string, maxSenses = 3): string {
  const parts = label
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length <= maxSenses) return label;
  return `${parts.slice(0, maxSenses).join(', ')}…`;
}

export function ReviewCard({
  card,
  runner,
  choices,
  onAnswer,
  onHint,
  onEasy,
  onContinue,
  audioControl,
}: ReviewCardProps) {
  const [picked, setPicked] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const answerRef = useRef<HTMLElement | null>(null);
  const continueRef = useRef<HTMLButtonElement>(null);

  const feedback = runner.state === 'feedback';
  const hintUsed = feedback ? runner.event.hintUsed : runner.hintUsed;
  const rating = feedback ? runner.event.rating : null;
  const eliminated = choices && hintUsed ? hintEliminated(choices) : null;
  const isKanaOnlyRecognition =
    card.kind === 'recognition' &&
    Boolean(card.entry) &&
    card.entry!.script === card.entry!.reading;

  useEffect(() => {
    if (feedback) continueRef.current?.focus();
    else answerRef.current?.focus();
  }, [feedback]);

  useEffect(() => {
    if (hintUsed && !feedback) answerRef.current?.focus();
  }, [hintUsed, feedback]);

  useEffect(() => {
    if (rating === Rating.Easy) continueRef.current?.focus();
  }, [rating]);

  useEffect(() => {
    if (feedback || !choices) return;
    const options = choices.options;
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
        return;
      }
      const option = options[Number(event.key) - 1];
      if (!option || eliminated?.has(option.id)) return;
      setPicked(option.id);
      onAnswer(option.id === choices.correctId);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [feedback, choices, eliminated, onAnswer]);

  const easyAllowed =
    feedback && runner.event.correct && !runner.event.hintUsed && rating !== Rating.Easy;

  function choose(id: string) {
    if (!choices) return;
    setPicked(id);
    onAnswer(id === choices.correctId);
  }

  function submitTyped(event: FormEvent) {
    event.preventDefault();
    if (!card.entry || typed.trim() === '') return;
    onAnswer(checkReading(typed, card.entry.reading));
  }

  return (
    <div>
      <section aria-labelledby="question" className="border-t py-5 sm:py-6 sm:text-center">
        <p id="question" className="text-sm text-muted-foreground">
          {questionFor(card, choices !== null)}
        </p>
        <Prompt card={card} feedback={feedback} audioControl={audioControl} />
        {card.kind === 'recognition' && card.entry && (
          <div className="mt-2 flex min-h-[4.5rem] flex-col items-center justify-start">
            {feedback &&
              (isKanaOnlyRecognition ? (
                <span className="text-sm text-muted-foreground">
                  {readingToRomaji(card.entry.reading)}
                </span>
              ) : (
                <PitchContour
                  reading={card.entry.reading}
                  romaji={readingToRomaji(card.entry.reading)}
                  pitchAccent={card.entry.pitchAccent}
                  pitchPattern={card.entry.pitchPattern}
                />
              ))}
          </div>
        )}
      </section>

      {choices && (
        <div
          role="group"
          aria-labelledby="question"
          className="grid grid-cols-1 gap-3 sm:grid-cols-2"
        >
          {choices.options.map((option, index) => {
            const removed = eliminated?.has(option.id) ?? false;
            const firstOpen = choices.options.findIndex((o) => !eliminated?.has(o.id)) === index;
            if (!feedback) {
              return (
                <Button
                  key={option.id}
                  ref={
                    firstOpen
                      ? (node: HTMLButtonElement | null) => {
                          answerRef.current = node;
                        }
                      : undefined
                  }
                  variant="outline"
                  size="xl"
                  className={OPTION_CLASS}
                  disabled={removed}
                  lang={card.kind === 'production' ? 'ja' : undefined}
                  onClick={() => choose(option.id)}
                >
                  <span
                    aria-hidden="true"
                    className="w-4 text-sm text-muted-foreground tabular-nums pointer-coarse:hidden"
                  >
                    {index + 1}
                  </span>
                  <span className={removed ? 'line-through' : undefined}>
                    {card.kind === 'production' ? option.label : shortLabel(option.label)}
                  </span>
                </Button>
              );
            }

            const isAnswer = option.id === choices.correctId;
            const isPicked = option.id === picked;
            return (
              <div
                key={option.id}

                lang={card.kind === 'production' ? 'ja' : undefined}
                className={`${OPTION_CLASS} ${
                  isAnswer
                    ? 'border-green-600 text-foreground dark:border-green-500'
                    : isPicked
                      ? 'border-destructive text-destructive'
                      : 'text-muted-foreground'
                }`}
              >
                {isAnswer ? (
                  <Check
                    aria-hidden="true"
                    className="size-4 shrink-0 text-green-700 dark:text-green-400"
                  />
                ) : isPicked ? (
                  <X aria-hidden="true" className="size-4 shrink-0 text-destructive" />
                ) : (
                  <span aria-hidden="true" className="size-4 shrink-0" />
                )}
                <span className="min-w-0 flex-1">
                  {card.kind === 'production' ? option.label : shortLabel(option.label)}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {!feedback && !choices && (
        <form onSubmit={submitTyped} className="flex flex-col gap-3 sm:mx-auto sm:max-w-md">
          <Label htmlFor="reading" className="text-muted-foreground">
            Reading in kana or romaji
          </Label>
          <Input
            id="reading"
            ref={(node: HTMLInputElement | null) => {
              answerRef.current = node;
            }}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            className="h-12 text-lg md:text-lg"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="done"
          />
          <Button
            type="submit"
            size="xl"
            className="min-h-12 w-full"
            disabled={typed.trim() === ''}
          >
            Check
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="xl"
            className="min-h-12 w-full"
            onClick={() => onAnswer(false)}
          >
            I don't know
          </Button>
        </form>
      )}

      {!feedback && (
        <div
          className={`mt-3 flex flex-wrap items-center justify-between gap-3 ${
            !choices ? 'sm:mx-auto sm:max-w-md' : ''
          }`}
        >
          <div>
            {hintUsed && !choices && card.entry ? (
              <p role="status" className="py-2 text-sm text-muted-foreground">
                Starts with{' '}
                <span lang="ja" className="text-base text-foreground">
                  {Array.from(card.entry.reading)[0]}
                </span>
                <span className="ml-1 text-sm text-muted-foreground">
                  ({readingToRomaji(Array.from(card.entry.reading)[0] ?? '')})
                </span>
                . This card will count as Hard.
              </p>
            ) : hintUsed ? (
              <p role="status" className="py-2 text-sm text-muted-foreground">
                Two wrong options removed. This card will count as Hard.
              </p>
            ) : (
              <Button variant="outline" className="min-h-11 px-3" onClick={onHint}>
                Hint
                <span className="font-normal text-muted-foreground"> (counts as Hard)</span>
              </Button>
            )}
          </div>
          {card.kind !== 'listening' && audioControl}
        </div>
      )}

      <div role="status" aria-live="polite">
        {feedback && (
          <FeedbackBody
            card={card}
            runner={runner}
            choices={choices}
            picked={picked}
            typed={typed}
          />
        )}
      </div>

      {feedback && (
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <Button
              ref={continueRef}
              size="xl"
              className="min-h-12 w-full sm:w-auto sm:min-w-48"
              onClick={onContinue}
            >
              Continue
              <span
                aria-hidden="true"
                className="ml-2 rounded border border-current/25 px-1.5 py-0.5 text-xs font-normal opacity-80 pointer-coarse:hidden"
              >
                Enter
              </span>
            </Button>
            {easyAllowed && (
              <Button
                variant="outline"
                size="xl"
                className="min-h-12 w-full sm:w-auto"
                onClick={onEasy}
              >
                Easy
                <span className="font-normal text-muted-foreground"> (see it less often)</span>
              </Button>
            )}
          </div>
          {audioControl && <div className="flex justify-center sm:justify-end">{audioControl}</div>}
        </div>
      )}
    </div>
  );
}

function questionFor(card: CardDto, hasChoices: boolean): string {
  if (card.kind === 'kanji') return 'What does this kanji mean?';
  if (card.kind === 'production') return hasChoices ? 'Pick the reading' : 'Type the reading';
  if (card.kind === 'listening') return 'What did you hear?';
  if (card.entry?.pos === 'kana') return 'What is this character?';
  return 'What does this mean?';
}

function Prompt({
  card,
  feedback,
  audioControl,
}: {
  card: CardDto;
  feedback: boolean;
  audioControl?: ReactNode;
}) {
  if (card.kind === 'kanji' && card.kanji) {
    return (
      <p lang="ja" className="mt-4 text-7xl leading-tight font-light">
        {card.kanji.glyph}
      </p>
    );
  }
  if (card.kind === 'listening' && !feedback) {
    return (
      <div className="mt-4 flex justify-center">
        {audioControl ?? <p className="text-sm text-muted-foreground">Audio unavailable</p>}
      </div>
    );
  }
  if (card.kind === 'production' && card.entry) {
    return (
      <p className="mt-4 text-3xl leading-tight font-light">
        {card.entry.gloss.join(', ')}
        <span className="ml-3 text-sm text-muted-foreground">{card.entry.pos}</span>
      </p>
    );
  }
  return (
    <p lang="ja" className="mt-4 text-5xl leading-tight font-normal">
      {card.entry?.script}
    </p>
  );
}

function FeedbackBody({
  card,
  runner,
  choices,
  picked,
  typed,
}: {
  card: CardDto;
  runner: Extract<RunnerState, { state: 'feedback' }>;
  choices: ChoiceSet | null;
  picked: string | null;
  typed: string;
}) {
  const correct = runner.event.correct;
  const answerOption = choices?.options.find((o) => o.id === choices.correctId);
  const pickedOption = choices?.options.find((o) => o.id === picked);
  return (
    <div className="mt-4 border-t pt-4">
      <p
        className={
          correct
            ? 'flex items-center gap-2 text-lg font-medium text-green-700 dark:text-green-400'
            : 'flex items-center gap-2 text-lg font-medium text-destructive'
        }
      >
        {correct ? (
          <Check aria-hidden="true" className="size-5 shrink-0" />
        ) : (
          <X aria-hidden="true" className="size-5 shrink-0" />
        )}
        <span>{correct ? 'Correct' : 'Not quite'}</span>
      </p>

      {choices && (answerOption || pickedOption) && (
        <ul className="sr-only">
          {answerOption && (
            <li>
              <span>Correct answer</span>
              <span>{answerOption.label}</span>
            </li>
          )}
          {!correct && pickedOption && (
            <li>
              <span>Your answer</span>
              <span>{pickedOption.label}</span>
            </li>
          )}
        </ul>
      )}

      {!choices && typed.trim() !== '' && !correct && (
        <p className="mt-3 text-sm text-muted-foreground">
          You typed <span lang="ja">{typed.trim()}</span>
        </p>
      )}

      <Answer card={card} hasChoices={choices !== null} />
    </div>
  );
}

function Answer({ card, hasChoices }: { card: CardDto; hasChoices: boolean }) {
  const rows: [string, string, boolean, string?][] = [];

  if (card.kind === 'recognition' && card.entry) {
    if (card.entry.gloss.length > 3) {
      rows.push(['All meanings', card.entry.gloss.join(', '), false]);
    }
  } else if (card.kind === 'listening' && card.entry) {
    rows.push(['Word', card.entry.script, true]);
    rows.push(['Reading', card.entry.reading, true, readingToRomaji(card.entry.reading)]);
    if (card.entry.gloss.length > 3) {
      rows.push(['All meanings', card.entry.gloss.join(', '), false]);
    }
  } else if (card.kind === 'production' && card.entry) {
    rows.push(['Word', card.entry.script, true]);
    if (!hasChoices) {
      rows.push(['Reading', card.entry.reading, true, readingToRomaji(card.entry.reading)]);
    }
  } else if (card.kanji) {
    const on = formatReadings(card.kanji.onReadings);
    const kun = formatReadings(card.kanji.kunReadings);
    if (on) rows.push(['On reading', on.kana, true, on.romaji]);
    if (kun) rows.push(['Kun reading', kun.kana, true, kun.romaji]);
    if (card.kanji.gloss.length > 3) {
      rows.push(['All meanings', card.kanji.gloss.join(', '), false]);
    }
  }

  const showStandalonePitch =
    card.kind !== 'recognition' &&
    card.entry != null &&
    card.entry.pitchAccent != null &&
    !rows.some(([term]) => term === 'Reading');

  if (rows.length === 0 && !showStandalonePitch) return null;

  return (
    <dl className="mt-4 border-t">
      {rows.map(([term, value, japanese, romaji]) => (
        <div key={term} className="flex items-baseline justify-between gap-4 border-b py-3">
          <dt className="text-sm text-muted-foreground">{term}</dt>
          <dd className="text-right">
            {term === 'Reading' && card.entry ? (
              <PitchContour
                reading={value}
                romaji={romaji}
                pitchAccent={card.entry.pitchAccent}
                pitchPattern={card.entry.pitchPattern}
                align="end"
              />
            ) : (
              <>
                <div lang={japanese ? 'ja' : undefined} className="text-base">
                  {value}
                </div>
                {romaji && <div className="text-sm text-muted-foreground">{romaji}</div>}
              </>
            )}
          </dd>
        </div>
      ))}
      {showStandalonePitch && card.entry && (
        <div className="flex items-baseline justify-between gap-4 border-b py-3">
          <dt className="text-sm text-muted-foreground">Pitch</dt>
          <dd className="text-right">
            <PitchContour
              reading={card.entry.reading}
              pitchAccent={card.entry.pitchAccent}
              pitchPattern={card.entry.pitchPattern}
              align="end"
            />
          </dd>
        </div>
      )}
    </dl>
  );
}
