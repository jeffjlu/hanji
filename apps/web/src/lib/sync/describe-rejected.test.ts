import { describe, expect, it } from 'vitest';
import { describeRejected } from './describe-rejected';

describe('describeRejected', () => {
  it.each([
    {
      name: 'future, plural',
      reasons: ['future', 'future', 'future'] as const,
      lines: [
        "Your device clock looks wrong, so 3 reviews weren't accepted. Check the date and time, then retry.",
      ],
    },
    {
      name: 'future, singular',
      reasons: ['future'] as const,
      lines: [
        "Your device clock looks wrong, so 1 review wasn't accepted. Check the date and time, then retry.",
      ],
    },
    {
      name: 'unknown_card and invalid share one line',
      reasons: ['unknown_card', 'invalid', 'invalid'] as const,
      lines: ["3 reviews couldn't be applied."],
    },
    {
      name: 'singular other',
      reasons: ['invalid'] as const,
      lines: ["1 review couldn't be applied."],
    },
    {
      name: 'a mix gives both lines, clock first',
      reasons: ['invalid', 'future'] as const,
      lines: [
        "Your device clock looks wrong, so 1 review wasn't accepted. Check the date and time, then retry.",
        "1 review couldn't be applied.",
      ],
    },
    { name: 'nothing', reasons: [] as const, lines: [] },
  ])('$name', ({ reasons, lines }) => {
    expect(describeRejected(reasons)).toEqual(lines);
  });
});
