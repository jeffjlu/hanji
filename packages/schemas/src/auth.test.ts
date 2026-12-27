import { describe, expect, it } from 'vitest';
import {
  currentUserResponseSchema,
  deleteMeRequestSchema,
  registerRequestSchema,
  updateMeRequestSchema,
  updateMeResponseSchema,
  userSettingsSchema,
} from './auth.js';
import {
  DELETE_ACCOUNT_CONFIRMATION,
  MAX_NEW_PER_DAY,
  MAX_RETENTION,
  MIN_NEW_PER_DAY,
  MIN_RETENTION,
} from './constants.js';

const baseSettings = {
  retention: 0.9,
  newPerDay: 20,
  timeZone: 'America/New_York',
};

const baseUser = {
  id: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
  email: 'learner@example.com',
};

function makeSettings(overrides: Record<string, unknown>) {
  return { ...baseSettings, ...overrides };
}

describe('userSettingsSchema', () => {
  const validCases = [
    { name: 'default settings', input: baseSettings },
    { name: 'retention min boundary', input: makeSettings({ retention: MIN_RETENTION }) },
    { name: 'retention max boundary', input: makeSettings({ retention: MAX_RETENTION }) },
    { name: 'newPerDay min boundary', input: makeSettings({ newPerDay: MIN_NEW_PER_DAY }) },
    { name: 'newPerDay max boundary', input: makeSettings({ newPerDay: MAX_NEW_PER_DAY }) },
    { name: 'UTC time zone', input: makeSettings({ timeZone: 'UTC' }) },
  ] as const;

  const invalidCases = [
    {
      name: 'retention below min',
      input: makeSettings({ retention: MIN_RETENTION - 0.01 }),
      path: 'retention',
    },
    {
      name: 'retention above max',
      input: makeSettings({ retention: MAX_RETENTION + 0.01 }),
      path: 'retention',
    },
    {
      name: 'newPerDay below min',
      input: makeSettings({ newPerDay: MIN_NEW_PER_DAY - 1 }),
      path: 'newPerDay',
    },
    {
      name: 'newPerDay above max',
      input: makeSettings({ newPerDay: MAX_NEW_PER_DAY + 1 }),
      path: 'newPerDay',
    },
    {
      name: 'fractional newPerDay',
      input: makeSettings({ newPerDay: 12.5 }),
      path: 'newPerDay',
    },
    {
      name: 'unknown time zone',
      input: makeSettings({ timeZone: 'Mars/Olympus' }),
      path: 'timeZone',
    },
  ] as const;

  it.each(validCases)('accepts $name', ({ input }) => {
    const result = userSettingsSchema.safeParse(input);
    expect(result.success).toBe(true);
    expect(result.data).toEqual(input);
  });

  it.each(invalidCases)('rejects $name', ({ input, path }) => {
    const result = userSettingsSchema.safeParse(input);
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.path[0])).toContain(path);
  });

  it.each(Object.keys(baseSettings))('rejects when %s is missing', (key) => {
    const { [key]: _omitted, ...withoutField } = baseSettings as Record<string, unknown>;
    const result = userSettingsSchema.safeParse(withoutField);
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.path[0])).toContain(key);
  });
});

describe('currentUserResponseSchema', () => {
  it('accepts identity-only payloads from Phases 0–3', () => {
    const result = currentUserResponseSchema.safeParse(baseUser);
    expect(result.success).toBe(true);
    expect(result.data?.settings).toBeUndefined();
  });

  it('accepts payloads including settings', () => {
    const result = currentUserResponseSchema.safeParse({ ...baseUser, settings: baseSettings });
    expect(result.success).toBe(true);
    expect(result.data?.settings).toEqual(baseSettings);
  });
});

describe('updateMeRequestSchema', () => {
  const validCases = [
    { name: 'full settings update', input: baseSettings },
    { name: 'retention only', input: { retention: 0.85 } },
    { name: 'newPerDay only', input: { newPerDay: 15 } },
    { name: 'timeZone only', input: { timeZone: 'Asia/Tokyo' } },
  ] as const;

  const invalidCases = [
    { name: 'empty object', input: {}, path: undefined },
    { name: 'retention out of range', input: { retention: 0.99 }, path: 'retention' },
    { name: 'negative newPerDay', input: { newPerDay: -5 }, path: 'newPerDay' },
    { name: 'invalid timeZone', input: { timeZone: 'Invalid/Zone' }, path: 'timeZone' },
  ] as const;

  it.each(validCases)('accepts $name', ({ input }) => {
    expect(updateMeRequestSchema.safeParse(input).success).toBe(true);
  });

  it.each(invalidCases)('rejects $name', ({ input, path }) => {
    const result = updateMeRequestSchema.safeParse(input);
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.path[0])).toContain(path);
  });
});

describe('updateMeResponseSchema', () => {
  it('accepts user with settings', () => {
    const result = updateMeResponseSchema.safeParse({ ...baseUser, settings: baseSettings });
    expect(result.success).toBe(true);
    expect(result.data).toEqual({ ...baseUser, settings: baseSettings });
  });

  it('rejects response missing settings', () => {
    const result = updateMeResponseSchema.safeParse(baseUser);
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.path[0])).toContain('settings');
  });
});

describe('deleteMeRequestSchema', () => {
  it('accepts exact DELETE confirmation', () => {
    const result = deleteMeRequestSchema.safeParse({ confirmation: DELETE_ACCOUNT_CONFIRMATION });
    expect(result.success).toBe(true);
  });

  it.each([
    { name: 'lowercase delete', input: { confirmation: 'delete' } },
    { name: 'empty string', input: { confirmation: '' } },
    { name: 'missing field', input: {} },
  ])('rejects $name', ({ input }) => {
    expect(deleteMeRequestSchema.safeParse(input).success).toBe(false);
  });
});

describe('registerRequestSchema', () => {
  const baseRegister = {
    email: 'learner@example.com',
    password: 'thisIsALongEnoughPassword',
    inviteCode: 'test-invite-code',
  };

  it('accepts omitted timeZone', () => {
    const result = registerRequestSchema.safeParse(baseRegister);
    expect(result.success).toBe(true);
    expect(result.data?.timeZone).toBeUndefined();
  });

  it('accepts valid IANA timeZone', () => {
    const result = registerRequestSchema.safeParse({
      ...baseRegister,
      timeZone: 'America/Vancouver',
    });
    expect(result.success).toBe(true);
    expect(result.data?.timeZone).toBe('America/Vancouver');
  });

  it('rejects invalid timeZone', () => {
    const result = registerRequestSchema.safeParse({
      ...baseRegister,
      timeZone: 'Mars/Olympus',
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.path[0])).toContain('timeZone');
  });
});
