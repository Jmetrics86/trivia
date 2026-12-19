import {
  deleteRoom,
  getQueryParam,
  getRoom,
  normalizeCode,
  readJsonBody,
  sanitizeHostRoom,
  sanitizePublicRoom,
  saveRoom,
  sendJson
} from '../_lib/store.js';

function extractHostToken(req, body = {}) {
  const auth = req.headers?.authorization || req.headers?.Authorization || '';
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  return body.hostToken || getQueryParam(req, 'hostToken') || '';
}

export default async function handler(req, res) {
  const code = normalizeCode(getQueryParam(req, 'code'));
  if (!code) {
    return sendJson(res, 400, { error: 'Room code is required.' });
  }

  if (req.method === 'GET') {
    const token = extractHostToken(req);
    const playerId = getQueryParam(req, 'playerId');
    if (token) {
      const room = await getRoom(code, {
        includePlayers: true,
        includeResponses: true,
        useReadCache: false
      });
      if (!room) {
        return sendJson(res, 404, { error: 'Room not found or expired.' });
      }
      if (token === room.hostToken) {
        return sendJson(res, 200, { room: sanitizeHostRoom(room) });
      }
      return sendJson(res, 200, { room: sanitizePublicRoom(room, playerId) });
    }

    const room = await getRoom(code, {
      includePlayers: false,
      includeResponses: false,
      playerId,
      useReadCache: true
    });
    if (!room) {
      return sendJson(res, 404, { error: 'Room not found or expired.' });
    }
    return sendJson(res, 200, { room: sanitizePublicRoom(room, playerId) });
  }

  if (req.method === 'POST') {
    const room = await getRoom(code, {
      includePlayers: true,
      includeResponses: true,
      useReadCache: false
    });
    if (!room) {
      return sendJson(res, 404, { error: 'Room not found or expired.' });
    }
    try {
      const body = await readJsonBody(req);
      const token = extractHostToken(req, body);
      if (!token || token !== room.hostToken) {
        return sendJson(res, 403, { error: 'Invalid host token.' });
      }

      if (body.action === 'close') {
        await deleteRoom(code);
        return sendJson(res, 200, { ok: true, closed: true });
      }

      const deletedSet = new Set(Array.isArray(body.deletedTeamIds) ? body.deletedTeamIds : []);
      const incomingTeams = Array.isArray(body.teams) ? body.teams : room.teams;
      const incomingIds = new Set(incomingTeams.map((t) => t.id));
      const playerTeamIds = new Set((room.players || []).map((p) => p.teamId));

      // Preserve any newly-joined player teams that haven't synced to host yet unless explicitly deleted.
      const preservedPlayerTeams = (room.teams || []).filter(
        (t) => playerTeamIds.has(t.id) && !incomingIds.has(t.id) && !deletedSet.has(t.id)
      );

      const nextRoundId = body.roundId !== undefined ? body.roundId : room.roundId;
      const roundChanged = nextRoundId !== room.roundId;

      const updated = {
        ...room,
        teams: [...incomingTeams, ...preservedPlayerTeams],
        activeTeamId: body.activeTeamId !== undefined ? body.activeTeamId : room.activeTeamId,
        settings: body.settings && typeof body.settings === 'object' ? body.settings : room.settings,
        currentQuestion: body.currentQuestion !== undefined ? body.currentQuestion : room.currentQuestion,
        choicesShown: body.choicesShown !== undefined ? Boolean(body.choicesShown) : room.choicesShown,
        revealed: body.revealed !== undefined ? Boolean(body.revealed) : room.revealed,
        roundId: nextRoundId,
        scoredRoundId: body.scoredRoundId !== undefined ? body.scoredRoundId : room.scoredRoundId,
        responses: roundChanged ? {} : (room.responses || {})
      };

      const saved = await saveRoom(code, updated);
      return sendJson(res, 200, { ok: true, room: sanitizeHostRoom(saved) });
    } catch (err) {
      return sendJson(res, err.statusCode || 500, { error: err.message || 'Failed to update room.' });
    }
  }

  return sendJson(res, 405, { error: 'Method not allowed.' });
}
