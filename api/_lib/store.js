import crypto from 'node:crypto';
import { del, get, list, put } from '@vercel/blob';

const ROOM_TTL_SECONDS = 60 * 60 * 12; // 12 hours
const ROOM_READ_CACHE_MS = 1500;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function getMemoryStore() {
  if (!globalThis.__ivcfRoomStore) {
    globalThis.__ivcfRoomStore = new Map();
  }
  return globalThis.__ivcfRoomStore;
}

function getBlobReadCache() {
  if (!globalThis.__ivcfBlobReadCache) {
    globalThis.__ivcfBlobReadCache = new Map();
  }
  return globalThis.__ivcfBlobReadCache;
}

function getRedisConfig() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) {
    return { url: url.replace(/\/+$/, ''), token };
  }
  return null;
}

function hasBlobConfig() {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

export function getStorageMode() {
  if (getRedisConfig()) return 'redis';
  if (hasBlobConfig()) return 'blob';
  return 'memory';
}

async function redisCommand(args) {
  const cfg = getRedisConfig();
  if (!cfg) {
    throw new Error('Redis is not configured.');
  }
  const res = await fetch(cfg.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(args)
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Redis error (${res.status}): ${text}`);
  }
  const data = await res.json();
  if (data.error) {
    throw new Error(`Redis command error: ${data.error}`);
  }
  return data.result;
}

function roomKey(code) {
  return `ivcf:room:${normalizeCode(code)}`;
}

function roomPlayersKey(code) {
  return `ivcf:room:${normalizeCode(code)}:players`;
}

function roomResponsesKey(code, roundId) {
  return `ivcf:room:${normalizeCode(code)}:resp:${safeSegment(roundId)}`;
}

function safeSegment(value) {
  return String(value || '')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 64);
}

function parseRedisJson(raw) {
  if (!raw) return null;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function parseRedisHash(raw) {
  const values = [];
  if (Array.isArray(raw)) {
    for (let i = 1; i < raw.length; i += 2) {
      const parsed = parseRedisJson(raw[i]);
      if (parsed) values.push(parsed);
    }
  } else if (raw && typeof raw === 'object') {
    for (const val of Object.values(raw)) {
      const parsed = parseRedisJson(val);
      if (parsed) values.push(parsed);
    }
  }
  return values;
}

function mergePlayerRecords(room, playerRecords) {
  const playersById = new Map(
    (Array.isArray(room.players) ? room.players : [])
      .filter((p) => p && typeof p.id === 'string')
      .map((p) => [p.id, p])
  );
  const existingTeamIds = new Set(
    (Array.isArray(room.teams) ? room.teams : [])
      .filter((t) => t && t.id)
      .map((t) => t.id)
  );
  for (const rec of playerRecords) {
    if (rec && rec.player && typeof rec.player.id === 'string') {
      playersById.set(rec.player.id, rec.player);
    }
    if (rec && rec.team && typeof rec.team.id === 'string' && !existingTeamIds.has(rec.team.id)) {
      room.teams.push(rec.team);
      existingTeamIds.add(rec.team.id);
    }
  }
  room.players = Array.from(playersById.values());
}

function roomBlobPath(code) {
  return `rooms/${normalizeCode(code)}.json`;
}

function playerBlobPrefix(code) {
  return `rooms/${normalizeCode(code)}/players/`;
}

function playerBlobPath(code, playerId) {
  return `${playerBlobPrefix(code)}${safeSegment(playerId)}.json`;
}

function responseBlobPrefix(code, roundId) {
  return `rooms/${normalizeCode(code)}/resp/${safeSegment(roundId)}/`;
}

function responseBlobPath(code, roundId, playerId) {
  return `${responseBlobPrefix(code, roundId)}${safeSegment(playerId)}.json`;
}

function isBlobNotFound(err) {
  if (!err) return false;
  return (
    err.name === 'BlobNotFoundError' ||
    err.code === 'not_found' ||
    /not found/i.test(String(err.message || ''))
  );
}

async function readPrivateJsonBlob(pathnameOrUrl) {
  try {
    const result = await get(pathnameOrUrl, { access: 'private', useCache: false });
    if (!result || result.statusCode !== 200 || !result.stream) return null;
    const text = await new Response(result.stream).text();
    return text ? JSON.parse(text) : null;
  } catch (err) {
    if (isBlobNotFound(err)) return null;
    throw err;
  }
}

async function writePrivateJsonBlob(pathname, value) {
  await put(pathname, JSON.stringify(value), {
    access: 'private',
    allowOverwrite: true,
    addRandomSuffix: false,
    cacheControlMaxAge: 0,
    contentType: 'application/json'
  });
}

async function listAllBlobs(prefix) {
  const blobs = [];
  let cursor;
  do {
    // eslint-disable-next-line no-await-in-loop
    const page = await list({ prefix, cursor, limit: 1000 });
    if (Array.isArray(page.blobs)) {
      blobs.push(...page.blobs);
    }
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return blobs;
}

export function normalizeCode(code) {
  return String(code || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
}

export function makeToken(bytes = 16) {
  return crypto.randomBytes(bytes).toString('hex');
}

export function generateRoomCode(length = 5) {
  let code = '';
  for (let i = 0; i < length; i += 1) {
    code += CODE_ALPHABET[crypto.randomInt(0, CODE_ALPHABET.length)];
  }
  return code;
}

export async function getRoom(code, options = {}) {
  const {
    includePlayers = true,
    includeResponses = true,
    playerId = null,
    useReadCache = false
  } = options;
  const clean = normalizeCode(code);
  if (!clean) return null;

  const mode = getStorageMode();

  if (mode === 'redis') {
    const raw = await redisCommand(['GET', roomKey(clean)]);
    const parsed = parseRedisJson(raw);
    if (!parsed) return null;

    const room = { ...parsed };
    room.players = Array.isArray(room.players) ? [...room.players] : [];
    room.teams = Array.isArray(room.teams) ? [...room.teams] : [];

    if (includePlayers) {
      const playersRaw = await redisCommand(['HGETALL', roomPlayersKey(clean)]);
      const playerRecords = parseRedisHash(playersRaw);
      if (playerRecords.length > 0) {
        mergePlayerRecords(room, playerRecords);
      }
    }

    const responses = {};
    if (includeResponses) {
      if (room.currentQuestion && room.roundId) {
        const respRaw = await redisCommand(['HGETALL', roomResponsesKey(clean, room.roundId)]);
        for (const rec of parseRedisHash(respRaw)) {
          if (rec && typeof rec.playerId === 'string') {
            responses[rec.playerId] = rec;
          }
        }
      }
    } else if (playerId && room.roundId) {
      const safePid = safeSegment(playerId);
      if (safePid) {
        const ownRaw = await redisCommand(['HGET', roomResponsesKey(clean, room.roundId), safePid]);
        const ownResp = parseRedisJson(ownRaw);
        if (ownResp && typeof ownResp.playerId === 'string') {
          responses[ownResp.playerId] = ownResp;
        }
      }
    }

    room.responses = responses;
    return room;
  }

  if (mode === 'blob') {
    const cache = getBlobReadCache();
    let entry = null;
    if (useReadCache) {
      const cached = cache.get(clean);
      if (cached && Date.now() - cached.cachedAt < ROOM_READ_CACHE_MS) {
        entry = cached.entry;
      }
    }
    if (!entry) {
      entry = await readPrivateJsonBlob(roomBlobPath(clean));
      if (entry) {
        cache.set(clean, { entry, cachedAt: Date.now() });
      } else {
        cache.delete(clean);
      }
    }

    if (!entry || !entry.data) return null;
    if (entry.expiresAt && entry.expiresAt <= Date.now()) {
      await deleteRoom(clean).catch(() => {});
      return null;
    }

    const room = { ...entry.data };
    room.players = Array.isArray(room.players) ? [...room.players] : [];
    room.teams = Array.isArray(room.teams) ? [...room.teams] : [];

    if (includePlayers) {
      const playerBlobs = await listAllBlobs(playerBlobPrefix(clean));
      if (playerBlobs.length > 0) {
        const playerRecords = await Promise.all(
          playerBlobs.map((b) => readPrivateJsonBlob(b.pathname).catch(() => null))
        );
        mergePlayerRecords(room, playerRecords);
      }
    }

    const responses = {};
    if (includeResponses) {
      if (room.currentQuestion && room.roundId) {
        const respBlobs = await listAllBlobs(responseBlobPrefix(clean, room.roundId));
        if (respBlobs.length > 0) {
          const records = await Promise.all(
            respBlobs.map((b) => readPrivateJsonBlob(b.pathname).catch(() => null))
          );
          for (const rec of records) {
            if (rec && typeof rec.playerId === 'string') {
              responses[rec.playerId] = rec;
            }
          }
        }
      }
    } else if (playerId && room.roundId) {
      const safePid = safeSegment(playerId);
      if (safePid) {
        const ownResp = await readPrivateJsonBlob(responseBlobPath(clean, room.roundId, safePid)).catch(() => null);
        if (ownResp && typeof ownResp.playerId === 'string') {
          responses[ownResp.playerId] = ownResp;
        }
      }
    }

    room.responses = responses;
    return room;
  }

  const store = getMemoryStore();
  const entry = store.get(clean);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    store.delete(clean);
    return null;
  }
  return entry.data;
}

export async function saveRoom(code, room) {
  const clean = normalizeCode(code);
  if (!clean) throw new Error('Invalid room code.');
  const updated = {
    ...room,
    code: clean,
    updatedAt: new Date().toISOString()
  };

  const mode = getStorageMode();

  if (mode === 'redis') {
    // Store responses in a separate Redis hash so host syncs never overwrite in-flight player answers.
    const { responses = {}, ...roomWithoutResponses } = updated;
    await redisCommand([
      'SETEX',
      roomKey(clean),
      ROOM_TTL_SECONDS,
      JSON.stringify({ ...roomWithoutResponses, responses: {} })
    ]);
    return {
      ...updated,
      responses: responses && typeof responses === 'object' ? responses : {}
    };
  }

  if (mode === 'blob') {
    getBlobReadCache().delete(clean);
    // Store responses as individual blobs so concurrent player answers and host syncs never clobber each other.
    const { responses = {}, ...roomWithoutResponses } = updated;
    await writePrivateJsonBlob(roomBlobPath(clean), {
      data: { ...roomWithoutResponses, responses: {} },
      expiresAt: Date.now() + ROOM_TTL_SECONDS * 1000
    });
    return {
      ...updated,
      responses: responses && typeof responses === 'object' ? responses : {}
    };
  }

  const store = getMemoryStore();
  store.set(clean, {
    data: updated,
    expiresAt: Date.now() + ROOM_TTL_SECONDS * 1000
  });
  return updated;
}

/** Look up a single player record without listing all players in Redis/Blob mode. */
export async function getRoomPlayer(code, playerId, fallbackRoom = null) {
  const clean = normalizeCode(code);
  const safePid = safeSegment(playerId);
  const fallback = (fallbackRoom?.players || []).find((p) => p && p.id === playerId) || null;
  if (!clean || !safePid) return fallback;

  const mode = getStorageMode();

  if (mode === 'redis') {
    const raw = await redisCommand(['HGET', roomPlayersKey(clean), safePid]);
    const rec = parseRedisJson(raw);
    if (rec && rec.player && rec.player.id === playerId) {
      return rec.player;
    }
    return fallback;
  }

  if (mode === 'blob') {
    const rec = await readPrivateJsonBlob(playerBlobPath(clean, safePid)).catch(() => null);
    if (rec && rec.player && rec.player.id === playerId) {
      return rec.player;
    }
    return fallback;
  }

  return fallback;
}

/** Persist a single player join safely without clobbering concurrent joins or room state. */
export async function saveRoomPlayer(code, room, { player, team }) {
  const clean = normalizeCode(code);
  if (!clean) throw new Error('Invalid room code.');
  if (!player || typeof player.id !== 'string') {
    throw new Error('Invalid player payload.');
  }

  const existingTeams = Array.isArray(room.teams) ? room.teams : [];
  const nextTeams =
    team && !existingTeams.some((t) => t && t.id === team.id)
      ? [...existingTeams, team]
      : existingTeams;
  const existingPlayers = Array.isArray(room.players) ? room.players : [];
  const nextPlayers = existingPlayers.some((p) => p && p.id === player.id)
    ? existingPlayers
    : [...existingPlayers, player];
  const nextActiveTeamId = room.activeTeamId || team?.id || null;

  const mode = getStorageMode();

  if (mode === 'redis') {
    const pKey = roomPlayersKey(clean);
    await redisCommand(['HSET', pKey, safeSegment(player.id), JSON.stringify({ player, team: team || null })]);
    await redisCommand(['EXPIRE', pKey, ROOM_TTL_SECONDS]);
    return {
      ...room,
      teams: nextTeams,
      activeTeamId: nextActiveTeamId,
      players: nextPlayers
    };
  }

  if (mode === 'blob') {
    await writePrivateJsonBlob(playerBlobPath(clean, player.id), { player, team: team || null });
    return {
      ...room,
      teams: nextTeams,
      activeTeamId: nextActiveTeamId,
      players: nextPlayers
    };
  }

  return saveRoom(clean, {
    ...room,
    teams: nextTeams,
    activeTeamId: nextActiveTeamId,
    players: nextPlayers
  });
}

/** Persist a single player response safely without overwriting other players' answers or room metadata. */
export async function saveRoomResponse(code, room, response) {
  const clean = normalizeCode(code);
  if (!clean) throw new Error('Invalid room code.');
  if (!response || typeof response.playerId !== 'string') {
    throw new Error('Invalid response payload.');
  }

  const nextResponses = {
    ...(room.responses && typeof room.responses === 'object' ? room.responses : {}),
    [response.playerId]: response
  };

  const mode = getStorageMode();

  if (mode === 'redis') {
    if (!room.roundId) throw new Error('No active round.');
    const rKey = roomResponsesKey(clean, room.roundId);
    await redisCommand(['HSET', rKey, safeSegment(response.playerId), JSON.stringify(response)]);
    await redisCommand(['EXPIRE', rKey, ROOM_TTL_SECONDS]);
    return {
      ...room,
      responses: nextResponses
    };
  }

  if (mode === 'blob') {
    if (!room.roundId) throw new Error('No active round.');
    await writePrivateJsonBlob(responseBlobPath(clean, room.roundId, response.playerId), response);
    return {
      ...room,
      responses: nextResponses
    };
  }

  return saveRoom(clean, {
    ...room,
    responses: nextResponses
  });
}

export async function deleteRoom(code) {
  const clean = normalizeCode(code);
  if (!clean) return false;

  getBlobReadCache().delete(clean);
  const mode = getStorageMode();

  if (mode === 'redis') {
    const raw = await redisCommand(['GET', roomKey(clean)]).catch(() => null);
    const parsed = parseRedisJson(raw);
    const keys = [roomKey(clean), roomPlayersKey(clean)];
    if (parsed && parsed.roundId) {
      keys.push(roomResponsesKey(clean, parsed.roundId));
    }
    await redisCommand(['DEL', ...keys]);
    return true;
  }

  if (mode === 'blob') {
    const exactRoom = roomBlobPath(clean);
    const respFolder = `rooms/${clean}/`;
    const blobs = await listAllBlobs(`rooms/${clean}`);
    const targets = blobs
      .filter((b) => b.pathname === exactRoom || b.pathname.startsWith(respFolder))
      .map((b) => b.pathname);
    if (targets.length === 0) return false;
    await del(targets);
    return true;
  }

  return getMemoryStore().delete(clean);
}

/** Strip host/player secrets and hide answerIndex from players until the host reveals it. */
export function sanitizePublicRoom(room, playerId = null) {
  if (!room) return null;
  const revealed = Boolean(room.revealed);

  let publicQuestion = null;
  if (room.currentQuestion) {
    publicQuestion = {
      id: room.currentQuestion.id,
      category: room.currentQuestion.category,
      difficulty: room.currentQuestion.difficulty,
      points: room.currentQuestion.points,
      question: room.currentQuestion.question,
      choices: room.choicesShown ? room.currentQuestion.choices : [],
      ...(revealed
        ? {
            answerIndex: room.currentQuestion.answerIndex,
            explanation: room.currentQuestion.explanation || ''
          }
        : {})
    };
  }

  const players = Array.isArray(room.players)
    ? room.players.map((p) => ({
        id: p.id,
        name: p.name,
        teamId: p.teamId,
        color: p.color,
        joinedAt: p.joinedAt
      }))
    : [];

  const responsesObj = room.responses && typeof room.responses === 'object' ? room.responses : {};
  const responseSummary = Object.values(responsesObj).map((r) => ({
    playerId: r.playerId,
    playerName: r.playerName,
    teamId: r.teamId,
    answeredAt: r.answeredAt,
    ...(revealed || r.playerId === playerId ? { choiceIndex: r.choiceIndex } : {})
  }));

  return {
    code: room.code,
    createdAt: room.createdAt,
    updatedAt: room.updatedAt,
    roundId: room.roundId || null,
    choicesShown: Boolean(room.choicesShown),
    revealed,
    scoredRoundId: room.scoredRoundId || null,
    teams: Array.isArray(room.teams) ? room.teams : [],
    activeTeamId: room.activeTeamId || null,
    settings: room.settings || {},
    currentQuestion: publicQuestion,
    players,
    responses: responseSummary
  };
}

/** Host view includes full responses (so host can see who answered) without leaking tokens. */
export function sanitizeHostRoom(room) {
  if (!room) return null;
  const base = sanitizePublicRoom(room, '__host__');
  const responsesObj = room.responses && typeof room.responses === 'object' ? room.responses : {};
  return {
    ...base,
    currentQuestion: room.currentQuestion || null,
    responses: Object.values(responsesObj)
  };
}

export function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.end(JSON.stringify(payload));
}

export async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') {
    return req.body;
  }
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    const err = new Error('Invalid JSON request body.');
    err.statusCode = 400;
    throw err;
  }
}

export function getQueryParam(req, name) {
  if (req.query && req.query[name] !== undefined) {
    return req.query[name];
  }
  try {
    const url = new URL(req.url || '/', 'http://localhost');
    return url.searchParams.get(name);
  } catch {
    return null;
  }
}
