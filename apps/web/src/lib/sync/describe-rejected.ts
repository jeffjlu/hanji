import type { Rejected } from '@hanji/schemas';

export type RejectReason = Rejected[number]['reason'];

export const reviewNoun = (n: number) => (n === 1 ? 'review' : 'reviews');

/**
 * The banner's sentences, one per kind of problem.
 * `future` means the device clock is ahead, so it gets its own advice;
 * `unknown_card` and `invalid` can't be fixed by the learner and share one line.
 */
export function describeRejected(reasons: readonly RejectReason[]): string[] {
  const future = reasons.filter((r) => r === 'future').length;
  const other = reasons.length - future;
  const lines: string[] = [];
  if (future > 0) {
    lines.push(
      `Your device clock looks wrong, so ${future} ${reviewNoun(future)} ${
        future === 1 ? "wasn't" : "weren't"
      } accepted. Check the date and time, then retry.`
    );
  }
  if (other > 0) lines.push(`${other} ${reviewNoun(other)} couldn't be applied.`);
  return lines;
}
