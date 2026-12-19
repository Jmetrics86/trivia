import {
  DIFFICULTY_LABELS,
  DIFFICULTY_POINTS,
  TEAM_COLORS,
  addCustomQuestion,
  addTeam,
  adjustTeamScore,
  clearLogs,
  createInitialState,
  deleteCustomQuestion,
  deleteTeam,
  exportBackup,
  getAllQuestions,
  getAvailableQuestions,
  getQuestionPoints,
  getTeamCategoryScores,
  importBackup,
  loadState,
  logsToCsv,
  makeId,
  mergeRoomTeams,
  pullRandomQuestion,
  recordQuestionOutcome,
  renameTeam,
  resetDeck,
  resetScores,
  saveState,
  scoreMultiplayerRound,
  setActiveTeam
} from './state.js';
import {
  clearHostSession,
  clearPlayerSession,
  closeHostRoom,
  createRoom,
  fetchRoom,
  joinRoom,
  loadHostSession,
  loadPlayerSession,
  saveHostSession,
  savePlayerSession,
  submitPlayerAnswer,
  syncHostRoom
} from './multiplayer.js';

const ICONS = {
  all: '<svg class="cat-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm0 18a8 8 0 1 1 8-8 8 8 0 0 1-8 8zm0-13a5 5 0 1 0 5 5 5 5 0 0 0-5-5zm0 8a3 3 0 1 1 3-3 3 3 0 0 1-3 3z"/></svg>',
  history: '<svg class="cat-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10v7h3v-7H4zm6 0v7h3v-7h-3zM2 22h19v-3H2v3zm14-12v7h3v-7h-3zm-4.5-9L2 6v2h19V6l-9.5-5z"/></svg>',
  anatomy: '<svg class="cat-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.57 14.86 22 13.43 20.57 12 17 15.57 8.43 7 12 3.43 10.57 2 9.14 3.43 7.71 2 5.57 4.14 4.14 2.71 2.71 4.14l1.43 1.43L2 7.71l1.43 1.43L2 10.57 3.43 12 7 8.43 15.57 17 12 20.57 13.43 22l1.43-1.43L16.29 22l2.14-2.14 1.43 1.43 1.43-1.43-1.43-1.43L22 16.29z"/></svg>',
  music: '<svg class="cat-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z"/></svg>',
  food: '<svg class="cat-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M11 9H9V2H7v7H5V2H3v7c0 2.12 1.66 3.84 3.75 3.97V22h2.5v-9.03C11.34 12.84 13 11.12 13 9V2h-2v7zm5-3v8h2.5v8H21V2c-2.76 0-5 2.24-5 4z"/></svg>',
  ready: '<svg class="empty-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.57 14.86 22 13.43 20.57 12 17 15.57 8.43 7 12 3.43 10.57 2 9.14 3.43 7.71 2 5.57 4.14 4.14 2.71 2.71 4.14l1.43 1.43L2 7.71l1.43 1.43L2 10.57 3.43 12 7 8.43 15.57 17 12 20.57 13.43 22l1.43-1.43L16.29 22l2.14-2.14 1.43 1.43 1.43-1.43-1.43-1.43L22 16.29z"/></svg>',
  done: '<svg class="empty-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M14.4 6 14 4H5v17h2v-7h5.6l.4 2h7V6z"/></svg>'
};

const CATEGORY_META = {
  history: { label: 'History', icon: ICONS.history },
  anatomy: { label: 'Anatomy & Gear', fullLabel: 'Anatomy & Equipment', icon: ICONS.anatomy },
  music: { label: 'Music', icon: ICONS.music },
  food: { label: 'Food', icon: ICONS.food }
};

const LOG_TYPE_META = {
  correct: { label: '✓ Correct', cls: 'badge-log-correct' },
  wrong: { label: '✕ Wrong', cls: 'badge-log-wrong' },
  manual: { label: '± Score Edit', cls: 'badge-log-manual' },
  skip: { label: 'Skipped', cls: 'badge-log-skip' },
  system: { label: 'System', cls: 'badge-log-system' }
};

const CHOICE_LETTERS = ['A', 'B', 'C', 'D'];

let baseCategories = [];
let baseQuestions = [];
let state = loadState();

const ui = {
  activeTab: 'play',
  selectedCategory: 'all',
  selectedDifficulty: 'all',
  filtersExpandedWhileActive: false,
  selectedTeamColor: TEAM_COLORS[state.teams.length % TEAM_COLORS.length].hex,
  awardTargetTeamId: state.activeTeamId,
  missedTeamIds: [],
  revealed: false,
  choicesShown: state.settings.showChoicesByDefault,
  pickedChoiceIndex: null,
  lastPulledId: null,
  logTeamFilter: 'all',
  logTypeFilter: 'all',
  toastTimer: null,
  sheetResolve: null
};

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function getCategoryLabel(catId, short = false) {
  const meta = CATEGORY_META[catId];
  if (!meta) return catId;
  return short ? meta.label : (meta.fullLabel || meta.label);
}

function getLeaderTeamId() {
  if (state.teams.length === 0) return null;
  const maxScore = Math.max(...state.teams.map((t) => t.score));
  if (maxScore <= 0) return null;
  const leaders = state.teams.filter((t) => t.score === maxScore);
  return leaders.length === 1 ? leaders[0].id : null;
}

function getTeamRankMap() {
  const sorted = [...state.teams].sort((a, b) => b.score - a.score);
  const rankMap = new Map();
  let currentRank = 1;
  sorted.forEach((team, idx) => {
    if (idx > 0 && team.score < sorted[idx - 1].score) {
      currentRank = idx + 1;
    }
    rankMap.set(team.id, currentRank);
  });
  return rankMap;
}

const mp = {
  mode: 'host', // 'host' | 'player'
  playerLocked: false,
  host: {
    code: null,
    hostToken: null,
    players: [],
    responses: [],
    roundId: null,
    scoredRoundId: null,
    deletedTeamIds: [],
    pollTimer: null
  },
  player: {
    code: '',
    playerId: null,
    playerToken: null,
    teamId: null,
    name: '',
    room: null,
    joinCodeInput: '',
    joinNameInput: '',
    joinColor: TEAM_COLORS[0].hex,
    submitting: false,
    pollTimer: null
  }
};

function getHostSyncPayload() {
  const q = getCurrentQuestion();
  return {
    teams: state.teams,
    activeTeamId: state.activeTeamId,
    settings: state.settings,
    currentQuestion: q
      ? {
          id: q.id,
          category: q.category,
          difficulty: q.difficulty,
          points: getQuestionPoints(q, state.settings),
          question: q.question,
          choices: q.choices,
          answerIndex: q.answerIndex,
          explanation: q.explanation || ''
        }
      : null,
    choicesShown: Boolean(ui.choicesShown),
    revealed: Boolean(ui.revealed),
    roundId: mp.host.roundId,
    scoredRoundId: mp.host.scoredRoundId,
    deletedTeamIds: mp.host.deletedTeamIds
  };
}

async function syncHostToRoom() {
  if (!mp.host.code || !mp.host.hostToken) return;
  try {
    const res = await syncHostRoom(mp.host.code, mp.host.hostToken, getHostSyncPayload());
    if (res.room) {
      mp.host.players = res.room.players || [];
      mp.host.responses = res.room.responses || [];
      mp.host.deletedTeamIds = [];
    }
  } catch (err) {
    if (err.status === 404 || err.status === 403) {
      stopHostRoomLocal();
      showToast('Live room expired or closed.');
    }
  }
}

function stopHostPolling() {
  if (mp.host.pollTimer) {
    clearInterval(mp.host.pollTimer);
    mp.host.pollTimer = null;
  }
}

function stopHostRoomLocal() {
  stopHostPolling();
  mp.host.code = null;
  mp.host.hostToken = null;
  mp.host.players = [];
  mp.host.responses = [];
  mp.host.roundId = null;
  mp.host.scoredRoundId = null;
  mp.host.deletedTeamIds = [];
  mp.host.pollInFlight = false;
  clearHostSession();
  renderAll();
}

function finalizeLiveRound(question, { auto = false } = {}) {
  if (!mp.host.code || !question || !mp.host.roundId) return false;
  if (mp.host.scoredRoundId === mp.host.roundId) return false;
  ui.choicesShown = true;
  ui.revealed = true;
  mp.host.scoredRoundId = mp.host.roundId;
  const { state: next, summary } = scoreMultiplayerRound(state, {
    question,
    responses: mp.host.responses
  });
  commitState(next);
  const prefix = auto
    ? `All ${mp.host.players.length} answered! Auto-scored`
    : 'Scored';
  showToast(
    `${prefix} ${summary.totalResponses} team(s): ${summary.correctCount} right, ${summary.wrongCount} wrong.`
  );
  return true;
}

function maybeAutoScoreLiveRound() {
  if (!state.settings.autoRevealWhenAllAnswered) return false;
  if (!mp.host.code || !mp.host.roundId) return false;
  if (mp.host.scoredRoundId === mp.host.roundId) return false;
  const q = getCurrentQuestion();
  if (!q) return false;
  if (mp.host.players.length === 0) return false;
  if (mp.host.responses.length < mp.host.players.length) return false;
  return finalizeLiveRound(q, { auto: true });
}

async function pollHostOnce() {
  if (!mp.host.code || !mp.host.hostToken || mp.mode !== 'host') return;
  if (document.hidden || mp.host.pollInFlight) return;
  mp.host.pollInFlight = true;
  try {
    const data = await fetchRoom(mp.host.code, { hostToken: mp.host.hostToken });
    const room = data.room;
    if (!room) return;
    const prevPlayersSig = JSON.stringify(mp.host.players.map((p) => p.id));
    const prevRespSig = JSON.stringify(mp.host.responses.map((r) => `${r.playerId}:${r.choiceIndex}`));
    mp.host.players = room.players || [];
    mp.host.responses = room.responses || [];

    const merged = mergeRoomTeams(state, room.teams || []);
    const teamsChanged = merged !== state;
    if (teamsChanged) {
      state = merged;
      saveState(state);
      if (maybeAutoScoreLiveRound()) return;
      renderAll();
      syncHostToRoom();
      return;
    }

    if (maybeAutoScoreLiveRound()) return;

    const nextPlayersSig = JSON.stringify(mp.host.players.map((p) => p.id));
    const nextRespSig = JSON.stringify(mp.host.responses.map((r) => `${r.playerId}:${r.choiceIndex}`));
    if (prevPlayersSig !== nextPlayersSig || prevRespSig !== nextRespSig) {
      renderHostMpBanner();
      renderQuestionStage();
    }
  } catch (err) {
    if (err.status === 404 || err.status === 403) {
      stopHostRoomLocal();
      showToast('Live room disconnected or expired. Start a new room to continue.');
    }
  } finally {
    mp.host.pollInFlight = false;
  }
}

function startHostPolling() {
  stopHostPolling();
  if (!mp.host.code || !mp.host.hostToken) return;
  mp.host.pollTimer = setInterval(pollHostOnce, 2500);
}

function stopPlayerPolling() {
  if (mp.player.pollTimer) {
    clearInterval(mp.player.pollTimer);
    mp.player.pollTimer = null;
  }
}

async function pollPlayerOnce() {
  if (mp.mode !== 'player' || !mp.player.code || !mp.player.playerId) return;
  if (document.hidden || mp.player.pollInFlight) return;
  mp.player.pollInFlight = true;
  try {
    const data = await fetchRoom(mp.player.code, { playerId: mp.player.playerId });
    if (data.room) {
      const prevSig = JSON.stringify(mp.player.room);
      const nextSig = JSON.stringify(data.room);
      if (prevSig !== nextSig) {
        mp.player.room = data.room;
        renderPlayerView();
      }
    }
  } catch (err) {
    if (err.status === 404) {
      stopPlayerPolling();
      mp.player.room = null;
      mp.player.playerId = null;
      mp.player.playerToken = null;
      clearPlayerSession();
      renderPlayerView();
      showToast('Room closed by host.');
    }
  } finally {
    mp.player.pollInFlight = false;
  }
}

function startPlayerPolling() {
  stopPlayerPolling();
  if (!mp.player.code || !mp.player.playerId) return;
  mp.player.pollTimer = setInterval(pollPlayerOnce, 3000);
}

function commitState(nextState, { preserveScroll = true } = {}) {
  const prevY = preserveScroll ? window.scrollY : 0;
  const prevTeamIds = new Set(state.teams.map((t) => t.id));
  const nextTeamIds = new Set(nextState.teams.map((t) => t.id));
  for (const id of prevTeamIds) {
    if (!nextTeamIds.has(id) && !mp.host.deletedTeamIds.includes(id)) {
      mp.host.deletedTeamIds.push(id);
    }
  }
  state = nextState;
  saveState(state);
  if (!state.teams.some((t) => t.id === ui.awardTargetTeamId)) {
    ui.awardTargetTeamId = state.activeTeamId ?? state.teams[0]?.id ?? null;
  }
  renderAll();
  if (mp.host.code) {
    syncHostToRoom();
  }
  if (preserveScroll && Math.abs(window.scrollY - prevY) > 4) {
    window.scrollTo(0, prevY);
  }
}

function showToast(message) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = message;
  el.hidden = false;
  if (ui.toastTimer) clearTimeout(ui.toastTimer);
  ui.toastTimer = setTimeout(() => {
    el.hidden = true;
  }, 2400);
}

/* ---------------- MOBILE BOTTOM SHEET MODAL ---------------- */

function openSheet({
  title,
  message = '',
  confirmText = 'Confirm',
  destructive = false,
  inputValue = null,
  inputPlaceholder = ''
}) {
  return new Promise((resolve) => {
    const backdrop = document.getElementById('sheet-backdrop');
    const titleEl = document.getElementById('sheet-title');
    const msgEl = document.getElementById('sheet-message');
    const inputWrap = document.getElementById('sheet-input-wrap');
    const inputEl = document.getElementById('sheet-input');
    const confirmBtn = document.getElementById('sheet-confirm');

    if (!backdrop || !titleEl || !msgEl || !inputWrap || !inputEl || !confirmBtn) {
      resolve(null);
      return;
    }

    ui.sheetResolve = resolve;
    titleEl.textContent = title;
    msgEl.textContent = message;
    msgEl.hidden = !message;
    confirmBtn.textContent = confirmText;
    confirmBtn.className = destructive ? 'btn btn-primary' : 'btn btn-secondary';

    const hasInput = inputValue !== null;
    inputWrap.hidden = !hasInput;
    if (hasInput) {
      inputEl.value = inputValue;
      inputEl.placeholder = inputPlaceholder;
    }

    backdrop.hidden = false;
    document.body.classList.add('sheet-open');
    if (hasInput) {
      requestAnimationFrame(() => {
        inputEl.focus();
        inputEl.select();
      });
    } else {
      requestAnimationFrame(() => confirmBtn.focus());
    }
  });
}

function closeSheet(result) {
  const backdrop = document.getElementById('sheet-backdrop');
  if (backdrop) backdrop.hidden = true;
  document.body.classList.remove('sheet-open');
  if (ui.sheetResolve) {
    const fn = ui.sheetResolve;
    ui.sheetResolve = null;
    fn(result);
  }
}

function getCurrentQuestion() {
  if (!state.currentQuestionId) return null;
  return getAllQuestions(baseQuestions, state).find((q) => q.id === state.currentQuestionId) || null;
}

function formatTime(iso) {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  } catch {
    return '';
  }
}

function downloadFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function pullNextQuestion() {
  const all = getAllQuestions(baseQuestions, state);
  const { question } = pullRandomQuestion(all, state, {
    category: ui.selectedCategory,
    difficulty: ui.selectedDifficulty
  });
  if (!question) {
    showToast('No unasked questions match this filter.');
    return;
  }
  ui.revealed = false;
  ui.pickedChoiceIndex = null;
  ui.missedTeamIds = [];
  ui.filtersExpandedWhileActive = false;
  ui.choicesShown = state.settings.showChoicesByDefault;
  ui.awardTargetTeamId = state.activeTeamId ?? state.teams[0]?.id ?? null;
  ui.lastPulledId = question.id;
  mp.host.roundId = makeId('round');
  mp.host.responses = [];
  mp.host.scoredRoundId = null;
  commitState({ ...state, currentQuestionId: question.id }, { preserveScroll: false });
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* ---------------- RENDERING ---------------- */

function renderHeaderAndBadges() {
  const all = getAllQuestions(baseQuestions, state);
  const available = getAvailableQuestions(all, state);
  const pill = document.getElementById('deck-counter-pill');
  if (pill) {
    pill.textContent = `${available.length} / ${all.length} left`;
  }

  const teamsBadge = document.getElementById('nav-badge-teams');
  if (teamsBadge) {
    teamsBadge.textContent = String(state.teams.length);
    teamsBadge.hidden = state.teams.length === 0;
  }

  const logsBadge = document.getElementById('nav-badge-logs');
  if (logsBadge) {
    const actionableLogs = state.logs.filter((l) => l.type !== 'system').length;
    logsBadge.textContent = actionableLogs > 99 ? '99+' : String(actionableLogs);
    logsBadge.hidden = actionableLogs === 0;
  }
}

function renderScoreboardStrip() {
  const container = document.getElementById('play-scoreboard');
  if (!container) return;

  container.classList.remove(
    'scoreboard-grid-1',
    'scoreboard-grid-2',
    'scoreboard-grid-compact',
    'scoreboard-scrollable'
  );

  if (state.teams.length === 0) {
    container.classList.add('scoreboard-grid-1');
    container.innerHTML = `
      <div class="empty-teams-banner">
        <span>No teams yet. Add teams to keep score.</span>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-jump-teams">+ Add Team</button>
      </div>
    `;
    document.getElementById('btn-jump-teams')?.addEventListener('click', () => switchTab('teams'));
    return;
  }

  const count = state.teams.length;
  const isCompact = count >= 5;
  if (count === 1) container.classList.add('scoreboard-grid-1');
  else if (isCompact) container.classList.add('scoreboard-grid-compact');
  else container.classList.add('scoreboard-grid-2');
  if (count >= 10) container.classList.add('scoreboard-scrollable');

  const leaderId = getLeaderTeamId();

  container.innerHTML = state.teams
    .map((team) => {
      const isActive = team.id === state.activeTeamId;
      const isLeader = team.id === leaderId;
      if (isCompact) {
        return `
          <button
            type="button"
            class="score-pill ${isActive ? 'active' : ''}"
            data-select-team="${escapeHtml(team.id)}"
            aria-pressed="${isActive}"
          >
            <span class="score-pill-top">
              <span class="team-dot" style="background:${escapeHtml(team.color)}"></span>
              <span class="score-pill-name">${escapeHtml(team.name)}</span>
            </span>
            <span class="score-pill-bottom">
              <span class="score-pill-sub">
                ${isActive ? '<span class="score-pill-turn">Up</span>' : ''}
                ${isLeader ? '<span class="leader-tag">★</span>' : ''}
              </span>
              <span class="score-pill-val">${team.score}</span>
            </span>
          </button>
        `;
      }

      return `
        <button
          type="button"
          class="score-pill ${isActive ? 'active' : ''}"
          data-select-team="${escapeHtml(team.id)}"
          aria-pressed="${isActive}"
        >
          <span class="score-pill-left">
            <span class="team-dot" style="background:${escapeHtml(team.color)}"></span>
            <span class="score-pill-info">
              <span class="score-pill-name">${escapeHtml(team.name)}</span>
              <span class="score-pill-sub">
                ${isActive ? '<span class="score-pill-turn">Up Now</span>' : ''}
                ${isLeader ? '<span class="leader-tag">★ #1</span>' : ''}
              </span>
            </span>
          </span>
          <span class="score-pill-val">${team.score}</span>
        </button>
      `;
    })
    .join('');

  container.querySelectorAll('[data-select-team]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-select-team');
      ui.awardTargetTeamId = id;
      commitState(setActiveTeam(state, id));
    });
  });
}

function renderPlayControls() {
  const hasActiveQ = Boolean(getCurrentQuestion());
  const collapsedBar = document.getElementById('controls-collapsed-bar');
  const controlsBody = document.getElementById('controls-body');
  const collapseBtn = document.getElementById('btn-collapse-filters');
  const toggleBtn = document.getElementById('btn-toggle-filters');
  const summaryText = document.getElementById('filter-summary-text');

  const isCollapsed = hasActiveQ && !ui.filtersExpandedWhileActive;
  if (collapsedBar) collapsedBar.hidden = !isCollapsed;
  if (controlsBody) controlsBody.hidden = isCollapsed;
  if (collapseBtn) collapseBtn.hidden = !hasActiveQ;
  if (toggleBtn) toggleBtn.setAttribute('aria-expanded', String(!isCollapsed));

  if (summaryText) {
    const catLabel = ui.selectedCategory === 'all' ? 'All Categories' : getCategoryLabel(ui.selectedCategory, true);
    const diffLabel =
      ui.selectedDifficulty === 'all'
        ? 'Any Tier'
        : state.settings.scoringMode === 'flat'
          ? DIFFICULTY_LABELS[ui.selectedDifficulty]
          : `${DIFFICULTY_LABELS[ui.selectedDifficulty]} (${DIFFICULTY_POINTS[ui.selectedDifficulty]})`;
    summaryText.textContent = `${catLabel} • ${diffLabel}`;
  }

  renderDifficultyFilter();
  renderCategoryPicker();
}

function renderDifficultyFilter() {
  const container = document.getElementById('difficulty-filter');
  if (!container) return;
  const isFlat = state.settings.scoringMode === 'flat';
  const flatPts = state.settings.flatPoints;

  const items = [
    { id: 'all', label: 'Any', pts: isFlat ? `${flatPts} pts` : '100–300' },
    { id: 'easy', label: 'Easy', pts: isFlat ? `${flatPts} pts` : `${DIFFICULTY_POINTS.easy} pts` },
    { id: 'medium', label: 'Med', pts: isFlat ? `${flatPts} pts` : `${DIFFICULTY_POINTS.medium} pts` },
    { id: 'hard', label: 'Hard', pts: isFlat ? `${flatPts} pts` : `${DIFFICULTY_POINTS.hard} pts` }
  ];

  container.innerHTML = items
    .map((item) => {
      const active = ui.selectedDifficulty === item.id;
      return `
        <button
          type="button"
          class="diff-btn ${active ? 'active' : ''}"
          data-diff="${item.id}"
          aria-pressed="${active}"
        >
          <span class="diff-btn-label">${item.label}</span>
          <span class="diff-btn-pts">${item.pts}</span>
        </button>
      `;
    })
    .join('');

  container.querySelectorAll('[data-diff]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.selectedDifficulty = btn.getAttribute('data-diff');
      renderPlayControls();
    });
  });
}

function renderCategoryPicker() {
  const container = document.getElementById('category-picker');
  if (!container) return;
  const all = getAllQuestions(baseQuestions, state);

  const allTotal = all.filter((q) => ui.selectedDifficulty === 'all' || q.difficulty === ui.selectedDifficulty).length;
  const allLeft = getAvailableQuestions(all, state, {
    category: 'all',
    difficulty: ui.selectedDifficulty
  }).length;

  const cards = [
    `
      <button
        type="button"
        class="cat-btn cat-all ${ui.selectedCategory === 'all' ? 'active' : ''}"
        data-cat="all"
      >
        <span class="cat-btn-top">
          ${ICONS.all}
          <span class="cat-btn-name">All Categories (Random Mix)</span>
        </span>
        <span class="cat-btn-count">${allLeft} / ${allTotal} left</span>
      </button>
    `
  ];

  for (const cat of baseCategories) {
    const total = all.filter(
      (q) => q.category === cat.id && (ui.selectedDifficulty === 'all' || q.difficulty === ui.selectedDifficulty)
    ).length;
    const left = getAvailableQuestions(all, state, {
      category: cat.id,
      difficulty: ui.selectedDifficulty
    }).length;
    const pct = total > 0 ? Math.round((left / total) * 100) : 0;
    const icon = CATEGORY_META[cat.id]?.icon || ICONS.all;

    cards.push(`
      <button
        type="button"
        class="cat-btn ${ui.selectedCategory === cat.id ? 'active' : ''}"
        data-cat="${escapeHtml(cat.id)}"
      >
        <span class="cat-btn-top">
          ${icon}
          <span class="cat-btn-name">${escapeHtml(getCategoryLabel(cat.id, true))}</span>
        </span>
        <span class="cat-btn-count">${left} / ${total} left</span>
        <span class="cat-progress" aria-hidden="true">
          <span class="cat-progress-fill" style="width:${pct}%"></span>
        </span>
      </button>
    `);
  }

  container.innerHTML = cards.join('');
  container.querySelectorAll('[data-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.selectedCategory = btn.getAttribute('data-cat');
      renderPlayControls();
    });
  });

  updatePullButtonState();
}

function updatePullButtonState() {
  const all = getAllQuestions(baseQuestions, state);
  const avail = getAvailableQuestions(all, state, {
    category: ui.selectedCategory,
    difficulty: ui.selectedDifficulty
  });
  const disabled = avail.length === 0;
  const pullBtn = document.getElementById('btn-pull-random');
  const redrawBtn = document.getElementById('btn-redraw-compact');
  if (pullBtn) pullBtn.disabled = disabled;
  if (redrawBtn) redrawBtn.disabled = disabled;
}

function getNextStealTeamId(afterTeamId) {
  if (state.teams.length === 0) return null;
  const missedSet = new Set(ui.missedTeamIds);
  const startIdx = state.teams.findIndex((t) => t.id === afterTeamId);
  for (let offset = 1; offset <= state.teams.length; offset += 1) {
    const candidate = state.teams[(Math.max(startIdx, 0) + offset) % state.teams.length];
    if (!missedSet.has(candidate.id)) return candidate.id;
  }
  return state.teams[0].id;
}

function renderQuestionStage() {
  const stage = document.getElementById('question-stage');
  if (!stage) return;

  const q = getCurrentQuestion();
  const all = getAllQuestions(baseQuestions, state);
  const availInFilter = getAvailableQuestions(all, state, {
    category: ui.selectedCategory,
    difficulty: ui.selectedDifficulty
  });

  if (q && ui.lastPulledId === q.id) {
    stage.classList.remove('is-animated');
    void stage.offsetWidth;
    stage.classList.add('is-animated');
    ui.lastPulledId = null;
  } else {
    stage.classList.remove('is-animated');
  }

  if (!q) {
    if (availInFilter.length === 0) {
      stage.innerHTML = `
        <div class="question-empty">
          ${ICONS.done}
          <h3>No Unasked Questions Left</h3>
          <p>You've gone through every question matching this filter. Switch categories or reset the deck to keep playing.</p>
          <button type="button" class="btn btn-secondary" id="btn-inline-reset-deck">Reset Question Deck</button>
        </div>
      `;
      document.getElementById('btn-inline-reset-deck')?.addEventListener('click', () => {
        commitState(resetDeck(state));
        showToast('Question deck reset!');
      });
      return;
    }

    stage.innerHTML = `
      <div class="question-empty">
        ${ICONS.ready}
        <h3>Ready for the Next Round</h3>
        <p>Select a category &amp; difficulty above (or stay on <strong>All Categories</strong>) and tap <strong>Pull Random Trivia</strong>.</p>
      </div>
    `;
    return;
  }

  const pts = getQuestionPoints(q, state.settings);
  const catName = getCategoryLabel(q.category, false);
  const diffKey = Object.prototype.hasOwnProperty.call(DIFFICULTY_LABELS, q.difficulty)
    ? q.difficulty
    : 'medium';
  const diffLabel = DIFFICULTY_LABELS[diffKey];
  const ptsBadgeText =
    state.settings.scoringMode === 'flat'
      ? `${diffLabel} • ${pts} PTS (Flat)`
      : `${diffLabel} • ${pts} PTS`;

  const targetId = ui.awardTargetTeamId ?? state.activeTeamId ?? state.teams[0]?.id ?? null;
  const missedSet = new Set(ui.missedTeamIds);

  const choicesHtml = ui.choicesShown || ui.revealed
    ? `
      <div class="choices-list">
        ${q.choices
          .map((choice, idx) => {
            let cls = 'choice-btn';
            if (ui.revealed) {
              if (idx === q.answerIndex) cls += ' is-correct';
              else if (ui.pickedChoiceIndex === idx) cls += ' is-wrong';
              else cls += ' is-dimmed';
            } else if (ui.pickedChoiceIndex === idx) {
              cls += idx === q.answerIndex ? ' is-correct' : ' is-wrong';
            }
            const marker = ui.revealed && idx === q.answerIndex ? '✓' : CHOICE_LETTERS[idx];
            return `
              <button type="button" class="${cls}" data-choice="${idx}">
                <span class="choice-letter">${marker}</span>
                <span>${escapeHtml(choice)}</span>
              </button>
            `;
          })
          .join('')}
      </div>
    `
    : `
      <div class="flashcard-cover">
        <button type="button" class="btn btn-ghost" id="btn-show-choices">Show Choices</button>
        <button type="button" class="btn btn-secondary" id="btn-reveal-answer">Reveal Answer</button>
      </div>
    `;

  const revealBarHtml = ui.choicesShown && !ui.revealed
    ? `<button type="button" class="btn btn-ghost btn-sm btn-full" id="btn-reveal-answer" style="margin-bottom:10px;">Reveal Answer</button>`
    : '';

  const explanationHtml = ui.revealed
    ? `
      <div class="explanation-box">
        <strong>✓ ${CHOICE_LETTERS[q.answerIndex]}: ${escapeHtml(q.choices[q.answerIndex])}</strong>
        ${escapeHtml(q.explanation || '')}
      </div>
    `
    : '';

  const chipContainerClass = state.teams.length >= 5
    ? 'award-team-chips award-team-chips-grid'
    : 'award-team-chips';

  const teamChipsHtml = state.teams.length > 0
    ? `
      <div class="${chipContainerClass}">
        ${state.teams
          .map((t) => {
            const selected = t.id === targetId;
            const missed = missedSet.has(t.id);
            return `
              <button
                type="button"
                class="team-chip ${selected ? 'selected' : ''} ${missed ? 'missed' : ''}"
                data-award-team="${escapeHtml(t.id)}"
              >
                <span class="team-dot" style="background:${escapeHtml(t.color)}"></span>
                <span class="team-chip-name">${escapeHtml(t.name)}</span>
              </button>
            `;
          })
          .join('')}
      </div>
    `
    : '<div class="setting-help">No teams created — add teams in the Teams tab to keep score.</div>';

  const wrongLabel = state.settings.wrongPenalty ? `Wrong (-${pts})` : 'Wrong (0)';
  const stealBanner = ui.missedTeamIds.length > 0
    ? '<span class="steal-hint">Open for Steal!</span>'
    : '';

  const isLiveScored = Boolean(mp.host.code && mp.host.scoredRoundId === mp.host.roundId);
  const allPlayersAnswered =
    mp.host.players.length > 0 && mp.host.responses.length >= mp.host.players.length;
  const autoScoreHint =
    mp.host.code && !isLiveScored && mp.host.players.length > 0
      ? state.settings.autoRevealWhenAllAnswered
        ? `<div class="setting-help">Auto-reveals &amp; scores once all ${mp.host.players.length} player${mp.host.players.length === 1 ? '' : 's'} answer.</div>`
        : allPlayersAnswered
          ? `<div class="setting-help">All ${mp.host.players.length} player${mp.host.players.length === 1 ? '' : 's'} answered — ready to reveal &amp; score!</div>`
          : ''
      : '';

  const liveActionHtml = isLiveScored
    ? `
      <div class="setting-help">Live round scored!</div>
      <button type="button" class="btn btn-primary btn-sm btn-full" id="btn-mp-next-question">Next Question →</button>
    `
    : mp.host.responses.length > 0
      ? `
        ${autoScoreHint}
        <button type="button" class="btn btn-primary btn-sm btn-full" id="btn-score-live-round">
          ${state.settings.autoRevealWhenAllAnswered ? 'Reveal &amp; Score Early' : 'Reveal &amp; Score All Live Answers'}
        </button>
      `
      : autoScoreHint;

  const liveResponsesHtml = mp.host.code
    ? `
      <div class="live-responses-panel">
        <div class="live-responses-header">
          <span class="live-responses-title">Live Player Responses</span>
          <span class="live-responses-count">${mp.host.responses.length} / ${mp.host.players.length} answered</span>
        </div>
        <div class="live-response-chips">
          ${
            mp.host.responses.length === 0
              ? '<span class="setting-help">Waiting for players to lock in A–D on their phones...</span>'
              : [...mp.host.responses]
                  .sort((a, b) => String(a.answeredAt || '').localeCompare(String(b.answeredAt || '')))
                  .map((r, idx) => {
                    const letter = CHOICE_LETTERS[r.choiceIndex] || '?';
                    const isRight = r.choiceIndex === q.answerIndex;
                    const cls = ui.revealed ? (isRight ? 'is-correct' : 'is-wrong') : '';
                    const suffix = ui.revealed ? ` • ${letter} ${isRight ? '✓' : '✕'}` : ' • Locked';
                    return `<span class="live-resp-chip ${cls}"><span class="live-resp-rank">#${idx + 1}</span>${escapeHtml(r.playerName)}${suffix}</span>`;
                  })
                  .join('')
          }
        </div>
        ${liveActionHtml}
      </div>
    `
    : '';

  const awardPanelInner = `
    <div class="award-panel">
      <div class="award-header">
        <span class="award-label">Score for Team</span>
        ${stealBanner}
      </div>
      ${teamChipsHtml}
      <div class="award-actions-row">
        <button type="button" class="btn btn-success" id="btn-mark-correct">
          ✓ Correct (+${pts})
        </button>
        <button type="button" class="btn btn-danger-outline" id="btn-mark-wrong">
          ✕ ${wrongLabel}
        </button>
      </div>
    </div>
  `;

  const awardSectionHtml = mp.host.code
    ? `
      <details class="manual-score-details">
        <summary class="manual-score-summary">Manual Score Override</summary>
        ${awardPanelInner}
      </details>
    `
    : awardPanelInner;

  stage.innerHTML = `
    <div class="q-meta-row">
      <div class="badge-group">
        <span class="badge badge-cat">${escapeHtml(catName)}</span>
        <span class="badge badge-${diffKey}">${escapeHtml(ptsBadgeText)}</span>
        ${q.custom ? '<span class="badge badge-custom">Custom</span>' : ''}
      </div>
      <button type="button" class="btn btn-ghost btn-sm" id="btn-skip-question">Skip</button>
    </div>

    <p class="q-prompt">${escapeHtml(q.question)}</p>

    ${choicesHtml}
    ${revealBarHtml}
    ${explanationHtml}
    ${liveResponsesHtml}
    ${awardSectionHtml}
  `;

  stage.querySelectorAll('[data-choice]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.getAttribute('data-choice'));
      ui.pickedChoiceIndex = idx;
      if (mp.host.code && mp.host.responses.length > 0 && mp.host.scoredRoundId !== mp.host.roundId) {
        finalizeLiveRound(q, { auto: false });
        return;
      }
      ui.revealed = true;
      renderQuestionStage();
      if (mp.host.code) syncHostToRoom();
    });
  });

  document.getElementById('btn-show-choices')?.addEventListener('click', () => {
    ui.choicesShown = true;
    renderQuestionStage();
    syncHostToRoom();
  });

  document.getElementById('btn-reveal-answer')?.addEventListener('click', () => {
    if (mp.host.code && mp.host.responses.length > 0 && mp.host.scoredRoundId !== mp.host.roundId) {
      finalizeLiveRound(q, { auto: false });
      return;
    }
    ui.choicesShown = true;
    ui.revealed = true;
    renderQuestionStage();
    syncHostToRoom();
  });

  document.getElementById('btn-score-live-round')?.addEventListener('click', () => {
    finalizeLiveRound(q, { auto: false });
  });

  document.getElementById('btn-mp-next-question')?.addEventListener('click', () => {
    pullNextQuestion();
  });

  stage.querySelectorAll('[data-award-team]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.awardTargetTeamId = btn.getAttribute('data-award-team');
      renderQuestionStage();
    });
  });

  document.getElementById('btn-skip-question')?.addEventListener('click', () => {
    const next = recordQuestionOutcome(state, { question: q, isSkip: true });
    ui.revealed = false;
    ui.pickedChoiceIndex = null;
    ui.missedTeamIds = [];
    ui.filtersExpandedWhileActive = false;
    ui.choicesShown = next.settings.showChoicesByDefault;
    commitState(next);
    showToast('Question skipped & logged.');
  });

  document.getElementById('btn-mark-correct')?.addEventListener('click', () => {
    const team = state.teams.find((t) => t.id === targetId) || null;
    const next = recordQuestionOutcome(state, {
      question: q,
      teamId: team?.id ?? null,
      isCorrect: true
    });
    ui.revealed = false;
    ui.pickedChoiceIndex = null;
    ui.missedTeamIds = [];
    ui.filtersExpandedWhileActive = false;
    ui.choicesShown = next.settings.showChoicesByDefault;
    ui.awardTargetTeamId = next.activeTeamId;
    commitState(next);
    showToast(team ? `+${pts} pts to ${team.name}!` : 'Marked correct & logged.');
  });

  document.getElementById('btn-mark-wrong')?.addEventListener('click', () => {
    const team = state.teams.find((t) => t.id === targetId) || null;
    const next = recordQuestionOutcome(state, {
      question: q,
      teamId: team?.id ?? null,
      isCorrect: false
    });
    if (team && !ui.missedTeamIds.includes(team.id)) {
      ui.missedTeamIds = [...ui.missedTeamIds, team.id];
    }
    if (team && next.teams.length > 1) {
      ui.awardTargetTeamId = getNextStealTeamId(team.id);
    }
    commitState(next);
    if (team) {
      showToast(
        next.settings.wrongPenalty
          ? `-${pts} pts for ${team.name}. Open for steal!`
          : `Logged wrong for ${team.name}. Open for steal!`
      );
    } else {
      showToast('Logged wrong attempt.');
    }
  });
}

function renderColorPicker() {
  const row = document.getElementById('team-color-picker');
  if (!row) return;
  row.innerHTML = TEAM_COLORS.map((c) => {
    const selected = c.hex === ui.selectedTeamColor;
    return `
      <button
        type="button"
        class="color-swatch ${selected ? 'selected' : ''}"
        style="background:${c.hex}"
        aria-label="${c.label}"
        aria-checked="${selected}"
        role="radio"
        data-color="${c.hex}"
      ></button>
    `;
  }).join('');

  row.querySelectorAll('[data-color]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.selectedTeamColor = btn.getAttribute('data-color');
      renderColorPicker();
    });
  });
}

function shortCategoryLabel(cat) {
  if (!cat) return '';
  if (cat.id === 'anatomy') return 'Anatomy';
  return cat.name;
}

function renderTeamsTab() {
  renderColorPicker();
  const summaryEl = document.getElementById('teams-score-summary');
  const list = document.getElementById('teams-list');
  if (!list) return;

  if (state.teams.length === 0) {
    if (summaryEl) summaryEl.hidden = true;
    list.innerHTML = `
      <div class="card question-empty">
        <h3>No Teams Yet</h3>
        <p>Create your first team above (e.g., 6AM Crew, Barbell Club, Coaches).</p>
      </div>
    `;
    return;
  }

  const rankMap = getTeamRankMap();
  const leaderId = getLeaderTeamId();
  const catScores = getTeamCategoryScores(state, baseCategories);
  const hasAdjustments = [...catScores.values()].some((r) => r.adjustments !== 0);

  if (summaryEl) {
    summaryEl.hidden = false;
    const sortedTeams = [...state.teams].sort((a, b) => b.score - a.score);
    summaryEl.innerHTML = `
      <h2 class="section-title">Score Summary by Category</h2>
      <div class="score-summary-wrap">
        <table class="score-summary-table">
          <thead>
            <tr>
              <th>Team</th>
              ${baseCategories.map((c) => `<th>${escapeHtml(shortCategoryLabel(c))}</th>`).join('')}
              ${hasAdjustments ? '<th>Adj</th>' : ''}
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            ${sortedTeams
              .map((team) => {
                const row = catScores.get(team.id) || { total: team.score, byCategory: {}, adjustments: 0 };
                const rank = rankMap.get(team.id) ?? 1;
                const isLeader = team.id === leaderId;
                const valCell = (v) => {
                  const cls = v === 0 ? 'is-zero' : v < 0 ? 'is-neg' : '';
                  return `<td class="summary-val ${cls}">${v}</td>`;
                };
                return `
                  <tr>
                    <td>
                      <span class="summary-team-cell">
                        <span class="summary-rank ${isLeader ? 'is-leader' : ''}">${isLeader ? '★' : `#${rank}`}</span>
                        <span class="team-dot" style="background:${escapeHtml(team.color)}"></span>
                        <span class="summary-team-name">${escapeHtml(team.name)}</span>
                      </span>
                    </td>
                    ${baseCategories.map((c) => valCell(row.byCategory[c.id] || 0)).join('')}
                    ${hasAdjustments ? valCell(row.adjustments) : ''}
                    <td class="summary-total">${team.score}</td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  list.innerHTML = state.teams
    .map((team) => {
      const wins = state.logs.filter((l) => l.teamId === team.id && l.type === 'correct').length;
      const losses = state.logs.filter((l) => l.teamId === team.id && l.type === 'wrong').length;
      const isActive = team.id === state.activeTeamId;
      const isLeader = team.id === leaderId;
      const rank = rankMap.get(team.id) ?? 1;
      const initial = (team.name[0] || 'T').toUpperCase();
      const row = catScores.get(team.id) || { total: team.score, byCategory: {}, adjustments: 0 };

      const catBreakdownHtml = baseCategories.length > 0
        ? `
          <div class="team-cat-breakdown" aria-label="Category score breakdown">
            ${baseCategories
              .map((c) => {
                const v = row.byCategory[c.id] || 0;
                const cls = v === 0 ? 'is-zero' : v < 0 ? 'is-neg' : '';
                return `
                  <div class="team-cat-chip">
                    <span class="team-cat-chip-label">${escapeHtml(shortCategoryLabel(c))}</span>
                    <span class="team-cat-chip-val ${cls}">${v}</span>
                  </div>
                `;
              })
              .join('')}
            ${
              row.adjustments !== 0
                ? `
                  <div class="team-cat-chip">
                    <span class="team-cat-chip-label">Adjustments</span>
                    <span class="team-cat-chip-val ${row.adjustments < 0 ? 'is-neg' : ''}">${row.adjustments > 0 ? `+${row.adjustments}` : row.adjustments}</span>
                  </div>
                `
                : ''
            }
          </div>
        `
        : '';

      return `
        <article class="card team-card" data-team-card="${escapeHtml(team.id)}">
          <div class="team-card-top">
            <div class="team-card-id">
              <div class="team-avatar" style="background:${escapeHtml(team.color)}">${escapeHtml(initial)}</div>
              <div>
                <div class="team-card-name">
                  <span>${escapeHtml(team.name)}</span>
                  <span class="rank-pill ${isLeader ? 'is-leader' : ''}">${isLeader ? '★ #1' : `#${rank}`}</span>
                  ${isActive ? '<span class="score-pill-turn">Up Now</span>' : ''}
                </div>
                <div class="team-card-meta">${wins} correct • ${losses} wrong</div>
              </div>
            </div>
            <div class="team-card-score">${team.score}</div>
          </div>

          ${catBreakdownHtml}

          <div class="delta-row">
            <button type="button" class="btn btn-ghost btn-sm" data-delta="-100">-100</button>
            <button type="button" class="btn btn-ghost btn-sm" data-delta="-50">-50</button>
            <button type="button" class="btn btn-ghost btn-sm" data-delta="50">+50</button>
            <button type="button" class="btn btn-ghost btn-sm" data-delta="100">+100</button>
          </div>

          <div class="custom-delta-row">
            <input
              type="number"
              inputmode="numeric"
              min="1"
              class="input"
              placeholder="Custom pts"
              aria-label="Custom points for ${escapeHtml(team.name)}"
              data-custom-delta
            />
            <button type="button" class="btn btn-danger-outline btn-sm" data-apply-sub>− Sub</button>
            <button type="button" class="btn btn-secondary btn-sm" data-apply-add>+ Add</button>
          </div>

          <div class="team-card-footer">
            <button type="button" class="btn btn-ghost btn-sm" data-set-active ${isActive ? 'disabled' : ''}>
              ${isActive ? 'Active Turn' : 'Set Active'}
            </button>
            <div class="btn-inline-group">
              <button type="button" class="btn btn-ghost btn-sm" data-rename-team>Rename</button>
              <button type="button" class="btn btn-danger-outline btn-sm" data-delete-team>Delete</button>
            </div>
          </div>
        </article>
      `;
    })
    .join('');

  list.querySelectorAll('[data-team-card]').forEach((card) => {
    const teamId = card.getAttribute('data-team-card');
    const team = state.teams.find((t) => t.id === teamId);
    if (!team) return;

    card.querySelectorAll('[data-delta]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const delta = Number(btn.getAttribute('data-delta'));
        commitState(adjustTeamScore(state, teamId, delta, `Quick adjustment (${delta > 0 ? '+' : ''}${delta})`));
        showToast(`${delta > 0 ? '+' : ''}${delta} pts to ${team.name}`);
      });
    });

    const applyCustom = (sign) => {
      const input = card.querySelector('[data-custom-delta]');
      const raw = Math.abs(Math.trunc(Number(input?.value)));
      if (!Number.isFinite(raw) || raw === 0) {
        showToast('Enter a point value greater than 0.');
        return;
      }
      const delta = sign * raw;
      commitState(adjustTeamScore(state, teamId, delta, `Admin custom score edit (${delta > 0 ? '+' : ''}${delta})`));
      showToast(`${delta > 0 ? '+' : ''}${delta} pts to ${team.name}`);
    };

    card.querySelector('[data-apply-add]')?.addEventListener('click', () => applyCustom(1));
    card.querySelector('[data-apply-sub]')?.addEventListener('click', () => applyCustom(-1));

    card.querySelector('[data-set-active]')?.addEventListener('click', () => {
      ui.awardTargetTeamId = teamId;
      commitState(setActiveTeam(state, teamId));
      showToast(`${team.name} is now up.`);
    });

    card.querySelector('[data-rename-team]')?.addEventListener('click', async () => {
      const nextName = await openSheet({
        title: 'Rename Team',
        message: `Enter a new name for "${team.name}".`,
        confirmText: 'Save Name',
        inputValue: team.name,
        inputPlaceholder: 'Team name'
      });
      if (nextName === null) return;
      const res = renameTeam(state, teamId, nextName);
      if (res.error) {
        showToast(res.error);
        return;
      }
      commitState(res.state);
      showToast('Team renamed.');
    });

    card.querySelector('[data-delete-team]')?.addEventListener('click', async () => {
      const confirmed = await openSheet({
        title: `Delete "${team.name}"?`,
        message: 'Their current score will be removed from the scoreboard, while historical log entries stay.',
        confirmText: 'Delete Team',
        destructive: true
      });
      if (!confirmed) return;
      commitState(deleteTeam(state, teamId));
      showToast(`Deleted ${team.name}.`);
    });
  });
}

function renderLogsTab() {
  const teamSelect = document.getElementById('log-filter-team');
  const typeSelect = document.getElementById('log-filter-type');
  const statsEl = document.getElementById('log-stats');
  const feedEl = document.getElementById('logs-feed');
  if (!teamSelect || !typeSelect || !statsEl || !feedEl) return;

  const teamOptions = new Map();
  for (const t of state.teams) teamOptions.set(t.id, t.name);
  for (const l of state.logs) {
    if (l.teamId && !teamOptions.has(l.teamId)) teamOptions.set(l.teamId, l.teamName || 'Former Team');
  }

  teamSelect.innerHTML = [
    '<option value="all">All Teams</option>',
    ...Array.from(teamOptions.entries()).map(
      ([id, name]) => `<option value="${escapeHtml(id)}">${escapeHtml(name)}</option>`
    )
  ].join('');
  teamSelect.value = teamOptions.has(ui.logTeamFilter) ? ui.logTeamFilter : 'all';
  typeSelect.value = ui.logTypeFilter;

  const filtered = state.logs.filter((entry) => {
    if (ui.logTeamFilter !== 'all' && entry.teamId !== ui.logTeamFilter) return false;
    if (ui.logTypeFilter !== 'all' && entry.type !== ui.logTypeFilter) return false;
    return true;
  });

  const correctCount = filtered.filter((l) => l.type === 'correct').length;
  const wrongCount = filtered.filter((l) => l.type === 'wrong').length;
  statsEl.textContent = `${filtered.length} entries shown • ${correctCount} correct • ${wrongCount} wrong`;

  if (filtered.length === 0) {
    feedEl.innerHTML = `
      <div class="card question-empty">
        <h3>No Matching Log Entries</h3>
        <p>Activity will appear here as you pull questions, score teams, or adjust points.</p>
      </div>
    `;
    return;
  }

  feedEl.innerHTML = filtered
    .map((entry) => {
      const deltaClass = entry.delta > 0 ? 'pos' : entry.delta < 0 ? 'neg' : 'zero';
      const deltaStr = entry.delta > 0 ? `+${entry.delta}` : `${entry.delta ?? 0}`;
      const typeMeta = LOG_TYPE_META[entry.type] || { label: entry.type, cls: 'badge-log-system' };
      const catBadge = entry.category
        ? `<span class="badge badge-cat">${escapeHtml(getCategoryLabel(entry.category, true))}</span>`
        : '';
      const scoreAfter = entry.newScore != null ? ` • Score: ${entry.newScore}` : '';
      return `
        <article class="log-item">
          <div class="log-item-top">
            <div class="badge-group">
              <span class="badge badge-cat">${escapeHtml(entry.teamName || 'System')}</span>
              <span class="badge ${typeMeta.cls}">${escapeHtml(typeMeta.label)}</span>
              ${catBadge}
            </div>
            <span class="log-delta ${deltaClass}">${deltaStr} pts</span>
          </div>
          <div class="log-desc">${escapeHtml(entry.questionText)}</div>
          <div class="log-time">${escapeHtml(formatTime(entry.timestamp))}${escapeHtml(scoreAfter)}</div>
        </article>
      `;
    })
    .join('');
}

function renderAdminTab() {
  const buzzerMode = document.getElementById('setting-buzzer-mode');
  const autoScoreLiveToggle = document.getElementById('setting-auto-score-live');
  const scoringMode = document.getElementById('setting-scoring-mode');
  const flatRow = document.getElementById('flat-points-row');
  const flatInput = document.getElementById('setting-flat-points');
  const penaltyToggle = document.getElementById('setting-wrong-penalty');
  const rotateToggle = document.getElementById('setting-auto-rotate');
  const showChoicesToggle = document.getElementById('setting-show-choices');

  if (buzzerMode) buzzerMode.value = state.settings.buzzerMode ? 'buzzer' : 'non-buzzer';
  if (autoScoreLiveToggle) autoScoreLiveToggle.checked = state.settings.autoRevealWhenAllAnswered;
  if (scoringMode) scoringMode.value = state.settings.scoringMode;
  if (flatRow) flatRow.hidden = state.settings.scoringMode !== 'flat';
  if (flatInput) flatInput.value = String(state.settings.flatPoints);
  if (penaltyToggle) penaltyToggle.checked = state.settings.wrongPenalty;
  if (rotateToggle) rotateToggle.checked = state.settings.autoRotateTeam;
  if (showChoicesToggle) showChoicesToggle.checked = state.settings.showChoicesByDefault;

  const breakdown = document.getElementById('admin-deck-breakdown');
  if (breakdown) {
    const all = getAllQuestions(baseQuestions, state);
    breakdown.innerHTML = baseCategories
      .map((cat) => {
        const total = all.filter((q) => q.category === cat.id).length;
        const left = getAvailableQuestions(all, state, { category: cat.id }).length;
        return `
          <div class="deck-stat-box">
            <div class="deck-stat-name">${escapeHtml(getCategoryLabel(cat.id, true))}</div>
            <div class="deck-stat-val">${left} / ${total} left</div>
          </div>
        `;
      })
      .join('');
  }

  const customList = document.getElementById('custom-questions-list');
  if (customList) {
    if (state.customQuestions.length === 0) {
      customList.innerHTML = '<div class="setting-help">No custom questions added yet.</div>';
    } else {
      customList.innerHTML = state.customQuestions
        .map(
          (q) => `
            <div class="custom-q-item">
              <div>
                <strong>${escapeHtml(getCategoryLabel(q.category, true))} (${DIFFICULTY_LABELS[q.difficulty] || 'Med'} • ${DIFFICULTY_POINTS[q.difficulty] || q.points})</strong>
                <div>${escapeHtml(q.question)}</div>
              </div>
              <button type="button" class="btn btn-danger-outline btn-sm" data-del-cq="${escapeHtml(q.id)}">
                Delete
              </button>
            </div>
          `
        )
        .join('');

      customList.querySelectorAll('[data-del-cq]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-del-cq');
          commitState(deleteCustomQuestion(state, id));
          showToast('Deleted custom question.');
        });
      });
    }
  }
}

function renderHostMpBanner() {
  const banner = document.getElementById('host-mp-banner');
  if (!banner) return;

  if (!state.settings.buzzerMode && !mp.host.code) {
    banner.hidden = true;
    return;
  }
  banner.hidden = false;

  if (!mp.host.code) {
    banner.innerHTML = `
      <div class="mp-banner-idle">
        <div>
          <div class="mp-banner-title">Live Multiplayer</div>
          <div class="mp-banner-sub">Host a room so players can join &amp; answer on their phones</div>
        </div>
        <div class="mp-banner-actions">
          <button type="button" class="btn btn-primary btn-sm" id="btn-host-room">Host Live Room</button>
          <button type="button" class="btn btn-ghost btn-sm" id="btn-join-room-inline">Join Room</button>
        </div>
      </div>
    `;

    document.getElementById('btn-host-room')?.addEventListener('click', async () => {
      try {
        if (!mp.host.roundId && state.currentQuestionId) {
          mp.host.roundId = makeId('round');
        }
        const res = await createRoom(getHostSyncPayload());
        mp.host.code = res.code;
        mp.host.hostToken = res.hostToken;
        mp.host.players = res.room?.players || [];
        mp.host.responses = res.room?.responses || [];
        saveHostSession({ code: res.code, hostToken: res.hostToken });
        startHostPolling();
        renderAll();
        showToast(`Live room ${res.code} created!`);
      } catch (err) {
        showToast(err.message || 'Could not start live room.');
      }
    });

    document.getElementById('btn-join-room-inline')?.addEventListener('click', () => {
      enterPlayerMode();
    });
    return;
  }

  banner.innerHTML = `
    <div class="mp-banner-live">
      <div class="mp-live-top">
        <div class="mp-code-group">
          <span class="mp-live-dot" aria-hidden="true"></span>
          <span class="mp-room-code" id="host-room-code">${escapeHtml(mp.host.code)}</span>
          <span class="mp-players-pill">${mp.host.players.length} player${mp.host.players.length === 1 ? '' : 's'}</span>
        </div>
        <div class="mp-banner-actions">
          <button type="button" class="btn btn-secondary btn-sm" id="btn-copy-join-link">Copy Join Link</button>
          <button type="button" class="btn btn-danger-outline btn-sm" id="btn-close-room">End Room</button>
        </div>
      </div>
    </div>
  `;

  document.getElementById('btn-copy-join-link')?.addEventListener('click', async () => {
    const joinUrl = `${window.location.origin}${window.location.pathname}?join=${encodeURIComponent(mp.host.code)}`;
    try {
      await navigator.clipboard.writeText(joinUrl);
      showToast(`Copied join link for ${mp.host.code}!`);
    } catch {
      showToast(`Room code: ${mp.host.code}`);
    }
  });

  document.getElementById('btn-close-room')?.addEventListener('click', async () => {
    const code = mp.host.code;
    const token = mp.host.hostToken;
    stopHostRoomLocal();
    try {
      await closeHostRoom(code, token);
    } catch {
      // ignore if already expired
    }
    showToast('Live room ended.');
  });
}

function enterPlayerMode(prefillCode = '', { lockToPlayer = false } = {}) {
  mp.mode = 'player';
  if (lockToPlayer) {
    mp.playerLocked = true;
  }
  if (prefillCode) {
    mp.player.joinCodeInput = prefillCode.toUpperCase();
  }
  if (mp.player.code && mp.player.playerId) {
    startPlayerPolling();
  }
  renderAll();
}

function exitPlayerMode() {
  if (mp.playerLocked) return;
  stopPlayerPolling();
  mp.mode = 'host';
  if (mp.host.code) {
    startHostPolling();
  }
  renderAll();
}

function renderPlayerView() {
  const container = document.getElementById('player-view');
  const bottomNav = document.querySelector('.bottom-nav');
  const modeBtn = document.getElementById('btn-open-player-mode');
  const deckPill = document.getElementById('deck-counter-pill');
  const subtitle = document.querySelector('.brand-subtitle');

  const isPlayer = mp.mode === 'player';
  if (container) container.hidden = !isPlayer;
  if (bottomNav) bottomNav.hidden = isPlayer;
  if (deckPill) deckPill.hidden = isPlayer;
  if (subtitle) {
    subtitle.textContent = isPlayer
      ? 'Delray Beach • Live Player'
      : 'Delray Beach • Host & Scoreboard';
  }
  if (modeBtn) {
    modeBtn.textContent = isPlayer ? 'Host Mode' : 'Join Room';
    modeBtn.hidden = (isPlayer && mp.playerLocked) || (!isPlayer && !state.settings.buzzerMode);
  }

  document.querySelectorAll('.tab-panel').forEach((panel) => {
    if (isPlayer) {
      panel.hidden = true;
    } else {
      const match = panel.id === `tab-${ui.activeTab}`;
      panel.hidden = !match;
    }
  });

  if (!isPlayer || !container) return;

  if (!mp.player.playerId || !mp.player.room) {
    const backToHostHtml = mp.playerLocked
      ? ''
      : '<button type="button" class="text-link-btn" id="btn-back-to-host">Back to Host</button>';
    container.innerHTML = `
      <section class="card">
        <div class="section-header-row">
          <h2 class="section-title">Join Live Trivia</h2>
          ${backToHostHtml}
        </div>
        <form id="player-join-form" class="stack-form">
          <div>
            <label for="player-code-input" class="field-label">Room Code</label>
            <input
              id="player-code-input"
              type="text"
              class="input player-code-input"
              placeholder="e.g. K7M2P"
              maxlength="8"
              autocomplete="off"
              value="${escapeHtml(mp.player.joinCodeInput)}"
              required
            />
          </div>
          <div>
            <label for="player-name-input" class="field-label">Your Name or Team Name</label>
            <input
              id="player-name-input"
              type="text"
              class="input"
              placeholder="e.g. Coach Mike, 6AM Crew"
              maxlength="32"
              autocomplete="off"
              value="${escapeHtml(mp.player.joinNameInput)}"
              required
            />
          </div>
          <div>
            <span class="field-label">Team Color</span>
            <div class="color-picker-row" id="player-color-picker">
              ${TEAM_COLORS.map(
                (c) => `
                <button
                  type="button"
                  class="color-swatch ${mp.player.joinColor === c.hex ? 'selected' : ''}"
                  style="background:${escapeHtml(c.hex)}"
                  data-player-color="${escapeHtml(c.hex)}"
                  aria-label="${escapeHtml(c.label)}"
                ></button>
              `
              ).join('')}
            </div>
          </div>
          <button type="submit" class="btn btn-primary btn-full">Join Game</button>
        </form>
      </section>
    `;

    document.getElementById('btn-back-to-host')?.addEventListener('click', exitPlayerMode);
    container.querySelectorAll('[data-player-color]').forEach((btn) => {
      btn.addEventListener('click', () => {
        mp.player.joinColor = btn.getAttribute('data-player-color');
        renderPlayerView();
      });
    });

    document.getElementById('player-join-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const code = (document.getElementById('player-code-input')?.value || '').trim().toUpperCase();
      const name = (document.getElementById('player-name-input')?.value || '').trim();
      mp.player.joinCodeInput = code;
      mp.player.joinNameInput = name;
      if (!code || !name) {
        showToast('Enter both a room code and your name.');
        return;
      }
      try {
        const res = await joinRoom(code, {
          name,
          color: mp.player.joinColor
        });
        mp.player.code = code;
        mp.player.playerId = res.playerId;
        mp.player.playerToken = res.playerToken;
        mp.player.teamId = res.teamId;
        mp.player.name = name;
        mp.player.room = res.room;
        if (!mp.host.code) {
          mp.playerLocked = true;
          try {
            const url = new URL(window.location.href);
            url.searchParams.set('join', code);
            window.history.replaceState(null, '', url.toString());
          } catch {
            // ignore history errors
          }
        }
        savePlayerSession({
          code,
          playerId: res.playerId,
          playerToken: res.playerToken,
          teamId: res.teamId,
          name
        });
        startPlayerPolling();
        renderPlayerView();
        showToast(`Joined room ${code}!`);
      } catch (err) {
        showToast(err.message || 'Could not join room.');
      }
    });
    return;
  }

  const room = mp.player.room;
  const myTeam = (room.teams || []).find((t) => t.id === mp.player.teamId);
  const myScore = myTeam ? myTeam.score : 0;
  const q = room.currentQuestion;
  const myResponse = (room.responses || []).find((r) => r.playerId === mp.player.playerId);

  let questionHtml = `
    <div class="question-empty">
      ${ICONS.ready}
      <h3>Waiting for Host</h3>
      <p>Hang tight — the next question will appear here automatically.</p>
    </div>
  `;

  if (q) {
    const diffKey = Object.prototype.hasOwnProperty.call(DIFFICULTY_LABELS, q.difficulty)
      ? q.difficulty
      : 'medium';
    const diffLabel = DIFFICULTY_LABELS[diffKey];
    const catName = getCategoryLabel(q.category, false);

    let bodyHtml = '';
    if (!room.choicesShown) {
      bodyHtml = '<div class="player-status-banner">Host is reading the question... Choices will appear shortly.</div>';
    } else {
      const choicesMarkup = (q.choices || [])
        .map((choice, idx) => {
          let cls = 'choice-btn';
          if (room.revealed) {
            if (idx === q.answerIndex) cls += ' is-correct';
            else if (myResponse && myResponse.choiceIndex === idx) cls += ' is-wrong';
            else cls += ' is-dimmed';
          } else if (myResponse && myResponse.choiceIndex === idx) {
            cls += ' is-correct';
          }
          const disabled = room.revealed || Boolean(myResponse) || mp.player.submitting ? 'disabled' : '';
          const marker = room.revealed && idx === q.answerIndex ? '✓' : CHOICE_LETTERS[idx];
          return `
            <button type="button" class="${cls}" data-player-choice="${idx}" ${disabled}>
              <span class="choice-letter">${marker}</span>
              <span>${escapeHtml(choice)}</span>
            </button>
          `;
        })
        .join('');

      let statusHtml = '';
      if (room.revealed) {
        if (myResponse && myResponse.choiceIndex === q.answerIndex) {
          statusHtml = `<div class="player-status-banner is-correct">✓ Correct! (+${q.points} pts)</div>`;
        } else if (myResponse) {
          statusHtml = '<div class="player-status-banner is-wrong">✕ Incorrect</div>';
        } else {
          statusHtml = '<div class="player-status-banner">Answer revealed!</div>';
        }
      } else if (myResponse) {
        statusHtml = '<div class="player-status-banner is-locked">Answer locked in! Waiting for host to reveal...</div>';
      }

      const expHtml = room.revealed && q.explanation
        ? `<div class="explanation-box"><strong>✓ ${CHOICE_LETTERS[q.answerIndex]}: ${escapeHtml(q.choices[q.answerIndex])}</strong>${escapeHtml(q.explanation)}</div>`
        : '';

      bodyHtml = `<div class="choices-list">${choicesMarkup}</div>${statusHtml}${expHtml}`;
    }

    questionHtml = `
      <div class="q-meta-row">
        <div class="badge-group">
          <span class="badge badge-cat">${escapeHtml(catName)}</span>
          <span class="badge badge-${diffKey}">${escapeHtml(diffLabel)} • ${q.points} PTS</span>
        </div>
      </div>
      <p class="q-prompt">${escapeHtml(q.question)}</p>
      ${bodyHtml}
    `;
  }

  const sortedTeams = [...(room.teams || [])].sort((a, b) => b.score - a.score);

  container.innerHTML = `
    <section class="card">
      <div class="player-top-bar">
        <div class="player-identity-pill">
          <span class="team-dot" style="background:${escapeHtml(myTeam?.color || '#212A59')}"></span>
          <span>${escapeHtml(mp.player.name)}</span>
          <span class="mp-players-pill">${escapeHtml(room.code)}</span>
        </div>
        <div class="mp-banner-actions">
          <span class="player-score-pill">${myScore} pts</span>
          <button type="button" class="btn btn-ghost btn-sm" id="btn-player-leave">Leave</button>
        </div>
      </div>
    </section>

    <section class="card question-stage" aria-live="polite">
      ${questionHtml}
    </section>

    <section class="card">
      <h2 class="section-title">Live Leaderboard</h2>
      <div class="player-leaderboard">
        ${sortedTeams
          .map(
            (t, idx) => `
            <div class="player-lb-row ${t.id === mp.player.teamId ? 'is-me' : ''}">
              <div class="player-lb-left">
                <span>#${idx + 1}</span>
                <span class="team-dot" style="background:${escapeHtml(t.color)}"></span>
                <span>${escapeHtml(t.name)}</span>
              </div>
              <span class="player-lb-score">${t.score}</span>
            </div>
          `
          )
          .join('')}
      </div>
    </section>
  `;

  document.getElementById('btn-player-leave')?.addEventListener('click', () => {
    stopPlayerPolling();
    mp.player.code = '';
    mp.player.playerId = null;
    mp.player.playerToken = null;
    mp.player.teamId = null;
    mp.player.room = null;
    clearPlayerSession();
    renderPlayerView();
  });

  container.querySelectorAll('[data-player-choice]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (mp.player.submitting) return;
      const idx = Number(btn.getAttribute('data-player-choice'));
      mp.player.submitting = true;
      try {
        const res = await submitPlayerAnswer(mp.player.code, {
          playerId: mp.player.playerId,
          playerToken: mp.player.playerToken,
          choiceIndex: idx,
          roundId: room.roundId
        });
        if (res.room) {
          mp.player.room = res.room;
        }
        renderPlayerView();
      } catch (err) {
        showToast(err.message || 'Could not submit answer.');
      } finally {
        mp.player.submitting = false;
      }
    });
  });
}

function renderAll() {
  renderHeaderAndBadges();
  renderHostMpBanner();
  renderScoreboardStrip();
  renderPlayControls();
  renderQuestionStage();
  renderTeamsTab();
  renderLogsTab();
  renderAdminTab();
  renderPlayerView();
}

/* ---------------- NAVIGATION & EVENTS ---------------- */

function switchTab(tabName) {
  ui.activeTab = tabName;
  document.querySelectorAll('.tab-panel').forEach((panel) => {
    const match = panel.id === `tab-${tabName}`;
    panel.hidden = !match;
    panel.classList.toggle('active', match);
  });
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    const match = btn.getAttribute('data-tab') === tabName;
    btn.classList.toggle('active', match);
    if (match) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });
  const toast = document.getElementById('toast');
  if (toast) toast.hidden = true;
  window.scrollTo(0, 0);
}

function bindEvents() {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    if (mp.mode === 'player' && mp.player.code && mp.player.playerId) {
      pollPlayerOnce();
    } else if (mp.mode === 'host' && mp.host.code && mp.host.hostToken) {
      pollHostOnce();
    }
  });

  document.getElementById('btn-open-player-mode')?.addEventListener('click', () => {
    if (mp.mode === 'player') {
      exitPlayerMode();
    } else {
      enterPlayerMode();
    }
  });

  // Bottom Nav
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
  });

  // Bottom Sheet Modal controls
  const backdrop = document.getElementById('sheet-backdrop');
  const sheetInput = document.getElementById('sheet-input');
  const sheetInputWrap = document.getElementById('sheet-input-wrap');

  document.getElementById('sheet-cancel')?.addEventListener('click', () => {
    closeSheet(sheetInputWrap?.hidden ? false : null);
  });

  document.getElementById('sheet-confirm')?.addEventListener('click', () => {
    closeSheet(sheetInputWrap?.hidden ? true : (sheetInput?.value ?? ''));
  });

  backdrop?.addEventListener('click', (e) => {
    if (e.target === backdrop) {
      closeSheet(sheetInputWrap?.hidden ? false : null);
    }
  });

  sheetInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      closeSheet(sheetInput.value);
    }
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && backdrop && !backdrop.hidden) {
      closeSheet(sheetInputWrap?.hidden ? false : null);
    }
  });

  // Collapsible filter toggles & random pulls
  document.getElementById('btn-toggle-filters')?.addEventListener('click', () => {
    ui.filtersExpandedWhileActive = true;
    renderPlayControls();
  });

  document.getElementById('btn-collapse-filters')?.addEventListener('click', () => {
    ui.filtersExpandedWhileActive = false;
    renderPlayControls();
  });

  document.getElementById('btn-pull-random')?.addEventListener('click', pullNextQuestion);
  document.getElementById('btn-redraw-compact')?.addEventListener('click', pullNextQuestion);

  // Create Team
  document.getElementById('create-team-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const input = document.getElementById('new-team-name');
    const res = addTeam(state, input.value, ui.selectedTeamColor);
    if (res.error) {
      showToast(res.error);
      return;
    }
    input.value = '';
    const colorIdx = TEAM_COLORS.findIndex((c) => c.hex === ui.selectedTeamColor);
    ui.selectedTeamColor = TEAM_COLORS[(colorIdx + 1) % TEAM_COLORS.length].hex;
    commitState(res.state);
    showToast(`Added "${res.team.name}"!`);
  });

  // Log Filters & Actions
  document.getElementById('log-filter-team')?.addEventListener('change', (e) => {
    ui.logTeamFilter = e.target.value;
    renderLogsTab();
  });

  document.getElementById('log-filter-type')?.addEventListener('change', (e) => {
    ui.logTypeFilter = e.target.value;
    renderLogsTab();
  });

  document.getElementById('btn-export-csv')?.addEventListener('click', () => {
    const csv = logsToCsv(state.logs);
    downloadFile('iron-valor-trivia-logs.csv', csv, 'text/csv;charset=utf-8');
    showToast('Logs exported as CSV.');
  });

  document.getElementById('btn-clear-logs')?.addEventListener('click', async () => {
    const confirmed = await openSheet({
      title: 'Clear Session Logs?',
      message: 'All log entries will be cleared. Team names and current scores will remain unchanged.',
      confirmText: 'Clear Logs',
      destructive: true
    });
    if (!confirmed) return;
    commitState(clearLogs(state));
    showToast('Logs cleared.');
  });

  // Admin Settings
  document.getElementById('setting-buzzer-mode')?.addEventListener('change', async (e) => {
    const enabled = e.target.value !== 'non-buzzer';
    let closedActiveRoom = false;
    if (!enabled && mp.host.code) {
      const code = mp.host.code;
      const token = mp.host.hostToken;
      closedActiveRoom = true;
      stopHostRoomLocal();
      try {
        await closeHostRoom(code, token);
      } catch {
        // ignore if already expired
      }
    }
    commitState({
      ...state,
      settings: { ...state.settings, buzzerMode: enabled }
    });
    if (closedActiveRoom) {
      showToast('Switched to Non-Buzzer Mode. Live room closed.');
    } else {
      showToast(enabled ? 'Buzzer Mode enabled.' : 'Non-Buzzer Mode enabled (Host only).');
    }
  });

  document.getElementById('setting-scoring-mode')?.addEventListener('change', (e) => {
    commitState({
      ...state,
      settings: { ...state.settings, scoringMode: e.target.value === 'flat' ? 'flat' : 'difficulty' }
    });
  });

  document.getElementById('setting-flat-points')?.addEventListener('change', (e) => {
    const val = Math.max(1, Math.min(10000, Math.trunc(Number(e.target.value) || 100)));
    commitState({ ...state, settings: { ...state.settings, flatPoints: val } });
  });

  document.getElementById('setting-auto-score-live')?.addEventListener('change', (e) => {
    commitState({ ...state, settings: { ...state.settings, autoRevealWhenAllAnswered: e.target.checked } });
  });

  document.getElementById('setting-wrong-penalty')?.addEventListener('change', (e) => {
    commitState({ ...state, settings: { ...state.settings, wrongPenalty: e.target.checked } });
  });

  document.getElementById('setting-auto-rotate')?.addEventListener('change', (e) => {
    commitState({ ...state, settings: { ...state.settings, autoRotateTeam: e.target.checked } });
  });

  document.getElementById('setting-show-choices')?.addEventListener('change', (e) => {
    const checked = e.target.checked;
    ui.choicesShown = checked;
    commitState({ ...state, settings: { ...state.settings, showChoicesByDefault: checked } });
  });

  // Admin Deck & Reset Buttons
  document.getElementById('btn-reset-deck')?.addEventListener('click', async () => {
    const confirmed = await openSheet({
      title: 'Reset Question Deck?',
      message: 'All questions will become available to pull again. Teams and scores will stay intact.',
      confirmText: 'Reset Deck'
    });
    if (!confirmed) return;
    ui.revealed = false;
    ui.pickedChoiceIndex = null;
    ui.missedTeamIds = [];
    commitState(resetDeck(state));
    showToast('Question deck reset!');
  });

  document.getElementById('btn-reset-scores')?.addEventListener('click', async () => {
    const confirmed = await openSheet({
      title: 'Zero All Scores?',
      message: 'Every team score will be set back to 0 and logged.',
      confirmText: 'Zero Scores',
      destructive: true
    });
    if (!confirmed) return;
    commitState(resetScores(state));
    showToast('All team scores set to 0.');
  });

  document.getElementById('btn-export-backup')?.addEventListener('click', () => {
    downloadFile('iron-valor-trivia-backup.json', exportBackup(state), 'application/json');
    showToast('Backup JSON downloaded.');
  });

  document.getElementById('input-import-backup')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const restored = importBackup(text);
      ui.revealed = false;
      ui.pickedChoiceIndex = null;
      ui.missedTeamIds = [];
      commitState(restored);
      showToast('Backup restored!');
    } catch {
      showToast('Invalid backup JSON file.');
    } finally {
      e.target.value = '';
    }
  });

  document.getElementById('btn-factory-reset')?.addEventListener('click', async () => {
    const confirmed = await openSheet({
      title: 'Factory Reset App?',
      message: 'This erases all teams, scores, logs, settings, and custom questions stored in this browser.',
      confirmText: 'Factory Reset',
      destructive: true
    });
    if (!confirmed) return;
    ui.revealed = false;
    ui.pickedChoiceIndex = null;
    ui.missedTeamIds = [];
    ui.filtersExpandedWhileActive = false;
    const fresh = createInitialState();
    ui.choicesShown = fresh.settings.showChoicesByDefault;
    ui.awardTargetTeamId = fresh.activeTeamId;
    commitState(fresh);
    showToast('Browser state reset to defaults.');
  });

  // Add Custom Question
  document.getElementById('custom-question-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const res = addCustomQuestion(state, {
      category: document.getElementById('cq-category').value,
      difficulty: document.getElementById('cq-difficulty').value,
      question: document.getElementById('cq-prompt').value,
      choices: [
        document.getElementById('cq-choice-0').value,
        document.getElementById('cq-choice-1').value,
        document.getElementById('cq-choice-2').value,
        document.getElementById('cq-choice-3').value
      ],
      answerIndex: Number(document.getElementById('cq-answer').value),
      explanation: document.getElementById('cq-explanation').value
    });

    if (res.error) {
      showToast(res.error);
      return;
    }

    e.target.reset();
    commitState(res.state);
    showToast('Custom question saved!');
  });
}

async function init() {
  bindEvents();
  try {
    const params = new URLSearchParams(window.location.search);
    const joinParam = (params.get('join') || '').trim().toUpperCase();
    const savedHost = loadHostSession();
    const savedPlayer = loadPlayerSession();

    // Joiners arriving via a ?join=CODE link are strictly locked to Player Mode
    // and never download the host question/answer bank.
    if (joinParam) {
      if (savedPlayer && savedPlayer.code === joinParam && savedPlayer.playerId) {
        try {
          const roomRes = await fetchRoom(joinParam, { playerId: savedPlayer.playerId });
          if (roomRes.room) {
            mp.player.code = savedPlayer.code;
            mp.player.playerId = savedPlayer.playerId;
            mp.player.playerToken = savedPlayer.playerToken;
            mp.player.teamId = savedPlayer.teamId;
            mp.player.name = savedPlayer.name;
            mp.player.room = roomRes.room;
          }
        } catch {
          clearPlayerSession();
        }
      }
      enterPlayerMode(joinParam, { lockToPlayer: true });
      return;
    }

    // If this browser has an active player session (and is not hosting), keep it locked in Player Mode on refresh.
    if ((!savedHost || !savedHost.code) && savedPlayer && savedPlayer.code && savedPlayer.playerId) {
      try {
        const roomRes = await fetchRoom(savedPlayer.code, { playerId: savedPlayer.playerId });
        if (roomRes.room) {
          mp.player.code = savedPlayer.code;
          mp.player.playerId = savedPlayer.playerId;
          mp.player.playerToken = savedPlayer.playerToken;
          mp.player.teamId = savedPlayer.teamId;
          mp.player.name = savedPlayer.name;
          mp.player.room = roomRes.room;
          enterPlayerMode(savedPlayer.code, { lockToPlayer: true });
          return;
        }
      } catch {
        clearPlayerSession();
      }
    }

    const res = await fetch('./data/questions.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    baseCategories = Array.isArray(data.categories) ? data.categories : [];
    baseQuestions = Array.isArray(data.questions) ? data.questions : [];

    if (savedHost && savedHost.code && savedHost.hostToken) {
      try {
        const roomRes = await fetchRoom(savedHost.code, { hostToken: savedHost.hostToken });
        if (roomRes.room) {
          mp.host.code = savedHost.code;
          mp.host.hostToken = savedHost.hostToken;
          mp.host.players = roomRes.room.players || [];
          mp.host.responses = roomRes.room.responses || [];
          mp.host.roundId = roomRes.room.roundId || makeId('round');
          mp.host.scoredRoundId = roomRes.room.scoredRoundId || null;
          state = mergeRoomTeams(state, roomRes.room.teams || []);
          saveState(state);
          startHostPolling();
        }
      } catch {
        clearHostSession();
      }
    }

    renderAll();
  } catch (err) {
    const stage = document.getElementById('question-stage');
    if (stage) {
      stage.innerHTML = `
        <div class="question-empty">
          <h3>Could Not Load Questions</h3>
          <p>Serve this app over HTTP (e.g. GitHub Pages or a local server). Error: ${escapeHtml(err.message)}</p>
        </div>
      `;
    }
  }
}

init();
