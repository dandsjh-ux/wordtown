// Word Chase - web server (Express static files + Socket.IO game rooms)
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { Game } from './game.js';
import { CATEGORIES } from './words.js';
import { AVATARS, COLORS, defaultSettings } from '../shared/settings.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');
const PORT = Number(process.env.PORT) || 3000;

const app = express();
app.disable('x-powered-by');
app.get('/healthz', (_req, res) => res.json({ ok: true, games: manager ? manager.games.size : 0 }));
const staticOpts = { maxAge: process.env.NODE_ENV === 'production' ? '1h' : 0 };
app.use('/vendor/three/build', express.static(path.join(root, 'node_modules/three/build'), staticOpts));
app.use('/vendor/three/addons', express.static(path.join(root, 'node_modules/three/examples/jsm'), staticOpts));
app.use('/shared', express.static(path.join(root, 'shared')));
app.use(express.static(path.join(root, 'public')));

const server = http.createServer(app);
const io = new Server(server, { pingInterval: 10000, pingTimeout: 20000 });

const cleanName = (s, max = 16) => String(s ?? '').replace(/[<>&"'`]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
const cleanColor = (c) => (typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c) ? c : COLORS[Math.floor(Math.random() * COLORS.length)]);
const cleanAvatar = (a) => (AVATARS.includes(a) ? a : AVATARS[0]);
const reply = (ack, data) => { if (typeof ack === 'function') ack(data); };

class GameManager {
  constructor(ioServer) {
    this.io = ioServer;
    this.games = new Map();
    this.listTimer = null;
  }

  newId() {
    const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    let id;
    do {
      id = Array.from({ length: 4 }, () => letters[Math.floor(Math.random() * letters.length)]).join('');
    } while (this.games.has(id));
    return id;
  }

  list() {
    return [...this.games.values()]
      .sort((a, b) => a.createdAt - b.createdAt)
      .map((g) => g.summary());
  }

  broadcastList() {
    if (this.listTimer) return;
    this.listTimer = setTimeout(() => {
      this.listTimer = null;
      this.io.to('lobby').emit('games', this.list());
    }, 250);
  }

  deleteGame(game) {
    game.destroy();
    this.games.delete(game.id);
    this.broadcastList();
  }

  gameOf(socket) {
    return socket.data.gameId ? this.games.get(socket.data.gameId) : null;
  }

  leave(socket) {
    const g = this.gameOf(socket);
    if (g) g.removePlayer(socket.id);
    socket.data.gameId = null;
    socket.join('lobby');
  }
}

const manager = new GameManager(io);

io.on('connection', (socket) => {
  socket.join('lobby');
  socket.emit('hello', {
    categories: CATEGORIES.map((c) => ({ name: c.name, emoji: c.emoji, hint: c.hint })),
    games: manager.list(),
    defaults: defaultSettings(),
  });

  socket.on('listGames', (ack) => reply(ack, manager.list()));

  socket.on('createGame', (data = {}, ack) => {
    const name = cleanName(data.playerName);
    if (!name) return reply(ack, { ok: false, error: 'Please enter your name.' });
    manager.leave(socket);
    const id = manager.newId();
    const gameName = cleanName(data.gameName, 28) || `${name}'s game`;
    const game = new Game(manager, { id, name: gameName, hostId: socket.id, settings: data.settings });
    manager.games.set(id, game);
    socket.leave('lobby');
    game.addPlayer(socket, { name, color: cleanColor(data.color), avatar: cleanAvatar(data.avatar) });
    reply(ack, { ok: true, gameId: id, you: socket.id });
  });

  socket.on('joinGame', (data = {}, ack) => {
    const name = cleanName(data.playerName);
    if (!name) return reply(ack, { ok: false, error: 'Please enter your name.' });
    const game = manager.games.get(String(data.gameId || '').toUpperCase());
    if (!game) return reply(ack, { ok: false, error: 'That game no longer exists.' });
    if (game.players.has(socket.id)) return reply(ack, { ok: true, gameId: game.id, you: socket.id });
    if (!game.canJoin()) return reply(ack, { ok: false, error: game.players.size >= game.settings.maxPlayers ? 'That game is full.' : 'That game has already started.' });
    manager.leave(socket);
    socket.leave('lobby');
    game.addPlayer(socket, { name, color: cleanColor(data.color), avatar: cleanAvatar(data.avatar) });
    reply(ack, { ok: true, gameId: game.id, you: socket.id });
  });

  socket.on('leaveGame', (ack) => {
    manager.leave(socket);
    reply(ack, { ok: true, games: manager.list() });
  });

  socket.on('updateSettings', (settings, ack) => {
    const g = manager.gameOf(socket);
    reply(ack, g ? g.updateSettings(socket.id, settings) : { ok: false, error: 'Not in a game.' });
  });

  socket.on('startGame', (ack) => {
    const g = manager.gameOf(socket);
    reply(ack, g ? g.start(socket.id) : { ok: false, error: 'Not in a game.' });
  });

  socket.on('backToLobby', (ack) => {
    const g = manager.gameOf(socket);
    reply(ack, g ? g.backToLobby(socket.id) : { ok: false });
  });

  socket.on('m', (d) => { const g = manager.gameOf(socket); if (g) g.onMove(socket.id, d); });
  socket.on('dash', () => { const g = manager.gameOf(socket); if (g) g.onDash(socket.id); });
  socket.on('blink', (d) => { const g = manager.gameOf(socket); if (g) g.onBlink(socket.id, d); });

  socket.on('disconnect', () => {
    const g = manager.gameOf(socket);
    if (g) g.removePlayer(socket.id);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Word Chase server listening on http://localhost:${PORT}`);
});
