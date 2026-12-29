import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server } from 'socket.io';
import { GameManager } from './gameState.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const app = express();
app.disable('x-powered-by');

app.get('/health', (_req, res) => {
  res.json({ ok: true, uptime: process.uptime() });
});

// Serve shared ES module so client & server use the exact same map data
app.use('/shared', express.static(path.join(ROOT, 'shared')));
app.use(express.static(path.join(ROOT, 'public')));

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: false },
  pingInterval: 10000,
  pingTimeout: 20000,
});

const game = new GameManager(io);

io.on('connection', (socket) => {
  socket.on('room:create', (payload, ack) => {
    const res = game.createRoom(socket, payload || {});
    if (typeof ack === 'function') ack(res);
  });

  socket.on('room:join', (payload, ack) => {
    const res = game.joinRoom(socket, payload || {});
    if (typeof ack === 'function') ack(res);
  });

  socket.on('room:leave', () => {
    game.leaveRoom(socket.id);
  });

  socket.on('lobby:settings', (partial) => {
    game.updateSettings(socket.id, partial || {});
  });

  socket.on('lobby:color', (payload) => {
    game.changeColor(socket.id, payload?.colorId);
  });

  socket.on('lobby:start', () => {
    game.startGame(socket.id);
  });

  socket.on('lobby:playAgain', () => {
    game.playAgain(socket.id);
  });

  socket.on('player:move', (payload) => {
    game.handleMove(socket.id, payload);
  });

  socket.on('task:complete', (payload) => {
    game.completeTask(socket.id, payload?.taskId);
  });

  socket.on('impostor:kill', (payload) => {
    game.attemptKill(socket.id, payload?.targetId);
  });

  socket.on('impostor:vent', (payload) => {
    game.handleVent(socket.id, payload || {});
  });

  socket.on('impostor:sabotage', (payload) => {
    game.triggerSabotage(socket.id, payload?.type);
  });

  socket.on('sabotage:lightsToggle', (payload) => {
    game.toggleLightSwitch(socket.id, payload?.index);
  });

  socket.on('sabotage:reactorHold', (payload) => {
    game.setReactorHold(socket.id, payload?.pad, Boolean(payload?.holding));
  });

  socket.on('meeting:report', (payload) => {
    game.reportBody(socket.id, payload?.bodyId);
  });

  socket.on('meeting:emergency', () => {
    game.callEmergency(socket.id);
  });

  socket.on('meeting:chat', (payload) => {
    game.handleChat(socket.id, payload?.text);
  });

  socket.on('meeting:vote', (payload) => {
    game.handleVote(socket.id, payload?.targetId);
  });

  socket.on('disconnect', () => {
    game.handleDisconnect(socket.id);
  });
});

const PORT = Number(process.env.PORT) || 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`Starship Sus server running on http://localhost:${PORT}`);
});
