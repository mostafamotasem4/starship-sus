// 5 touch-friendly procedural task mini-games + Lights/Reactor sabotage modals

export function openTaskModal(container, bodyEl, titleEl, task, onComplete, onError) {
  titleEl.textContent = task.label;
  bodyEl.innerHTML = '';
  container.classList.remove('hidden');

  if (task.type === 'wiring') {
    buildWiringTask(bodyEl, onComplete);
  } else if (task.type === 'keypad') {
    buildKeypadTask(bodyEl, onComplete, onError);
  } else if (task.type === 'calibrate') {
    buildBreakersTask(bodyEl, onComplete);
  } else if (task.type === 'swipe') {
    buildSwipeTask(bodyEl, onComplete, onError);
  } else if (task.type === 'scan') {
    buildScanTask(bodyEl, onComplete);
  }
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// 1. Fix Wiring (drag OR tap-left-then-tap-right)
function buildWiringTask(root, onComplete) {
  const colors = [
    { id: 'red', hex: '#ef4444' },
    { id: 'blue', hex: '#3b82f6' },
    { id: 'yellow', hex: '#facc15' },
    { id: 'pink', hex: '#ec4899' },
  ];
  const leftOrder = shuffle(colors);
  const rightOrder = shuffle(colors);
  const matched = new Set();
  let selectedLeft = null;
  let draggingLeft = null;
  let pointerPos = { x: 0, y: 0 };

  const wrap = document.createElement('div');
  wrap.className = 'wire-wrap';
  const hint = document.createElement('div');
  hint.className = 'task-hint';
  hint.textContent = 'Drag or tap matching colors to connect all 4 wires';

  const canvas = document.createElement('canvas');
  canvas.width = 360;
  canvas.height = 220;
  canvas.className = 'wire-canvas';
  wrap.appendChild(hint);
  wrap.appendChild(canvas);
  root.appendChild(wrap);

  const ctx = canvas.getContext('2d');
  const ys = [36, 86, 136, 186];
  const leftX = 36;
  const rightX = 324;

  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Draw matched wires
    for (const id of matched) {
      const li = leftOrder.findIndex((c) => c.id === id);
      const ri = rightOrder.findIndex((c) => c.id === id);
      drawWire(leftX, ys[li], rightX, ys[ri], leftOrder[li].hex);
    }

    // Active drag wire
    if (draggingLeft !== null) {
      const li = draggingLeft;
      drawWire(leftX, ys[li], pointerPos.x, pointerPos.y, leftOrder[li].hex);
    }

    // Draw left terminals
    leftOrder.forEach((c, i) => {
      ctx.fillStyle = c.hex;
      ctx.fillRect(0, ys[i] - 14, 38, 28);
      ctx.strokeStyle = selectedLeft === i || draggingLeft === i ? '#fff' : '#0f172a';
      ctx.lineWidth = selectedLeft === i || draggingLeft === i ? 3 : 2;
      ctx.strokeRect(0, ys[i] - 14, 38, 28);
    });

    // Draw right terminals
    rightOrder.forEach((c, i) => {
      ctx.fillStyle = c.hex;
      ctx.fillRect(322, ys[i] - 14, 38, 28);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.strokeRect(322, ys[i] - 14, 38, 28);
    });
  }

  function drawWire(x1, y1, x2, y2, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.restore();
  }

  function toLocal(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  function hitLeft(pt) {
    if (pt.x > 75) return -1;
    for (let i = 0; i < ys.length; i++) {
      if (Math.abs(pt.y - ys[i]) <= 22) return i;
    }
    return -1;
  }

  function hitRight(pt) {
    if (pt.x < 285) return -1;
    for (let i = 0; i < ys.length; i++) {
      if (Math.abs(pt.y - ys[i]) <= 22) return i;
    }
    return -1;
  }

  function tryMatch(li, ri) {
    if (leftOrder[li].id === rightOrder[ri].id) {
      matched.add(leftOrder[li].id);
      selectedLeft = null;
      draggingLeft = null;
      draw();
      if (matched.size === colors.length) {
        setTimeout(() => onComplete(), 180);
      }
      return true;
    }
    return false;
  }

  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const pt = toLocal(e);
    pointerPos = pt;
    const li = hitLeft(pt);
    if (li !== -1 && !matched.has(leftOrder[li].id)) {
      selectedLeft = li;
      draggingLeft = li;
      canvas.setPointerCapture(e.pointerId);
      draw();
      return;
    }
    const ri = hitRight(pt);
    if (ri !== -1 && selectedLeft !== null) {
      tryMatch(selectedLeft, ri);
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (draggingLeft === null) return;
    e.preventDefault();
    pointerPos = toLocal(e);
    draw();
  });

  canvas.addEventListener('pointerup', (e) => {
    if (draggingLeft === null) return;
    e.preventDefault();
    const pt = toLocal(e);
    const ri = hitRight(pt);
    if (ri !== -1) {
      tryMatch(draggingLeft, ri);
    }
    draggingLeft = null;
    draw();
  });

  draw();
}

// 2. Keypad Code
function buildKeypadTask(root, onComplete, onError) {
  const code = String(10000 + Math.floor(Math.random() * 90000));
  let entered = '';

  const wrap = document.createElement('div');
  wrap.className = 'keypad-wrap';

  const note = document.createElement('div');
  note.className = 'sticky-note';
  note.textContent = `CODE: ${code}`;

  const screen = document.createElement('div');
  screen.className = 'keypad-screen';
  screen.textContent = '-----';

  const grid = document.createElement('div');
  grid.className = 'keypad-grid';

  function refresh() {
    screen.textContent = entered.padEnd(5, '-');
  }

  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'CLR', '0', 'OK'];
  for (const k of keys) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'kp-btn' + (k === 'OK' ? ' kp-ok' : k === 'CLR' ? ' kp-clr' : '');
    btn.textContent = k;
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (k === 'CLR') {
        entered = '';
        refresh();
      } else if (k === 'OK') {
        if (entered === code) {
          screen.classList.add('ok');
          setTimeout(() => onComplete(), 180);
        } else {
          screen.classList.add('bad');
          onError?.();
          setTimeout(() => {
            screen.classList.remove('bad');
            entered = '';
            refresh();
          }, 300);
        }
      } else if (entered.length < 5) {
        entered += k;
        refresh();
      }
    });
    grid.appendChild(btn);
  }

  wrap.appendChild(note);
  wrap.appendChild(screen);
  wrap.appendChild(grid);
  root.appendChild(wrap);
}

// 3. Calibrate Breakers (5 toggle switches -> all ON green)
function buildBreakersTask(root, onComplete) {
  const states = [true, false, false, true, false].sort(() => Math.random() - 0.5);
  if (states.every(Boolean)) states[0] = false;

  const hint = document.createElement('div');
  hint.className = 'task-hint';
  hint.textContent = 'Flip all 5 breakers ON (green)';

  const row = document.createElement('div');
  row.className = 'breaker-row';

  function render() {
    row.innerHTML = '';
    states.forEach((on, i) => {
      const col = document.createElement('button');
      col.type = 'button';
      col.className = 'breaker-btn' + (on ? ' on' : '');
      const led = document.createElement('span');
      led.className = 'breaker-led';
      const knob = document.createElement('span');
      knob.className = 'breaker-knob';
      col.appendChild(led);
      col.appendChild(knob);
      col.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        states[i] = !states[i];
        render();
        if (states.every(Boolean)) {
          setTimeout(() => onComplete(), 200);
        }
      });
      row.appendChild(col);
    });
  }

  root.appendChild(hint);
  root.appendChild(row);
  render();
}

// 4. Swipe Card
function buildSwipeTask(root, onComplete, onError) {
  const wrap = document.createElement('div');
  wrap.className = 'swipe-wrap';

  const status = document.createElement('div');
  status.className = 'swipe-status';
  status.textContent = 'Slide card left to right';

  const track = document.createElement('div');
  track.className = 'swipe-track';

  const card = document.createElement('div');
  card.className = 'swipe-card';
  card.textContent = 'ID CARD ▶';
  track.appendChild(card);

  wrap.appendChild(status);
  wrap.appendChild(track);
  root.appendChild(wrap);

  let dragging = false;
  let startX = 0;
  let startTime = 0;
  let maxTravel = 210;

  card.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    dragging = true;
    maxTravel = Math.max(120, track.clientWidth - card.clientWidth - 8);
    startX = e.clientX;
    startTime = performance.now();
    card.setPointerCapture(e.pointerId);
    status.textContent = 'Swiping...';
  });

  card.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    e.preventDefault();
    const dx = Math.max(0, Math.min(maxTravel, e.clientX - startX));
    card.style.transform = `translateX(${dx}px)`;
  });

  card.addEventListener('pointerup', (e) => {
    if (!dragging) return;
    dragging = false;
    const dx = e.clientX - startX;
    const elapsed = (performance.now() - startTime) / 1000;

    if (dx >= maxTravel * 0.82) {
      if (elapsed < 0.28) {
        status.textContent = 'TOO FAST — Try again';
        onError?.();
      } else if (elapsed > 2.6) {
        status.textContent = 'TOO SLOW — Try again';
        onError?.();
      } else {
        status.textContent = 'ACCEPTED ✓';
        status.classList.add('ok');
        setTimeout(() => onComplete(), 220);
        return;
      }
    } else {
      status.textContent = 'Slide all the way right';
    }
    card.style.transform = 'translateX(0px)';
  });
}

// 5. MedBay Scan (hold for 3.5s)
function buildScanTask(root, onComplete) {
  const wrap = document.createElement('div');
  wrap.className = 'scan-wrap';

  const pad = document.createElement('div');
  pad.className = 'scan-pad';
  const beam = document.createElement('div');
  beam.className = 'scan-beam';
  const sil = document.createElement('div');
  sil.className = 'scan-silhouette';
  sil.textContent = 'BIOSCAN';
  pad.appendChild(sil);
  pad.appendChild(beam);

  const barBg = document.createElement('div');
  barBg.className = 'scan-bar-bg';
  const barFill = document.createElement('div');
  barFill.className = 'scan-bar-fill';
  barBg.appendChild(barFill);

  const holdBtn = document.createElement('button');
  holdBtn.type = 'button';
  holdBtn.className = 'btn-primary scan-hold';
  holdBtn.textContent = 'HOLD TO SCAN';

  wrap.appendChild(pad);
  wrap.appendChild(barBg);
  wrap.appendChild(holdBtn);
  root.appendChild(wrap);

  let holding = false;
  let progress = 0;
  let raf = null;
  let last = performance.now();
  let finished = false;

  function step(now) {
    if (finished || !root.isConnected) return;
    const dt = (now - last) / 1000;
    last = now;
    if (holding) {
      progress = Math.min(1, progress + dt / 3.5);
      beam.style.opacity = '1';
      beam.style.top = `${10 + ((now * 0.14) % 80)}%`;
      barFill.style.width = `${progress * 100}%`;
      if (progress >= 1) {
        finished = true;
        holdBtn.textContent = 'SCAN COMPLETE ✓';
        setTimeout(() => onComplete(), 220);
        return;
      }
    } else {
      beam.style.opacity = '0';
    }
    raf = requestAnimationFrame(step);
  }

  holdBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    holding = true;
  });
  const release = () => { holding = false; };
  holdBtn.addEventListener('pointerup', release);
  holdBtn.addEventListener('pointercancel', release);
  holdBtn.addEventListener('pointerleave', release);

  raf = requestAnimationFrame(step);
}
