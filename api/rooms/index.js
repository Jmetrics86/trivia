import {
  generateRoomCode,
  getRoom,
  makeToken,
  readJsonBody,
  sanitizeHostRoom,
  saveRoom,
  sendJson
} from '../_lib/store.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed.' });
  }

  try {
    const body = await readJsonBody(req);
    let code = '';
    for (let i = 0; i < 8; i += 1) {
      const candidate = generateRoomCode(5);
      // eslint-disable-next-line no-await-in-loop
      const existing = await getRoom(candidate);
      if (!existing) {
        code = candidate;
        break;
      }
    }
    if (!code) {
      return sendJson(res, 503, { error: 'Could not allocate a unique room code. Try again.' });
    }

    const hostToken = makeToken(18);
    const teams = Array.isArray(body.teams) ? body.teams : [];
    const room = {
      code,
      hostToken,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      roundId: body.roundId || null,
      choicesShown: Boolean(body.choicesShown),
      revealed: Boolean(body.revealed),
      scoredRoundId: body.scoredRoundId || null,
      teams,
      activeTeamId: body.activeTeamId || (teams[0]?.id ?? null),
      settings: body.settings && typeof body.settings === 'object' ? body.settings : {},
      currentQuestion: body.currentQuestion || null,
      players: [],
      responses: {}
    };

    const saved = await saveRoom(code, room);
    return sendJson(res, 201, {
      code: saved.code,
      hostToken,
      room: sanitizeHostRoom(saved)
    });
  } catch (err) {
    return sendJson(res, err.statusCode || 500, { error: err.message || 'Failed to create room.' });
  }
}
