import {
  getQueryParam,
  getRoom,
  getRoomPlayer,
  makeToken,
  normalizeCode,
  readJsonBody,
  sanitizePublicRoom,
  saveRoomPlayer,
  sendJson
} from '../../_lib/store.js';

const DEFAULT_COLORS = ['#A8302D', '#212A59', '#518D9E', '#B47B2B', '#2F6F5E', '#4B5568'];

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed.' });
  }

  const code = normalizeCode(getQueryParam(req, 'code'));
  if (!code) {
    return sendJson(res, 400, { error: 'Room code is required.' });
  }

  const room = await getRoom(code, {
    includePlayers: false,
    includeResponses: false,
    useReadCache: false
  });
  if (!room) {
    return sendJson(res, 404, { error: 'Room not found. Check the code with your host.' });
  }

  try {
    const body = await readJsonBody(req);
    const cleanName = String(body.name || '').trim().slice(0, 32);
    if (!cleanName) {
      return sendJson(res, 400, { error: 'Enter your name or team name to join.' });
    }

    const teams = Array.isArray(room.teams) ? [...room.teams] : [];

    // Reconnect existing player if matching playerToken is provided
    if (body.playerId && body.playerToken) {
      const existingPlayer = await getRoomPlayer(code, body.playerId, room);
      if (existingPlayer && existingPlayer.playerToken === body.playerToken) {
        return sendJson(res, 200, {
          playerId: existingPlayer.id,
          playerToken: existingPlayer.playerToken,
          teamId: existingPlayer.teamId,
          room: sanitizePublicRoom(room, existingPlayer.id)
        });
      }
    }

    let targetTeam = null;
    if (body.teamId) {
      targetTeam = teams.find((t) => t.id === body.teamId) || null;
    }
    if (!targetTeam) {
      targetTeam = teams.find((t) => t.name.toLowerCase() === cleanName.toLowerCase()) || null;
    }

    const chosenColor =
      typeof body.color === 'string' && body.color.startsWith('#')
        ? body.color
        : DEFAULT_COLORS[teams.length % DEFAULT_COLORS.length];

    if (!targetTeam) {
      targetTeam = {
        id: `team-${Date.now().toString(36)}-${makeToken(3)}`,
        name: cleanName,
        color: chosenColor,
        score: 0
      };
    }

    const playerId = `player-${Date.now().toString(36)}-${makeToken(3)}`;
    const playerToken = makeToken(16);
    const newPlayer = {
      id: playerId,
      playerToken,
      name: cleanName,
      teamId: targetTeam.id,
      color: targetTeam.color,
      joinedAt: new Date().toISOString()
    };

    const saved = await saveRoomPlayer(code, room, {
      player: newPlayer,
      team: targetTeam
    });

    return sendJson(res, 200, {
      playerId,
      playerToken,
      teamId: targetTeam.id,
      room: sanitizePublicRoom(saved, playerId)
    });
  } catch (err) {
    return sendJson(res, err.statusCode || 500, { error: err.message || 'Failed to join room.' });
  }
}
