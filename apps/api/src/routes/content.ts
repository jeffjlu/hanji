import {
  type FastifyInstance,
  type FastifyPluginAsync,
  type FastifyReply,
  type FastifyRequest,
} from 'fastify';
import { z } from 'zod';
import { manifestSchema, textDocDtoSchema, unitContentSchema } from '@hanji/schemas';
import {
  findTextById,
  findUnitById,
  getCurrentContentVersion,
  listTexts,
  listUnitCards,
  listUnitsWithCardCounts,
} from '@hanji/db';
import { type Deps } from '../deps.js';
import { HttpError } from '../errors.js';

const unitParamsSchema = z.object({ id: z.uuid() });
const CACHE_CONTROL = 'private, no-cache';

const etagOf = (version: string) => `"${version}"`;

/** True if If-None-Match matches (handles `*`, comma lists and W/ prefixes). */
function matches(header: string | undefined, etag: string): boolean {
  if (!header) return false;
  return header.split(',').some((tag) => {
    const t = tag.trim();
    return t === '*' || t.replace(/^W\//, '') === etag;
  });
}

/** Sets caching headers; returns true if a 304 was sent. */
function notModified(request: FastifyRequest, reply: FastifyReply, version: string | null) {
  reply.header('cache-control', CACHE_CONTROL);
  if (version === null) return false; // nothing seeded yet: no ETag
  const etag = etagOf(version);
  reply.header('etag', etag);
  if (matches(request.headers['if-none-match'], etag)) {
    reply.code(304).send();
    return true;
  }
  return false;
}

export function contentRoutes(deps: Deps): FastifyPluginAsync {
  return async (app: FastifyInstance) => {
    app.get('/manifest', async (request, reply) => {
      // One snapshot, so the ETag always describes the body sent with it, even mid-reseed.
      const { version, units } = await deps.db.transaction(
        async (tx) => ({
          version: await getCurrentContentVersion(tx),
          units: await listUnitsWithCardCounts(tx),
        }),
        { isolationLevel: 'repeatable read', accessMode: 'read only' }
      );
      if (notModified(request, reply, version)) return reply;
      return manifestSchema.parse({ contentVersion: version ?? '', units });
    });

    app.get('/units/:id', async (request, reply) => {
      const { id } = unitParamsSchema.parse(request.params); // ZodError → 400 problem+json

      const { version, found, rows } = await deps.db.transaction(
        async (tx) => ({
          version: await getCurrentContentVersion(tx),
          found: await findUnitById(tx, id),
          rows: await listUnitCards(tx, id),
        }),
        { isolationLevel: 'repeatable read', accessMode: 'read only' }
      );
      if (!found) throw new HttpError(404, 'Unit not found');
      if (notModified(request, reply, version)) return reply;

      return unitContentSchema.parse({
        unit: found,
        cards: rows.map(({ card, entry, kanji }) => ({
          id: card.id,
          kind: card.kind,
          position: card.position,
          entry: entry && {
            id: entry.id,
            script: entry.script,
            reading: entry.reading,
            gloss: entry.gloss,
            pos: entry.pos,
            freqRank: entry.freqRank,
            audioUrl: entry.audioUrl,
            audioUrls: entry.audioUrls,
            noAudioReason: entry.noAudioReason,
            pitchAccent: entry.pitchAccent,
            pitchPattern: entry.pitchPattern,
          },
          kanji: kanji && {
            id: kanji.id,
            glyph: kanji.glyph,
            onReadings: kanji.onReadings,
            kunReadings: kanji.kunReadings,
            gloss: kanji.gloss,
            freqRank: kanji.freqRank,
          },
        })),
      });
    });
    app.get('/texts', async (request, reply) => {
      const { version, texts } = await deps.db.transaction(
        async (tx) => ({
          version: await getCurrentContentVersion(tx),
          texts: await listTexts(tx),
        }),
        { isolationLevel: 'repeatable read', accessMode: 'read only' }
      );
      if (notModified(request, reply, version)) return reply;
      return z.array(textDocDtoSchema).parse(texts);
    });

    app.get('/texts/:id', async (request, reply) => {
      const { id } = unitParamsSchema.parse(request.params);

      const { version, found } = await deps.db.transaction(
        async (tx) => ({
          version: await getCurrentContentVersion(tx),
          found: await findTextById(tx, id),
        }),
        { isolationLevel: 'repeatable read', accessMode: 'read only' }
      );
      if (!found) throw new HttpError(404, 'Text not found');
      if (notModified(request, reply, version)) return reply;
      return textDocDtoSchema.parse(found);
    });
  };
}
