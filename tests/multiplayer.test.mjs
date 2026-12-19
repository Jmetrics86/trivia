import test from 'node:test';
import assert from 'node:assert/strict';

import { createAppServer } from '../dev-server.mjs';
import { deleteRoom, getRoom, saveRoom, saveRoomResponse } from '../api/_lib/store.js';
import { createInitialState, mergeRoomTeams, scoreMultiplayerRound } from '../src/state.js';

test('saveRoomResponse persists responses without clobbering sibling answers', async () => {
  const code = 'TST99';
  const baseRoom = await saveRoom(code, {
    code,
    hostToken: 'host-tok',
    roundId: 'r-1',
    teams: [],
    players: [],
    responses: {}
  });

  try {
    const afterP1 = await saveRoomResponse(code, baseRoom, {
      playerId: 'p1',
      playerName: 'Alpha',
      teamId: 't1',
      choiceIndex: 2,
      answeredAt: '2026-01-01T00:00:01.000Z'
    });
    assert.equal(Object.keys(afterP1.responses).length, 1);

    const afterP2 = await saveRoomResponse(code, afterP1, {
      playerId: 'p2',
      playerName: 'Beta',
      teamId: 't2',
      choiceIndex: 0,
      answeredAt: '2026-01-01T00:00:02.000Z'
    });
    assert.equal(Object.keys(afterP2.responses).length, 2);

    const loaded = await getRoom(code);
    assert.equal(loaded.responses.p1.choiceIndex, 2);
    assert.equal(loaded.responses.p2.choiceIndex, 0);
  } finally {
    await deleteRoom(code);
  }
});

test('mergeRoomTeams adds new player teams without duplicating existing teams', () => {
  const initial = createInitialState();
  const next = mergeRoomTeams(initial, [
    initial.teams[0],
    { id: 'team-p1', name: '6AM Crew', color: '#518D9E', score: 0 }
  ]);
  assert.equal(next.teams.length, initial.teams.length + 1);
  assert.equal(next.teams.at(-1).name, '6AM Crew');
});

test('scoreMultiplayerRound awards points for correct answers and logs outcomes', () => {
  let state = createInitialState();
  state = mergeRoomTeams(state, [
    { id: 'team-a', name: 'Barbell Club', color: '#A8302D', score: 0 },
    { id: 'team-b', name: 'Noon Crew', color: '#212A59', score: 0 }
  ]);

  const question = {
    id: 'q-mp-1',
    category: 'anatomy',
    difficulty: 'medium',
    points: 200,
    question: 'What is the standard weight of a men’s Olympic barbell?',
    choices: ['15 kg', '20 kg', '25 kg', '10 kg'],
    answerIndex: 1
  };

  const { state: scored, summary } = scoreMultiplayerRound(state, {
    question,
    responses: [
      { playerId: 'p1', playerName: 'Alice', teamId: 'team-a', choiceIndex: 1, answeredAt: '2026-01-01T00:00:01Z' },
      { playerId: 'p2', playerName: 'Bob', teamId: 'team-b', choiceIndex: 0, answeredAt: '2026-01-01T00:00:02Z' }
    ]
  });

  assert.equal(summary.totalResponses, 2);
  assert.equal(summary.correctCount, 1);
  assert.equal(summary.wrongCount, 1);
  assert.equal(scored.teams.find((t) => t.id === 'team-a').score, 200);
  assert.equal(scored.teams.find((t) => t.id === 'team-b').score, 0);
  assert.ok(scored.askedIds.includes('q-mp-1'));
});

test('end-to-end multiplayer room lifecycle over HTTP API', async () => {
  const server = createAppServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Health check
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.ok, true);

    // 2. Host creates room
    const createRes = await fetch(`${baseUrl}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        teams: [{ id: 'team-1', name: 'Team Valor', color: '#A8302D', score: 0 }],
        settings: { scoringMode: 'difficulty', wrongPenalty: false }
      })
    });
    assert.equal(createRes.status, 201);
    const { code, hostToken } = await createRes.json();
    assert.ok(code && hostToken);

    // 3. Two players join
    const join1Res = await fetch(`${baseUrl}/api/rooms/${code}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: '6AM Crew', color: '#518D9E' })
    });
    assert.equal(join1Res.status, 200);
    const p1 = await join1Res.json();

    const join2Res = await fetch(`${baseUrl}/api/rooms/${code}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Noon Crew', color: '#B47B2B' })
    });
    assert.equal(join2Res.status, 200);
    const p2 = await join2Res.json();

    // 4. Host pushes a live question (unrevealed)
    const syncRes = await fetch(`${baseUrl}/api/rooms/${code}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${hostToken}`
      },
      body: JSON.stringify({
        action: 'sync',
        roundId: 'round-1',
        choicesShown: true,
        revealed: false,
        currentQuestion: {
          id: 'q1',
          category: 'history',
          difficulty: 'easy',
          points: 100,
          question: 'Where is Iron Valor CrossFit located?',
          choices: ['Miami', 'Delray Beach', 'Tampa', 'Orlando'],
          answerIndex: 1,
          explanation: 'Delray Beach, FL!'
        }
      })
    });
    assert.equal(syncRes.status, 200);

    // 5. Player polls and must NOT see answerIndex or explanation before reveal
    const playerPollRes = await fetch(`${baseUrl}/api/rooms/${code}?playerId=${p1.playerId}`);
    assert.equal(playerPollRes.status, 200);
    const { room: publicRoom } = await playerPollRes.json();
    assert.equal(publicRoom.currentQuestion.answerIndex, undefined);
    assert.equal(publicRoom.currentQuestion.explanation, undefined);
    assert.equal(publicRoom.currentQuestion.choices.length, 4);

    // 6. Players submit answers
    const ans1 = await fetch(`${baseUrl}/api/rooms/${code}/answer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        playerId: p1.playerId,
        playerToken: p1.playerToken,
        choiceIndex: 1,
        roundId: 'round-1'
      })
    });
    assert.equal(ans1.status, 200);

    const ans2 = await fetch(`${baseUrl}/api/rooms/${code}/answer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        playerId: p2.playerId,
        playerToken: p2.playerToken,
        choiceIndex: 0,
        roundId: 'round-1'
      })
    });
    assert.equal(ans2.status, 200);

    // 7. Host polls and sees both responses
    const hostPollRes = await fetch(`${baseUrl}/api/rooms/${code}`, {
      headers: { Authorization: `Bearer ${hostToken}` }
    });
    const { room: hostRoom } = await hostPollRes.json();
    assert.equal(hostRoom.responses.length, 2);

    // 8. Host reveals answer -> player now sees answerIndex & explanation
    await fetch(`${baseUrl}/api/rooms/${code}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${hostToken}`
      },
      body: JSON.stringify({ action: 'sync', revealed: true })
    });

    const revealedPoll = await fetch(`${baseUrl}/api/rooms/${code}?playerId=${p1.playerId}`);
    const { room: revealedRoom } = await revealedPoll.json();
    assert.equal(revealedRoom.currentQuestion.answerIndex, 1);
    assert.equal(revealedRoom.currentQuestion.explanation, 'Delray Beach, FL!');

    // 9. Host closes room
    const closeRes = await fetch(`${baseUrl}/api/rooms/${code}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${hostToken}`
      },
      body: JSON.stringify({ action: 'close' })
    });
    assert.equal(closeRes.status, 200);

    const afterClose = await fetch(`${baseUrl}/api/rooms/${code}`);
    assert.equal(afterClose.status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('handles 30 concurrent player joins and 30 concurrent answers with zero drops', async () => {
  const server = createAppServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const createRes = await fetch(`${baseUrl}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        teams: [{ id: 'team-host', name: 'Host Team', color: '#A8302D', score: 0 }],
        settings: { scoringMode: 'difficulty', wrongPenalty: false }
      })
    });
    assert.equal(createRes.status, 201);
    const { code, hostToken } = await createRes.json();

    // 30 simultaneous joins
    const joins = await Promise.all(
      Array.from({ length: 30 }, (_, i) =>
        fetch(`${baseUrl}/api/rooms/${code}/join`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: `Athlete ${i + 1}`, color: '#518D9E' })
        }).then(async (res) => {
          assert.equal(res.status, 200);
          return res.json();
        })
      )
    );
    assert.equal(joins.length, 30);

    // Host polls and sees all 30 players
    const hostAfterJoin = await fetch(`${baseUrl}/api/rooms/${code}`, {
      headers: { Authorization: `Bearer ${hostToken}` }
    }).then((r) => r.json());
    assert.equal(hostAfterJoin.room.players.length, 30);

    // Host pushes a question
    const syncRes = await fetch(`${baseUrl}/api/rooms/${code}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${hostToken}`
      },
      body: JSON.stringify({
        action: 'sync',
        roundId: 'round-30',
        choicesShown: true,
        revealed: false,
        currentQuestion: {
          id: 'q-30',
          category: 'food',
          difficulty: 'easy',
          points: 100,
          question: 'How many kcal per gram of fat?',
          choices: ['4', '6', '7', '9'],
          answerIndex: 3,
          explanation: 'Fat provides 9 kcal/g.'
        }
      })
    });
    assert.equal(syncRes.status, 200);

    // 30 simultaneous answers
    const answers = await Promise.all(
      joins.map((p, i) =>
        fetch(`${baseUrl}/api/rooms/${code}/answer`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            playerId: p.playerId,
            playerToken: p.playerToken,
            choiceIndex: i % 4,
            roundId: 'round-30'
          })
        }).then(async (res) => {
          assert.equal(res.status, 200);
          return res.json();
        })
      )
    );
    assert.equal(answers.length, 30);

    // Host sees all 30 answers
    const hostAfterAns = await fetch(`${baseUrl}/api/rooms/${code}`, {
      headers: { Authorization: `Bearer ${hostToken}` }
    }).then((r) => r.json());
    assert.equal(hostAfterAns.room.responses.length, 30);

    // Player poll before reveal only reveals their own choiceIndex
    const samplePlayer = joins[7];
    const playerPoll = await fetch(`${baseUrl}/api/rooms/${code}?playerId=${samplePlayer.playerId}`)
      .then((r) => r.json());
    assert.equal(playerPoll.room.currentQuestion.answerIndex, undefined);
    const leakedOthers = playerPoll.room.responses.filter(
      (r) => r.playerId !== samplePlayer.playerId && r.choiceIndex !== undefined
    );
    assert.equal(leakedOthers.length, 0);
    const ownResp = playerPoll.room.responses.find((r) => r.playerId === samplePlayer.playerId);
    assert.equal(ownResp.choiceIndex, 7 % 4);

    // Clean up
    await fetch(`${baseUrl}/api/rooms/${code}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${hostToken}`
      },
      body: JSON.stringify({ action: 'close' })
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

