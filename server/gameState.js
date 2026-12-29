import crypto from 'node:crypto';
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
  SABOTAGE_PANELS,
  SPAWN_POINTS,
  TASKS,
  USE_RANGE,
  VENT_RANGE,
  VENTS,
  dist,
  getRoomAt,
  resolveCircleWallCollisions,
} from '../shared/mapData.js';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const REVEAL_MS = 4000;
const EJECT_MS = 5000;
const DISCONNECT_GRACE_MS = 15000;
const EMPTY_ROOM_CLEANUP_MS = 30000;
const SABOTAGE_COOLDOWN_SEC = 25;
const REACTOR_DURATION_SEC = 45;
const EMERGENCY_COOLDOWN_SEC = 15;
const CHAT_RATE_MS = 700;

export class GameManager {
  constructor(io) {
    this.io = io;
    this.rooms = new Map();
    this.socketToPlayer = new Map(); // socketId -> { code, playerId }
    this.lastTickAt = Date.now();
    this.tickHandle = setInterval(() => this.tick(), 66); // ~15 Hz
  }

  stop() {
    clearInterval(this.tickHandle);
  }

  generateRoomCode() {
    for (let attempt = 0; attempt < 100; attempt++) {
      let code = '';
      for (let i = 0; i < 4; i++) {
        code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    return Math.random().toString(36).slice(2, 6).toUpperCase();
  }

  sanitizeName(raw) {
    const clean = String(raw || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 12);
    return clean || 'Crew';
  }

  pickAvailableColor(room, preferredId) {
    const taken = new Set();
    for (const p of room.players.values()) {
      if (!p.disconnected) taken.add(p.colorId);
    }
    if (preferredId && COLORS.some((c) => c.id === preferredId) && !taken.has(preferredId)) {
      return preferredId;
    }
    const free = COLORS.find((c) => !taken.has(c.id));
    return free ? free.id : COLORS[0].id;
  }

  createRoom(socket, { name, colorId }) {
    this.detachSocket(socket.id);

    const code = this.generateRoomCode();
    const room = {
      code,
      phase: 'lobby',
      hostId: null,
      settings: {
        impostors: 1,
        killCooldown: 25,
        discussionTime: 30,
        votingTime: 60,
        tasksPerPlayer: 4,
        emergenciesPerPlayer: 1,
        testMode: false,
      },
      players: new Map(),
      bodies: [],
      sabotage: this.freshSabotage(),
      meeting: null,
      result: null,
      winner: null,
      phaseTimer: null,
      emptyTimer: null,
      reactorSoloTimer: 0,
      createdAt: Date.now(),
    };

    const player = this.makePlayer(room, socket.id, name, colorId);
    room.hostId = player.id;
    room.players.set(player.id, player);
    this.rooms.set(code, room);
    this.socketToPlayer.set(socket.id, { code, playerId: player.id });
    socket.join(code);

    this.broadcastRoomState(room);
    return { ok: true, code, playerId: player.id, token: player.token };
  }

  joinRoom(socket, { code, name, colorId, token }) {
    const normCode = String(code || '').trim().toUpperCase();
    const room = this.rooms.get(normCode);
    if (!room) return { ok: false, error: 'Room not found.' };

    if (room.emptyTimer) {
      clearTimeout(room.emptyTimer);
      room.emptyTimer = null;
    }

    // Attempt reconnect with existing token
    if (token) {
      for (const p of room.players.values()) {
        if (p.token === token) {
          this.detachSocket(socket.id);
          if (p.disconnectTimer) {
            clearTimeout(p.disconnectTimer);
            p.disconnectTimer = null;
          }
          p.socketId = socket.id;
          p.disconnected = false;
          this.socketToPlayer.set(socket.id, { code: room.code, playerId: p.id });
          socket.join(room.code);
          this.broadcastRoomState(room);
          return { ok: true, code: room.code, playerId: p.id, token: p.token, reconnected: true };
        }
      }
    }

    if (room.phase !== 'lobby') {
      return { ok: false, error: 'Game already in progress.' };
    }

    const activeCount = Array.from(room.players.values()).filter((p) => !p.disconnected).length;
    if (activeCount >= 10) {
      return { ok: false, error: 'Room is full (max 10).' };
    }

    this.detachSocket(socket.id);
    const player = this.makePlayer(room, socket.id, name, colorId);
    room.players.set(player.id, player);
    if (!room.hostId) room.hostId = player.id;
    this.socketToPlayer.set(socket.id, { code: room.code, playerId: player.id });
    socket.join(room.code);

    this.broadcastRoomState(room);
    return { ok: true, code: room.code, playerId: player.id, token: player.token };
  }

  makePlayer(room, socketId, rawName, preferredColorId) {
    const idx = room.players.size % SPAWN_POINTS.length;
    const spawn = SPAWN_POINTS[idx];
    return {
      id: crypto.randomUUID(),
      token: crypto.randomUUID(),
      socketId,
      name: this.sanitizeName(rawName),
      colorId: this.pickAvailableColor(room, preferredColorId),
      x: spawn.x,
      y: spawn.y,
      facing: 1,
      moving: false,
      inVentId: null,
      role: 'crew',
      alive: true,
      disconnected: false,
      disconnectTimer: null,
      tasks: [],
      killCooldown: 0,
      emergenciesLeft: room.settings.emergenciesPerPlayer,
      emergencyCooldown: 0,
      lastMoveAt: Date.now(),
      lastChatAt: 0,
    };
  }

  freshSabotage() {
    return {
      active: null,
      cooldown: 10,
      timeLeft: 0,
      switches: [true, true, true, true, true],
      reactorHolders: { top: [], bottom: [] },
    };
  }

  detachSocket(socketId) {
    const ref = this.socketToPlayer.get(socketId);
    if (!ref) return;
    this.socketToPlayer.delete(socketId);
  }

  getContext(socketId) {
    const ref = this.socketToPlayer.get(socketId);
    if (!ref) return null;
    const room = this.rooms.get(ref.code);
    if (!room) return null;
    const player = room.players.get(ref.playerId);
    if (!player) return null;
    return { room, player };
  }

  handleDisconnect(socketId) {
    const ctx = this.getContext(socketId);
    this.detachSocket(socketId);
    if (!ctx) return;

    const { room, player } = ctx;
    if (player.socketId !== socketId) return; // superseded by newer socket

    // Release reactor pads immediately
    this.clearPlayerReactorHold(room, player.id);

    if (room.phase === 'lobby') {
      room.players.delete(player.id);
      this.ensureHost(room);
      this.scheduleEmptyCleanup(room);
      this.broadcastRoomState(room);
      return;
    }

    // 15s reconnect grace period during active game
    player.socketId = null;
    if (player.disconnectTimer) clearTimeout(player.disconnectTimer);
    player.disconnectTimer = setTimeout(() => {
      player.disconnected = true;
      player.alive = false;
      player.disconnectTimer = null;
      this.clearPlayerReactorHold(room, player.id);
      this.ensureHost(room);
      this.broadcastRoomState(room);
      if (room.phase === 'playing' || room.phase === 'discussion' || room.phase === 'voting') {
        this.checkWinCondition(room);
      }
      this.scheduleEmptyCleanup(room);
    }, DISCONNECT_GRACE_MS);

    this.scheduleEmptyCleanup(room);
  }

  leaveRoom(socketId) {
    const ctx = this.getContext(socketId);
    this.detachSocket(socketId);
    if (!ctx) return;
    const { room, player } = ctx;
    if (player.disconnectTimer) {
      clearTimeout(player.disconnectTimer);
      player.disconnectTimer = null;
    }
    this.clearPlayerReactorHold(room, player.id);

    if (room.phase === 'lobby') {
      room.players.delete(player.id);
    } else {
      player.socketId = null;
      player.disconnected = true;
      player.alive = false;
      this.checkWinCondition(room);
    }
    this.ensureHost(room);
    this.scheduleEmptyCleanup(room);
    this.broadcastRoomState(room);
  }

  ensureHost(room) {
    const current = room.players.get(room.hostId);
    if (current && !current.disconnected && current.socketId) return;
    for (const p of room.players.values()) {
      if (!p.disconnected && p.socketId) {
        room.hostId = p.id;
        return;
      }
    }
    room.hostId = null;
  }

  scheduleEmptyCleanup(room) {
    const hasConnected = Array.from(room.players.values()).some((p) => p.socketId);
    if (!hasConnected) {
      if (!room.emptyTimer) {
        room.emptyTimer = setTimeout(() => {
          this.clearTimers(room);
          this.rooms.delete(room.code);
        }, EMPTY_ROOM_CLEANUP_MS);
      }
    } else if (room.emptyTimer) {
      clearTimeout(room.emptyTimer);
      room.emptyTimer = null;
    }
  }

  clearTimers(room) {
    if (room.phaseTimer) {
      clearTimeout(room.phaseTimer);
      room.phaseTimer = null;
    }
    if (room.emptyTimer) {
      clearTimeout(room.emptyTimer);
      room.emptyTimer = null;
    }
  }

  updateSettings(socketId, partial) {
    const ctx = this.getContext(socketId);
    if (!ctx) return;
    const { room, player } = ctx;
    if (room.phase !== 'lobby' || room.hostId !== player.id) return;

    const s = room.settings;
    if ([1, 2].includes(Number(partial.impostors))) s.impostors = Number(partial.impostors);
    if ([15, 25, 35].includes(Number(partial.killCooldown))) s.killCooldown = Number(partial.killCooldown);
    if ([15, 30, 45].includes(Number(partial.discussionTime))) s.discussionTime = Number(partial.discussionTime);
    if ([30, 60, 90].includes(Number(partial.votingTime))) s.votingTime = Number(partial.votingTime);
    if ([3, 4, 5, 6].includes(Number(partial.tasksPerPlayer))) s.tasksPerPlayer = Number(partial.tasksPerPlayer);
    if ([1, 2].includes(Number(partial.emergenciesPerPlayer))) s.emergenciesPerPlayer = Number(partial.emergenciesPerPlayer);
    if (typeof partial.testMode === 'boolean') s.testMode = partial.testMode;

    this.broadcastRoomState(room);
  }

  changeColor(socketId, colorId) {
    const ctx = this.getContext(socketId);
    if (!ctx) return;
    const { room, player } = ctx;
    if (room.phase !== 'lobby') return;
    if (!COLORS.some((c) => c.id === colorId)) return;

    for (const other of room.players.values()) {
      if (other.id !== player.id && !other.disconnected && other.colorId === colorId) {
        return; // already taken
      }
    }
    player.colorId = colorId;
    this.broadcastRoomState(room);
  }

  startGame(socketId) {
    const ctx = this.getContext(socketId);
    if (!ctx) return;
    const { room, player } = ctx;
    if (room.phase !== 'lobby' || room.hostId !== player.id) return;

    const active = Array.from(room.players.values()).filter((p) => !p.disconnected);
    const minPlayers = room.settings.testMode ? 2 : 4;
    if (active.length < minPlayers) {
      this.io.to(socketId).emit('room:error', {
        message: `Need at least ${minPlayers} players to start${room.settings.testMode ? ' (Test Mode)' : ''}.`,
      });
      return;
    }

    // Shuffle players for role assignment
    const shuffled = [...active].sort(() => Math.random() - 0.5);
    const maxImpostors = active.length >= 7 ? room.settings.impostors : 1;
    const impostorIds = new Set(shuffled.slice(0, maxImpostors).map((p) => p.id));
    const impostorNames = shuffled
      .filter((p) => impostorIds.has(p.id))
      .map((p) => p.name);

    // Reset players & assign tasks
    active.forEach((p, idx) => {
      const sp = SPAWN_POINTS[idx % SPAWN_POINTS.length];
      p.role = impostorIds.has(p.id) ? 'impostor' : 'crew';
      p.alive = true;
      p.inVentId = null;
      p.x = sp.x;
      p.y = sp.y;
      p.facing = 1;
      p.moving = false;
      p.killCooldown = Math.min(12, room.settings.killCooldown);
      p.emergenciesLeft = room.settings.emergenciesPerPlayer;
      p.emergencyCooldown = EMERGENCY_COOLDOWN_SEC;
      p.tasks = this.assignTasks(room.settings.tasksPerPlayer);
      p.lastMoveAt = Date.now();
    });

    room.bodies = [];
    room.sabotage = this.freshSabotage();
    room.meeting = null;
    room.result = null;
    room.winner = null;
    room.reactorSoloTimer = 0;
    room.phase = 'reveal';

    this.broadcastRoomState(room);

    // Private role reveal per player
    for (const p of active) {
      if (!p.socketId) continue;
      this.io.to(p.socketId).emit('game:reveal', {
        role: p.role,
        impostors: p.role === 'impostor' ? impostorNames : [],
      });
    }

    if (room.phaseTimer) clearTimeout(room.phaseTimer);
    room.phaseTimer = setTimeout(() => {
      if (room.phase === 'reveal') {
        room.phase = 'playing';
        this.broadcastRoomState(room);
      }
    }, REVEAL_MS);
  }

  assignTasks(count) {
    const pool = [...TASKS].sort(() => Math.random() - 0.5);
    const chosen = pool.slice(0, Math.min(count, pool.length));
    return chosen.map((t) => ({ id: t.id, done: false }));
  }

  handleMove(socketId, payload) {
    const ctx = this.getContext(socketId);
    if (!ctx) return;
    const { room, player } = ctx;
    if (room.phase !== 'playing' || player.inVentId || player.disconnected) return;

    const now = Date.now();
    const dt = Math.min(0.25, Math.max(0.01, (now - player.lastMoveAt) / 1000));
    player.lastMoveAt = now;

    const targetX = Number(payload?.x);
    const targetY = Number(payload?.y);
    if (!Number.isFinite(targetX) || !Number.isFinite(targetY)) return;

    const speed = player.alive ? PLAYER_SPEED : GHOST_SPEED;
    const maxStep = speed * dt * 1.9 + 20; // generous latency cushion
    const dx = targetX - player.x;
    const dy = targetY - player.y;
    const d = Math.hypot(dx, dy);

    let nx = targetX;
    let ny = targetY;
    if (d > maxStep && d > 0) {
      nx = player.x + (dx / d) * maxStep;
      ny = player.y + (dy / d) * maxStep;
    }

    if (player.alive) {
      const resolved = resolveCircleWallCollisions(nx, ny, PLAYER_RADIUS);
      player.x = resolved.x;
      player.y = resolved.y;
    } else {
      player.x = Math.max(PLAYER_RADIUS, Math.min(MAP_WIDTH - PLAYER_RADIUS, nx));
      player.y = Math.max(PLAYER_RADIUS, Math.min(MAP_HEIGHT - PLAYER_RADIUS, ny));
    }

    player.facing = payload?.facing === -1 ? -1 : 1;
    player.moving = Boolean(payload?.moving);
  }

  completeTask(socketId, taskId) {
    const ctx = this.getContext(socketId);
    if (!ctx) return;
    const { room, player } = ctx;
    if (room.phase !== 'playing' || player.role !== 'crew' || player.disconnected) return;

    const taskEntry = player.tasks.find((t) => t.id === taskId);
    if (!taskEntry || taskEntry.done) return;

    const station = TASKS.find((t) => t.id === taskId);
    if (!station) return;
    if (dist(player.x, player.y, station.x, station.y) > USE_RANGE + 35) return;

    taskEntry.done = true;
    this.io.to(socketId).emit('game:sfx', { type: 'taskDone' });
    this.broadcastRoomState(room);
    this.checkWinCondition(room);
  }

  attemptKill(socketId, targetId) {
    const ctx = this.getContext(socketId);
    if (!ctx) return;
    const { room, player } = ctx;
    if (room.phase !== 'playing') return;
    if (player.role !== 'impostor' || !player.alive || player.inVentId) return;
    if (player.killCooldown > 0) return;

    const target = room.players.get(targetId);
    if (!target || !target.alive || target.disconnected || target.role === 'impostor') return;
    if (dist(player.x, player.y, target.x, target.y) > KILL_RANGE + 25) return;

    target.alive = false;
    target.inVentId = null;
    this.clearPlayerReactorHold(room, target.id);

    const roomInfo = getRoomAt(target.x, target.y);
    room.bodies.push({
      id: crypto.randomUUID(),
      playerId: target.id,
      colorId: target.colorId,
      name: target.name,
      x: target.x,
      y: target.y,
      roomName: roomInfo ? roomInfo.name : 'Corridor',
    });

    // Snap impostor slightly onto target for classic feedback
    const resolved = resolveCircleWallCollisions(target.x, target.y, PLAYER_RADIUS);
    player.x = resolved.x;
    player.y = resolved.y;
    player.killCooldown = room.settings.killCooldown;

    if (player.socketId) this.io.to(player.socketId).emit('game:sfx', { type: 'kill' });
    if (target.socketId) this.io.to(target.socketId).emit('game:sfx', { type: 'kill' });

    this.broadcastRoomState(room);
    this.checkWinCondition(room);
  }

  handleVent(socketId, { action, ventId }) {
    const ctx = this.getContext(socketId);
    if (!ctx) return;
    const { room, player } = ctx;
    if (room.phase !== 'playing' || player.role !== 'impostor' || !player.alive) return;

    if (action === 'enter') {
      if (player.inVentId) return;
      const vent = VENTS.find((v) => dist(player.x, player.y, v.x, v.y) <= VENT_RANGE + 25);
      if (!vent) return;
      player.inVentId = vent.id;
      player.x = vent.x;
      player.y = vent.y;
      player.moving = false;
      this.io.to(socketId).emit('game:sfx', { type: 'vent' });
      this.broadcastRoomState(room);
      return;
    }

    if (action === 'hop') {
      if (!player.inVentId) return;
      const current = VENTS.find((v) => v.id === player.inVentId);
      if (!current || !current.links.includes(ventId)) return;
      const next = VENTS.find((v) => v.id === ventId);
      if (!next) return;
      player.inVentId = next.id;
      player.x = next.x;
      player.y = next.y;
      this.io.to(socketId).emit('game:sfx', { type: 'vent' });
      this.broadcastRoomState(room);
      return;
    }

    if (action === 'exit') {
      if (!player.inVentId) return;
      player.inVentId = null;
      this.io.to(socketId).emit('game:sfx', { type: 'vent' });
      this.broadcastRoomState(room);
    }
  }

  triggerSabotage(socketId, type) {
    const ctx = this.getContext(socketId);
    if (!ctx) return;
    const { room, player } = ctx;
    if (room.phase !== 'playing' || player.role !== 'impostor' || !player.alive) return;
    if (room.sabotage.active || room.sabotage.cooldown > 0) return;

    if (type === 'lights') {
      const switches = [true, true, true, true, true];
      const offCount = 2 + Math.floor(Math.random() * 3); // 2-4 switches off
      const idxs = [0, 1, 2, 3, 4].sort(() => Math.random() - 0.5).slice(0, offCount);
      for (const i of idxs) switches[i] = false;
      room.sabotage.active = 'lights';
      room.sabotage.switches = switches;
      room.sabotage.timeLeft = 0;
      room.sabotage.cooldown = SABOTAGE_COOLDOWN_SEC;
      this.emitRoomSfx(room, 'alarm');
      this.broadcastRoomState(room);
    } else if (type === 'reactor') {
      room.sabotage.active = 'reactor';
      room.sabotage.timeLeft = REACTOR_DURATION_SEC;
      room.sabotage.reactorHolders = { top: [], bottom: [] };
      room.reactorSoloTimer = 0;
      room.sabotage.cooldown = SABOTAGE_COOLDOWN_SEC;
      this.emitRoomSfx(room, 'alarm');
      this.broadcastRoomState(room);
    }
  }

  toggleLightSwitch(socketId, index) {
    const ctx = this.getContext(socketId);
    if (!ctx) return;
    const { room, player } = ctx;
    if (room.phase !== 'playing' || !player.alive) return;
    if (room.sabotage.active !== 'lights') return;
    if (dist(player.x, player.y, SABOTAGE_PANELS.lights.x, SABOTAGE_PANELS.lights.y) > USE_RANGE + 35) return;
    const idx = Number(index);
    if (!Number.isInteger(idx) || idx < 0 || idx > 4) return;

    room.sabotage.switches[idx] = !room.sabotage.switches[idx];
    if (room.sabotage.switches.every(Boolean)) {
      room.sabotage.active = null;
      this.emitRoomSfx(room, 'taskDone');
      this.broadcastRoomState(room);
    }
  }

  setReactorHold(socketId, pad, holding) {
    const ctx = this.getContext(socketId);
    if (!ctx) return;
    const { room, player } = ctx;
    if (pad !== 'top' && pad !== 'bottom') return;

    const list = room.sabotage.reactorHolders[pad];
    const idx = list.indexOf(player.id);

    if (!holding || room.phase !== 'playing' || !player.alive || room.sabotage.active !== 'reactor') {
      if (idx !== -1) list.splice(idx, 1);
      return;
    }

    const targetPad = pad === 'top' ? SABOTAGE_PANELS.reactorTop : SABOTAGE_PANELS.reactorBottom;
    if (dist(player.x, player.y, targetPad.x, targetPad.y) > USE_RANGE + 35) {
      if (idx !== -1) list.splice(idx, 1);
      return;
    }

    if (idx === -1) list.push(player.id);
    if (room.sabotage.reactorHolders.top.length > 0 && room.sabotage.reactorHolders.bottom.length > 0) {
      room.sabotage.active = null;
      room.sabotage.timeLeft = 0;
      room.sabotage.reactorHolders = { top: [], bottom: [] };
      room.reactorSoloTimer = 0;
      this.emitRoomSfx(room, 'taskDone');
      this.broadcastRoomState(room);
    }
  }

  clearPlayerReactorHold(room, playerId) {
    room.sabotage.reactorHolders.top = room.sabotage.reactorHolders.top.filter((id) => id !== playerId);
    room.sabotage.reactorHolders.bottom = room.sabotage.reactorHolders.bottom.filter((id) => id !== playerId);
  }

  reportBody(socketId, bodyId) {
    const ctx = this.getContext(socketId);
    if (!ctx) return;
    const { room, player } = ctx;
    if (room.phase !== 'playing' || !player.alive || player.inVentId) return;

    const body = room.bodies.find((b) => b.id === bodyId)
      || room.bodies.find((b) => dist(player.x, player.y, b.x, b.y) <= REPORT_RANGE + 25);
    if (!body) return;
    if (dist(player.x, player.y, body.x, body.y) > REPORT_RANGE + 30) return;

    this.startMeeting(room, player, 'report', body.colorId, body.name);
  }

  callEmergency(socketId) {
    const ctx = this.getContext(socketId);
    if (!ctx) return;
    const { room, player } = ctx;
    if (room.phase !== 'playing' || !player.alive || player.inVentId) return;
    if (room.sabotage.active) return;
    if (player.emergenciesLeft <= 0 || player.emergencyCooldown > 0) return;
    if (dist(player.x, player.y, EMERGENCY_TABLE.x, EMERGENCY_TABLE.y) > USE_RANGE + 40) return;

    player.emergenciesLeft -= 1;
    this.startMeeting(room, player, 'emergency', null, null);
  }

  startMeeting(room, caller, reason, reportedColorId, reportedName) {
    // Clear reactor meltdown during meetings; keep lights state as-is
    if (room.sabotage.active === 'reactor') {
      room.sabotage.active = null;
      room.sabotage.timeLeft = 0;
      room.sabotage.reactorHolders = { top: [], bottom: [] };
      room.reactorSoloTimer = 0;
    }

    for (const p of room.players.values()) {
      p.inVentId = null;
      p.moving = false;
    }

    const now = Date.now();
    const discussionEndAt = now + room.settings.discussionTime * 1000;
    const votingEndAt = discussionEndAt + room.settings.votingTime * 1000;

    room.phase = 'discussion';
    room.meeting = {
      callerId: caller.id,
      callerName: caller.name,
      reportedColorId,
      reportedName,
      reason,
      discussionEndAt,
      votingEndAt,
      votes: new Map(),
      messages: [],
    };

    this.emitRoomSfx(room, reason === 'emergency' ? 'emergency' : 'report');
    this.io.to(room.code).emit('meeting:started', {
      callerName: caller.name,
      reportedName,
      reportedColorId,
      reason,
      discussionEndAt,
      votingEndAt,
    });
    this.broadcastRoomState(room);

    if (room.phaseTimer) clearTimeout(room.phaseTimer);
    room.phaseTimer = setTimeout(() => {
      if (room.phase !== 'discussion') return;
      room.phase = 'voting';
      this.broadcastRoomState(room);
      this.scheduleVotingEnd(room);
    }, room.settings.discussionTime * 1000);
  }

  scheduleVotingEnd(room) {
    if (room.phaseTimer) clearTimeout(room.phaseTimer);
    const remaining = Math.max(200, room.meeting.votingEndAt - Date.now());
    room.phaseTimer = setTimeout(() => {
      if (room.phase === 'voting') {
        this.finalizeMeeting(room);
      }
    }, remaining);
  }

  handleChat(socketId, text) {
    const ctx = this.getContext(socketId);
    if (!ctx) return;
    const { room, player } = ctx;
    if (room.phase !== 'discussion' && room.phase !== 'voting') return;
    if (player.disconnected) return;

    const now = Date.now();
    if (now - player.lastChatAt < CHAT_RATE_MS) return;
    player.lastChatAt = now;

    const clean = String(text || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 140);
    if (!clean) return;

    const ghostOnly = !player.alive;
    const msg = {
      id: crypto.randomUUID(),
      senderId: player.id,
      senderName: player.name,
      senderColor: player.colorId,
      text: clean,
      ghostOnly,
      ts: now,
    };

    room.meeting.messages.push(msg);
    if (room.meeting.messages.length > 100) room.meeting.messages.shift();

    for (const recipient of room.players.values()) {
      if (!recipient.socketId || recipient.disconnected) continue;
      if (ghostOnly && recipient.alive) continue; // isolate ghost chat
      this.io.to(recipient.socketId).emit('meeting:chat', msg);
    }
  }

  handleVote(socketId, targetId) {
    const ctx = this.getContext(socketId);
    if (!ctx) return;
    const { room, player } = ctx;
    if (room.phase !== 'voting' || !room.meeting) return;
    if (!player.alive || player.disconnected) return;
    if (room.meeting.votes.has(player.id)) return;

    if (targetId !== 'skip') {
      const target = room.players.get(targetId);
      if (!target || !target.alive || target.disconnected) return;
    }

    room.meeting.votes.set(player.id, targetId);
    this.io.to(socketId).emit('game:sfx', { type: 'vote' });

    const votedIds = Array.from(room.meeting.votes.keys());
    this.io.to(room.code).emit('meeting:votes', { votedIds });

    const livingCount = Array.from(room.players.values()).filter((p) => p.alive && !p.disconnected).length;
    if (room.meeting.votes.size >= livingCount) {
      this.finalizeMeeting(room);
    }
  }

  finalizeMeeting(room) {
    if (!room.meeting) return;
    if (room.phaseTimer) {
      clearTimeout(room.phaseTimer);
      room.phaseTimer = null;
    }

    const tally = new Map();
    const voteBreakdown = [];
    for (const [voterId, targetId] of room.meeting.votes.entries()) {
      tally.set(targetId, (tally.get(targetId) || 0) + 1);
      const voter = room.players.get(voterId);
      const target = targetId === 'skip' ? null : room.players.get(targetId);
      voteBreakdown.push({
        voterName: voter ? voter.name : 'Unknown',
        targetName: targetId === 'skip' ? 'skip' : (target ? target.name : 'Unknown'),
      });
    }

    let topKey = 'skip';
    let topCount = 0;
    let isTie = false;
    for (const [key, count] of tally.entries()) {
      if (count > topCount) {
        topKey = key;
        topCount = count;
        isTie = false;
      } else if (count === topCount && count > 0) {
        isTie = true;
      }
    }

    let outcome = 'skip';
    let ejectedPlayer = null;
    if (topCount === 0 || topKey === 'skip') {
      outcome = 'skip';
    } else if (isTie) {
      outcome = 'tie';
    } else {
      outcome = 'ejected';
      ejectedPlayer = room.players.get(topKey) || null;
      if (ejectedPlayer) {
        ejectedPlayer.alive = false;
      }
    }

    room.phase = 'eject';
    room.result = {
      ejectedName: ejectedPlayer ? ejectedPlayer.name : null,
      ejectedColor: ejectedPlayer ? ejectedPlayer.colorId : null,
      ejectedRole: ejectedPlayer ? ejectedPlayer.role : null,
      outcome,
      voteBreakdown,
    };

    this.emitRoomSfx(room, 'eject');
    this.io.to(room.code).emit('meeting:result', room.result);
    this.broadcastRoomState(room);

    room.phaseTimer = setTimeout(() => {
      if (room.phase !== 'eject') return;

      // Teleport living players back to spawn ring, clear bodies, reset cooldowns
      room.bodies = [];
      room.meeting = null;
      let idx = 0;
      for (const p of room.players.values()) {
        p.inVentId = null;
        if (p.alive && !p.disconnected) {
          const sp = SPAWN_POINTS[idx % SPAWN_POINTS.length];
          idx += 1;
          p.x = sp.x;
          p.y = sp.y;
        }
        p.killCooldown = room.settings.killCooldown;
        p.emergencyCooldown = EMERGENCY_COOLDOWN_SEC;
      }

      if (!this.checkWinCondition(room)) {
        room.phase = 'playing';
        this.broadcastRoomState(room);
      }
    }, EJECT_MS);
  }

  playAgain(socketId) {
    const ctx = this.getContext(socketId);
    if (!ctx) return;
    const { room, player } = ctx;
    if (room.phase !== 'gameover' || room.hostId !== player.id) return;

    if (room.phaseTimer) {
      clearTimeout(room.phaseTimer);
      room.phaseTimer = null;
    }

    // Remove disconnected players
    for (const [id, p] of room.players.entries()) {
      if (p.disconnected) room.players.delete(id);
    }

    room.phase = 'lobby';
    room.bodies = [];
    room.sabotage = this.freshSabotage();
    room.meeting = null;
    room.result = null;
    room.winner = null;
    room.reactorSoloTimer = 0;

    let idx = 0;
    for (const p of room.players.values()) {
      const sp = SPAWN_POINTS[idx % SPAWN_POINTS.length];
      idx += 1;
      p.role = 'crew';
      p.alive = true;
      p.inVentId = null;
      p.x = sp.x;
      p.y = sp.y;
      p.tasks = [];
      p.killCooldown = 0;
      p.emergencyCooldown = 0;
    }

    this.ensureHost(room);
    this.broadcastRoomState(room);
  }

  computeTaskProgress(room) {
    let done = 0;
    let total = 0;
    for (const p of room.players.values()) {
      if (p.role !== 'crew' || p.disconnected) continue;
      for (const t of p.tasks) {
        total += 1;
        if (t.done) done += 1;
      }
    }
    return { done, total };
  }

  checkWinCondition(room) {
    if (room.phase === 'lobby' || room.phase === 'gameover') return false;

    if (room.sabotage.active === 'reactor' && room.sabotage.timeLeft <= 0) {
      this.endGame(room, 'impostor', 'Reactor meltdown!');
      return true;
    }

    let crewCount = 0;
    let impCount = 0;
    for (const p of room.players.values()) {
      if (!p.alive || p.disconnected) continue;
      if (p.role === 'impostor') impCount += 1;
      else crewCount += 1;
    }

    if (impCount === 0) {
      this.endGame(room, 'crew', 'All impostors ejected!');
      return true;
    }
    if (impCount >= crewCount) {
      this.endGame(room, 'impostor', 'Impostors outnumber crewmates!');
      return true;
    }

    const tasks = this.computeTaskProgress(room);
    if (tasks.total > 0 && tasks.done >= tasks.total) {
      this.endGame(room, 'crew', 'All tasks completed!');
      return true;
    }

    return false;
  }

  endGame(room, team, reason) {
    if (room.phaseTimer) {
      clearTimeout(room.phaseTimer);
      room.phaseTimer = null;
    }
    room.phase = 'gameover';
    room.winner = { team, reason };
    const revealPlayers = Array.from(room.players.values()).map((p) => ({
      name: p.name,
      colorId: p.colorId,
      role: p.role,
      alive: p.alive,
      disconnected: p.disconnected,
    }));

    this.io.to(room.code).emit('game:over', {
      winner: team,
      reason,
      revealPlayers,
    });
    this.broadcastRoomState(room);
  }

  emitRoomSfx(room, type) {
    this.io.to(room.code).emit('game:sfx', { type });
  }

  tick() {
    const now = Date.now();
    const dt = Math.min(0.2, (now - this.lastTickAt) / 1000);
    this.lastTickAt = now;

    for (const room of this.rooms.values()) {
      if (room.phase === 'playing') {
        // Cooldowns
        for (const p of room.players.values()) {
          if (p.role === 'impostor' && p.alive && !p.inVentId && p.killCooldown > 0) {
            p.killCooldown = Math.max(0, p.killCooldown - dt);
          }
          if (p.emergencyCooldown > 0) {
            p.emergencyCooldown = Math.max(0, p.emergencyCooldown - dt);
          }
        }
        if (room.sabotage.cooldown > 0) {
          room.sabotage.cooldown = Math.max(0, room.sabotage.cooldown - dt);
        }

        // Active reactor sabotage
        if (room.sabotage.active === 'reactor') {
          room.sabotage.timeLeft = Math.max(0, room.sabotage.timeLeft - dt);

          // In 2-player Test Mode, holding either pad for 2s fixes reactor
          const activeCount = Array.from(room.players.values()).filter((p) => !p.disconnected).length;
          const holdingEither =
            room.sabotage.reactorHolders.top.length > 0 ||
            room.sabotage.reactorHolders.bottom.length > 0;
          if (room.settings.testMode && activeCount <= 2 && holdingEither) {
            room.reactorSoloTimer += dt;
            if (room.reactorSoloTimer >= 2) {
              room.sabotage.active = null;
              room.sabotage.timeLeft = 0;
              room.sabotage.reactorHolders = { top: [], bottom: [] };
              room.reactorSoloTimer = 0;
              this.emitRoomSfx(room, 'taskDone');
              this.broadcastRoomState(room);
            }
          } else {
            room.reactorSoloTimer = 0;
          }

          if (room.sabotage.timeLeft <= 0) {
            this.checkWinCondition(room);
          }
        }

        this.broadcastTick(room);
      }
    }
  }

  sanitizePlayer(p, recipient) {
    const showRole =
      p.id === recipient.id ||
      recipient.role === 'impostor' ||
      recipient._roomPhase === 'gameover';

    return {
      id: p.id,
      name: p.name,
      colorId: p.colorId,
      alive: p.alive,
      disconnected: p.disconnected,
      role: showRole ? p.role : undefined,
      isHost: p.id === recipient._hostId,
    };
  }

  broadcastRoomState(room) {
    const tasks = this.computeTaskProgress(room);
    for (const recipient of room.players.values()) {
      if (!recipient.socketId || recipient.disconnected) continue;
      const metaRecipient = {
        id: recipient.id,
        role: recipient.role,
        _roomPhase: room.phase,
        _hostId: room.hostId,
      };
      this.io.to(recipient.socketId).emit('room:state', {
        code: room.code,
        phase: room.phase,
        hostId: room.hostId,
        settings: room.settings,
        selfId: recipient.id,
        selfRole: room.phase === 'lobby' ? null : recipient.role,
        selfTasks: recipient.tasks,
        emergenciesLeft: recipient.emergenciesLeft,
        players: Array.from(room.players.values()).map((p) => this.sanitizePlayer(p, metaRecipient)),
        taskProgress: tasks,
        sabotage: {
          active: room.sabotage.active,
          timeLeft: room.sabotage.timeLeft,
          cooldown: room.sabotage.cooldown,
          switches: room.sabotage.switches,
        },
        winner: room.winner,
        result: room.result,
        meeting: room.meeting
          ? {
              callerName: room.meeting.callerName,
              reportedName: room.meeting.reportedName,
              reportedColorId: room.meeting.reportedColorId,
              reason: room.meeting.reason,
              discussionEndAt: room.meeting.discussionEndAt,
              votingEndAt: room.meeting.votingEndAt,
              votedIds: Array.from(room.meeting.votes.keys()),
            }
          : null,
      });
    }
  }

  broadcastTick(room) {
    const taskProgress = this.computeTaskProgress(room);
    const sabPayload = {
      active: room.sabotage.active,
      timeLeft: room.sabotage.timeLeft,
      cooldown: room.sabotage.cooldown,
      switches: room.sabotage.switches,
      reactorHolders: {
        top: room.sabotage.reactorHolders.top.length,
        bottom: room.sabotage.reactorHolders.bottom.length,
      },
    };

    for (const recipient of room.players.values()) {
      if (!recipient.socketId || recipient.disconnected) continue;

      const visiblePlayers = [];
      for (const p of room.players.values()) {
        if (p.disconnected) continue;
        // Living players cannot see ghosts
        if (recipient.alive && !p.alive) continue;
        // Players inside a vent are hidden from living non-impostors (and other players except self)
        if (p.inVentId && p.id !== recipient.id) continue;

        visiblePlayers.push({
          id: p.id,
          name: p.name,
          colorId: p.colorId,
          x: Math.round(p.x),
          y: Math.round(p.y),
          facing: p.facing,
          moving: p.moving,
          alive: p.alive,
          role: recipient.role === 'impostor' && p.role === 'impostor' ? 'impostor' : undefined,
        });
      }

      this.io.to(recipient.socketId).emit('game:tick', {
        players: visiblePlayers,
        bodies: room.bodies,
        sabotage: sabPayload,
        taskProgress,
        self: {
          killCooldown: recipient.killCooldown,
          emergencyCooldown: recipient.emergencyCooldown,
          emergenciesLeft: recipient.emergenciesLeft,
          inVentId: recipient.inVentId,
          alive: recipient.alive,
        },
      });
    }
  }
}
