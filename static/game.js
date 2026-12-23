
"use strict";
/* Until We Remember
   DEMO VERSION - COLOMBINA ONLY
   Clown temporarily disabled because artwork is not ready.
*/

// ============================================================
// PENGATURAN GAME
// ============================================================

const W = 960;
const H = 540;
const GROUND_Y = 486;

const PLAYER_NAME = "demo";

// Sementara hanya Colombina untuk demo utama.
const PARTY_CODES = ["colombina"];

const WALK_SPEED = 220;
const JUMP_V = -650;
const GRAVITY = 1800;

const DASH_SPEED = 700;
const DASH_TIME = 0.15;
const DASH_COOLDOWN = 2;

const DEFAULT_ANIMS = {
  idle:   { frames: 4, fps: 6, loop: true },
  walk:   { frames: 6, fps: 10, loop: true },
  jump:   { frames: 3, fps: 8, loop: false },
  skill1: { frames: 6, fps: 14, loop: false },
  skill2: { frames: 8, fps: 14, loop: false },
  skill3: { frames: 8, fps: 14, loop: false },
  ult:    { frames: 12, fps: 14, loop: false }
};

const FALLBACK_COLOR = {
  colombina: "#c0392b",
  harleyquin: "#e67e22",
  burattino: "#f1c40f",
  doctor: "#27ae60",
  pierrot: "#2980b9",
  pantalone: "#8e44ad",
  rosaura: "#e84393"
};

// ============================================================
// API FLASK
// ============================================================

async function api(path, body) {
  const opt = body
    ? {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      }
    : {};

  const res = await fetch(path, opt);
  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }

  return data;
}

// ============================================================
// SISTEM ANIMASI
// ============================================================

class Animator {
  constructor(folder, config, color, label, loadImages) {
    const { _meta = {}, ...actions } = config;

    this.folder = folder;
    this.config = actions;
    this.color = color;
    this.label = label;
    this.loadImages = loadImages;

    this.images = {};
    this.current = "idle";
    this.frame = 0;
    this.timer = 0;
    this.finished = false;

    this.scale = _meta.scale ?? 1;
    this.footY = _meta.footY ?? null;

    this.box = { w: 64, h: 104 };

    if (loadImages) {
      for (const [name, action] of Object.entries(actions)) {
        this.images[name] = [];

        for (let i = 0; i < action.frames; i++) {
          const img = new Image();

          img.src =
            `${folder}/${name}/${name}_${String(i).padStart(2, "0")}.png`;

          this.images[name].push(img);
        }
      }
    }
  }

  static async create(folder, color, label, defaults) {
    try {
      const res = await fetch(`${folder}/animations.json`);

      if (res.ok) {
        const config = await res.json();

        if (config.idle) {
          return new Animator(folder, config, color, label, true);
        }
      }
    } catch (e) {
      console.warn("Animasi tidak dapat dimuat:", folder, e);
    }

    console.warn("Menggunakan animasi cadangan:", label);

    return new Animator(folder, defaults, color, label, false);
  }

  play(name, restart = false) {
    if (!this.config[name]) {
      name = "idle";
    }

    if (name === this.current && !restart) return;

    this.current = name;
    this.frame = 0;
    this.timer = 0;
    this.finished = false;
  }

  update(dt) {
    const a = this.config[this.current];

    if (!a) return;

    this.timer += dt;

    while (this.timer >= 1 / a.fps) {
      this.timer -= 1 / a.fps;
      this.frame++;

      if (this.frame >= a.frames) {
        if (a.loop) {
          this.frame = 0;
        } else {
          this.frame = a.frames - 1;
          this.finished = true;
        }
      }
    }
  }

  draw(ctx, x, y, flip) {
    const a = this.config[this.current];

    if (!a) return;

    const img = this.loadImages
      ? this.images[this.current]?.[this.frame]
      : null;

    if (img && img.complete && img.naturalWidth > 0) {
      const s = this.scale;

      const pivot = (a.pivotX ?? img.width / 2) * s;
      const foot = (this.footY ?? img.height) * s;

      ctx.save();
      ctx.translate(x, y);

      if (flip) ctx.scale(-1, 1);

      ctx.drawImage(
        img,
        -pivot,
        -foot,
        img.width * s,
        img.height * s
      );

      ctx.restore();
      return;
    }

    // Tampilan cadangan jika sprite gagal dimuat.
    const { w, h } = this.box;
    const dir = flip ? -1 : 1;

    ctx.save();
    ctx.translate(x, y);

    ctx.globalAlpha = 0.85;
    ctx.fillStyle = this.color;
    ctx.fillRect(-w / 2, -h, w, h);

    ctx.globalAlpha = 1;
    ctx.strokeStyle = "#efe6d2";
    ctx.lineWidth = 2;
    ctx.strokeRect(-w / 2, -h, w, h);

    ctx.fillStyle = "#efe6d2";
    ctx.beginPath();
    ctx.moveTo(dir * (w / 2), -h + 20);
    ctx.lineTo(dir * (w / 2 + 12), -h + 28);
    ctx.lineTo(dir * (w / 2), -h + 36);
    ctx.fill();

    ctx.restore();

    ctx.fillStyle = "#efe6d2";
    ctx.font = "12px Georgia, serif";
    ctx.textAlign = "center";

    ctx.fillText(this.label, x, y - h - 18);
    ctx.fillText(
      `${this.current} ${this.frame + 1}/${a.frames}`,
      x,
      y - h - 4
    );
  }
}

// ============================================================
// MEMBER KARAKTER
// ============================================================

class Member {
  constructor(info, animator, color) {
    this.code = info.code;
    this.name = info.name;
    this.number = info.number ?? 0;

    this.maxHp = info.max_hp;
    this.hp = info.max_hp;

    this.cooldownSec = info.special_cooldown;
    this.specialCd = 0;

    this.anim = animator;
    this.color = color;
  }

  get alive() {
    return this.hp > 0;
  }
}

// ============================================================
// STATE GAME
// ============================================================

const canvas = document.getElementById("game");

if (!canvas) {
  throw new Error('Canvas dengan id="game" tidak ditemukan di index.html');
}

const ctx = canvas.getContext("2d");

ctx.imageSmoothingEnabled = true;
ctx.imageSmoothingQuality = "high";

const stageImg = new Image();

stageImg.onload = () => {
  console.log("Background Crimson Circus berhasil dimuat.");
};

stageImg.onerror = () => {
  console.error("Background Crimson Circus gagal dimuat.");
};

stageImg.src =
  "/static/assets/background/stage_crimson_circus.png";

const keys = {};

let party = [];
let activeIdx = 0;
let ready = false;

let x = 300;
let y = GROUND_Y;
let vy = 0;

let onGround = true;
let facingLeft = false;

let dashT = 0;
let dashCd = 0;

const messages = [];

// ============================================================
// HELPER
// ============================================================

const active = () => party[activeIdx];

const hpMap = () =>
  Object.fromEntries(party.map(m => [m.code, m.hp]));

const isLocked = () => {
  const m = active();

  return (
    m &&
    /^(skill|ult)/.test(m.anim.current) &&
    !m.anim.finished
  );
};

function log(text) {
  messages.push({ text, t: 6 });

  if (messages.length > 5) {
    messages.shift();
  }
}

function applyHp(map) {
  for (const m of party) {
    if (map[m.code] !== undefined) {
      m.hp = map[m.code];
    }
  }

  if (party.length && !active().alive) {
    const next = party.findIndex(m => m.alive);

    if (next >= 0) {
      activeIdx = next;
    }
  }
}

// ============================================================
// MEMULAI SESI
// CLOWN DINONAKTIFKAN SEMENTARA
// ============================================================

async function startSession() {
  ready = false;

  try {
    const infos = await Promise.all(
      PARTY_CODES.map(code =>
        api(`/api/character/${code}`)
      )
    );

    const members = [];

    for (const info of infos) {
      const color =
        info.color ||
        FALLBACK_COLOR[info.code] ||
        "#888888";

      const anim = await Animator.create(
        `/static/${info.sprite_folder}`,
        color,
        info.name,
        DEFAULT_ANIMS
      );

      members.push(
        new Member(info, anim, color)
      );
    }

    const session = await api("/api/session", {
      player_name: PLAYER_NAME,
      party: PARTY_CODES
    });

    party = members;
    activeIdx = 0;

    applyHp(session.hp || {});

    x = 300;
    y = GROUND_Y;
    vy = 0;

    onGround = true;
    facingLeft = false;

    dashT = 0;
    dashCd = 0;

    ready = true;

    log("Colombina siap! Selamat datang di Crimson Circus.");
    console.log("Game berhasil dimulai tanpa Clown.");

  } catch (e) {
    ready = false;

    log("Gagal terhubung ke server: " + e.message);

    console.error("Session error:", e);
  }
}

// ============================================================
// SKILL KHUSUS
// ============================================================

async function useSpecial() {
  const m = active();

  if (!ready || !m) return;

  try {
    const r = await api("/api/special", {
      player_name: PLAYER_NAME,
      caster: m.code,
      hp: hpMap()
    });

    applyHp(r.hp || {});

    const res = r.result;

    if (res.ok) {
      m.specialCd = m.cooldownSec;

      if (res.effect === "rewind") {
        log(`${m.name} memutar waktu!`);
      } else if (res.effect === "reveal_hidden") {
        log(`${m.name}: platform tersembunyi terlihat!`);
      } else {
        log(`${m.name} memakai skill khusus.`);
      }

    } else if (res.reason === "cooldown") {
      m.specialCd = res.remaining;

      log(
        `Skill masih cooldown ${res.remaining} detik.`
      );

    } else if (res.reason === "nobody_to_revive") {
      log("Tidak ada rekan yang perlu dihidupkan.");

    } else {
      log("Skill tidak bisa dipakai: " + res.reason);
    }

  } catch (e) {
    log("Error: " + e.message);
  }
}

// ============================================================
// INPUT KEYBOARD
// ============================================================

addEventListener("keydown", e => {
  if (
    ["Space", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]
      .includes(e.code)
  ) {
    e.preventDefault();
  }

  if (e.repeat) return;

  keys[e.code] = true;

  if (e.code === "Escape") {
    startSession();
    return;
  }

  if (!ready) return;

  const m = active();

  if (!m) return;

  if (e.code === "KeyQ") {
    useSpecial();
    return;
  }

  // Clown belum tersedia.
  // Tombol F sementara tidak menjalankan aksi.

  if (e.code === "KeyH") {
    m.hp = Math.max(0, m.hp - 20);
    applyHp(hpMap());
    return;
  }

  if (isLocked()) return;

  if (e.code === "KeyJ") {
    m.anim.play("skill1", true);
  }

  if (e.code === "KeyK") {
    m.anim.play("skill2", true);
  }

  if (e.code === "KeyL") {
    m.anim.play("skill3", true);
  }

  if (e.code === "KeyI") {
    m.anim.play("ult", true);
  }

  if (e.code === "Space" && onGround) {
    vy = JUMP_V;
    onGround = false;
  }

  if (
    (e.code === "ShiftLeft" || e.code === "ShiftRight") &&
    dashCd === 0
  ) {
    dashT = DASH_TIME;
    dashCd = DASH_COOLDOWN;
  }
});

addEventListener("keyup", e => {
  keys[e.code] = false;
});

// ============================================================
// UPDATE GAME
// ============================================================

function update(dt) {
  for (const msg of messages) {
    msg.t -= dt;
  }

  while (messages.length && messages[0].t <= 0) {
    messages.shift();
  }

  if (!ready) return;

  dashCd = Math.max(0, dashCd - dt);

  for (const m of party) {
    m.specialCd = Math.max(0, m.specialCd - dt);
  }

  const m = active();

  if (!m || !m.alive) return;

  if (dashT > 0) {
    dashT -= dt;

    x +=
      (facingLeft ? -1 : 1) *
      DASH_SPEED *
      dt;

    if (m.anim.config.dash) {
      m.anim.play("dash");
    }

  } else if (!isLocked()) {
    let moving = false;

    if (keys.KeyA || keys.ArrowLeft) {
      x -= WALK_SPEED * dt;
      facingLeft = true;
      moving = true;
    }

    if (keys.KeyD || keys.ArrowRight) {
      x += WALK_SPEED * dt;
      facingLeft = false;
      moving = true;
    }

    if (!onGround) {
      m.anim.play("jump");
    } else {
      m.anim.play(moving ? "walk" : "idle");
    }
  }

  x = Math.max(50, Math.min(W - 50, x));

  vy += GRAVITY * dt;
  y += vy * dt;

  if (y >= GROUND_Y) {
    y = GROUND_Y;
    vy = 0;
    onGround = true;
  }

  m.anim.update(dt);
}

// ============================================================
// BACKGROUND
// ============================================================

function drawStage() {
  if (
    stageImg.complete &&
    stageImg.naturalWidth > 0
  ) {
    ctx.drawImage(stageImg, 0, 0, W, H);
    return;
  }

  // Background cadangan jika gambar belum berhasil dimuat.
  ctx.fillStyle = "#14101a";
  ctx.fillRect(0, 0, W, H);

  for (let i = 0; i < 12; i++) {
    ctx.fillStyle =
      i % 2 ? "#6a1a25" : "#7a1f2b";

    ctx.fillRect(i * 14, 0, 14, H);

    ctx.fillRect(
      W - (i + 1) * 14,
      0,
      14,
      H
    );
  }

  ctx.fillStyle = "#2a2030";
  ctx.fillRect(0, GROUND_Y, W, H - GROUND_Y);

  ctx.fillStyle = "#c9a24b";
  ctx.fillRect(0, GROUND_Y, W, 3);
}

// ============================================================
// TEXT
// ============================================================

function outlinedText(text, tx, ty) {
  ctx.lineWidth = 3;
  ctx.lineJoin = "round";

  ctx.strokeStyle = "rgba(0,0,0,0.85)";
  ctx.strokeText(text, tx, ty);

  ctx.fillText(text, tx, ty);
}

// ============================================================
// HUD
// ============================================================

function drawHud() {
  ctx.textAlign = "left";

  party.forEach((m, i) => {
    const px = 190;
    const py = 18 + i * 46;

    const isActive = i === activeIdx;

    ctx.fillStyle = isActive
      ? "rgba(0,0,0,0.65)"
      : "rgba(0,0,0,0.4)";

    ctx.fillRect(px, py, 250, 40);

    ctx.fillStyle = m.color;
    ctx.fillRect(px, py, 6, 40);

    ctx.fillStyle = "#efe6d2";

    ctx.font =
      (isActive ? "bold " : "") +
      "13px Georgia, serif";

    const cd = m.specialCd > 0
      ? ` Q: ${m.specialCd.toFixed(0)} detik`
      : " Q siap";

    ctx.fillText(
      `${i + 1} ${m.name}${cd}`,
      px + 14,
      py + 16
    );

    ctx.fillStyle = "#3a2f40";
    ctx.fillRect(px + 14, py + 24, 220, 8);

    ctx.fillStyle = m.alive
      ? "#c9a24b"
      : "#555";

    ctx.fillRect(
      px + 14,
      py + 24,
      220 * (m.hp / m.maxHp),
      8
    );
  });

  ctx.fillStyle = "#efe6d2";
  ctx.font = "13px Georgia, serif";

  outlinedText(
    dashCd > 0
      ? `Dash: ${dashCd.toFixed(1)} detik`
      : "Dash siap",
    190,
    18 + party.length * 46 + 12
  );

  ctx.textAlign = "right";

  messages.forEach((msg, i) => {
    ctx.globalAlpha = Math.min(1, msg.t);

    ctx.fillStyle = "#efe6d2";

    outlinedText(
      msg.text,
      W - 190,
      30 + i * 20
    );
  });

  ctx.globalAlpha = 1;
}

// ============================================================
// RENDER GAME
// ============================================================

function draw() {
  drawStage();

  if (!ready) {
    ctx.fillStyle = "#efe6d2";
    ctx.font = "16px Georgia, serif";
    ctx.textAlign = "center";

    ctx.fillText(
      "Menghubungkan ke server...",
      W / 2,
      H / 2
    );

    drawHud();
    return;
  }

  const m = active();

  if (!m) return;

  const bob =
    Math.sin(performance.now() / 300) * 4;

  const air = Math.max(0, GROUND_Y - y);

  const k = Math.max(0.4, 1 - air / 220);

  // Bayangan karakter.
  ctx.fillStyle = "rgba(0,0,0,0.38)";

  ctx.beginPath();

  ctx.ellipse(
    x,
    GROUND_Y + 2,
    44 * k,
    9 * k,
    0,
    0,
    Math.PI * 2
  );

  ctx.fill();

  // Colombina.
  if (m.alive) {
    m.anim.draw(ctx, x, y + bob, facingLeft);

  } else {
    ctx.fillStyle = "#efe6d2";
    ctx.font = "20px Georgia, serif";
    ctx.textAlign = "center";

    ctx.fillText(
      "Karakter gugur. Tekan Esc untuk mengulang.",
      W / 2,
      H / 2
    );
  }

  // Clown sengaja tidak dirender.
  drawHud();
}

// ============================================================
// GAME LOOP
// ============================================================

let last = performance.now();

function loop(t) {
  const dt = Math.min(
    (t - last) / 1000,
    0.05
  );

  last = t;

  update(dt);
  draw();

  requestAnimationFrame(loop);
}

// ============================================================
// START
// ============================================================

startSession();
requestAnimationFrame(loop);

console.log("Until We Remember - Colombina Demo Loaded.");
