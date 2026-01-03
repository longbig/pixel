// Pixel Bug Catcher - dependency-free canvas game
// Walk (WASD/Arrows), talk to villagers (E), catch bugs (C). Inventory saved.

(() => {
  const TILE = 16;            // base tile size in pixels
  const VIEW_W = 256;         // internal canvas width
  const VIEW_H = 192;         // internal canvas height
  const WORLD_W = 64;         // world size in tiles
  const WORLD_H = 48;

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  // Input tracking
  const keys = new Set();
  const justPressed = new Set();
  window.addEventListener('keydown', (e) => { keys.add(e.key.toLowerCase()); justPressed.add(e.key.toLowerCase()); });
  window.addEventListener('keyup', (e) => { keys.delete(e.key.toLowerCase()); });

  const pressed = (k) => keys.has(k) || keys.has(alias(k));
  const pressedOnce = (k) => justPressed.has(k) || justPressed.has(alias(k));
  const alias = (k) => ({ 'w': 'arrowup', 'a': 'arrowleft', 's': 'arrowdown', 'd': 'arrowright', ' ': 'space' }[k] || k);

  // Simple RNG helpers
  const rand = (a, b) => Math.random() * (b - a) + a;
  const randi = (a, b) => Math.floor(rand(a, b));
  const chance = (p) => Math.random() < p;

  // Tile map: 0 grass, 1 wall/tree, 2 path
  const world = new Array(WORLD_H).fill(0).map(() => new Array(WORLD_W).fill(0));
  // Generate: border walls and scattered trees, a village path
  for (let y = 0; y < WORLD_H; y++) {
    for (let x = 0; x < WORLD_W; x++) {
      if (x === 0 || y === 0 || x === WORLD_W - 1 || y === WORLD_H - 1) { world[y][x] = 1; continue; }
      world[y][x] = chance(0.08) ? 1 : 0; // sparse trees
    }
  }
  // Carve a simple path from left to right
  let py = randi(8, WORLD_H - 8);
  for (let x = 2; x < WORLD_W - 2; x++) {
    world[py][x] = 2;
    if (chance(0.3)) py += randi(-1, 2);
    py = Math.max(2, Math.min(WORLD_H - 3, py));
  }

  // Entity helpers
  function aabbCollides(x, y, w, h) {
    // Check 4 corners against collidable tiles
    const points = [ [x, y], [x + w, y], [x, y + h], [x + w, y + h] ];
    for (const [px, py] of points) {
      const tx = Math.floor(px / TILE), ty = Math.floor(py / TILE);
      if (isSolid(tx, ty)) return true;
    }
    return false;
  }
  function isSolid(tx, ty) {
    if (tx < 0 || ty < 0 || tx >= WORLD_W || ty >= WORLD_H) return true;
    return world[ty][tx] === 1; // trees/walls
  }

  // Player
  const player = { x: TILE * 4, y: TILE * (py), w: 12, h: 12, speed: 1.2, dir: 'down' };

  // Villagers with dialog
  const villagers = [
    { name: 'Ari', x: TILE * 20, y: TILE * (py - 1), lines: [
      'Lovely day for bug hunting!',
      'Some critters like paths, others prefer tall grass.'
    ]},
    { name: 'Bea', x: TILE * 35, y: TILE * (py + 2), lines: [
      'Press C near a bug to catch it.',
      'Come back and tell me what you find.'
    ]},
    { name: 'Cy', x: TILE * 50, y: TILE * (py - 2), lines: [
      'I study beetles. Their shells are mesmerizing.',
      'Have you seen a rare cicada around here?'
    ]},
  ];

  // Bugs (species with simple palette)
  const SPECIES = [
    { id: 'moth', colorA: '#f4f1de', colorB: '#e07a5f' },
    { id: 'beetle', colorA: '#264653', colorB: '#2a9d8f' },
    { id: 'cicada', colorA: '#a7c957', colorB: '#386641' },
  ];
  const bugs = [];
  function spawnBug() {
    for (let i = 0; i < 20; i++) {
      const tx = randi(2, WORLD_W - 2), ty = randi(2, WORLD_H - 2);
      if (world[ty][tx] !== 0) continue; // grass only
      const sp = SPECIES[randi(0, SPECIES.length)];
      bugs.push({
        species: sp.id,
        a: sp.colorA,
        b: sp.colorB,
        x: tx * TILE + rand(2, TILE - 2),
        y: ty * TILE + rand(2, TILE - 2),
        vx: rand(-0.3, 0.3), vy: rand(-0.3, 0.3),
        t: 0,
      });
      return;
    }
  }
  for (let i = 0; i < 12; i++) spawnBug();

  // Dialog state
  let dialog = null; // { name, lines, idx }

  // Inventory (persisted)
  const inventory = loadInventory();
  function loadInventory() {
    try { const raw = localStorage.getItem('pbc_inventory'); return raw ? JSON.parse(raw) : {}; } catch { return {}; }
  }
  function addToInventory(id) {
    inventory[id] = (inventory[id] || 0) + 1;
    try { localStorage.setItem('pbc_inventory', JSON.stringify(inventory)); } catch {}
  }

  // Camera
  const camera = { x: 0, y: 0 };

  // Main loop
  let last = 0;
  function loop(ts) {
    const dt = Math.min(33, ts - last) / 16.67; // ~60fps base
    last = ts;

    update(dt);
    render();
    // Clear one-shot presses after processing this frame
    justPressed.clear();
    requestAnimationFrame(loop);
  }

  function update(dt) {
    // Movement
    let dx = 0, dy = 0;
    if (pressed('w')) { dy -= 1; player.dir = 'up'; }
    if (pressed('s')) { dy += 1; player.dir = 'down'; }
    if (pressed('a')) { dx -= 1; player.dir = 'left'; }
    if (pressed('d')) { dx += 1; player.dir = 'right'; }
    if (dx && dy) { dx *= Math.SQRT1_2; dy *= Math.SQRT1_2; }

    const speed = player.speed * TILE * dt;
    moveEntity(player, dx * speed, dy * speed);

    // Find closest villager for prompt/interact
    let talkTarget = null, talkDist2 = 99999;
    for (const v of villagers) {
      const d2 = dist2(player.x, player.y, v.x, v.y);
      if (d2 < talkDist2) { talkDist2 = d2; talkTarget = v; }
    }
    const nearVillager = talkTarget && talkDist2 < (18 * 18);

    // Dialog interactions
    if (!dialog && nearVillager && pressedOnce('e')) {
      dialog = { name: talkTarget.name, lines: talkTarget.lines.slice(), idx: 0 };
    } else if (dialog && pressedOnce('e')) {
      dialog.idx++;
      if (dialog.idx >= dialog.lines.length) dialog = null;
    }

    // Bugs wander
    for (const b of bugs) {
      b.t += dt;
      if (chance(0.03)) { b.vx += rand(-0.2, 0.2); b.vy += rand(-0.2, 0.2); }
      // clamp speed
      const sp = Math.hypot(b.vx, b.vy);
      const max = 0.35;
      if (sp > max) { b.vx = (b.vx / sp) * max; b.vy = (b.vy / sp) * max; }
      const nx = b.x + b.vx * TILE * dt;
      const ny = b.y + b.vy * TILE * dt;
      // avoid walls
      if (!aabbCollides(nx - 2, ny - 2, 4, 4)) { b.x = nx; b.y = ny; } else { b.vx *= -0.7; b.vy *= -0.7; }
    }

    // Catching
    if (pressedOnce('c')) {
      let caughtIdx = -1;
      for (let i = 0; i < bugs.length; i++) {
        const b = bugs[i];
        if (dist2(player.x, player.y, b.x, b.y) < (14 * 14)) { caughtIdx = i; break; }
      }
      if (caughtIdx >= 0) {
        const caught = bugs.splice(caughtIdx, 1)[0];
        addToInventory(caught.species);
        // respawn with a small delay
        setTimeout(spawnBug, 500);
      }
    }

    // Camera follow
    camera.x = Math.floor(player.x - VIEW_W / 2);
    camera.y = Math.floor(player.y - VIEW_H / 2);
    camera.x = Math.max(0, Math.min(camera.x, WORLD_W * TILE - VIEW_W));
    camera.y = Math.max(0, Math.min(camera.y, WORLD_H * TILE - VIEW_H));
  }

  function moveEntity(ent, dx, dy) {
    // Move X
    const nx = ent.x + dx;
    if (!aabbCollides(nx - ent.w/2, ent.y - ent.h/2, ent.w, ent.h)) ent.x = nx;
    // Move Y
    const ny = ent.y + dy;
    if (!aabbCollides(ent.x - ent.w/2, ny - ent.h/2, ent.w, ent.h)) ent.y = ny;
  }

  function render() {
    // Clear
    ctx.fillStyle = '#0a0b0f';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    // Background tiles
    const sx = Math.floor(camera.x / TILE), sy = Math.floor(camera.y / TILE);
    const ex = Math.ceil((camera.x + VIEW_W) / TILE), ey = Math.ceil((camera.y + VIEW_H) / TILE);
    for (let ty = sy; ty < ey; ty++) {
      for (let tx = sx; tx < ex; tx++) {
        drawTile(tx, ty);
      }
    }

    // Bugs
    for (const b of bugs) drawBug(b.x - camera.x, b.y - camera.y, b.a, b.b);

    // Villagers
    for (const v of villagers) drawVillager(v.x - camera.x, v.y - camera.y);

    // Player
    drawPlayer(player.x - camera.x, player.y - camera.y, player.dir);

    // UI
    drawUI();
  }

  function drawTile(tx, ty) {
    const x = tx * TILE - camera.x, y = ty * TILE - camera.y;
    if (tx < 0 || ty < 0 || tx >= WORLD_W || ty >= WORLD_H) return;
    const t = world[ty][tx];
    if (t === 0) {
      // grass
      ctx.fillStyle = '#1e3d1a'; ctx.fillRect(x, y, TILE, TILE);
      ctx.fillStyle = '#295f24'; dots(x, y, TILE, TILE, 0.2);
    } else if (t === 1) {
      // tree/wall
      ctx.fillStyle = '#2a1f14'; ctx.fillRect(x, y, TILE, TILE);
      ctx.fillStyle = '#3a2b1b'; ctx.fillRect(x+3, y+3, TILE-6, TILE-6);
    } else if (t === 2) {
      // path
      ctx.fillStyle = '#5e503f'; ctx.fillRect(x, y, TILE, TILE);
      ctx.fillStyle = '#7f6a53'; dots(x, y, TILE, TILE, 0.15);
    }
  }

  function dots(x, y, w, h, p) {
    for (let i = 0; i < 6; i++) if (chance(p)) ctx.fillRect(x + randi(0, w), y + randi(0, h), 1, 1);
  }

  function drawPlayer(x, y, dir) {
    // simple 12x12 sprite centered at (x,y)
    const px = Math.floor(x - 6), py = Math.floor(y - 6);
    ctx.fillStyle = '#223'; ctx.fillRect(px, py, 12, 12); // shadow
    ctx.fillStyle = '#c2c2d1'; ctx.fillRect(px+1, py+1, 10, 9); // body
    ctx.fillStyle = '#556'; ctx.fillRect(px+2, py+8, 8, 3); // feet
    // face direction marker
    ctx.fillStyle = '#333';
    if (dir === 'left') ctx.fillRect(px+2, py+4, 2, 2);
    else if (dir === 'right') ctx.fillRect(px+8, py+4, 2, 2);
    else ctx.fillRect(px+5, py+2, 2, 2);
  }

  function drawVillager(x, y) {
    const px = Math.floor(x - 6), py = Math.floor(y - 6);
    ctx.fillStyle = '#332222'; ctx.fillRect(px, py, 12, 12);
    ctx.fillStyle = '#e6d690'; ctx.fillRect(px+1, py+1, 10, 9);
    ctx.fillStyle = '#6b4d3e'; ctx.fillRect(px+2, py+8, 8, 3);
  }

  function drawBug(x, y, a, b) {
    const px = Math.floor(x - 3), py = Math.floor(y - 2);
    ctx.fillStyle = a; ctx.fillRect(px+1, py, 4, 2);
    ctx.fillStyle = b; ctx.fillRect(px, py+2, 6, 2);
    ctx.fillStyle = '#000'; ctx.fillRect(px, py+1, 1, 1); ctx.fillRect(px+5, py+1, 1, 1);
  }

  function drawUI() {
    // panel background
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = '#111820';
    ctx.fillRect(2, 2, 110, 35);
    ctx.globalAlpha = 1;

    // Inventory
    ctx.fillStyle = '#9bd4b4';
    ctx.fillText('Inventory', 8, 12);
    ctx.fillStyle = '#d7e8c6';
    let y = 22, x = 8;
    for (const sp of SPECIES) {
      const count = inventory[sp.id] || 0;
      ctx.fillStyle = '#b9c6d8'; ctx.fillText(sp.id + ': ' + count, x, y);
      y += 10;
    }

    // Help (bottom)
    const help = 'Move: WASD/Arrows  Talk: E  Catch: C';
    const w = ctx.measureText(help).width + 10;
    const hx = Math.floor((VIEW_W - w) / 2);
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = '#111820'; ctx.fillRect(hx, VIEW_H - 16, w, 14);
    ctx.globalAlpha = 1; ctx.fillStyle = '#dcdfe4'; ctx.fillText(help, hx + 5, VIEW_H - 6);

    // Dialog
    if (dialog) {
      const lines = [ dialog.name + ':', dialog.lines[dialog.idx] || '' ];
      const boxW = Math.max(120, Math.ceil(Math.max(...lines.map(t => ctx.measureText(t).width))) + 14);
      const bx = Math.floor((VIEW_W - boxW) / 2), by = VIEW_H - 50;
      ctx.globalAlpha = 0.92; ctx.fillStyle = '#0e1320'; ctx.fillRect(bx, by, boxW, 42); ctx.globalAlpha = 1;
      ctx.fillStyle = '#e6e6e6'; ctx.fillText(lines[0], bx + 6, by + 14);
      ctx.fillStyle = '#c2d3ea'; ctx.fillText(lines[1], bx + 6, by + 26);
      ctx.fillStyle = '#9aa8b8'; ctx.fillText('E: next', bx + boxW - 42, by + 36);
    } else {
      // Interaction prompt if near villager
      let near = false;
      for (const v of villagers) if (dist2(player.x, player.y, v.x, v.y) < (18*18)) near = true;
      if (near) { ctx.fillStyle = '#e9f5db'; ctx.fillText('E: talk', Math.floor(VIEW_W/2) - 18, Math.floor(VIEW_H/2) - 24); }
    }
  }

  // Text settings (small bitmap-like)
  ctx.font = '8px monospace';
  ctx.textBaseline = 'top';

  function dist2(ax, ay, bx, by) { const dx = ax - bx, dy = ay - by; return dx*dx + dy*dy; }

  requestAnimationFrame(loop);
})();
