import { Readable } from 'node:stream';
import { type FastifyInstance, type FastifyPluginAsync } from 'fastify';
import {
  deleteMeRequestSchema,
  updateMeRequestSchema,
  updateMeResponseSchema,
} from '@hanji/schemas';
import {
  deleteUserAndData,
  findStoredEventsByUserId,
  findUserCardStatesByUserId,
  updateUserSettings,
  type ReviewEvent,
  type UserCard,
} from '@hanji/db';
import { type Deps } from '../deps.js';
import { HttpError } from '../errors.js';
import { getSessionCookieOptions, SESSION_COOKIE_NAME } from '../auth/session.js';
import { formatCsvRow } from '../csv.js';

const EXPORT_CSV_HEADERS = [
  'record_type',
  'card_id',
  'event_id',
  'device_id',
  'reviewed_at',
  'tz',
  'retention',
  'rating',
  'response_ms',
  'correct',
  'hint_used',
  'user_seq',
  'local_day',
  'received_at',
  'state',
  'due',
  'stability',
  'difficulty',
  'reps',
  'lapses',
  'last_review',
  'last_seq',
  'correct_reps',
  'first_review',
  'scheduled_days',
  'learning_step',
] as const;

function* buildExportCsvLines(
  events: readonly ReviewEvent[],
  cardStates: readonly UserCard[]
): Generator<string> {
  yield formatCsvRow(EXPORT_CSV_HEADERS);

  for (const ev of events) {
    yield formatCsvRow([
      'review',
      ev.cardId,
      ev.id,
      ev.deviceId,
      ev.reviewedAt,
      ev.tz,
      ev.retention,
      ev.rating,
      ev.responseMs,
      ev.correct,
      ev.hintUsed,
      ev.userSeq,
      ev.localDay,
      ev.receivedAt,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
    ]);
  }

  for (const card of cardStates) {
    yield formatCsvRow([
      'card_state',
      card.cardId,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      card.state,
      card.due,
      card.stability,
      card.difficulty,
      card.reps,
      card.lapses,
      card.lastReview,
      card.lastSeq,
      card.correctReps,
      card.firstReview,
      card.scheduledDays,
      card.learningStep,
    ]);
  }
}

export function meRoute(deps: Deps): FastifyPluginAsync {
  return async (app: FastifyInstance) => {
    app.get('/me', async (request, reply) => {
      if (!request.user) throw new HttpError(401, 'Unauthorized');
      return reply.code(200).send({
        user: {
          id: request.user.id,
          email: request.user.email,
          settings: {
            retention: request.user.retention,
            newPerDay: request.user.newPerDay,
            timeZone: request.user.timeZone,
          },
        },
      });
    });

    app.patch('/me', async (request, reply) => {
      if (!request.user) throw new HttpError(401, 'Unauthorized');
      const settings = updateMeRequestSchema.parse(request.body);

      const updated = await updateUserSettings(deps.db, request.user.id, settings);
      if (!updated) throw new HttpError(401, 'Unauthorized');

      return reply.code(200).send(
        updateMeResponseSchema.parse({
          id: updated.id,
          email: updated.email,
          settings: {
            retention: updated.retention,
            newPerDay: updated.newPerDay,
            timeZone: updated.timeZone,
          },
        })
      );
    });

    app.delete('/me', async (request, reply) => {
      if (!request.user) throw new HttpError(401, 'Unauthorized');
      deleteMeRequestSchema.parse(request.body);

      await deps.db.transaction(async (tx) => {
        await deleteUserAndData(tx, request.user!.id);
      });

      reply.clearCookie(SESSION_COOKIE_NAME, getSessionCookieOptions(deps.config.NODE_ENV));
      return reply.code(204).send();
    });

    app.get('/me/export.csv', async (request, reply) => {
      if (!request.user) throw new HttpError(401, 'Unauthorized');
      const userId = request.user.id;

      const { events, cardStates } = await deps.db.transaction(
        async (tx) => ({
          events: await findStoredEventsByUserId(tx, userId),
          cardStates: await findUserCardStatesByUserId(tx, userId),
        }),
        { isolationLevel: 'repeatable read', accessMode: 'read only' }
      );

      const stream = Readable.from(buildExportCsvLines(events, cardStates));

      return reply
        .code(200)
        .header('content-type', 'text/csv; charset=utf-8')
        .header('content-disposition', 'attachment; filename="hanji-export.csv"')
        .header('cache-control', 'no-store')
        .send(stream);
    });
  };
}
