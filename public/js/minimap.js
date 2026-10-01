// Word Chase - rotating minimap
import { BLOCK } from '/shared/map.js';

const PU_COLORS = { speed: '#ffc83a', shield: '#48b9ff', blink: '#b07cff' };

export class Minimap {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.bg = null;
    this.map = null;
    this.pings = [];
  }

  setMap(map) {
    this.map = map;
    const S = 512;
    const bg = document.createElement('canvas');
    bg.width = bg.height = S;
    const c = bg.getContext('2d');
    const sc = S / map.extent;
    const tx = (x) => (x + map.half) * sc;
    c.fillStyle = '#5e5b7a';
    c.fillRect(0, 0, S, S);
    for (const b of map.blocks) {
      c.fillStyle = '#b9c4da';
      rr(c, tx(b.cx - BLOCK / 2), tx(b.cz - BLOCK / 2), BLOCK * sc, BLOCK * sc, 3.2 * sc); c.fill();
      c.fillStyle = b.type === 'plaza' ? '#e8dcc0' : '#79cf55';
      rr(c, tx(b.cx - BLOCK / 2 + 2), tx(b.cz - BLOCK / 2 + 2), (BLOCK - 4) * sc, (BLOCK - 4) * sc, 1.6 * sc); c.fill();
    }
    for (const d of map.decor) {
      if (d.type === 'pond' || d.type === 'fountain') {
        c.fillStyle = '#5cc6f2';
        c.beginPath(); c.arc(tx(d.x), tx(d.z), d.r * sc, 0, Math.PI * 2); c.fill();
      }
    }
    for (const h of map.houses) {
      const o = h.outer;
      c.fillStyle = '#' + h.roofColor.toString(16).padStart(6, '0');
      c.fillRect(tx(o.minX), tx(o.minZ), (o.maxX - o.minX) * sc, (o.maxZ - o.minZ) * sc);
      c.fillStyle = '#fffdf7';
      c.beginPath(); c.arc(tx(h.door.x), tx(h.door.z), 2.2, 0, Math.PI * 2); c.fill();
    }
    this.bg = bg;
    this.pings = [];
  }

  ping(x, z, color, dur = 3000) { this.pings.push({ x, z, color, until: performance.now() + dur }); }

  // view: { x, z, yaw, heading, players:[{x,z,color,isTagger,me}], powerups:[{x,z,type}] }
  draw(view) {
    const { ctx, canvas, map } = this;
    if (!map || !this.bg) return;
    const W = canvas.width;
    const range = 70; // world units shown across
    const sc = W / range;
    ctx.save();
    ctx.clearRect(0, 0, W, W);
    ctx.beginPath(); ctx.arc(W / 2, W / 2, W / 2, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = '#6fc24d';
    ctx.fillRect(0, 0, W, W);
    ctx.translate(W / 2, W / 2);
    ctx.rotate(view.yaw);
    ctx.scale(sc, sc);
    ctx.translate(-view.x, -view.z);
    ctx.drawImage(this.bg, -map.half, -map.half, map.extent, map.extent);
    for (const u of view.powerups) {
      ctx.fillStyle = PU_COLORS[u.type] || '#fff';
      ctx.beginPath(); ctx.arc(u.x, u.z, 1.1, 0, Math.PI * 2); ctx.fill();
    }
    const now = performance.now();
    this.pings = this.pings.filter((p) => p.until > now);
    for (const p of this.pings) {
      const k = ((p.until - now) / 400) % 1;
      ctx.strokeStyle = p.color; ctx.lineWidth = 0.6;
      ctx.beginPath(); ctx.arc(p.x, p.z, 1.5 + (1 - k) * 4, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.z, 1.6, 0, Math.PI * 2); ctx.fill();
    }
    for (const p of view.players) {
      if (p.me) continue;
      ctx.fillStyle = p.color;
      ctx.strokeStyle = p.isTagger ? '#ff3b4f' : '#ffffff';
      ctx.lineWidth = p.isTagger ? 0.9 : 0.5;
      ctx.beginPath(); ctx.arc(p.x, p.z, p.isTagger ? 2 : 1.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
    // me: arrow in the centre pointing to my heading
    ctx.save();
    ctx.translate(W / 2, W / 2);
    ctx.rotate(view.yaw - view.heading + Math.PI);
    ctx.fillStyle = view.meColor;
    ctx.strokeStyle = '#2d2a4a';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(8, 8); ctx.lineTo(0, 4); ctx.lineTo(-8, 8); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = 'rgba(45,42,74,.35)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(W / 2, W / 2, W / 2 - 1.5, 0, Math.PI * 2); ctx.stroke();
  }
}

function rr(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
