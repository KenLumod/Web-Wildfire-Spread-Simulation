/* ── WILDFIRE SPREAD SIMULATION | CS422 Computational Modelling ── */


/* ════════════════════════════════════════════════════════════════
   SECTION 1 — SIMULATION ENGINE (Model Logic, Formulas & Calculations)
   ════════════════════════════════════════════════════════════════ */

/* ── SIMULATION CONSTANTS ── */
const COLS            = 50, ROWS = 40;
const CELL            = 12;
const TREE            = 0;
const BURNING         = 1;
const ASH             = 2;
const BREAK           = 3;
const BASE_PROB       = [0.04, 0.07, 0.13, 0.22, 0.35];
const BURN_OUT_CHANCE = 0.28;
const NEIGHBORS       = [[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[-1,1],[1,-1],[1,1]];

/* ── SIMULATION STATE ── */
let grid        = [];
let nextGrid    = [];
let running     = false;
let tick        = 0;
let intervalId  = null;
let windDir     = { dx: 1, dy: 0 };
let windSpeed   = 3;
let burnHistory = [];

/* ── GRID INITIALISATION ── */
function initGrid() {
  grid = [];
  for (let r = 0; r < ROWS; r++) {
    grid[r] = [];
    for (let c = 0; c < COLS; c++) {
      grid[r][c] = TREE;
    }
  }
  tick        = 0;
  burnHistory = [];
  render();
  updateMetrics();
  ['eMSE', 'eRMSE', 'eNRMSE'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.textContent = '—';
  });
  setStatus('idle');
}

/* ── GRID COPY ── */
function copyGrid(src) {
  return src.map(row => [...row]);
}

/* ── SPREAD PROBABILITY FORMULA — P = clamp(BASE + dot(neighborDir, windDir) × 0.35, 0.02, 0.98) ── */
function spreadProb(neighborDx, neighborDy) {
  const base       = BASE_PROB[windSpeed - 1];
  const dot        = neighborDx * windDir.dx + neighborDy * windDir.dy;
  const wind_boost = dot * 0.35;
  return Math.min(0.98, Math.max(0.02, base + wind_boost));
}

/* ── INTERVAL DURATION — interval = max(60, 520 - windSpeed × 80) ── */
function getInterval() {
  return Math.max(60, 520 - windSpeed * 80);
}

/* ── ABM SIMULATION STEP ── */
function step() {
  nextGrid = copyGrid(grid);

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (grid[r][c] === BURNING) {
        if (Math.random() < BURN_OUT_CHANCE) nextGrid[r][c] = ASH;
        NEIGHBORS.forEach(([dr, dc]) => {
          const nr = r + dr, nc = c + dc;
          if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) return;
          if (grid[nr][nc] !== TREE) return;
          if (Math.random() < spreadProb(dc, dr)) nextGrid[nr][nc] = BURNING;
        });
      }
    }
  }

  grid = nextGrid;
  tick++;
  render();
  updateMetrics();

  const hasFire = grid.some(row => row.some(c => c === BURNING));
  if (!hasFire && running) { pauseSim(); setStatus('done'); }
}

/* ── METRICS CALCULATION — burnedPct = (ASH + BURNING) / total × 100 ── */
function updateMetrics() {
  const total = ROWS * COLS;
  let burned = 0, burning = 0;
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      if (grid[r][c] === ASH)     burned++;
      if (grid[r][c] === BURNING) burning++;
    }

  const burnedPct = ((burned + burning) / total * 100).toFixed(1);
  const perimKm   = (burning * 0.12).toFixed(1);

  document.getElementById('mBurned').textContent = burnedPct + '%';
  document.getElementById('mPerim').textContent  = perimKm + ' km';
  document.getElementById('mFronts').textContent = burning;
  document.getElementById('mTick').textContent   = tick;

  burnHistory.push({ tick, pct: parseFloat(burnedPct) });
  if (burnHistory.length > 120) burnHistory.shift();

  drawChart();
  updateErrorMetrics();
}

/* ── ERROR METRICS — MSE = (1/n)Σ(actual−expected)²  |  RMSE = √MSE  |  NRMSE = RMSE/(max−min) ── */
function updateErrorMetrics() {
  const mseEl   = document.getElementById('eMSE');
  const rmseEl  = document.getElementById('eRMSE');
  const nrmseEl = document.getElementById('eNRMSE');

  if (burnHistory.length < 5) {
    mseEl.textContent = rmseEl.textContent = nrmseEl.textContent = '—';
    return;
  }

  const n      = burnHistory.length;
  const maxPct = burnHistory[n - 1].pct;

  let sumSqErr = 0;
  for (let i = 0; i < n; i++) {
    const expected = (i / (n - 1)) * maxPct;
    const actual   = burnHistory[i].pct;
    sumSqErr += (actual - expected) ** 2;
  }

  const mse   = sumSqErr / n;
  const rmse  = Math.sqrt(mse);
  const range = maxPct - 0;
  const nrmse = range > 0 ? (rmse / range) * 100 : 0;

  mseEl.textContent   = mse.toFixed(2);
  rmseEl.textContent  = rmse.toFixed(2);
  nrmseEl.textContent = nrmse.toFixed(1) + '%';
}

/* ── SIMULATION CONTROLS ── */
function startSim() {
  if (running) return;
  running    = true;
  setStatus('running');
  intervalId = setInterval(step, getInterval());
}

function pauseSim() {
  running = false;
  clearInterval(intervalId);
  if (tick > 0) setStatus('paused');
}

function resetSim() {
  pauseSim();
  initGrid();
}


/* ════════════════════════════════════════════════════════════════
   SECTION 2 — UI & FRONTEND (Rendering, DOM, Events & Chart)
   ════════════════════════════════════════════════════════════════ */

/* ── DOM REFERENCES ── */
const canvas      = document.getElementById('grid');
const ctx         = canvas.getContext('2d');
const chartCanvas = document.getElementById('chart');
const chartCtx    = chartCanvas.getContext('2d');

canvas.width  = COLS * CELL;
canvas.height = ROWS * CELL;

/* ── DISPLAY CONSTANTS ── */
const COLORS       = { [TREE]: '#27a446', [ASH]: '#404754', [BREAK]: '#7a5230' };
const SPEED_LABELS = ['', 'Very Low', 'Low', 'Medium', 'High', 'Very High'];

/* ── INTERACTION STATE ── */
let tool      = 'ignite';
let mouseDown = false;

/* ── COMPASS UI ── */
const dirs = [
  { r:0, c:0, dx:-1, dy:-1, label:'↖' }, { r:0, c:1, dx: 0, dy:-1, label:'↑' },
  { r:0, c:2, dx: 1, dy:-1, label:'↗' }, { r:1, c:0, dx:-1, dy: 0, label:'←' },
  { r:1, c:1, dx: 0, dy: 0, label:'·', center:true },
  { r:1, c:2, dx: 1, dy: 0, label:'→' }, { r:2, c:0, dx:-1, dy: 1, label:'↙' },
  { r:2, c:1, dx: 0, dy: 1, label:'↓' }, { r:2, c:2, dx: 1, dy: 1, label:'↘' },
];

const compassEl = document.getElementById('compassDirs');
dirs.forEach(d => {
  const btn = document.createElement('div');
  btn.className = 'dir-btn' + (d.center ? ' center' : '');
  btn.textContent = d.label;
  if (!d.center) {
    if (d.dx === 1 && d.dy === 0) btn.classList.add('active');
    btn.addEventListener('click', () => {
      document.querySelectorAll('.dir-btn:not(.center)').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      windDir = { dx: d.dx, dy: d.dy };
    });
  }
  compassEl.appendChild(btn);
});

/* ── SPEED SLIDER ── */
const speedSlider = document.getElementById('speedSlider');
const speedLabel  = document.getElementById('speedLabel');

function updateSliderTrack() {
  const pct = ((speedSlider.value - speedSlider.min) / (speedSlider.max - speedSlider.min)) * 100;
  speedSlider.style.background =
    `linear-gradient(90deg, var(--accent) ${pct}%, var(--border) ${pct}%)`;
}

speedSlider.addEventListener('input', () => {
  windSpeed = +speedSlider.value;
  speedLabel.textContent = SPEED_LABELS[windSpeed];
  updateSliderTrack();
  if (running) { clearInterval(intervalId); intervalId = setInterval(step, getInterval()); }
});
updateSliderTrack();

/* ── CANVAS RENDER ── */
function render() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const state = grid[r][c];
      if (state === BURNING) {
        const t = Math.random();
        if      (t < 0.33) ctx.fillStyle = '#e84c1e';
        else if (t < 0.66) ctx.fillStyle = '#f5870a';
        else               ctx.fillStyle = '#faa030';
      } else {
        ctx.fillStyle = COLORS[state];
      }
      ctx.fillRect(c * CELL, r * CELL, CELL - 1, CELL - 1);
    }
  }
}

/* ── CHART DRAWING ── */
function drawChart() {
  const w = chartCanvas.width;
  const h = chartCanvas.height;

  chartCtx.clearRect(0, 0, w, h);

  chartCtx.strokeStyle = 'rgba(255,255,255,0.04)';
  chartCtx.lineWidth   = 1;
  for (let i = 1; i < 4; i++) {
    const y = (h / 4) * i;
    chartCtx.beginPath(); chartCtx.moveTo(0, y); chartCtx.lineTo(w, y); chartCtx.stroke();
  }
  for (let i = 1; i < 4; i++) {
    const x = (w / 4) * i;
    chartCtx.beginPath(); chartCtx.moveTo(x, 0); chartCtx.lineTo(x, h); chartCtx.stroke();
  }

  if (burnHistory.length < 2) {
    chartCtx.fillStyle = 'rgba(110,126,158,0.5)';
    chartCtx.font      = '12px Inter, sans-serif';
    chartCtx.textAlign = 'center';
    chartCtx.fillText('Awaiting data...', w / 2, h / 2 + 4);
    return;
  }

  const maxPct   = Math.max(...burnHistory.map(d => d.pct), 1);
  const gradient = chartCtx.createLinearGradient(0, 0, 0, h);
  gradient.addColorStop(0,   'rgba(245,135,10,0.4)');
  gradient.addColorStop(0.5, 'rgba(245,135,10,0.12)');
  gradient.addColorStop(1,   'rgba(245,135,10,0.0)');

  chartCtx.beginPath();
  burnHistory.forEach((d, i) => {
    const x = (i / (burnHistory.length - 1)) * w;
    const y = h - (d.pct / maxPct) * (h - 4) - 2;
    i === 0 ? chartCtx.moveTo(x, y) : chartCtx.lineTo(x, y);
  });
  chartCtx.lineTo(w, h); chartCtx.lineTo(0, h); chartCtx.closePath();
  chartCtx.fillStyle = gradient; chartCtx.fill();

  chartCtx.beginPath();
  burnHistory.forEach((d, i) => {
    const x = (i / (burnHistory.length - 1)) * w;
    const y = h - (d.pct / maxPct) * (h - 4) - 2;
    i === 0 ? chartCtx.moveTo(x, y) : chartCtx.lineTo(x, y);
  });
  chartCtx.strokeStyle = '#f5870a'; chartCtx.lineWidth = 2;
  chartCtx.lineJoin = 'round'; chartCtx.lineCap = 'round'; chartCtx.stroke();

  chartCtx.beginPath();
  const lastPt = burnHistory[burnHistory.length - 1];
  const dotX   = w - 1;
  const dotY   = h - (lastPt.pct / maxPct) * (h - 4) - 2;
  chartCtx.arc(dotX, dotY, 3, 0, Math.PI * 2);
  chartCtx.fillStyle = '#f5870a'; chartCtx.fill();
  chartCtx.strokeStyle = '#fff'; chartCtx.lineWidth = 1.5; chartCtx.stroke();

  document.getElementById('chartMaxLabel').textContent = maxPct.toFixed(0) + '%';
}

/* ── STATUS BADGE ── */
function setStatus(state) {
  const dots   = document.querySelectorAll('.status-dot');
  const labels = [document.getElementById('statusLabel'), document.getElementById('statusLabel2')];
  const text   = state === 'running' ? 'Running' : state === 'paused' ? 'Paused' : state === 'done' ? 'Fire Out' : 'Idle';

  dots.forEach(dot => {
    dot.classList.remove('running', 'paused');
    if (state === 'running') dot.classList.add('running');
    if (state === 'paused')  dot.classList.add('paused');
  });
  labels.forEach(el => { if (el) el.textContent = text; });
}

/* ── BUTTON EVENT LISTENERS ── */
document.getElementById('btnStart').addEventListener('click', startSim);
document.getElementById('btnPause').addEventListener('click', pauseSim);
document.getElementById('btnReset').addEventListener('click', resetSim);

/* ── TOOL TOGGLE ── */
document.getElementById('toolIgnite').addEventListener('click', () => {
  tool = 'ignite';
  document.getElementById('toolIgnite').classList.add('active');
  document.getElementById('toolBreak').classList.remove('active');
});
document.getElementById('toolBreak').addEventListener('click', () => {
  tool = 'break';
  document.getElementById('toolBreak').classList.add('active');
  document.getElementById('toolIgnite').classList.remove('active');
});

/* ── CANVAS MOUSE / TOUCH INTERACTION ── */
function cellFromEvent(e) {
  const rect   = canvas.getBoundingClientRect();
  const scaleX = (COLS * CELL) / rect.width;
  const scaleY = (ROWS * CELL) / rect.height;
  return { r: Math.floor(((e.clientY - rect.top)  * scaleY) / CELL),
           c: Math.floor(((e.clientX - rect.left) * scaleX) / CELL) };
}

function applyTool(e) {
  const { r, c } = cellFromEvent(e);
  if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return;
  if (tool === 'ignite' && grid[r][c] === TREE) { grid[r][c] = BURNING; render(); updateMetrics(); }
  else if (tool === 'break')                    { grid[r][c] = BREAK;   render(); updateMetrics(); }
}

canvas.addEventListener('mousedown',  e => { mouseDown = true; applyTool(e); });
canvas.addEventListener('mousemove',  e => { if (mouseDown) applyTool(e); });
canvas.addEventListener('mouseup',    () => mouseDown = false);
canvas.addEventListener('mouseleave', () => mouseDown = false);

canvas.addEventListener('touchstart', e => { e.preventDefault(); mouseDown = true;  applyTool(e.touches[0]); }, { passive: false });
canvas.addEventListener('touchmove',  e => { e.preventDefault(); if (mouseDown) applyTool(e.touches[0]); },    { passive: false });
canvas.addEventListener('touchend',   () => mouseDown = false);

/* ── CHART RESIZE ── */
function resizeChart() {
  const panel = document.querySelector('.chart-container');
  if (!panel) return;
  const rect = panel.getBoundingClientRect();
  chartCanvas.width  = Math.floor(rect.width)  || 160;
  chartCanvas.height = Math.floor(rect.height) || 110;
  drawChart();
}
window.addEventListener('resize', resizeChart);

/* ── BOOT ── */
initGrid();
setTimeout(resizeChart, 50);
