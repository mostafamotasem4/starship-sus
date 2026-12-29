import {
  COLORS,
  EMERGENCY_TABLE,
  GHOST_SPEED,
  KILL_RANGE,
  MAP_HEIGHT,
  MAP_WIDTH,
  PLAYER_RADIUS,
  PLAYER_SPEED,
  REPORT_RANGE,
  ROOMS,
  SABOTAGE_PANELS,
  TASKS,
  USE_RANGE,
  VENT_RANGE,
  VENTS,
  VISION_CREW,
  VISION_GHOST,
  VISION_IMPOSTOR,
  VISION_LIGHTS_OUT,
  WALLS,
  dist,
  hasLineOfSight,
  resolveCircleWallCollisions,
} from '/shared/mapData.js';
import { sfx } from './audio.js';
import { openTaskModal } from './tasks.js';

const socket = io();
const colorMap = new Map(COLORS.map((c) => [c.id, c]));

// DOM refs
const $ = (id) => document.getElementById(id);
const canvas = $('gameCanvas');
const ctx = canvas.getContext('2d');
const fogCanvas = document.createElement('canvas');
const fogCtx = fogCanvas.getContext('2d');
const minimapCanvas = $('minimapCanvas');
const mmCtx = minimapCanvas.getContext('2d');

const homeScreen = $('homeScreen');
const lobbyScreen = $('lobbyScreen');
const hud = $('hud');
const revealOverlay = $('revealOverlay');
const gameoverOverlay = $('gameoverOverlay');
const meetingOverlay = $('meetingOverlay');
const mapModal = $('mapModal');
const taskModal = $('taskModal');
const taskModalTitle = $('taskModalTitle');
const taskModalBody = $('taskModalBody');
const sabotageMenu = $('sabotageMenu');
const reactorVignette = $('reactorVignette');
const sabotageBanner = $('sabotageBanner');
const rotatePrompt = $('rotatePrompt');

// State
let selectedHomeColor = COLORS[0].id;
let roomState = null;
let selfId = null;
let selfRole = null;
let selfAlive = true;
let selfInVentId = null;
let selfKillCd = 0;
let selfEmergencyCd = 0;
let selfEmergenciesLeft = 1;
let selfTasks = [];
let globalTaskProgress = { done: 0, total: 0 };
let sabotageState = {
  active: null,
  timeLeft: 0,
  cooldown: 0,
  switches: [true, true, true, true, true],
  reactorHolders: { top: 0, bottom: 0 },
};

let worldPlayers = new Map(); // id -> interpolated player object
let worldBodies = [];
let localPos = { x: EMERGENCY_TABLE.x, y: EMERGENCY_TABLE.y + 112, facing: 1, moving: false };
let activeModalType = null; // null | 'task' | 'lights' | 'reactor'
let activeReactorPad = null;
let lightSwitchBtns = [];
let hasVoted = false;
let votedIds = new Set();
let myVoteTarget = null;
let meetingInterval = null;
let lastMoveSentAt = 0;
let animTime = 0;
let lastFrameAt = performance.now();

// Input
const keys = new Set();
const joy = { active: false, pointerId: null, dx: 0, dy: 0 };

// Unlock audio on first pointer event
window.addEventListener('pointerdown', () => sfx.unlock(), { once: true });

// Rotate prompt (touch portrait only)
function checkOrientation() {
  const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  const portrait = window.innerHeight > window.innerWidth;
  rotatePrompt.classList.toggle('hidden', !(isTouch && portrait));
}
window.addEventListener('resize', () => {
  resizeCanvas();
  checkOrientation();
});
checkOrientation();

function resizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  fogCanvas.width = window.innerWidth;
  fogCanvas.height = window.innerHeight;
}
resizeCanvas();

// Mute button
function updateMuteBtn() {
  $('muteBtn').textContent = sfx.muted ? 'OFF' : 'SFX';
}
updateMuteBtn();
$('muteBtn').addEventListener('click', () => {
  sfx.toggleMute();
  updateMuteBtn();
});

// Build color pickers
function renderColorPicker(containerEl, activeColorId, takenIds, onPick) {
  containerEl.innerHTML = '';
  for (const c of COLORS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'color-swatch';
    btn.style.background = c.body;
    btn.title = c.name;
    const isTaken = takenIds.has(c.id) && c.id !== activeColorId;
    if (c.id === activeColorId) btn.classList.add('selected');
    if (isTaken) {
      btn.classList.add('taken');
      btn.disabled = true;
    } else {
      btn.addEventListener('click', () => onPick(c.id));
    }
    containerEl.appendChild(btn);
  }
}

function renderHomeColorPicker() {
  renderColorPicker($('homeColorPicker'), selectedHomeColor, new Set(), (id) => {
    selectedHomeColor = id;
    renderHomeColorPicker();
  });
}
renderHomeColorPicker();

// Check URL ?room=XXXX
const urlParams = new URLSearchParams(window.location.search);
const urlRoom = urlParams.get('room');
if (urlRoom) {
  $('codeInput').value = urlRoom.toUpperCase().slice(0, 4);
}

// Restore saved session if present
function saveSession(code, token, name) {
  sessionStorage.setItem('sus_session', JSON.stringify({ code, token, name }));
}
function loadSession() {
  try {
    return JSON.parse(sessionStorage.getItem('sus_session') || 'null');
  } catch {
    return null;
  }
}
function clearSession() {
  sessionStorage.removeItem('sus_session');
}

const savedName = localStorage.getItem('starship_sus_name');
if (savedName) $('nameInput').value = savedName;

// Auto-reconnect on socket connect if session matches
socket.on('connect', () => {
  const sess = loadSession();
  if (sess && sess.code && sess.token && !roomState) {
    socket.emit('room:join', { code: sess.code, name: sess.name, token: sess.token }, (res) => {
      if (res?.ok) {
        selfId = res.playerId;
      } else {
        clearSession();
      }
    });
  }
});

// Home buttons
$('createRoomBtn').addEventListener('click', () => {
  sfx.unlock();
  const name = $('nameInput').value.trim() || 'Captain';
  localStorage.setItem('starship_sus_name', name);
  $('homeError').textContent = '';
  socket.emit('room:create', { name, colorId: selectedHomeColor }, (res) => {
    if (!res?.ok) {
      $('homeError').textContent = res?.error || 'Could not create room.';
      return;
    }
    selfId = res.playerId;
    saveSession(res.code, res.token, name);
  });
});

$('joinRoomBtn').addEventListener('click', () => {
  sfx.unlock();
  const name = $('nameInput').value.trim() || 'Crew';
  const code = $('codeInput').value.trim().toUpperCase();
  if (code.length !== 4) {
    $('homeError').textContent = 'Enter a 4-letter room code.';
    return;
  }
  localStorage.setItem('starship_sus_name', name);
  $('homeError').textContent = '';
  socket.emit('room:join', { code, name, colorId: selectedHomeColor }, (res) => {
    if (!res?.ok) {
      $('homeError').textContent = res?.error || 'Could not join room.';
      return;
    }
    selfId = res.playerId;
    saveSession(res.code, res.token, name);
  });
});

// Lobby buttons
$('copyLinkBtn').addEventListener('click', () => {
  if (!roomState) return;
  const link = `${window.location.origin}/?room=${roomState.code}`;
  navigator.clipboard?.writeText(link).then(() => {
    $('copyLinkBtn').textContent = 'Copied!';
    setTimeout(() => { $('copyLinkBtn').textContent = 'Copy Link'; }, 1400);
  }).catch(() => {
    prompt('Share this link:', link);
  });
});

function leaveToHome() {
  socket.emit('room:leave');
  clearSession();
  roomState = null;
  selfRole = null;
  closeAllModals();
  showOnlyScreen('home');
}
$('leaveLobbyBtn').addEventListener('click', leaveToHome);
$('hudLeaveBtn').addEventListener('click', () => {
  if (confirm('Leave this game?')) leaveToHome();
});

const settingBindings = [
  ['setImpostors', 'impostors'],
  ['setKillCd', 'killCooldown'],
  ['setDiscTime', 'discussionTime'],
  ['setVoteTime', 'votingTime'],
  ['setTasks', 'tasksPerPlayer'],
  ['setEmerg', 'emergenciesPerPlayer'],
];
for (const [id, key] of settingBindings) {
  $(id).addEventListener('change', () => {
    socket.emit('lobby:settings', { [key]: Number($(id).value) });
  });
}
$('setTestMode').addEventListener('change', () => {
  socket.emit('lobby:settings', { testMode: $('setTestMode').checked });
});
$('startGameBtn').addEventListener('click', () => {
  $('lobbyError').textContent = '';
  socket.emit('lobby:start');
});
$('playAgainBtn').addEventListener('click', () => {
  socket.emit('lobby:playAgain');
});

// Task list toggle
$('taskListToggle').addEventListener('click', () => {
  $('taskList').classList.toggle('hidden');
});

// Map modal
$('mapBtn').addEventListener('click', () => {
  mapModal.classList.remove('hidden');
  drawMinimap();
});
$('closeMapBtn').addEventListener('click', () => mapModal.classList.add('hidden'));

// Close task / sabotage modals
$('closeTaskBtn').addEventListener('click', closeTaskModal);
function closeTaskModal() {
  if (activeModalType === 'reactor' && activeReactorPad) {
    socket.emit('sabotage:reactorHold', { pad: activeReactorPad, holding: false });
    activeReactorPad = null;
  }
  activeModalType = null;
  lightSwitchBtns = [];
  taskModal.classList.add('hidden');
  taskModalBody.innerHTML = '';
}
function closeAllModals() {
  closeTaskModal();
  mapModal.classList.add('hidden');
  sabotageMenu.classList.add('hidden');
}

// Sabotage menu
$('closeSabMenuBtn').addEventListener('click', () => sabotageMenu.classList.add('hidden'));
$('trigLightsBtn').addEventListener('click', () => {
  socket.emit('impostor:sabotage', { type: 'lights' });
  sabotageMenu.classList.add('hidden');
});
$('trigReactorBtn').addEventListener('click', () => {
  socket.emit('impostor:sabotage', { type: 'reactor' });
  sabotageMenu.classList.add('hidden');
});

// Action buttons
$('btnUse').addEventListener('click', () => handleUse());
$('btnReport').addEventListener('click', () => handleReport());
$('btnKill').addEventListener('click', () => handleKill());
$('btnVent').addEventListener('click', () => handleVentToggle());
$('btnSabotage').addEventListener('click', () => {
  if (selfRole === 'impostor' && selfAlive && !sabotageState.active && sabotageState.cooldown <= 0) {
    sabotageMenu.classList.remove('hidden');
  }
});

// Keyboard shortcuts
window.addEventListener('keydown', (e) => {
  if (document.activeElement?.tagName === 'INPUT') return;
  const k = e.key.toLowerCase();
  keys.add(k);
  if (roomState?.phase === 'playing' && !activeModalType) {
    if (k === 'e' || k === ' ') handleUse();
    if (k === 'r') handleReport();
    if (k === 'q') handleKill();
    if (k === 'v') handleVentToggle();
    if (k === 'm') {
      mapModal.classList.toggle('hidden');
      if (!mapModal.classList.contains('hidden')) drawMinimap();
    }
  }
});
window.addEventListener('keyup', (e) => {
  keys.delete(e.key.toLowerCase());
});

// Virtual joystick
const joyBase = $('joystickBase');
const joyKnob = $('joystickKnob');
const joyZone = $('joystickZone');

function updateJoy(e) {
  const rect = joyBase.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  let dx = e.clientX - cx;
  let dy = e.clientY - cy;
  const maxR = 40;
  const d = Math.hypot(dx, dy);
  if (d > maxR) {
    dx = (dx / d) * maxR;
    dy = (dy / d) * maxR;
  }
  joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
  joy.dx = dx / maxR;
  joy.dy = dy / maxR;
}

joyZone.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  joy.active = true;
  joy.pointerId = e.pointerId;
  joyZone.setPointerCapture(e.pointerId);
  updateJoy(e);
});
joyZone.addEventListener('pointermove', (e) => {
  if (!joy.active || e.pointerId !== joy.pointerId) return;
  e.preventDefault();
  updateJoy(e);
});
function endJoy(e) {
  if (joy.pointerId !== e.pointerId) return;
  joy.active = false;
  joy.pointerId = null;
  joy.dx = 0;
  joy.dy = 0;
  joyKnob.style.transform = 'translate(0px, 0px)';
}
joyZone.addEventListener('pointerup', endJoy);
joyZone.addEventListener('pointercancel', endJoy);

// Meeting chat & skip vote
$('chatForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = $('chatInput').value.trim();
  if (!text) return;
  socket.emit('meeting:chat', { text });
  $('chatInput').value = '';
});
$('skipVoteBtn').addEventListener('click', () => {
  if (roomState?.phase !== 'voting' || !selfAlive || hasVoted) return;
  hasVoted = true;
  myVoteTarget = 'skip';
  socket.emit('meeting:vote', { targetId: 'skip' });
  renderVoteGrid();
});

// --- Socket Event Handlers ---
socket.on('room:error', ({ message }) => {
  if (roomState?.phase === 'lobby') {
    $('lobbyError').textContent = message;
  } else {
    $('homeError').textContent = message;
  }
  sfx.play('error');
});

socket.on('room:state', (state) => {
  const prevPhase = roomState?.phase;
  roomState = state;
  selfId = state.selfId;
  selfRole = state.selfRole;
  selfTasks = state.selfTasks || [];
  selfEmergenciesLeft = state.emergenciesLeft ?? selfEmergenciesLeft;
  globalTaskProgress = state.taskProgress || globalTaskProgress;
  sabotageState = { ...sabotageState, ...(state.sabotage || {}) };

  const me = state.players.find((p) => p.id === selfId);
  if (me) selfAlive = me.alive;

  if (state.phase === 'lobby') {
    closeAllModals();
    showOnlyScreen('lobby');
    renderLobby();
  } else if (state.phase === 'reveal') {
    closeAllModals();
    showOnlyScreen('reveal');
  } else if (state.phase === 'playing') {
    showOnlyScreen('playing');
    if (prevPhase !== 'playing') {
      closeAllModals();
      // Sync local position from server after meeting/start
      worldPlayers.delete(selfId);
    }
    updateHudStatic();
  } else if (state.phase === 'discussion' || state.phase === 'voting') {
    closeAllModals();
    showOnlyScreen('meeting');
    if (state.meeting) {
      votedIds = new Set(state.meeting.votedIds || []);
    }
    renderMeetingHeader();
    renderVoteGrid();
  } else if (state.phase === 'eject') {
    showOnlyScreen('meeting');
    if (state.result) renderMeetingResult(state.result);
  } else if (state.phase === 'gameover') {
    closeAllModals();
    showOnlyScreen('gameover');
    if (state.winner) renderGameOver(state.winner, state.players);
  }

  // Close lights/reactor modal automatically if sabotage resolved
  if (!sabotageState.active && (activeModalType === 'lights' || activeModalType === 'reactor')) {
    closeTaskModal();
  }
});

socket.on('game:reveal', ({ role, impostors }) => {
  selfRole = role;
  const roleText = $('revealRoleText');
  const subText = $('revealSubText');
  roleText.textContent = role === 'impostor' ? 'IMPOSTOR' : 'CREWMATE';
  roleText.className = `reveal-role ${role}`;
  if (role === 'impostor') {
    subText.textContent = impostors.length > 1
      ? `Fellow impostors: ${impostors.join(', ')}`
      : 'Eliminate the crewmates without getting caught.';
  } else {
    subText.textContent = 'Finish your tasks and eject the impostor.';
  }
  showOnlyScreen('reveal');
});

socket.on('game:tick', (tick) => {
  if (!roomState) return;
  globalTaskProgress = tick.taskProgress;
  sabotageState = tick.sabotage;
  worldBodies = tick.bodies || [];
  selfKillCd = tick.self.killCooldown;
  selfEmergencyCd = tick.self.emergencyCooldown;
  selfEmergenciesLeft = tick.self.emergenciesLeft;
  selfInVentId = tick.self.inVentId;
  selfAlive = tick.self.alive;

  const seen = new Set();
  for (const p of tick.players) {
    seen.add(p.id);
    if (p.id === selfId) {
      const existing = worldPlayers.get(p.id);
      if (!existing || selfInVentId) {
        localPos.x = p.x;
        localPos.y = p.y;
      } else {
        const drift = dist(localPos.x, localPos.y, p.x, p.y);
        if (drift > 65) {
          localPos.x += (p.x - localPos.x) * 0.4;
          localPos.y += (p.y - localPos.y) * 0.4;
        }
      }
      worldPlayers.set(p.id, { ...p, x: localPos.x, y: localPos.y });
    } else {
      const existing = worldPlayers.get(p.id);
      if (existing) {
        existing.tx = p.x;
        existing.ty = p.y;
        existing.facing = p.facing;
        existing.moving = p.moving;
        existing.alive = p.alive;
        existing.role = p.role;
      } else {
        worldPlayers.set(p.id, { ...p, tx: p.x, ty: p.y });
      }
    }
  }
  for (const id of worldPlayers.keys()) {
    if (!seen.has(id)) worldPlayers.delete(id);
  }

  // Update lights modal live if open
  if (activeModalType === 'lights' && lightSwitchBtns.length === 5) {
    sabotageState.switches.forEach((on, i) => {
      lightSwitchBtns[i].classList.toggle('on', on);
    });
  }

  updateHudLive();
});

socket.on('game:sfx', ({ type }) => sfx.play(type));

socket.on('meeting:started', ({ callerName, reportedName, reason, discussionEndAt, votingEndAt }) => {
  hasVoted = false;
  myVoteTarget = null;
  votedIds = new Set();
  $('chatLog').innerHTML = '';
  $('meetingResultBanner').classList.add('hidden');
  $('meetingTitle').textContent = reason === 'emergency' ? 'EMERGENCY MEETING' : 'BODY REPORTED';
  $('meetingSub').textContent = reason === 'emergency'
    ? `Called by ${callerName}`
    : `${callerName} reported ${reportedName}'s body`;

  if (roomState) {
    roomState.meeting = {
      callerName,
      reportedName,
      reason,
      discussionEndAt,
      votingEndAt,
      votedIds: [],
    };
  }
  startMeetingTimer();
});

socket.on('meeting:chat', (msg) => {
  const row = document.createElement('div');
  row.className = 'chat-msg' + (msg.ghostOnly ? ' ghost' : '');
  const sender = document.createElement('strong');
  const col = colorMap.get(msg.senderColor);
  sender.style.color = col ? col.body : '#93c5fd';
  sender.textContent = (msg.ghostOnly ? '[GHOST] ' : '') + msg.senderName + ': ';
  const body = document.createElement('span');
  body.textContent = msg.text;
  row.appendChild(sender);
  row.appendChild(body);
  const log = $('chatLog');
  log.appendChild(row);
  log.scrollTop = log.scrollHeight;
});

socket.on('meeting:votes', ({ votedIds: ids }) => {
  votedIds = new Set(ids || []);
  renderVoteGrid();
});

socket.on('meeting:result', (result) => {
  renderMeetingResult(result);
});

socket.on('game:over', ({ winner, reason, revealPlayers }) => {
  sfx.play(winner === selfRole ? 'win' : 'lose');
  renderGameOver({ team: winner, reason }, revealPlayers);
});

// --- Screen Helpers ---
function showOnlyScreen(name) {
  homeScreen.classList.toggle('hidden', name !== 'home');
  lobbyScreen.classList.toggle('hidden', name !== 'lobby');
  hud.classList.toggle('hidden', name !== 'playing');
  revealOverlay.classList.toggle('hidden', name !== 'reveal');
  meetingOverlay.classList.toggle('hidden', name !== 'meeting');
  gameoverOverlay.classList.toggle('hidden', name !== 'gameover');
}

function renderLobby() {
  if (!roomState) return;
  $('lobbyCode').textContent = roomState.code;
  $('hudRoomCode').textContent = roomState.code;
  $('playerCount').textContent = String(roomState.players.length);

  const list = $('lobbyPlayerList');
  list.innerHTML = '';
  const taken = new Set();
  let myColor = selectedHomeColor;
  for (const p of roomState.players) {
    taken.add(p.colorId);
    if (p.id === selfId) myColor = p.colorId;
    const li = document.createElement('li');
    li.className = 'player-item';
    const dot = document.createElement('span');
    dot.className = 'player-dot';
    dot.style.background = colorMap.get(p.colorId)?.body || '#fff';
    const nm = document.createElement('span');
    nm.textContent = p.name + (p.id === selfId ? ' (You)' : '');
    const tag = document.createElement('span');
    tag.className = 'player-tag';
    tag.textContent = p.isHost ? 'HOST' : '';
    li.appendChild(dot);
    li.appendChild(nm);
    li.appendChild(tag);
    list.appendChild(li);
  }

  renderColorPicker($('lobbyColorPicker'), myColor, taken, (cid) => {
    socket.emit('lobby:color', { colorId: cid });
  });

  const isHost = roomState.hostId === selfId;
  const s = roomState.settings;
  $('setImpostors').value = String(s.impostors);
  $('setKillCd').value = String(s.killCooldown);
  $('setDiscTime').value = String(s.discussionTime);
  $('setVoteTime').value = String(s.votingTime);
  $('setTasks').value = String(s.tasksPerPlayer);
  $('setEmerg').value = String(s.emergenciesPerPlayer);
  $('setTestMode').checked = Boolean(s.testMode);

  for (const id of ['setImpostors', 'setKillCd', 'setDiscTime', 'setVoteTime', 'setTasks', 'setEmerg', 'setTestMode']) {
    $(id).disabled = !isHost;
  }
  const minPlayers = s.testMode ? 2 : 4;
  $('startGameBtn').disabled = !isHost || roomState.players.length < minPlayers;
  $('startGameBtn').textContent = isHost
    ? (roomState.players.length < minPlayers ? `Need ${minPlayers}+ Players` : 'Start Game')
    : 'Waiting for host...';
}

function updateHudStatic() {
  const isImp = selfRole === 'impostor';
  $('btnKill').classList.toggle('hidden', !isImp);
  $('btnVent').classList.toggle('hidden', !isImp);
  $('btnSabotage').classList.toggle('hidden', !isImp);
  $('hudRoomCode').textContent = roomState?.code || '----';

  // Render my tasks list
  const list = $('taskList');
  list.innerHTML = '';
  if (isImp) {
    const li = document.createElement('li');
    li.textContent = 'Fake tasks & sabotage the ship';
    li.style.color = '#f87171';
    list.appendChild(li);
  } else {
    for (const t of selfTasks) {
      const st = TASKS.find((x) => x.id === t.id);
      if (!st) continue;
      const room = ROOMS.find((r) => r.id === st.roomId);
      const li = document.createElement('li');
      li.className = t.done ? 'done' : '';
      li.textContent = `${st.label} (${room ? room.name : ''})`;
      list.appendChild(li);
    }
  }
}

function updateHudLive() {
  const pct = globalTaskProgress.total > 0
    ? (globalTaskProgress.done / globalTaskProgress.total) * 100
    : 0;
  $('taskBarFill').style.width = `${pct}%`;
  $('taskBarCount').textContent = `${globalTaskProgress.done}/${globalTaskProgress.total}`;

  // Sabotage banner & vignette
  if (sabotageState.active === 'lights') {
    sabotageBanner.textContent = 'LIGHTS SABOTAGED — Electrical';
    sabotageBanner.classList.remove('hidden');
    reactorVignette.classList.add('hidden');
  } else if (sabotageState.active === 'reactor') {
    sabotageBanner.textContent = `REACTOR MELTDOWN — ${Math.ceil(sabotageState.timeLeft)}s`;
    sabotageBanner.classList.remove('hidden');
    reactorVignette.classList.remove('hidden');
  } else {
    sabotageBanner.classList.add('hidden');
    reactorVignette.classList.add('hidden');
  }

  // Contextual action button enablement
  const useAction = getNearestUseAction();
  $('btnUse').disabled = !useAction || Boolean(selfInVentId);
  $('useLabel').textContent = useAction ? useAction.shortLabel : 'USE';

  const nearBody = getNearestBody();
  $('btnReport').disabled = !selfAlive || !nearBody || Boolean(selfInVentId);

  if (selfRole === 'impostor') {
    const target = getNearestKillTarget();
    const canKill = selfAlive && !selfInVentId && selfKillCd <= 0 && Boolean(target);
    $('btnKill').disabled = !canKill;
    $('cdKill').textContent = selfKillCd > 0 ? `${Math.ceil(selfKillCd)}s` : '';

    const nearVent = getNearestVent();
    $('btnVent').disabled = !selfAlive || (!selfInVentId && !nearVent);
    $('ventLabel').textContent = selfInVentId ? 'EXIT' : 'VENT';

    const canSab = selfAlive && !sabotageState.active && sabotageState.cooldown <= 0;
    $('btnSabotage').disabled = !canSab;
    $('cdSab').textContent = sabotageState.cooldown > 0 && !sabotageState.active
      ? `${Math.ceil(sabotageState.cooldown)}s`
      : '';

    renderVentHopBar();
  } else {
    $('ventHopBar').classList.add('hidden');
  }
}

function renderVentHopBar() {
  const bar = $('ventHopBar');
  if (!selfInVentId) {
    bar.classList.add('hidden');
    return;
  }
  const current = VENTS.find((v) => v.id === selfInVentId);
  if (!current) {
    bar.classList.add('hidden');
    return;
  }
  bar.innerHTML = '';
  for (const linkId of current.links) {
    const dest = VENTS.find((v) => v.id === linkId);
    const room = ROOMS.find((r) => r.id === dest?.roomId);
    const btn = document.createElement('button');
    btn.className = 'vent-hop-btn';
    btn.textContent = `Hop → ${room ? room.name : linkId}`;
    btn.addEventListener('click', () => {
      socket.emit('impostor:vent', { action: 'hop', ventId: linkId });
    });
    bar.appendChild(btn);
  }
  bar.classList.remove('hidden');
}

function renderMeetingHeader() {
  if (!roomState?.meeting) return;
  const isVoting = roomState.phase === 'voting';
  $('meetingPhaseTag').textContent = isVoting ? 'VOTING' : 'DISCUSSION';
  $('skipVoteBtn').disabled = !isVoting || !selfAlive || hasVoted;
}

function startMeetingTimer() {
  if (meetingInterval) clearInterval(meetingInterval);
  meetingInterval = setInterval(() => {
    if (!roomState?.meeting || (roomState.phase !== 'discussion' && roomState.phase !== 'voting')) {
      clearInterval(meetingInterval);
      return;
    }
    const endAt = roomState.phase === 'discussion'
      ? roomState.meeting.discussionEndAt
      : roomState.meeting.votingEndAt;
    const left = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
    $('meetingTimer').textContent = `${left}s`;
    renderMeetingHeader();
  }, 250);
}

function renderVoteGrid() {
  if (!roomState) return;
  const grid = $('voteGrid');
  grid.innerHTML = '';
  const canVote = roomState.phase === 'voting' && selfAlive && !hasVoted;

  for (const p of roomState.players) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'vote-card' + (!p.alive ? ' dead' : '') + (myVoteTarget === p.id ? ' selected' : '');
    btn.disabled = !canVote || !p.alive || p.disconnected;

    const dot = document.createElement('span');
    dot.className = 'player-dot';
    dot.style.background = colorMap.get(p.colorId)?.body || '#fff';
    const name = document.createElement('span');
    name.textContent = p.name + (!p.alive ? ' (DEAD)' : '');
    btn.appendChild(dot);
    btn.appendChild(name);

    if (votedIds.has(p.id)) {
      const chk = document.createElement('span');
      chk.className = 'vote-check';
      chk.textContent = '✓';
      btn.appendChild(chk);
    }

    btn.addEventListener('click', () => {
      if (!canVote) return;
      hasVoted = true;
      myVoteTarget = p.id;
      socket.emit('meeting:vote', { targetId: p.id });
      renderVoteGrid();
    });
    grid.appendChild(btn);
  }
  $('skipVoteBtn').disabled = !canVote;
}

function renderMeetingResult(res) {
  const banner = $('meetingResultBanner');
  banner.innerHTML = '';
  const headline = document.createElement('div');
  if (res.outcome === 'ejected') {
    const roleLabel = res.ejectedRole === 'impostor' ? 'An Impostor' : 'Not An Impostor';
    headline.textContent = `${res.ejectedName} was ejected. (${roleLabel})`;
    headline.style.color = res.ejectedRole === 'impostor' ? '#4ade80' : '#fca5a5';
  } else if (res.outcome === 'tie') {
    headline.textContent = 'No one was ejected. (Tie)';
  } else {
    headline.textContent = 'No one was ejected. (Skipped)';
  }
  banner.appendChild(headline);

  if (Array.isArray(res.voteBreakdown) && res.voteBreakdown.length > 0) {
    const list = document.createElement('div');
    list.style.fontSize = '0.8rem';
    list.style.color = '#94a3b8';
    list.style.fontWeight = '500';
    list.textContent = res.voteBreakdown
      .map((v) => `${v.voterName} → ${v.targetName === 'skip' ? 'Skip' : v.targetName}`)
      .join('  •  ');
    banner.appendChild(list);
  }

  banner.classList.remove('hidden');
}

function renderGameOver(winner, players) {
  const title = $('gameoverTitle');
  title.textContent = winner.team === 'crew' ? 'CREWMATES WIN' : 'IMPOSTORS WIN';
  title.className = `gameover-title ${winner.team}`;
  $('gameoverReason').textContent = winner.reason;

  const list = $('gameoverRoles');
  list.innerHTML = '';
  for (const p of players) {
    const li = document.createElement('li');
    li.className = 'player-item';
    const dot = document.createElement('span');
    dot.className = 'player-dot';
    dot.style.background = colorMap.get(p.colorId)?.body || '#fff';
    const nm = document.createElement('span');
    nm.textContent = p.name;
    const tag = document.createElement('span');
    tag.className = 'player-tag';
    tag.style.color = p.role === 'impostor' ? '#f87171' : '#38bdf8';
    tag.textContent = p.role.toUpperCase();
    li.appendChild(dot);
    li.appendChild(nm);
    li.appendChild(tag);
    list.appendChild(li);
  }

  const isHost = roomState?.hostId === selfId;
  $('playAgainBtn').classList.toggle('hidden', !isHost);
  $('gameoverWait').classList.toggle('hidden', isHost);
}

// --- Nearest Interactions ---
function getNearestUseAction() {
  if (!roomState || roomState.phase !== 'playing') return null;

  // Sabotage fixes (living players, including impostors)
  if (selfAlive && sabotageState.active === 'lights') {
    if (dist(localPos.x, localPos.y, SABOTAGE_PANELS.lights.x, SABOTAGE_PANELS.lights.y) <= USE_RANGE) {
      return { kind: 'lights', shortLabel: 'FIX' };
    }
  }
  if (selfAlive && sabotageState.active === 'reactor') {
    if (dist(localPos.x, localPos.y, SABOTAGE_PANELS.reactorTop.x, SABOTAGE_PANELS.reactorTop.y) <= USE_RANGE) {
      return { kind: 'reactor', pad: 'top', shortLabel: 'HOLD' };
    }
    if (dist(localPos.x, localPos.y, SABOTAGE_PANELS.reactorBottom.x, SABOTAGE_PANELS.reactorBottom.y) <= USE_RANGE) {
      return { kind: 'reactor', pad: 'bottom', shortLabel: 'HOLD' };
    }
  }

  // Emergency button
  if (
    selfAlive &&
    !sabotageState.active &&
    selfEmergenciesLeft > 0 &&
    selfEmergencyCd <= 0 &&
    dist(localPos.x, localPos.y, EMERGENCY_TABLE.x, EMERGENCY_TABLE.y) <= USE_RANGE
  ) {
    return { kind: 'emergency', shortLabel: 'CALL' };
  }

  // Tasks (crewmates, including ghosts)
  if (selfRole === 'crew') {
    for (const t of selfTasks) {
      if (t.done) continue;
      const st = TASKS.find((x) => x.id === t.id);
      if (st && dist(localPos.x, localPos.y, st.x, st.y) <= USE_RANGE) {
        return { kind: 'task', task: st, shortLabel: 'TASK' };
      }
    }
  }
  return null;
}

function getNearestBody() {
  for (const b of worldBodies) {
    if (dist(localPos.x, localPos.y, b.x, b.y) <= REPORT_RANGE) return b;
  }
  return null;
}

function getNearestKillTarget() {
  let best = null;
  let bestD = KILL_RANGE;
  for (const p of worldPlayers.values()) {
    if (p.id === selfId || !p.alive || p.role === 'impostor') continue;
    const d = dist(localPos.x, localPos.y, p.x, p.y);
    if (d <= bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

function getNearestVent() {
  for (const v of VENTS) {
    if (dist(localPos.x, localPos.y, v.x, v.y) <= VENT_RANGE) return v;
  }
  return null;
}

function handleUse() {
  const act = getNearestUseAction();
  if (!act) return;
  if (act.kind === 'emergency') {
    socket.emit('meeting:emergency', {});
  } else if (act.kind === 'task') {
    activeModalType = 'task';
    openTaskModal(
      taskModal,
      taskModalBody,
      taskModalTitle,
      act.task,
      () => {
        socket.emit('task:complete', { taskId: act.task.id });
        closeTaskModal();
      },
      () => sfx.play('error')
    );
  } else if (act.kind === 'lights') {
    openLightsModal();
  } else if (act.kind === 'reactor') {
    openReactorModal(act.pad);
  }
}

function handleReport() {
  const body = getNearestBody();
  if (body) socket.emit('meeting:report', { bodyId: body.id });
}

function handleKill() {
  const target = getNearestKillTarget();
  if (target && selfKillCd <= 0) {
    socket.emit('impostor:kill', { targetId: target.id });
  }
}

function handleVentToggle() {
  if (selfInVentId) {
    socket.emit('impostor:vent', { action: 'exit' });
  } else if (getNearestVent()) {
    socket.emit('impostor:vent', { action: 'enter' });
  }
}

function openLightsModal() {
  activeModalType = 'lights';
  taskModalTitle.textContent = 'Fix Lights (Electrical)';
  taskModalBody.innerHTML = '';
  const hint = document.createElement('div');
  hint.className = 'task-hint';
  hint.textContent = 'Flip all 5 switches ON (green)';
  const row = document.createElement('div');
  row.className = 'breaker-row';
  lightSwitchBtns = [];

  for (let i = 0; i < 5; i++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'breaker-btn' + (sabotageState.switches[i] ? ' on' : '');
    const led = document.createElement('span');
    led.className = 'breaker-led';
    const knob = document.createElement('span');
    knob.className = 'breaker-knob';
    btn.appendChild(led);
    btn.appendChild(knob);
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      socket.emit('sabotage:lightsToggle', { index: i });
      btn.classList.toggle('on');
    });
    lightSwitchBtns.push(btn);
    row.appendChild(btn);
  }
  taskModalBody.appendChild(hint);
  taskModalBody.appendChild(row);
  taskModal.classList.remove('hidden');
}

function openReactorModal(pad) {
  activeModalType = 'reactor';
  activeReactorPad = pad;
  taskModalTitle.textContent = pad === 'top' ? 'Reactor Handpad (Top)' : 'Reactor Handpad (Bottom)';
  taskModalBody.innerHTML = '';

  const hint = document.createElement('div');
  hint.className = 'task-hint';
  hint.textContent = 'Hold the handpad with another crewmate on the other pad!';

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'reactor-hold-btn';
  btn.textContent = 'HOLD TO STABILIZE';

  const setHold = (holding) => {
    btn.classList.toggle('holding', holding);
    socket.emit('sabotage:reactorHold', { pad, holding });
  };
  btn.addEventListener('pointerdown', (e) => { e.preventDefault(); setHold(true); });
  btn.addEventListener('pointerup', () => setHold(false));
  btn.addEventListener('pointercancel', () => setHold(false));
  btn.addEventListener('pointerleave', () => setHold(false));

  taskModalBody.appendChild(hint);
  taskModalBody.appendChild(btn);
  taskModal.classList.remove('hidden');
}

// --- Render Loop ---
function frame(now) {
  const dt = Math.min(0.05, (now - lastFrameAt) / 1000);
  lastFrameAt = now;
  animTime += dt;

  if (roomState?.phase === 'playing') {
    stepLocalMovement(dt);
    interpolateRemotePlayers(dt);
    renderWorld();
  } else {
    renderBackdrop();
  }

  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

function stepLocalMovement(dt) {
  if (selfInVentId || activeModalType) {
    localPos.moving = false;
    return;
  }

  let ix = joy.active ? joy.dx : 0;
  let iy = joy.active ? joy.dy : 0;
  if (!joy.active) {
    if (keys.has('w') || keys.has('arrowup')) iy -= 1;
    if (keys.has('s') || keys.has('arrowdown')) iy += 1;
    if (keys.has('a') || keys.has('arrowleft')) ix -= 1;
    if (keys.has('d') || keys.has('arrowright')) ix += 1;
  }

  const len = Math.hypot(ix, iy);
  const moving = len > 0.08;
  if (moving) {
    const nx = len > 1 ? ix / len : ix;
    const ny = len > 1 ? iy / len : iy;
    const speed = selfAlive ? PLAYER_SPEED : GHOST_SPEED;
    const targetX = localPos.x + nx * speed * dt;
    const targetY = localPos.y + ny * speed * dt;
    if (selfAlive) {
      const res = resolveCircleWallCollisions(targetX, targetY, PLAYER_RADIUS);
      localPos.x = res.x;
      localPos.y = res.y;
    } else {
      localPos.x = Math.max(PLAYER_RADIUS, Math.min(MAP_WIDTH - PLAYER_RADIUS, targetX));
      localPos.y = Math.max(PLAYER_RADIUS, Math.min(MAP_HEIGHT - PLAYER_RADIUS, targetY));
    }
    if (Math.abs(nx) > 0.05) localPos.facing = nx < 0 ? -1 : 1;
  }
  localPos.moving = moving;

  const selfObj = worldPlayers.get(selfId);
  if (selfObj) {
    selfObj.x = localPos.x;
    selfObj.y = localPos.y;
    selfObj.facing = localPos.facing;
    selfObj.moving = moving;
  }

  const now = performance.now();
  if (now - lastMoveSentAt >= 50) {
    lastMoveSentAt = now;
    socket.emit('player:move', {
      x: localPos.x,
      y: localPos.y,
      facing: localPos.facing,
      moving,
    });
  }
}

function interpolateRemotePlayers(dt) {
  const alpha = Math.min(1, dt * 14);
  for (const p of worldPlayers.values()) {
    if (p.id === selfId) continue;
    p.x += (p.tx - p.x) * alpha;
    p.y += (p.ty - p.y) * alpha;
  }
}

function renderBackdrop() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  ctx.fillStyle = '#070b14';
  ctx.fillRect(0, 0, w, h);
  // Subtle starfield
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  for (let i = 0; i < 45; i++) {
    const sx = ((i * 197.3) % w);
    const sy = ((i * 131.7 + animTime * (6 + (i % 4) * 3)) % h);
    ctx.fillRect(sx, sy, (i % 3) === 0 ? 2 : 1.2, (i % 3) === 0 ? 2 : 1.2);
  }
}

function renderWorld() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  ctx.fillStyle = '#090d16';
  ctx.fillRect(0, 0, vw, vh);

  const camX = localPos.x - vw / 2;
  const camY = localPos.y - vh / 2;

  ctx.save();
  ctx.translate(-camX, -camY);

  // 1. Rooms & floor tiles
  for (const r of ROOMS) {
    ctx.fillStyle = r.floorColor;
    ctx.fillRect(r.x, r.y, r.w, r.h);

    ctx.strokeStyle = r.tileAccent;
    ctx.lineWidth = 1;
    const step = 48;
    for (let x = r.x; x < r.x + r.w; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, r.y);
      ctx.lineTo(x, r.y + r.h);
      ctx.stroke();
    }
    for (let y = r.y; y < r.y + r.h; y += step) {
      ctx.beginPath();
      ctx.moveTo(r.x, y);
      ctx.lineTo(r.x + r.w, y);
      ctx.stroke();
    }

    // Room name label
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(r.name.toUpperCase(), r.x + r.w / 2, r.y + r.h / 2 + 8);

    // Props
    for (const pr of r.props) {
      ctx.fillStyle = pr.type === 'core' ? '#4f46e5' : pr.type === 'plant' ? '#15803d' : pr.type === 'bed' ? '#475569' : '#334155';
      ctx.fillRect(pr.x, pr.y, pr.w, pr.h);
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 2;
      ctx.strokeRect(pr.x, pr.y, pr.w, pr.h);
    }
  }

  // 2. Emergency Table
  ctx.fillStyle = '#475569';
  ctx.beginPath();
  ctx.arc(EMERGENCY_TABLE.x, EMERGENCY_TABLE.y, EMERGENCY_TABLE.radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.arc(EMERGENCY_TABLE.x, EMERGENCY_TABLE.y, 18, 0, Math.PI * 2);
  ctx.fill();

  // 3. Vents
  for (const v of VENTS) {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(v.x - 24, v.y - 16, 48, 32);
    ctx.strokeStyle = selfRole === 'impostor' ? '#38bdf8' : '#64748b';
    ctx.lineWidth = 2;
    ctx.strokeRect(v.x - 24, v.y - 16, 48, 32);
    ctx.fillStyle = '#0f172a';
    for (let s = -12; s <= 12; s += 8) {
      ctx.fillRect(v.x - 18, v.y + s - 2, 36, 3);
    }
  }

  // 4. Task stations (highlight player's incomplete tasks)
  for (const t of TASKS) {
    const mine = selfRole === 'crew' && selfTasks.some((x) => x.id === t.id && !x.done);
    ctx.fillStyle = mine ? '#facc15' : '#475569';
    ctx.beginPath();
    ctx.arc(t.x, t.y, mine ? 14 + Math.sin(animTime * 6) * 2.5 : 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // 5. Sabotage panels
  const drawPanel = (p, active) => {
    ctx.fillStyle = active ? '#ef4444' : '#64748b';
    ctx.beginPath();
    ctx.arc(p.x, p.y, active ? 16 + Math.sin(animTime * 10) * 3 : 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = active ? 3 : 1.5;
    ctx.stroke();
  };
  drawPanel(SABOTAGE_PANELS.lights, sabotageState.active === 'lights');
  drawPanel(SABOTAGE_PANELS.reactorTop, sabotageState.active === 'reactor');
  drawPanel(SABOTAGE_PANELS.reactorBottom, sabotageState.active === 'reactor');

  // 6. Dead Bodies (LOS gated for living players)
  for (const b of worldBodies) {
    if (selfAlive && !hasLineOfSight(localPos.x, localPos.y, b.x, b.y)) continue;
    drawDeadBody(b);
  }

  // 7. Players (LOS gated for living players)
  const sorted = Array.from(worldPlayers.values()).sort((a, b) => a.y - b.y);
  for (const p of sorted) {
    if (p.id !== selfId && selfAlive && !hasLineOfSight(localPos.x, localPos.y, p.x, p.y)) continue;
    drawPlayer(p);
  }

  // 8. Walls with subtle top-down bevel
  for (const w of WALLS) {
    ctx.fillStyle = '#182132';
    ctx.fillRect(w.x, w.y, w.w, w.h);
    ctx.fillStyle = '#2b3952';
    ctx.fillRect(w.x, w.y, w.w, Math.min(8, w.h));
    ctx.strokeStyle = '#0c121e';
    ctx.lineWidth = 2;
    ctx.strokeRect(w.x, w.y, w.w, w.h);
  }

  ctx.restore();

  // 9. Vision / Fog-of-war mask
  let visionR = VISION_CREW;
  if (!selfAlive) visionR = VISION_GHOST;
  else if (selfRole === 'impostor') visionR = VISION_IMPOSTOR;
  else if (sabotageState.active === 'lights') visionR = VISION_LIGHTS_OUT;

  fogCtx.clearRect(0, 0, vw, vh);
  fogCtx.globalCompositeOperation = 'source-over';
  fogCtx.fillStyle = !selfAlive
    ? 'rgba(6, 10, 20, 0.25)'
    : sabotageState.active === 'lights' && selfRole !== 'impostor'
      ? 'rgba(2, 4, 8, 0.96)'
      : 'rgba(4, 7, 14, 0.84)';
  fogCtx.fillRect(0, 0, vw, vh);

  fogCtx.globalCompositeOperation = 'destination-out';
  const grad = fogCtx.createRadialGradient(vw / 2, vh / 2, visionR * 0.42, vw / 2, vh / 2, visionR);
  grad.addColorStop(0, 'rgba(0,0,0,1)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  fogCtx.fillStyle = grad;
  fogCtx.beginPath();
  fogCtx.arc(vw / 2, vh / 2, visionR, 0, Math.PI * 2);
  fogCtx.fill();
  ctx.drawImage(fogCanvas, 0, 0);
}

function drawPlayer(p) {
  const c = colorMap.get(p.colorId) || COLORS[0];
  ctx.save();
  ctx.translate(p.x, p.y);
  if (!p.alive) ctx.globalAlpha = 0.45;
  if (p.id === selfId && selfInVentId) ctx.globalAlpha = 0.3;

  // Shadow
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(0, 20, 17, 7, 0, 0, Math.PI * 2);
  ctx.fill();

  const stride = p.moving ? Math.sin(animTime * 14) * 5 : 0;

  ctx.save();
  ctx.scale(p.facing === -1 ? -1 : 1, 1);

  // Backpack
  ctx.fillStyle = c.shadow;
  ctx.beginPath();
  ctx.roundRect(-21, -8, 12, 24, 5);
  ctx.fill();

  // Legs (living only)
  if (p.alive) {
    ctx.fillStyle = c.shadow;
    ctx.fillRect(-10, 10 + stride * 0.5, 8, 12);
    ctx.fillRect(2, 10 - stride * 0.5, 8, 12);
  }

  // Body
  ctx.fillStyle = c.body;
  ctx.beginPath();
  ctx.roundRect(-14, -18, 28, 34, 14);
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Visor
  ctx.fillStyle = c.visor;
  ctx.beginPath();
  ctx.roundRect(-2, -11, 18, 11, 5);
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.restore();

  // Name tag
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  const isMateImp = selfRole === 'impostor' && p.role === 'impostor';
  ctx.fillStyle = isMateImp ? '#f87171' : '#ffffff';
  ctx.strokeStyle = 'rgba(0,0,0,0.8)';
  ctx.lineWidth = 3;
  ctx.strokeText(p.name, 0, -26);
  ctx.fillText(p.name, 0, -26);

  ctx.restore();
}

function drawDeadBody(b) {
  const c = colorMap.get(b.colorId) || COLORS[0];
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(0, 8, 22, 9, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = c.body;
  ctx.beginPath();
  ctx.ellipse(-4, 2, 18, 11, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Bone sticking out
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(8, -2, 12, 6);
  ctx.beginPath();
  ctx.arc(20, -2, 3.5, 0, Math.PI * 2);
  ctx.arc(20, 4, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawMinimap() {
  const w = minimapCanvas.width;
  const h = minimapCanvas.height;
  const sx = w / MAP_WIDTH;
  const sy = h / MAP_HEIGHT;

  mmCtx.fillStyle = '#080e1a';
  mmCtx.fillRect(0, 0, w, h);

  for (const r of ROOMS) {
    mmCtx.fillStyle = r.floorColor;
    mmCtx.fillRect(r.x * sx, r.y * sy, r.w * sx, r.h * sy);
    mmCtx.strokeStyle = '#475569';
    mmCtx.lineWidth = 1;
    mmCtx.strokeRect(r.x * sx, r.y * sy, r.w * sx, r.h * sy);
    mmCtx.fillStyle = 'rgba(255,255,255,0.75)';
    mmCtx.font = 'bold 10px system-ui, sans-serif';
    mmCtx.textAlign = 'center';
    mmCtx.fillText(r.name, (r.x + r.w / 2) * sx, (r.y + r.h / 2) * sy + 3);
  }

  // Remaining tasks
  if (selfRole === 'crew') {
    for (const t of selfTasks) {
      if (t.done) continue;
      const st = TASKS.find((x) => x.id === t.id);
      if (!st) continue;
      mmCtx.fillStyle = '#facc15';
      mmCtx.beginPath();
      mmCtx.arc(st.x * sx, st.y * sy, 5, 0, Math.PI * 2);
      mmCtx.fill();
    }
  }

  // Sabotage pulsing markers
  if (sabotageState.active === 'lights') {
    mmCtx.fillStyle = '#ef4444';
    mmCtx.beginPath();
    mmCtx.arc(SABOTAGE_PANELS.lights.x * sx, SABOTAGE_PANELS.lights.y * sy, 7, 0, Math.PI * 2);
    mmCtx.fill();
  }
  if (sabotageState.active === 'reactor') {
    mmCtx.fillStyle = '#ef4444';
    mmCtx.beginPath();
    mmCtx.arc(SABOTAGE_PANELS.reactorTop.x * sx, SABOTAGE_PANELS.reactorTop.y * sy, 7, 0, Math.PI * 2);
    mmCtx.arc(SABOTAGE_PANELS.reactorBottom.x * sx, SABOTAGE_PANELS.reactorBottom.y * sy, 7, 0, Math.PI * 2);
    mmCtx.fill();
  }

  // Player dot
  mmCtx.fillStyle = '#38bdf8';
  mmCtx.beginPath();
  mmCtx.arc(localPos.x * sx, localPos.y * sy, 6, 0, Math.PI * 2);
  mmCtx.fill();
  mmCtx.strokeStyle = '#fff';
  mmCtx.lineWidth = 2;
  mmCtx.stroke();
}
