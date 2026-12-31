import {
  currentUserResponseSchema,
  manifestSchema,
  problemDetailsSchema,
  syncResponseSchema,
  textDocDtoSchema,
  unitContentSchema,
  type CurrentUserResponse,
  type LoginRequest,
  type RegisterRequest,
  type SyncRequest,
  type SyncResponse,
  type TextDocDto,
} from '@hanji/schemas';
import { z } from 'zod';

import { ApiError, ApiResponseError, NetworkError, problemToFieldErrors } from './errors';

const API_BASE = '/api/v1';

export type Manifest = z.infer<typeof manifestSchema>;
export type UnitContent = z.infer<typeof unitContentSchema>;

type RequestOptions = {
  method: 'GET' | 'POST';
  body?: unknown;
};

async function request(path: string, options: RequestOptions): Promise<Response> {
  const headers = new Headers({
    Accept: 'application/json, application/problem+json',
  });

  let body: string | undefined;

  if (options.body !== undefined) {
    headers.set('Content-Type', 'application/json');
    body = JSON.stringify(options.body);
  }

  let response: Response;

  try {
    response = await fetch(`${API_BASE}${path}`, {
      method: options.method,
      headers,
      body,
      credentials: 'include',
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new NetworkError();
  }

  if (!response.ok) {
    const problem = problemDetailsSchema.safeParse(await response.json().catch(() => null));

    if (problem.success) {
      throw new ApiError(
        response.status,
        problem.data.detail ?? problem.data.title,
        problemToFieldErrors(problem.data)
      );
    }

    throw new ApiError(response.status, response.statusText || 'Something went wrong.', {});
  }

  return response;
}

/**
 * Requests an endpoint and validates the JSON body against a schema.
 * A body that is not JSON, or does not match, is an ApiResponseError.
 */
async function requestParsed<S extends z.ZodType>(
  path: string,
  options: RequestOptions,
  schema: S
): Promise<z.output<S>> {
  const response = await request(path, options);

  let body: unknown;

  try {
    body = await response.json();
  } catch {
    throw new ApiResponseError();
  }

  const parsed = schema.safeParse(body);

  if (!parsed.success) {
    throw new ApiResponseError();
  }

  return parsed.data;
}

/**
 * Requests an endpoint that returns a current-user response.
 */
async function requestUser(path: string, options: RequestOptions): Promise<CurrentUserResponse> {
  const response = await request(path, options);

  let body: unknown;

  try {
    body = await response.json();
  } catch {
    throw new ApiResponseError();
  }

  if (typeof body !== 'object' || body === null || !('user' in body)) {
    throw new ApiResponseError();
  }

  const user = currentUserResponseSchema.safeParse(body.user);

  if (!user.success) {
    throw new ApiResponseError();
  }

  return user.data;
}

export function getMe(): Promise<CurrentUserResponse> {
  return requestUser('/me', {
    method: 'GET',
  });
}

export function register(input: RegisterRequest): Promise<CurrentUserResponse> {
  return requestUser('/auth/register', {
    method: 'POST',
    body: input,
  });
}

export function login(input: LoginRequest): Promise<CurrentUserResponse> {
  return requestUser('/auth/login', {
    method: 'POST',
    body: input,
  });
}

export async function logout(): Promise<void> {
  await request('/auth/logout', {
    method: 'POST',
  });
}

/** GET /content/manifest: content version and the unit list with card counts. */
export function getManifest(): Promise<Manifest> {
  return requestParsed('/content/manifest', { method: 'GET' }, manifestSchema);
}

/** GET /content/units/:id: one unit with every card and its entry or kanji. */
export function getUnit(unitId: string): Promise<UnitContent> {
  return requestParsed(
    `/content/units/${encodeURIComponent(unitId)}`,
    { method: 'GET' },
    unitContentSchema
  );
}

/** GET /content/texts: all graded reader texts. */
export function getTexts(): Promise<TextDocDto[]> {
  return requestParsed('/content/texts', { method: 'GET' }, z.array(textDocDtoSchema));
}

/** GET /content/texts/:id: one graded reader text by id. */
export function getText(textId: string): Promise<TextDocDto> {
  return requestParsed(
    `/content/texts/${encodeURIComponent(textId)}`,
    { method: 'GET' },
    textDocDtoSchema
  );
}

/**
 * POST /sync. With `sinceSeq: 0` and no events this is the full card-state pull.
 * The server stays authoritative: callers merge the response, never recompute it.
 */
export function sync(input: SyncRequest): Promise<SyncResponse> {
  return requestParsed('/sync', { method: 'POST', body: input }, syncResponseSchema);
}
