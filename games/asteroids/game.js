"use strict";

// Distances are in world units. The world always has the same area, whatever
// the shape of the screen, so the game is equally hard on a phone and a desktop.
const AREA = 800 * 600;
const STEP = 1 / 60;
const TAU = Math.PI * 2;

const TURN = 4.5, THRUST = 320, DRAG = 0.5, TOP_SPEED = 420;
const SHOT_SPEED = 520, SHOT_LIFE = 0.95, MAX_SHOTS = 4, REPEAT = 0.22;
const LIVES = 3, EXTRA_LIFE = 10000;
const ROCKS = { // by size
  3: { r: 42, speed: 50, points: 20 },
  2: { r: 23, speed: 85, points: 50 },
  1: { r: 12, speed: 125, points: 100 },
};

const $ = id => document.getElementById(id);
const stage = $("stage"), canvas = $("screen"), ctx = canvas.getContext("2d");
const random = (a, b) => a + Math.random() * (b - a);

// Browsers can refuse storage, for example in private windows.
const load = key => { try { return localStorage.getItem(key); } catch { return null; } };
const save = (key, value) => { try { localStorage.setItem(key, value); } catch {} };

// ---- State ----

let W = 800, H = 600, scale = 1;
let mode = "menu"; // menu, play or over
let paused = false;
let ship, rocks = [], shots = [], bits = [], saucer = null;
let score = 0, lives = 0, wave = 0, best = Number(load("asteroids-best")) || 0;
let respawn = 0, nextWave = 0, nextSaucer = 0, overFor = 0;
let beatIn = 0, beatHigh = false, waveMass = 1;

// ---- Sound ----

let audio = null, noise, engine, siren, muted = load("asteroids-muted") === "1";

// Browsers only allow sound after a key press or a tap.
function startAudio() {
  if (audio) { if (audio.state !== "running") audio.resume(); return; }
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return;
  audio = new Audio();
  noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = random(-1, 1);

  const hiss = new AudioBufferSourceNode(audio, { buffer: noise, loop: true });
  engine = new GainNode(audio, { gain: 0 });
  hiss.connect(new BiquadFilterNode(audio, { type: "lowpass", frequency: 180 })).connect(engine).connect(audio.destination);
  hiss.start();

  const tone = new OscillatorNode(audio, { type: "square", frequency: 500 });
  const wobble = new OscillatorNode(audio, { frequency: 7 });
  siren = new GainNode(audio, { gain: 0 });
  wobble.connect(new GainNode(audio, { gain: 150 })).connect(tone.frequency);
  tone.connect(siren).connect(audio.destination);
  tone.start();
  wobble.start();
}

function fade(gain, volume, seconds) {
  gain.gain.setValueAtTime(volume, audio.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + seconds);
}

function blip(from, to, seconds, volume, type = "square") {
  if (!audio || muted) return;
  const tone = new OscillatorNode(audio, { type }), gain = new GainNode(audio);
  tone.frequency.setValueAtTime(from, audio.currentTime);
  tone.frequency.exponentialRampToValueAtTime(to, audio.currentTime + seconds);
  fade(gain, volume, seconds);
  tone.connect(gain).connect(audio.destination);
  tone.start();
  tone.stop(audio.currentTime + seconds);
}

function bang(size) {
  if (!audio || muted) return;
  const hiss = new AudioBufferSourceNode(audio, { buffer: noise }), gain = new GainNode(audio);
  const seconds = 0.25 + size * 0.2;
  fade(gain, 0.4, seconds);
  hiss.connect(new BiquadFilterNode(audio, { type: "lowpass", frequency: 1800 / size })).connect(gain).connect(audio.destination);
  hiss.start(0, random(0, 0.05), seconds);
}

function hum() {
  if (!audio) return;
  const on = mode === "play" && !paused && !muted;
  engine.gain.setTargetAtTime(on && ship && held("thrust") ? 0.5 : 0, audio.currentTime, 0.03);
  siren.gain.setTargetAtTime(on && saucer ? 0.025 : 0, audio.currentTime, 0.03);
}

// ---- Input ----

const KEYS = {
  ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right",
  ArrowUp: "thrust", KeyW: "thrust", ArrowDown: "jump", KeyS: "jump",
  Space: "fire",
};
const keys = new Set();     // held on the keyboard
const fingers = new Map();  // pointer id -> what that finger holds on the pad
const tapped = new Set();   // pressed since the last step, so quick taps count
const held = action => keys.has(action) || [...fingers.values()].includes(action);

function letGo() {
  keys.clear();
  fingers.clear();
  tapped.clear();
  showPad();
}

function setPaused(value) {
  if (mode !== "play" || paused === value) return;
  paused = value;
  letGo();
  showMessage();
}

function begin() {
  if (mode === "play") return setPaused(false);
  if (mode === "over" && overFor < 1) return; // still mashing fire
  newGame();
}

addEventListener("keydown", e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const onControl = e.target.closest && e.target.closest("a, button");
  if (onControl && (e.code === "Space" || e.code === "Enter")) return;
  const action = KEYS[e.code];
  if (action) e.preventDefault();
  if (e.repeat) return;
  startAudio();
  if (e.code === "KeyM") return toggleSound();
  if (e.code === "KeyP" || e.code === "Escape") return setPaused(!paused);
  if ((e.code === "Space" || e.code === "Enter") && (mode !== "play" || paused)) return begin();
  if (action && !paused) { keys.add(action); tapped.add(action); }
});
addEventListener("keyup", e => keys.delete(KEYS[e.code]));

function toggleSound() {
  muted = !muted;
  save("asteroids-muted", muted ? "1" : "0");
  $("sound").textContent = muted ? "Sound off" : "Sound on";
}
$("sound").textContent = muted ? "Sound off" : "Sound on";
$("sound").onclick = e => { startAudio(); toggleSound(); e.currentTarget.blur(); };
$("pause").onclick = e => { startAudio(); setPaused(!paused); e.currentTarget.blur(); };

const pad = $("pad");
function showPad() {
  for (const b of pad.children) b.classList.toggle("down", [...fingers.values()].includes(b.dataset.key));
}
// Look up what is under the finger each time, so a thumb can slide between buttons.
function touchPad(e) {
  const under = document.elementFromPoint(e.clientX, e.clientY);
  const button = under && under.closest("#pad button");
  const action = button ? button.dataset.key : null;
  if (action && fingers.get(e.pointerId) !== action) tapped.add(action);
  fingers.set(e.pointerId, action);
  showPad();
}
pad.addEventListener("pointerdown", e => {
  e.preventDefault();
  startAudio();
  if (mode === "play" && !paused) touchPad(e);
  else begin();
});
pad.addEventListener("pointermove", e => { if (fingers.has(e.pointerId)) touchPad(e); });
for (const type of ["pointerup", "pointercancel"]) {
  addEventListener(type, e => { fingers.delete(e.pointerId); showPad(); });
}
pad.addEventListener("contextmenu", e => e.preventDefault());
// iOS only counts the end of a touch as permission to play sound.
addEventListener("touchend", startAudio);

stage.addEventListener("pointerdown", () => {
  startAudio();
  if (mode !== "play" || paused) begin();
});

function useTouch() {
  document.body.classList.add("touch");
  showMessage();
}
addEventListener("pointerdown", e => { if (e.pointerType === "touch") useTouch(); }, true);

addEventListener("blur", () => { letGo(); setPaused(true); });
document.addEventListener("visibilitychange", () => { if (document.hidden) setPaused(true); });

function showMessage() {
  const touch = document.body.classList.contains("touch");
  const go = touch ? "Tap" : "Press space";
  const help = touch ? "" : "\n\n← → turn   ↑ thrust   space fire\n↓ hyperspace   P pause   M sound";
  $("message").textContent =
    paused ? `PAUSED\n\n${go} to continue${help}` :
    mode === "menu" ? `ASTEROIDS\n\n${go} to play${help}` :
    mode === "over" ? `GAME OVER\n\n${score} points${score && score === best ? ", your best yet" : ""}\n\n${go} to play again` : "";
  $("pause").hidden = mode !== "play";
  $("pause").textContent = paused ? "Resume" : "Pause";
}

// ---- Things in space ----

// The world wraps, so the shortest way between two things may cross an edge.
const gap = (d, size) => d - size * Math.round(d / size);
const distance = (a, b) => Math.hypot(gap(a.x - b.x, W), gap(a.y - b.y, H));
const touching = (a, b) => distance(a, b) < a.r + b.r;

function move(o, dt) {
  o.x = (o.x + o.vx * dt + W) % W;
  o.y = (o.y + o.vy * dt + H) % H;
}

function addRock(size, x, y) {
  const { r, speed } = ROCKS[size];
  const a = random(0, TAU), v = speed * random(0.6, 1.3) * (1 + Math.min(wave, 10) * 0.04);
  const corners = 9 + size, shape = [];
  for (let i = 0; i < corners; i++) {
    const angle = i / corners * TAU, d = r * random(0.75, 1.15);
    shape.push([Math.cos(angle) * d, Math.sin(angle) * d]);
  }
  rocks.push({ size, x, y, r, vx: Math.cos(a) * v, vy: Math.sin(a) * v, a: 0, spin: random(-1, 1), shape });
}

function addWave() {
  wave++;
  const count = Math.min(3 + wave, 10), from = ship || { x: W / 2, y: H / 2 };
  for (let i = 0; i < count; i++) {
    let p;
    do p = { x: random(0, W), y: random(0, H) }; while (distance(p, from) < 170);
    addRock(3, p.x, p.y);
  }
  waveMass = mass();
}

// What is left to shoot, counted in small rocks
const mass = () => rocks.reduce((sum, rock) => sum + 2 ** (rock.size - 1), 0);

function addShip() {
  ship = { x: W / 2, y: H / 2, vx: 0, vy: 0, r: 9, a: -Math.PI / 2, safe: 2.5, reload: 0, jump: 0 };
}

function newGame() {
  mode = "play";
  score = wave = 0;
  lives = LIVES;
  rocks = []; shots = []; bits = [];
  saucer = null;
  respawn = nextWave = beatIn = 0;
  nextSaucer = random(15, 25);
  letGo();
  addShip();
  addWave();
  showMessage();
}

function burst(at, count, size) {
  for (let i = 0; i < count; i++) {
    const a = random(0, TAU), v = random(20, 120);
    bits.push({ x: at.x, y: at.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: random(0.3, 0.9) });
  }
  bang(size);
}

function addScore(points) {
  if (Math.floor((score + points) / EXTRA_LIFE) > Math.floor(score / EXTRA_LIFE)) {
    lives++;
    blip(700, 1400, 0.5, 0.15, "triangle");
  }
  score += points;
}

function breakRock(rock) {
  rocks.splice(rocks.indexOf(rock), 1);
  burst(rock, 4 + rock.size * 3, rock.size);
  if (rock.size > 1) for (let i = 0; i < 2; i++) addRock(rock.size - 1, rock.x, rock.y);
  if (!rocks.length) nextWave = 2;
}

function breakSaucer() {
  burst(saucer, 14, 2);
  saucer = null;
  nextSaucer = random(12, 22);
}

function breakShip() {
  burst(ship, 24, 3);
  ship = null;
  lives--;
  if (lives) { respawn = 1.5; return; }
  mode = "over";
  overFor = 0;
  if (score > best) { best = score; save("asteroids-best", best); }
  showMessage();
}

function shoot(from, angle, foe) {
  shots.push({
    x: (from.x + Math.cos(angle) * from.r + W) % W, y: (from.y + Math.sin(angle) * from.r + H) % H, r: 1.5,
    vx: Math.cos(angle) * SHOT_SPEED + (foe ? 0 : from.vx), vy: Math.sin(angle) * SHOT_SPEED + (foe ? 0 : from.vy),
    life: SHOT_LIFE, foe,
  });
  foe ? blip(500, 200, 0.2, 0.05) : blip(900, 150, 0.15, 0.06);
}

function steerShip(dt) {
  ship.safe -= dt;
  ship.reload -= dt;
  ship.jump -= dt;
  ship.a += TURN * dt * (held("right") - held("left"));
  if (held("thrust")) {
    ship.vx += Math.cos(ship.a) * THRUST * dt;
    ship.vy += Math.sin(ship.a) * THRUST * dt;
  }
  const slow = Math.exp(-DRAG * dt) * Math.min(1, TOP_SPEED / (Math.hypot(ship.vx, ship.vy) || 1));
  ship.vx *= slow;
  ship.vy *= slow;
  move(ship, dt);

  if ((tapped.has("fire") || (held("fire") && ship.reload <= 0)) && shots.filter(s => !s.foe).length < MAX_SHOTS) {
    shoot(ship, ship.a, false);
    ship.reload = REPEAT;
  }
  // Hyperspace: somewhere else at random, perhaps somewhere worse
  if (tapped.has("jump") && ship.jump <= 0) {
    Object.assign(ship, { x: random(0, W), y: random(0, H), vx: 0, vy: 0, jump: 1 });
    blip(200, 1200, 0.2, 0.08, "sine");
  }
}

function flySaucer(dt) {
  if (!saucer) {
    nextSaucer -= dt;
    if (nextSaucer > 0 || !rocks.length) return;
    const small = Math.random() < Math.min(0.9, score / 12000), side = Math.random() < 0.5 ? 1 : -1;
    saucer = {
      small, r: small ? 9 : 17, x: side > 0 ? 0 : W - 1, y: random(0.1, 0.9) * H,
      vx: side * (small ? 130 : 95), vy: 0, left: W, turn: 1, shot: 1.2,
    };
  }
  saucer.turn -= dt;
  saucer.shot -= dt;
  saucer.left -= Math.abs(saucer.vx) * dt;
  if (saucer.turn <= 0) {
    saucer.vy = [-70, 0, 70][Math.floor(random(0, 3))];
    saucer.turn = random(0.6, 1.6);
  }
  move(saucer, dt);
  if (saucer.left <= 0) { // crossed the whole screen
    saucer = null;
    nextSaucer = random(10, 18);
    return;
  }
  if (saucer.shot <= 0 && ship) {
    // Big saucers shoot anywhere. Small ones aim, better as the score grows.
    const miss = Math.max(0.05, 0.35 - score / 100000);
    const aim = Math.atan2(gap(ship.y - saucer.y, H), gap(ship.x - saucer.x, W)) + random(-miss, miss);
    shoot(saucer, saucer.small ? aim : random(0, TAU), true);
    saucer.shot = saucer.small ? 1 : 1.3;
  }
}

function hits() {
  shots = shots.filter(shot => {
    const rock = rocks.find(r => touching(shot, r));
    if (rock) {
      if (!shot.foe) addScore(ROCKS[rock.size].points);
      breakRock(rock);
      return false;
    }
    if (!shot.foe && saucer && touching(shot, saucer)) {
      addScore(saucer.small ? 1000 : 200);
      breakSaucer();
      return false;
    }
    if (shot.foe && ship && ship.safe <= 0 && touching(shot, ship)) {
      breakShip();
      return false;
    }
    return true;
  });
  if (saucer) {
    const rock = rocks.find(r => touching(saucer, r));
    if (rock) { breakRock(rock); breakSaucer(); }
  }
  if (ship && ship.safe <= 0) {
    const rock = rocks.find(r => touching(ship, r));
    if (rock) {
      addScore(ROCKS[rock.size].points);
      breakRock(rock);
      breakShip();
    } else if (saucer && touching(ship, saucer)) {
      addScore(saucer.small ? 1000 : 200);
      breakSaucer();
      breakShip();
    }
  }
}

function step(dt) {
  for (const rock of rocks) { move(rock, dt); rock.a += rock.spin * dt; }
  for (const list of [shots, bits]) for (const o of list) { move(o, dt); o.life -= dt; }
  shots = shots.filter(o => o.life > 0);
  bits = bits.filter(o => o.life > 0);
  if (mode === "over") overFor += dt;
  if (mode !== "play") return;

  if (ship) steerShip(dt);
  else if ((respawn -= dt) <= 0) addShip();
  tapped.clear();
  flySaucer(dt);
  hits();
  if (mode !== "play") return;
  if (!rocks.length && (nextWave -= dt) <= 0) addWave();

  // The heartbeat speeds up as the rocks run out.
  if (rocks.length && (beatIn -= dt) <= 0) {
    beatIn = 0.25 + 0.75 * Math.min(1, mass() / waveMass);
    beatHigh = !beatHigh;
    blip(beatHigh ? 62 : 52, 40, 0.12, 0.35, "triangle");
  }
}

// ---- Drawing ----

const SHIP = [[13, 0], [-9, 8], [-6, 0], [-9, -8]];
const FLAME = [[-7, 4], [-17, 0], [-7, -4]];

function path(points, closed = true) {
  ctx.beginPath();
  for (const [x, y] of points) ctx.lineTo(x, y);
  if (closed) ctx.closePath();
  ctx.stroke();
}

// Draw something, and again on the far side if it overlaps an edge
function place(o, reach, draw) {
  for (const dx of [-W, 0, W]) for (const dy of [-H, 0, H]) {
    const x = o.x + dx, y = o.y + dy;
    if (x < -reach || x > W + reach || y < -reach || y > H + reach) continue;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(o.a || 0);
    draw();
    ctx.restore();
  }
}

function drawSaucer() {
  const r = saucer.r;
  path([[-r, r * 0.1], [-r * 0.4, -r * 0.3], [r * 0.4, -r * 0.3], [r, r * 0.1], [r * 0.4, r * 0.5], [-r * 0.4, r * 0.5]]);
  path([[-r, r * 0.1], [r, r * 0.1]], false);
  path([[-r * 0.4, -r * 0.3], [-r * 0.2, -r * 0.7], [r * 0.2, -r * 0.7], [r * 0.4, -r * 0.3]], false);
}

function draw() {
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.strokeStyle = ctx.fillStyle = "#eee";
  ctx.lineWidth = 1.4;
  ctx.lineJoin = "round";

  ctx.globalAlpha = mode === "play" && !paused ? 1 : 0.35; // keep the message readable
  for (const rock of rocks) place(rock, rock.r * 1.2, () => path(rock.shape));
  for (const o of shots) ctx.fillRect(o.x - 1.5, o.y - 1.5, 3, 3);
  for (const o of bits) ctx.fillRect(o.x - 0.8, o.y - 0.8, 1.6, 1.6);
  if (saucer) place(saucer, saucer.r, drawSaucer);
  if (ship) {
    // Blinks while nothing can hurt it
    if (ship.safe > 0 && Math.floor(ship.safe * 5) % 2) ctx.globalAlpha *= 0.4;
    place(ship, 18, () => {
      path(SHIP);
      if (held("thrust") && Math.random() < 0.7) path(FLAME, false);
    });
  }
  ctx.globalAlpha = 1;

  ctx.font = `20px ${getComputedStyle(document.body).fontFamily}`;
  ctx.textBaseline = "top";
  ctx.textAlign = "left";
  if (mode !== "menu") ctx.fillText(score, 16, 10);
  ctx.textAlign = "right";
  if (best) ctx.fillText(`best ${Math.max(best, score)}`, W - 16, 10);
  // Spare ships, not counting the one in play
  const spare = mode === "play" ? lives - (ship ? 1 : 0) : 0;
  for (let i = 0; i < Math.min(spare, 10); i++) {
    ctx.save();
    ctx.translate(24 + i * 20, 48);
    ctx.rotate(-Math.PI / 2);
    ctx.scale(0.8, 0.8);
    path(SHIP);
    ctx.restore();
  }
}

function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  if (!w || !h) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 3), zoom = Math.sqrt(w * h / AREA);
  canvas.width = Math.round(w * ratio);
  canvas.height = Math.round(h * ratio);
  scale = zoom * ratio;
  const oldW = W, oldH = H;
  W = w / zoom;
  H = h / zoom;
  for (const o of [ship, saucer, ...rocks, ...shots, ...bits]) {
    if (o) { o.x *= W / oldW; o.y *= H / oldH; }
  }
  draw();
}

// ---- Go ----

let last = 0, owed = 0;
function frame(now) {
  owed += Math.min((now - last) / 1000, 0.1);
  last = now;
  while (owed >= STEP) {
    if (!paused) step(STEP);
    owed -= STEP;
  }
  hum();
  draw();
  requestAnimationFrame(frame);
}

if (matchMedia("(hover: none) and (pointer: coarse)").matches) document.body.classList.add("touch");
new ResizeObserver(resize).observe(stage);
resize();
for (let i = 0; i < 6; i++) addRock(3, random(0, W), random(0, H)); // behind the title
showMessage();
requestAnimationFrame(frame);
