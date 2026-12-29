export const MAP_WIDTH = 2200;
export const MAP_HEIGHT = 1500;

export const PLAYER_RADIUS = 20;
export const PLAYER_SPEED = 240;
export const GHOST_SPEED = 260;

export const KILL_RANGE = 115;
export const REPORT_RANGE = 135;
export const USE_RANGE = 110;
export const VENT_RANGE = 95;

export const VISION_CREW = 360;
export const VISION_LIGHTS_OUT = 130;
export const VISION_IMPOSTOR = 460;
export const VISION_GHOST = 520;

export const COLORS = [
  { id: 'red', name: 'Red', body: '#e53935', shadow: '#8e1b18', visor: '#9bdaf1' },
  { id: 'blue', name: 'Blue', body: '#1e66e6', shadow: '#0d3680', visor: '#a3e7ff' },
  { id: 'green', name: 'Green', body: '#2e9e44', shadow: '#165222', visor: '#b0f0ff' },
  { id: 'pink', name: 'Pink', body: '#f05ca8', shadow: '#962963', visor: '#c5f2ff' },
  { id: 'orange', name: 'Orange', body: '#f5821f', shadow: '#9c4c09', visor: '#b5eeff' },
  { id: 'yellow', name: 'Yellow', body: '#f4d028', shadow: '#9e820c', visor: '#b5eeff' },
  { id: 'black', name: 'Black', body: '#454e5e', shadow: '#202630', visor: '#9ed9f0' },
  { id: 'white', name: 'White', body: '#dbe4f0', shadow: '#8c9cb3', visor: '#8cd0ec' },
  { id: 'purple', name: 'Purple', body: '#8246d6', shadow: '#441d7d', visor: '#b8efff' },
  { id: 'cyan', name: 'Cyan', body: '#2bd4db', shadow: '#10767a', visor: '#e0fbff' },
];

export const ROOMS = [
  {
    id: 'cafeteria',
    name: 'Cafeteria',
    x: 820,
    y: 380,
    w: 560,
    h: 520,
    floorColor: '#2c3545',
    tileAccent: '#354054',
    props: [
      { type: 'bench', x: 880, y: 450, w: 120, h: 46 },
      { type: 'bench', x: 1200, y: 450, w: 120, h: 46 },
      { type: 'bench', x: 880, y: 784, w: 120, h: 46 },
      { type: 'bench', x: 1200, y: 784, w: 120, h: 46 },
    ],
  },
  {
    id: 'upper_hall',
    name: 'Upper Hall',
    x: 820,
    y: 40,
    w: 560,
    h: 310,
    floorColor: '#252c38',
    tileAccent: '#2c3544',
    props: [
      { type: 'crate', x: 1055, y: 80, w: 90, h: 46 },
    ],
  },
  {
    id: 'west_hall',
    name: 'West Hall',
    x: 410,
    y: 440,
    w: 380,
    h: 620,
    floorColor: '#252c38',
    tileAccent: '#2c3544',
    props: [
      { type: 'crate', x: 560, y: 700, w: 68, h: 68 },
    ],
  },
  {
    id: 'east_hall',
    name: 'East Hall',
    x: 1410,
    y: 440,
    w: 380,
    h: 620,
    floorColor: '#252c38',
    tileAccent: '#2c3544',
    props: [
      { type: 'crate', x: 1572, y: 700, w: 68, h: 68 },
    ],
  },
  {
    id: 'lower_hall',
    name: 'Lower Hall',
    x: 790,
    y: 930,
    w: 620,
    h: 130,
    floorColor: '#252c38',
    tileAccent: '#2c3544',
    props: [],
  },
  {
    id: 'medbay',
    name: 'MedBay',
    x: 410,
    y: 40,
    w: 380,
    h: 370,
    floorColor: '#223640',
    tileAccent: '#2a4452',
    props: [
      { type: 'bed', x: 455, y: 95, w: 74, h: 120 },
      { type: 'bed', x: 455, y: 245, w: 74, h: 110 },
      { type: 'console', x: 635, y: 80, w: 100, h: 42 },
    ],
  },
  {
    id: 'reactor',
    name: 'Reactor',
    x: 40,
    y: 370,
    w: 340,
    h: 760,
    floorColor: '#30293d',
    tileAccent: '#3b324b',
    props: [
      { type: 'core', x: 76, y: 615, w: 108, h: 270 },
    ],
  },
  {
    id: 'electrical',
    name: 'Electrical',
    x: 410,
    y: 1090,
    w: 380,
    h: 370,
    floorColor: '#353129',
    tileAccent: '#423c31',
    props: [
      { type: 'rack', x: 445, y: 1255, w: 80, h: 150 },
      { type: 'console', x: 645, y: 1365, w: 100, h: 46 },
    ],
  },
  {
    id: 'storage',
    name: 'Storage',
    x: 820,
    y: 1090,
    w: 560,
    h: 370,
    floorColor: '#2f3236',
    tileAccent: '#3a3e44',
    props: [
      { type: 'crate', x: 1035, y: 1240, w: 120, h: 90 },
      { type: 'crate', x: 1240, y: 1330, w: 92, h: 86 },
    ],
  },
  {
    id: 'o2',
    name: 'O2',
    x: 1410,
    y: 40,
    w: 380,
    h: 370,
    floorColor: '#233834',
    tileAccent: '#2c4742',
    props: [
      { type: 'plant', x: 1680, y: 95, w: 72, h: 72 },
      { type: 'console', x: 1500, y: 80, w: 110, h: 42 },
    ],
  },
  {
    id: 'navigation',
    name: 'Navigation',
    x: 1820,
    y: 370,
    w: 340,
    h: 760,
    floorColor: '#233042',
    tileAccent: '#2b3b52',
    props: [
      { type: 'console', x: 2040, y: 585, w: 76, h: 330 },
    ],
  },
  {
    id: 'admin',
    name: 'Admin',
    x: 1410,
    y: 1090,
    w: 380,
    h: 370,
    floorColor: '#2c3342',
    tileAccent: '#363f52',
    props: [
      { type: 'table', x: 1525, y: 1245, w: 150, h: 84 },
    ],
  },
];

// All solid wall rectangles. Every doorway is 140-160px wide (player diameter = 40px).
export const WALLS = [
  // Outer hull
  { x: 0, y: 0, w: 2200, h: 40 },
  { x: 0, y: 1460, w: 2200, h: 40 },
  { x: 0, y: 0, w: 40, h: 1500 },
  { x: 2160, y: 0, w: 40, h: 1500 },

  // Reactor outer seal top & bottom
  { x: 40, y: 340, w: 340, h: 30 },
  { x: 40, y: 1130, w: 340, h: 30 },
  // Reactor east wall (gaps: 440..590 and 910..1060)
  { x: 380, y: 40, w: 30, h: 400 },
  { x: 380, y: 590, w: 30, h: 320 },
  { x: 380, y: 1060, w: 30, h: 400 },

  // Navigation outer seal top & bottom
  { x: 1820, y: 340, w: 340, h: 30 },
  { x: 1820, y: 1130, w: 340, h: 30 },
  // Navigation west wall (gaps: 440..590 and 910..1060)
  { x: 1790, y: 40, w: 30, h: 400 },
  { x: 1790, y: 590, w: 30, h: 320 },
  { x: 1790, y: 1060, w: 30, h: 400 },

  // Cafeteria walls
  // Top (gap: 1020..1180)
  { x: 790, y: 350, w: 230, h: 30 },
  { x: 1180, y: 350, w: 230, h: 30 },
  // Bottom (gap: 1020..1180)
  { x: 790, y: 900, w: 230, h: 30 },
  { x: 1180, y: 900, w: 230, h: 30 },
  // Left (gap: 560..720)
  { x: 790, y: 380, w: 30, h: 180 },
  { x: 790, y: 720, w: 30, h: 180 },
  // Right (gap: 560..720)
  { x: 1380, y: 380, w: 30, h: 180 },
  { x: 1380, y: 720, w: 30, h: 180 },

  // MedBay south wall (gap: 520..680) + east wall into Upper Hall (gap: 140..280)
  { x: 410, y: 410, w: 110, h: 30 },
  { x: 680, y: 410, w: 110, h: 30 },
  { x: 790, y: 40, w: 30, h: 100 },
  { x: 790, y: 280, w: 30, h: 70 },

  // O2 south wall (gap: 1520..1680) + west wall into Upper Hall (gap: 140..280)
  { x: 1410, y: 410, w: 110, h: 30 },
  { x: 1680, y: 410, w: 110, h: 30 },
  { x: 1380, y: 40, w: 30, h: 100 },
  { x: 1380, y: 280, w: 30, h: 70 },

  // Electrical north wall (gap: 520..680)
  { x: 410, y: 1060, w: 110, h: 30 },
  { x: 680, y: 1060, w: 110, h: 30 },

  // Admin north wall (gap: 1520..1680)
  { x: 1410, y: 1060, w: 110, h: 30 },
  { x: 1680, y: 1060, w: 110, h: 30 },

  // Storage north wall (gap: 1020..1180)
  { x: 820, y: 1060, w: 200, h: 30 },
  { x: 1180, y: 1060, w: 200, h: 30 },

  // Divider Electrical <-> Storage (gap: 1200..1350)
  { x: 790, y: 1060, w: 30, h: 140 },
  { x: 790, y: 1350, w: 30, h: 110 },

  // Divider Storage <-> Admin (gap: 1200..1350)
  { x: 1380, y: 1060, w: 30, h: 140 },
  { x: 1380, y: 1350, w: 30, h: 110 },
];

export const EMERGENCY_TABLE = { x: 1100, y: 640, radius: 52 };

export const SPAWN_POINTS = Array.from({ length: 10 }, (_, i) => {
  const angle = (i / 10) * Math.PI * 2 - Math.PI / 2;
  return {
    x: Math.round(EMERGENCY_TABLE.x + Math.cos(angle) * 112),
    y: Math.round(EMERGENCY_TABLE.y + Math.sin(angle) * 112),
  };
});

export const TASKS = [
  { id: 'medbay_scan', roomId: 'medbay', type: 'scan', label: 'Submit Scan', x: 640, y: 270 },
  { id: 'elec_wiring', roomId: 'electrical', type: 'wiring', label: 'Fix Wiring', x: 560, y: 1365 },
  { id: 'elec_calibrate', roomId: 'electrical', type: 'calibrate', label: 'Calibrate Breakers', x: 470, y: 1180 },
  { id: 'reactor_keypad', roomId: 'reactor', type: 'keypad', label: 'Enter Reactor Code', x: 255, y: 750 },
  { id: 'storage_wiring', roomId: 'storage', type: 'wiring', label: 'Fix Fuel Wiring', x: 930, y: 1360 },
  { id: 'o2_keypad', roomId: 'o2', type: 'keypad', label: 'Reset O2 Code', x: 1555, y: 165 },
  { id: 'admin_swipe', roomId: 'admin', type: 'swipe', label: 'Swipe Admin Card', x: 1600, y: 1360 },
  { id: 'nav_swipe', roomId: 'navigation', type: 'swipe', label: 'Chart Course Card', x: 1975, y: 750 },
];

export const SABOTAGE_PANELS = {
  lights: { x: 700, y: 1200, roomId: 'electrical', label: 'Fix Lights' },
  reactorTop: { x: 245, y: 455, roomId: 'reactor', label: 'Reactor Top Pad' },
  reactorBottom: { x: 245, y: 1035, roomId: 'reactor', label: 'Reactor Bottom Pad' },
};

export const VENTS = [
  { id: 'v_med', x: 710, y: 345, links: ['v_elec'], roomId: 'medbay' },
  { id: 'v_elec', x: 710, y: 1140, links: ['v_med'], roomId: 'electrical' },
  { id: 'v_admin', x: 1475, y: 1165, links: ['v_nav'], roomId: 'admin' },
  { id: 'v_nav', x: 1915, y: 505, links: ['v_admin'], roomId: 'navigation' },
];

export function resolveCircleWallCollisions(x, y, radius = PLAYER_RADIUS) {
  let px = x;
  let py = y;

  for (let iter = 0; iter < 2; iter++) {
    for (let i = 0; i < WALLS.length; i++) {
      const w = WALLS[i];
      const cx = Math.max(w.x, Math.min(px, w.x + w.w));
      const cy = Math.max(w.y, Math.min(py, w.y + w.h));
      const dx = px - cx;
      const dy = py - cy;
      const distSq = dx * dx + dy * dy;

      if (distSq < radius * radius) {
        if (distSq === 0) {
          const left = px - w.x;
          const right = w.x + w.w - px;
          const top = py - w.y;
          const bottom = w.y + w.h - py;
          const minOverlap = Math.min(left, right, top, bottom);
          if (minOverlap === left) px = w.x - radius;
          else if (minOverlap === right) px = w.x + w.w + radius;
          else if (minOverlap === top) py = w.y - radius;
          else py = w.y + w.h + radius;
        } else {
          const dist = Math.sqrt(distSq);
          const overlap = radius - dist;
          px += (dx / dist) * overlap;
          py += (dy / dist) * overlap;
        }
      }
    }
  }

  px = Math.max(radius, Math.min(MAP_WIDTH - radius, px));
  py = Math.max(radius, Math.min(MAP_HEIGHT - radius, py));
  return { x: px, y: py };
}

export function getRoomAt(x, y) {
  for (let i = 0; i < ROOMS.length; i++) {
    const r = ROOMS[i];
    if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
      return r;
    }
  }
  return null;
}

export function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

// Segment vs AABB intersection using slab method (for client LOS occlusion)
export function segmentIntersectsRect(x1, y1, x2, y2, rect) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  let t0 = 0;
  let t1 = 1;

  const p = [-dx, dx, -dy, dy];
  const q = [x1 - rect.x, rect.x + rect.w - x1, y1 - rect.y, rect.y + rect.h - y1];

  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) {
      if (q[i] < 0) return false;
    } else {
      const t = q[i] / p[i];
      if (p[i] < 0) {
        if (t > t1) return false;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return false;
        if (t < t1) t1 = t;
      }
    }
  }
  return t0 <= t1;
}

export function hasLineOfSight(ax, ay, bx, by) {
  for (let i = 0; i < WALLS.length; i++) {
    if (segmentIntersectsRect(ax, ay, bx, by, WALLS[i])) {
      return false;
    }
  }
  return true;
}
