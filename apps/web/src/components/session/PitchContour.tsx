import {
  describePitchContour,
  formatPitchPatternLabel,
  pitchContour,
  splitMoras,
} from '@hanji/core';
import type { PitchAccentPattern } from '@hanji/schemas';

export type PitchContourProps = {
  reading: string;
  romaji?: string;
  pitchAccent: number | null | undefined;
  pitchPattern?: PitchAccentPattern | null;
  className?: string;
  align?: 'start' | 'center' | 'end';
  variant?: 'default' | 'inline';
};

export function PitchContour({
  reading,
  romaji,
  pitchAccent,
  pitchPattern,
  className,
  align = 'center',
  variant = 'default',
}: PitchContourProps) {
  const moras = splitMoras(reading);
  if (moras.length === 0) return null;

  const hasPitch = pitchAccent !== null && pitchAccent !== undefined;
  const highs = hasPitch ? pitchContour(moras.length, pitchAccent) : [];
  const label = hasPitch ? formatPitchPatternLabel(pitchPattern, pitchAccent) : null;
  const description = hasPitch ? describePitchContour(reading, pitchAccent) : '';
  const hasTrailingDrop = hasPitch && pitchAccent > 0 && pitchAccent === moras.length;

  if (variant === 'inline') {
    return (
      <span className={`inline-flex items-baseline ${className ?? 'text-base'}`}>
        <span
          lang="ja"
          className="inline-flex items-end leading-none text-foreground"
          aria-hidden={hasPitch ? 'true' : undefined}
        >
          {hasPitch
            ? moras.map((mora, index) => {
                const isHigh = highs[index] ?? false;
                const nextIsHigh = highs[index + 1];
                const dropsAfter = isHigh && nextIsHigh === false;
                const isLast = index === moras.length - 1;
                const showTrailingDrop = isLast && hasTrailingDrop;

                return (
                  <span
                    key={`${mora}-${index}`}
                    className={`relative px-0.5 leading-snug ${
                      isHigh ? 'border-t-2 border-foreground' : 'border-t-2 border-transparent'
                    } ${dropsAfter || showTrailingDrop ? 'border-r-2 border-foreground pr-1' : ''}`}
                  >
                    {mora}
                  </span>
                );
              })
            : reading}
        </span>
        {hasPitch && (
          <span className="sr-only">
            {reading}
            {label ? `: ${label}` : ''}. {description}.
          </span>
        )}
      </span>
    );
  }

  const alignClass =
    align === 'end'
      ? 'items-end text-right'
      : align === 'start'
        ? 'items-start text-left'
        : 'items-center text-center';

  return (
    <div className={`inline-flex flex-col gap-0.5 ${alignClass} ${className ?? ''}`}>
      <div
        lang="ja"
        className="inline-flex items-end text-lg text-foreground"
        aria-hidden={hasPitch ? 'true' : undefined}
      >
        {hasPitch
          ? moras.map((mora, index) => {
              const isHigh = highs[index] ?? false;
              const nextIsHigh = highs[index + 1];
              const dropsAfter = isHigh && nextIsHigh === false;
              const isLast = index === moras.length - 1;
              const showTrailingDrop = isLast && hasTrailingDrop;

              return (
                <span
                  key={`${mora}-${index}`}
                  className={`relative px-0.5 leading-snug ${
                    isHigh ? 'border-t-2 border-foreground' : 'border-t-2 border-transparent'
                  } ${dropsAfter || showTrailingDrop ? 'border-r-2 border-foreground pr-1' : ''}`}
                >
                  {mora}
                </span>
              );
            })
          : reading}
      </div>
      {hasPitch && (
        <span className="sr-only">
          {reading}
          {label ? `: ${label}` : ''}. {description}.
        </span>
      )}
      {romaji && <span className="text-sm text-muted-foreground">{romaji}</span>}
      {hasPitch && (
        <span className="text-xs text-muted-foreground">
          {label ? `${label} · audio may differ` : 'Audio may differ'}
        </span>
      )}
    </div>
  );
}
