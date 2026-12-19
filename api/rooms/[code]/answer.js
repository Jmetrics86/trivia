import {
  getQueryParam,
  getRoom,
  getRoomPlayer,
  normalizeCode,
  readJsonBody,
  sanitizePublicRoom,
  saveRoomResponse,
  sendJson
} from '../../_lib/store.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed.' });
  }

  const code = normalizeCode(getQueryParam(req, 'code'));
  if (!code) {
    return sendJson(res, 400, { error: 'Room code is required.' });
  }

  try {
    const body = await readJsonBody(req);
    const { playerId, playerToken, choiceIndex, roundId } = body;

    const room = await getRoom(code, {
      includePlayers: false,
      includeResponses: false,
      playerId,
      useReadCache: false
    });
    if (!room) {
      return sendJson(res, 404, { error: 'Room not found or expired.' });
    }

    const player = await getRoomPlayer(code, playerId, room);
    if (!player || player.playerToken !== playerToken) {
      return sendJson(res, 403, { error: 'Invalid player session. Please rejoin the room.' });
    }

    if (!room.currentQuestion || !room.roundId) {
      return sendJson(res, 409, { error: 'No active question right now.' });
    }
    if (roundId && roundId !== room.roundId) {
      return sendJson(res, 409, { error: 'This question round has already moved on.' });
    }
    if (room.revealed) {
      return sendJson(res, 409, { error: 'Answer has already been revealed.' });
    }
    if (!room.choicesShown) {
      return sendJson(res, 409, { error: 'Host has not opened choices yet.' });
    }

    const idx = Number(choiceIndex);
    if (!Number.isInteger(idx) || idx < 0 || idx > 3) {
      return sendJson(res, 400, { error: 'Invalid choice index.' });
    }

    const responses = room.responses && typeof room.responses === 'object' ? room.responses : {};
    if (responses[player.id]) {
      return sendJson(res, 200, {
        ok: true,
        alreadyLocked: true,
        room: sanitizePublicRoom(room, player.id)
      });
    }

    const responseEntry = {
      playerId: player.id,
      playerName: player.name,
      teamId: player.teamId,
      choiceIndex: idx,
      answeredAt: new Date().toISOString()
    };

    const saved = await saveRoomResponse(code, room, responseEntry);

    return sendJson(res, 200, {
      ok: true,
      room: sanitizePublicRoom(saved, player.id)
    });
  } catch (err) {
    return sendJson(res, err.statusCode || 500, { error: err.message || 'Failed to submit answer.' });
  }
}
