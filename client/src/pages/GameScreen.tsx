import { useEffect, useRef, useState, useCallback } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { InsertHighScore } from "@shared/schema";

interface GameScreenProps {
  onGameOver: (score: number, level: number) => void;
}

type PowerUpType = "two_ships" | "big_bullets" | "machine_gun";

interface ActivePowerUp {
  type: PowerUpType;
  expiresAt: number;
}

interface FallingPowerUp {
  x: number;
  y: number;
  type: PowerUpType;
  active: boolean;
  glowPhase: number;
}

interface Bullet {
  x: number;
  y: number;
  active: boolean;
  big: boolean;
}

interface Enemy {
  x: number; y: number; width: number; height: number;
  alive: boolean; type: number; hp: number;
  dx: number; dy: number; animFrame: number;
  groupId: number;
  diving: boolean;
  divePhase: number;
  homeX: number;
  homeY: number;
  diveCx: number;
  diveCy: number;
}

interface GameState {
  player: { x: number; y: number; width: number; height: number };
  bullets: Bullet[];
  enemies: Enemy[];
  enemyBullets: Array<{ x: number; y: number; active: boolean; trail: Array<{x: number; y: number}> }>;
  stars: Array<{ x: number; y: number; speed: number; size: number; color: string }>;
  score: number;
  level: number;
  lives: number;
  wave: number;
  gameOver: boolean;
  enemyDir: number;
  enemyMoveTimer: number;
  shootTimer: number;
  diveTimer: number;
  frameCount: number;
  playerInvincible: number;
  explosions: Array<{ x: number; y: number; r: number; maxR: number; alpha: number; color: string }>;
  enemiesDefeated: number;
  nextPowerUpAt: number;
  cycleCount: number;
  activePowerUps: ActivePowerUp[];
  fallingPowerUp: FallingPowerUp | null;
  waveTransition: { active: boolean; frame: number; nextWave: number; maxFrames: number; pauseStart: number } | null;
}

const PLAYER_SPEED = 5;
const BULLET_SPEED = 10;
const ENEMY_BULLET_SPEED = 4;
const BASE_SHOOT_INTERVAL = 220;
const MACHINEGUN_INTERVAL = 88;
const POWERUP_DURATION_MS = 20000;
const POWERUP_FALL_SPEED = 2.2;
const SHIP_OFFSET = 65;
const DIVE_SPEED = 0.025;
const DIVE_RADIUS = 120;
const WAVE_TRANSITION_FRAMES = 240;

const POWERUP_COLORS: Record<PowerUpType, string> = {
  two_ships: "#ffd700",
  big_bullets: "#00ddff",
  machine_gun: "#ff6600",
};

const POWERUP_LABELS: Record<PowerUpType, string> = {
  two_ships: "TWO SHIPS",
  big_bullets: "BIG BULLETS",
  machine_gun: "MACHINE GUN",
};

const POWERUP_ICONS: Record<PowerUpType, string> = {
  two_ships: "2×",
  big_bullets: "◉",
  machine_gun: "⚡",
};

function hexToRgba(hex: string, a: number) {
  const num = parseInt(hex.slice(1), 16);
  return `rgba(${(num >> 16) & 255},${(num >> 8) & 255},${num & 255},${a})`;
}

function randomPowerUp(): PowerUpType {
  const types: PowerUpType[] = ["two_ships", "big_bullets", "machine_gun"];
  return types[Math.floor(Math.random() * types.length)];
}

function hasPowerUp(state: GameState, type: PowerUpType): boolean {
  return state.activePowerUps.some(p => p.type === type);
}

function initStars(w: number, h: number) {
  return Array.from({ length: 120 }, () => ({
    x: Math.random() * w,
    y: Math.random() * h,
    speed: Math.random() * 1.5 + 0.5,
    size: Math.random() * 1.8 + 0.3,
    color: Math.random() > 0.8 ? "#ffaa66" : Math.random() > 0.5 ? "#aaccff" : "#ffffff",
  }));
}

function initEnemies(wave: number, w: number): Enemy[] {
  const enemies: Enemy[] = [];
  const numGroups = Math.min(3 + Math.floor(wave / 3), 5);
  const totalPerGroup = Math.min(6 + wave, 10);
  const margin = 60;
  const usableW = w - margin * 2;
  const groupSpacing = usableW / numGroups;

  for (let g = 0; g < numGroups; g++) {
    const cx = margin + groupSpacing * (g + 0.5);
    const cols = Math.min(totalPerGroup, 5);
    const rows = Math.ceil(totalPerGroup / cols);
    const groupType = g % 3;

    for (let r = 0; r < rows; r++) {
      const colsThisRow = r < rows - 1 ? cols : totalPerGroup - cols * (rows - 1);
      for (let c = 0; c < colsThisRow; c++) {
        const rawX = cx - (colsThisRow * 48) / 2 + c * 48;
        const ex = Math.max(4, Math.min(w - 42, rawX));
        const ey = 160 + r * 52 + g * 18;
        enemies.push({
          x: ex, y: ey, width: 38, height: 34,
          alive: true,
          type: r === 0 && g === 0 ? 2 : groupType,
          hp: r === 0 && g === 0 ? 3 : groupType === 2 ? 3 : groupType === 1 ? 2 : 1,
          dx: 0, dy: 0,
          animFrame: Math.floor(Math.random() * 60),
          groupId: g,
          diving: false, divePhase: 0,
          homeX: ex, homeY: ey,
          diveCx: 0, diveCy: 0,
        });
      }
    }
  }
  return enemies;
}

export default function GameScreen({ onGameOver }: GameScreenProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<GameState | null>(null);
  const keysRef = useRef<Set<string>>(new Set());
  const animFrameRef = useRef<number>(0);
  const lastShotRef = useRef<number>(0);

  const [displayScore, setDisplayScore] = useState(0);
  const [displayLives, setDisplayLives] = useState(3);
  const [displayLevel, setDisplayLevel] = useState(1);
  const [displayEnemies, setDisplayEnemies] = useState(0);
  const [displayNextAt, setDisplayNextAt] = useState(10);
  const [displayPowerUps, setDisplayPowerUps] = useState<ActivePowerUp[]>([]);
  const [displayWaveText, setDisplayWaveText] = useState<string | null>(null);
  const [gameOverState, setGameOverState] = useState<{ over: boolean; score: number; level: number }>({
    over: false, score: 0, level: 1,
  });
  const [playerName, setPlayerName] = useState("");
  const [scoreSaved, setScoreSaved] = useState(false);

  const saveScore = useMutation({
    mutationFn: async (data: InsertHighScore) => apiRequest("POST", "/api/high-scores", data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/high-scores"] });
      setScoreSaved(true);
    },
  });

  const handleSaveScore = () => {
    if (!playerName.trim() || scoreSaved) return;
    saveScore.mutate({ playerName: playerName.trim(), score: gameOverState.score, level: gameOverState.level });
  };

  const initGame = useCallback((canvas: HTMLCanvasElement) => {
    const w = canvas.width;
    const h = canvas.height;
    stateRef.current = {
      player: { x: w / 2 - 24, y: h - 90, width: 48, height: 44 },
      bullets: [],
      enemies: initEnemies(1, w),
      enemyBullets: [],
      stars: initStars(w, h),
      score: 0, level: 1, lives: 3, wave: 1,
      gameOver: false,
      enemyDir: 1, enemyMoveTimer: 0, shootTimer: 0, diveTimer: 0, frameCount: 0,
      playerInvincible: 0, explosions: [],
      enemiesDefeated: 0,
      nextPowerUpAt: 10,
      cycleCount: 0,
      activePowerUps: [],
      fallingPowerUp: null,
      waveTransition: null,
    };
  }, []);

  const drawShip = (
    ctx: CanvasRenderingContext2D,
    x: number, y: number, w: number, h: number,
    fc: number, alpha = 1
  ) => {
    ctx.save();
    ctx.globalAlpha = alpha;
    const cx = x + w / 2;

    const engineGlow = ctx.createRadialGradient(cx, y + h + 10, 0, cx, y + h + 10, 28);
    engineGlow.addColorStop(0, "rgba(100,200,255,0.95)");
    engineGlow.addColorStop(0.3, "rgba(50,140,255,0.6)");
    engineGlow.addColorStop(0.6, "rgba(30,60,200,0.2)");
    engineGlow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = engineGlow;
    ctx.beginPath();
    ctx.ellipse(cx, y + h + 10, 16, 26, 0, 0, Math.PI * 2);
    ctx.fill();

    const fl1 = 12 + Math.sin(fc * 0.4) * 5;
    const fl2 = 10 + Math.cos(fc * 0.5 + 1) * 4;
    const fl3 = 11 + Math.sin(fc * 0.35 + 2) * 4;

    const drawFlame = (fx: number, fw: number, fh: number) => {
      const fg = ctx.createLinearGradient(0, y + h, 0, y + h + fh);
      fg.addColorStop(0, "rgba(180,230,255,0.95)");
      fg.addColorStop(0.3, "rgba(100,180,255,0.8)");
      fg.addColorStop(0.6, "rgba(50,80,255,0.4)");
      fg.addColorStop(1, "rgba(20,20,100,0)");
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(fx - fw, y + h);
      ctx.quadraticCurveTo(fx, y + h + fh * 1.1, fx + fw, y + h);
      ctx.closePath();
      ctx.fill();
    };
    drawFlame(cx, 5, fl1);
    drawFlame(cx - 10, 3, fl2);
    drawFlame(cx + 10, 3, fl3);

    const bodyGrad = ctx.createLinearGradient(x, y, x + w, y + h);
    bodyGrad.addColorStop(0, "#b0ddff");
    bodyGrad.addColorStop(0.3, "#5599dd");
    bodyGrad.addColorStop(0.6, "#3366aa");
    bodyGrad.addColorStop(1, "#1a3366");
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(cx, y);
    ctx.lineTo(cx + 6, y + h * 0.25);
    ctx.lineTo(x + w + 4, y + h * 0.85);
    ctx.lineTo(x + w - 2, y + h);
    ctx.lineTo(cx + 8, y + h * 0.75);
    ctx.lineTo(cx, y + h * 0.88);
    ctx.lineTo(cx - 8, y + h * 0.75);
    ctx.lineTo(x + 2, y + h);
    ctx.lineTo(x - 4, y + h * 0.85);
    ctx.lineTo(cx - 6, y + h * 0.25);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = "rgba(100,180,255,0.25)";
    ctx.lineWidth = 0.8;
    ctx.stroke();

    const wingGrad = ctx.createLinearGradient(x - 4, y + h * 0.6, x + w + 4, y + h * 0.6);
    wingGrad.addColorStop(0, "rgba(40,80,160,0.7)");
    wingGrad.addColorStop(0.5, "rgba(80,140,220,0.4)");
    wingGrad.addColorStop(1, "rgba(40,80,160,0.7)");
    ctx.fillStyle = wingGrad;
    ctx.beginPath();
    ctx.moveTo(x - 4, y + h * 0.85);
    ctx.lineTo(cx - 5, y + h * 0.55);
    ctx.lineTo(cx + 5, y + h * 0.55);
    ctx.lineTo(x + w + 4, y + h * 0.85);
    ctx.closePath();
    ctx.fill();

    const cockpit = ctx.createRadialGradient(cx, y + h * 0.28, 1, cx, y + h * 0.28, 8);
    cockpit.addColorStop(0, "rgba(200,255,255,0.95)");
    cockpit.addColorStop(0.5, "rgba(100,200,255,0.7)");
    cockpit.addColorStop(1, "rgba(30,80,150,0.5)");
    ctx.fillStyle = cockpit;
    ctx.beginPath();
    ctx.ellipse(cx, y + h * 0.3, 5, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "rgba(255,255,255,0.12)";
    ctx.beginPath();
    ctx.moveTo(cx, y + 2);
    ctx.lineTo(cx + 3, y + h * 0.4);
    ctx.lineTo(cx, y + h * 0.45);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#ff3344";
    ctx.beginPath();
    ctx.arc(x - 2, y + h * 0.82, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#33ff55";
    ctx.beginPath();
    ctx.arc(x + w + 2, y + h * 0.82, 2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  };

  const drawPlayer = (ctx: CanvasRenderingContext2D, state: GameState) => {
    const { x, y, width, height } = state.player;
    if (state.playerInvincible > 0 && Math.floor(state.frameCount / 4) % 2 === 0) return;

    if (hasPowerUp(state, "two_ships")) {
      drawShip(ctx, x - SHIP_OFFSET, y, width, height, state.frameCount, 0.72);
      drawShip(ctx, x + SHIP_OFFSET, y, width, height, state.frameCount, 0.72);
    }
    drawShip(ctx, x, y, width, height, state.frameCount, 1);
  };

  const drawFallingPowerUp = (ctx: CanvasRenderingContext2D, pu: FallingPowerUp) => {
    const { x, y, type, glowPhase } = pu;
    const color = POWERUP_COLORS[type];
    const pulse = Math.sin(glowPhase) * 0.3 + 0.7;
    const r = 22;

    ctx.save();
    ctx.globalAlpha = pulse;

    const outerGlow = ctx.createRadialGradient(x, y, r * 0.3, x, y, r * 2.5);
    outerGlow.addColorStop(0, hexToRgba(color, 0.6 * pulse));
    outerGlow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = outerGlow;
    ctx.beginPath();
    ctx.arc(x, y, r * 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    const grad = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, 2, x, y, r);
    grad.addColorStop(0, "#ffffff");
    grad.addColorStop(0.25, hexToRgba(color, 1));
    grad.addColorStop(0.7, hexToRgba(color, 0.8));
    grad.addColorStop(1, "rgba(0,0,0,0.7)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = hexToRgba(color, 0.9);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, r + 3, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "#ffffff";
    ctx.font = `bold 13px 'Oxanium', sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(POWERUP_ICONS[type], x, y);

    ctx.fillStyle = hexToRgba(color, 0.95);
    ctx.font = `bold 9px 'Oxanium', sans-serif`;
    ctx.fillText(POWERUP_LABELS[type], x, y + r + 12);

    ctx.restore();
  };

  const drawEnemy = (ctx: CanvasRenderingContext2D, enemy: Enemy, frameCount: number) => {
    if (!enemy.alive) return;
    const { x, y, width, height, type, animFrame } = enemy;
    const bob = enemy.diving ? 0 : Math.sin((frameCount + animFrame) * 0.06) * 3;
    const wobble = Math.sin((frameCount + animFrame) * 0.04) * 0.04;
    const ex = x + width / 2;
    const ey = y + height / 2 + bob;
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(wobble);

    const saucerW = width * 0.95;
    const saucerH = height * 0.32;

    const ufoColor = type === 2 ? "#aa3355" : type === 1 ? "#bb7722" : "#338855";
    const ufoLight = type === 2 ? "#ff6688" : type === 1 ? "#ffcc55" : "#55ffaa";
    const ufoRim = type === 2 ? "#ff99aa" : type === 1 ? "#ffdd88" : "#88ffcc";

    const domeGrad = ctx.createRadialGradient(0, -saucerH * 0.7, 2, 0, -saucerH * 0.3, saucerW * 0.35);
    domeGrad.addColorStop(0, "rgba(200,230,255,0.5)");
    domeGrad.addColorStop(0.5, "rgba(120,180,220,0.35)");
    domeGrad.addColorStop(1, "rgba(80,120,180,0.15)");
    ctx.fillStyle = domeGrad;
    ctx.beginPath();
    ctx.ellipse(0, -saucerH * 0.5, saucerW * 0.28, saucerH * 1.2, 0, Math.PI, 0);
    ctx.fill();

    ctx.strokeStyle = "rgba(150,200,255,0.25)";
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.ellipse(0, -saucerH * 0.5, saucerW * 0.28, saucerH * 1.2, 0, Math.PI, 0);
    ctx.stroke();

    const sGrad = ctx.createRadialGradient(-saucerW * 0.15, -saucerH * 0.2, 1, 0, saucerH * 0.1, saucerW * 0.55);
    sGrad.addColorStop(0, ufoRim);
    sGrad.addColorStop(0.4, ufoColor);
    sGrad.addColorStop(1, "rgba(0,0,0,0.5)");
    ctx.fillStyle = sGrad;
    ctx.beginPath();
    ctx.ellipse(0, 0, saucerW * 0.52, saucerH, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = `${ufoLight}66`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(0, 0, saucerW * 0.52, saucerH, 0, 0, Math.PI * 2);
    ctx.stroke();

    const numLights = 5;
    for (let i = 0; i < numLights; i++) {
      const la = (i / numLights) * Math.PI * 2 + frameCount * 0.05;
      const lx = Math.cos(la) * saucerW * 0.38;
      const ly = Math.sin(la) * saucerH * 0.6;
      const flicker = Math.sin(frameCount * 0.15 + i * 1.5) * 0.4 + 0.6;
      ctx.globalAlpha = flicker;
      ctx.fillStyle = ufoLight;
      ctx.beginPath();
      ctx.arc(lx, ly, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    const beamAlpha = (Math.sin(frameCount * 0.03 + animFrame) * 0.15 + 0.15);
    ctx.globalAlpha = beamAlpha;
    ctx.fillStyle = ufoLight;
    ctx.beginPath();
    ctx.moveTo(-6, saucerH * 0.6);
    ctx.lineTo(6, saucerH * 0.6);
    ctx.lineTo(12, saucerH * 0.6 + height * 0.5);
    ctx.lineTo(-12, saucerH * 0.6 + height * 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;

    if (type === 2) {
      ctx.fillStyle = "#44dd44";
      ctx.beginPath();
      ctx.ellipse(0, -saucerH * 1.1, 6, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#111111";
      ctx.beginPath();
      ctx.ellipse(-3, -saucerH * 1.25, 3.5, 4.5, -0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(3, -saucerH * 1.25, 3.5, 4.5, 0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ff3333";
      ctx.beginPath();
      ctx.arc(-3, -saucerH * 1.28, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(3, -saucerH * 1.28, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#33ff33";
      ctx.beginPath();
      ctx.ellipse(0, -saucerH * 0.85, 2, 1.5, 0, 0, Math.PI);
      ctx.fill();
      const antennaWave = Math.sin(frameCount * 0.1) * 3;
      ctx.strokeStyle = "#44dd44";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, -saucerH * 1.8);
      ctx.lineTo(antennaWave, -saucerH * 2.4);
      ctx.stroke();
      ctx.fillStyle = "#ff6666";
      ctx.beginPath();
      ctx.arc(antennaWave, -saucerH * 2.5, 2.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (type === 1) {
      ctx.fillStyle = "#cc88ff";
      ctx.beginPath();
      ctx.ellipse(0, -saucerH * 1.0, 5.5, 6.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffff00";
      ctx.beginPath();
      ctx.arc(-2.5, -saucerH * 1.15, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(2.5, -saucerH * 1.15, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#111";
      ctx.beginPath();
      ctx.arc(-2.5, -saucerH * 1.15, 0.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(2.5, -saucerH * 1.15, 0.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ff66cc";
      ctx.beginPath();
      ctx.arc(0, -saucerH * 0.85, 2, 0, Math.PI);
      ctx.fill();
      ctx.strokeStyle = "#cc88ff";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-4, -saucerH * 1.65);
      ctx.quadraticCurveTo(-6, -saucerH * 2, -3, -saucerH * 2.1);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(4, -saucerH * 1.65);
      ctx.quadraticCurveTo(6, -saucerH * 2, 3, -saucerH * 2.1);
      ctx.stroke();
    } else {
      ctx.fillStyle = "#77ccff";
      ctx.beginPath();
      ctx.ellipse(0, -saucerH * 1.0, 5, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      const blink = Math.sin(frameCount * 0.08 + animFrame) > 0.9 ? 0.3 : 1;
      ctx.beginPath();
      ctx.ellipse(-2, -saucerH * 1.12, 2.2, 2.8 * blink, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(2, -saucerH * 1.12, 2.2, 2.8 * blink, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#111";
      if (blink > 0.5) {
        ctx.beginPath();
        ctx.arc(-2, -saucerH * 1.12, 1, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(2, -saucerH * 1.12, 1, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = "#77ccff";
      ctx.beginPath();
      ctx.arc(0, -saucerH * 0.82, 1.5, 0, Math.PI);
      ctx.fill();
    }

    ctx.restore();
  };

  const drawExplosion = (ctx: CanvasRenderingContext2D, exp: GameState["explosions"][0]) => {
    ctx.save();
    const grad = ctx.createRadialGradient(exp.x, exp.y, 0, exp.x, exp.y, exp.r);
    grad.addColorStop(0, `rgba(255,255,200,${exp.alpha})`);
    grad.addColorStop(0.4, `${exp.color.replace(")", `,${exp.alpha * 0.7})`)}`);
    grad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(exp.x, exp.y, exp.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  const drawEnemyLaser = (ctx: CanvasRenderingContext2D, b: GameState["enemyBullets"][0], fc: number) => {
    if (!b.active) return;
    ctx.save();

    for (let i = 0; i < b.trail.length; i++) {
      const t = b.trail[i];
      const a = (i / b.trail.length) * 0.3;
      ctx.globalAlpha = a;
      ctx.fillStyle = "#ff2244";
      ctx.beginPath();
      ctx.arc(t.x, t.y, 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    const laserGlow = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, 22);
    laserGlow.addColorStop(0, "rgba(255,40,40,0.5)");
    laserGlow.addColorStop(0.5, "rgba(255,20,20,0.15)");
    laserGlow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = laserGlow;
    ctx.beginPath();
    ctx.arc(b.x, b.y, 22, 0, Math.PI * 2);
    ctx.fill();

    const laserLen = 24;
    const laserW = 4;
    const lg = ctx.createLinearGradient(b.x, b.y - 4, b.x, b.y + laserLen);
    lg.addColorStop(0, "rgba(255,150,150,0.3)");
    lg.addColorStop(0.2, "rgba(255,60,60,1)");
    lg.addColorStop(0.5, "rgba(255,30,30,1)");
    lg.addColorStop(0.8, "rgba(200,0,0,0.8)");
    lg.addColorStop(1, "rgba(100,0,0,0.2)");
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.roundRect(b.x - laserW / 2, b.y - 2, laserW, laserLen, 2);
    ctx.fill();

    ctx.shadowColor = "#ff2233";
    ctx.shadowBlur = 14;
    ctx.fillStyle = "rgba(255,200,200,0.95)";
    ctx.beginPath();
    ctx.roundRect(b.x - 1.5, b.y, 3, laserLen * 0.65, 1.5);
    ctx.fill();
    ctx.shadowBlur = 0;

    const sparkle = Math.sin(fc * 0.3 + b.y * 0.1) * 0.5 + 0.5;
    ctx.globalAlpha = sparkle;
    ctx.fillStyle = "#ffaaaa";
    ctx.beginPath();
    ctx.arc(b.x, b.y + laserLen, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    ctx.restore();
  };

  const drawWaveTransition = (ctx: CanvasRenderingContext2D, state: GameState, w: number, h: number) => {
    if (!state.waveTransition) return;
    const { frame, maxFrames, nextWave } = state.waveTransition;
    const progress = frame / maxFrames;
    const fc = state.frameCount;

    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, w, h);

    if (progress < 0.25) {
      const p = progress / 0.25;
      const hangarFloor = h * 0.7;

      const wallGrad = ctx.createLinearGradient(0, 0, 0, hangarFloor);
      wallGrad.addColorStop(0, "#0a0a18");
      wallGrad.addColorStop(0.5, "#121225");
      wallGrad.addColorStop(1, "#1a1a35");
      ctx.fillStyle = wallGrad;
      ctx.fillRect(0, 0, w, hangarFloor);

      const floorGrad = ctx.createLinearGradient(0, hangarFloor, 0, h);
      floorGrad.addColorStop(0, "#1a1a2a");
      floorGrad.addColorStop(1, "#0a0a15");
      ctx.fillStyle = floorGrad;
      ctx.fillRect(0, hangarFloor, w, h - hangarFloor);

      for (let i = 0; i < 12; i++) {
        const gx = (w / 12) * i + (w / 24);
        const gy = hangarFloor - 8;
        const flicker = Math.sin(fc * 0.1 + i * 2) * 0.3 + 0.7;
        ctx.globalAlpha = flicker * 0.8;
        const stripGlow = ctx.createRadialGradient(gx, gy, 0, gx, gy, 40);
        stripGlow.addColorStop(0, "rgba(80,140,255,0.6)");
        stripGlow.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = stripGlow;
        ctx.beginPath();
        ctx.arc(gx, gy, 40, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.fillStyle = `rgba(100,180,255,${flicker})`;
        ctx.fillRect(gx - 15, gy - 2, 30, 4);
      }

      const shipScale = 3 + p * 5;
      const shipCx = w / 2;
      const shipCy = hangarFloor - 60 * shipScale / 3;
      ctx.save();
      ctx.translate(shipCx, shipCy);
      ctx.scale(shipScale, shipScale);

      ctx.fillStyle = "#2a3555";
      ctx.beginPath();
      ctx.moveTo(0, -20);
      ctx.lineTo(25, 12);
      ctx.lineTo(18, 16);
      ctx.lineTo(0, 10);
      ctx.lineTo(-18, 16);
      ctx.lineTo(-25, 12);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(80,140,255,0.3)";
      ctx.lineWidth = 0.5;
      ctx.stroke();

      ctx.fillStyle = "rgba(100,200,255,0.15)";
      ctx.beginPath();
      ctx.moveTo(-20, 16);
      ctx.lineTo(20, 16);
      ctx.lineTo(12, 30);
      ctx.lineTo(-12, 30);
      ctx.closePath();
      ctx.fill();

      ctx.restore();

      const walkY = hangarFloor - 10;
      const pilotX = w / 2 + (1 - p) * w * 0.3;
      const pilotScale = 0.6 + p * 0.4;
      ctx.save();
      ctx.translate(pilotX, walkY);
      ctx.scale(pilotScale, pilotScale);

      ctx.fillStyle = "#1a2844";
      ctx.fillRect(-8, -35, 16, 25);
      ctx.fillStyle = "#2a3855";
      ctx.beginPath();
      ctx.arc(0, -42, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(100,200,255,0.4)";
      ctx.fillRect(-6, -46, 12, 3);
      ctx.fillStyle = "#1a2844";
      ctx.fillRect(-5, -10, 4, 12);
      ctx.fillRect(1, -10, 4, 12);

      ctx.restore();

      ctx.fillStyle = `rgba(0,0,0,${p * 0.3})`;
      ctx.fillRect(0, 0, w, h);

    } else if (progress < 0.5) {
      const p = (progress - 0.25) / 0.25;

      ctx.fillStyle = "#06080f";
      ctx.fillRect(0, 0, w, h);

      const panelGrad = ctx.createLinearGradient(0, h * 0.65, 0, h);
      panelGrad.addColorStop(0, "#0f1525");
      panelGrad.addColorStop(0.5, "#141a30");
      panelGrad.addColorStop(1, "#0a0f1a");
      ctx.fillStyle = panelGrad;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.65);
      ctx.lineTo(w * 0.15, h * 0.58);
      ctx.lineTo(w * 0.35, h * 0.62);
      ctx.lineTo(w * 0.5, h * 0.6);
      ctx.lineTo(w * 0.65, h * 0.62);
      ctx.lineTo(w * 0.85, h * 0.58);
      ctx.lineTo(w, h * 0.65);
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(60,120,200,0.2)";
      ctx.lineWidth = 1;
      ctx.stroke();

      const numButtons = 18;
      for (let i = 0; i < numButtons; i++) {
        const bx = w * 0.1 + (w * 0.8 / numButtons) * i;
        const by = h * 0.68 + Math.sin(i * 1.5) * 15;
        const lightOn = p > (i / numButtons) * 0.8;
        if (lightOn) {
          const bFlicker = Math.sin(fc * 0.2 + i * 3) * 0.2 + 0.8;
          const colors = ["#ff4444", "#44ff44", "#4488ff", "#ffaa00", "#ff44ff"];
          const col = colors[i % colors.length];
          ctx.globalAlpha = bFlicker;
          const glow = ctx.createRadialGradient(bx, by, 0, bx, by, 12);
          glow.addColorStop(0, col);
          glow.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(bx, by, 12, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 1;
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(bx, by, 3, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = "rgba(40,60,100,0.3)";
          ctx.beginPath();
          ctx.arc(bx, by, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (p > 0.3) {
        const screenAlpha = Math.min(1, (p - 0.3) / 0.4);
        ctx.globalAlpha = screenAlpha * 0.7;
        const screenW = w * 0.3;
        const screenH = h * 0.12;
        const sx = w * 0.5 - screenW / 2;
        const sy = h * 0.45;
        ctx.fillStyle = "rgba(0,20,40,0.8)";
        ctx.fillRect(sx, sy, screenW, screenH);
        ctx.strokeStyle = "rgba(0,200,255,0.5)";
        ctx.lineWidth = 1;
        ctx.strokeRect(sx, sy, screenW, screenH);

        for (let i = 0; i < 5; i++) {
          const lineY = sy + 8 + i * (screenH / 6);
          ctx.fillStyle = `rgba(0,200,255,${0.3 + Math.random() * 0.3})`;
          ctx.fillRect(sx + 8, lineY, screenW * (0.3 + Math.random() * 0.5), 2);
        }
        ctx.globalAlpha = 1;
      }

      ctx.strokeStyle = "rgba(40,80,140,0.15)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.15);
      ctx.quadraticCurveTo(w * 0.1, h * 0.05, w * 0.3, h * 0.08);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(w, h * 0.15);
      ctx.quadraticCurveTo(w * 0.9, h * 0.05, w * 0.7, h * 0.08);
      ctx.stroke();

      const canopyClose = Math.min(1, p * 1.5);
      if (canopyClose < 1) {
        const canopyY = -h * 0.3 + canopyClose * h * 0.38;
        ctx.globalAlpha = 0.15 + canopyClose * 0.1;
        ctx.fillStyle = "rgba(80,160,255,0.08)";
        ctx.beginPath();
        ctx.moveTo(0, canopyY);
        ctx.quadraticCurveTo(w / 2, canopyY + 40, w, canopyY);
        ctx.lineTo(w, canopyY - 100);
        ctx.lineTo(0, canopyY - 100);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 1;
      }

    } else if (progress < 0.75) {
      const p = (progress - 0.5) / 0.25;

      ctx.fillStyle = "#04060c";
      ctx.fillRect(0, 0, w, h);

      const panelGrad2 = ctx.createLinearGradient(0, h * 0.65, 0, h);
      panelGrad2.addColorStop(0, "#0f1525");
      panelGrad2.addColorStop(1, "#0a0f1a");
      ctx.fillStyle = panelGrad2;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.65);
      ctx.lineTo(w * 0.15, h * 0.58);
      ctx.lineTo(w * 0.35, h * 0.62);
      ctx.lineTo(w * 0.5, h * 0.6);
      ctx.lineTo(w * 0.65, h * 0.62);
      ctx.lineTo(w * 0.85, h * 0.58);
      ctx.lineTo(w, h * 0.65);
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fill();

      for (let i = 0; i < 18; i++) {
        const bx = w * 0.1 + (w * 0.8 / 18) * i;
        const by = h * 0.68 + Math.sin(i * 1.5) * 15;
        const bFlicker = Math.sin(fc * 0.2 + i * 3) * 0.2 + 0.8;
        const colors = ["#ff4444", "#44ff44", "#4488ff", "#ffaa00", "#ff44ff"];
        const col = colors[i % colors.length];
        ctx.globalAlpha = bFlicker;
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(bx, by, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      const hudAlpha = Math.min(1, p * 2);
      ctx.globalAlpha = hudAlpha;

      ctx.strokeStyle = "rgba(0,200,255,0.3)";
      ctx.lineWidth = 1;
      const cx = w / 2;
      const cy = h * 0.35;
      ctx.beginPath();
      ctx.arc(cx, cy, 60, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - 40, cy);
      ctx.lineTo(cx - 10, cy);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx + 10, cy);
      ctx.lineTo(cx + 40, cy);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx, cy - 40);
      ctx.lineTo(cx, cy - 10);
      ctx.stroke();

      ctx.font = `10px 'Oxanium', sans-serif`;
      ctx.fillStyle = "rgba(0,200,255,0.5)";
      ctx.textAlign = "left";
      ctx.fillText(`WAVE ${nextWave}`, w * 0.05, h * 0.15);
      ctx.fillText("SYSTEMS: ONLINE", w * 0.05, h * 0.18);
      ctx.fillText("SHIELDS: 100%", w * 0.05, h * 0.21);
      ctx.textAlign = "right";
      ctx.fillText("WEAPONS: ARMED", w * 0.95, h * 0.15);
      ctx.fillText("ENGINES: STANDBY", w * 0.95, h * 0.18);
      ctx.fillText(`TARGETS: SCANNING`, w * 0.95, h * 0.21);

      ctx.globalAlpha = 1;

      if (p > 0.5) {
        const engineP = (p - 0.5) / 0.5;
        const shake = engineP * 3;
        ctx.save();
        ctx.translate(Math.sin(fc * 0.5) * shake, Math.cos(fc * 0.7) * shake);

        const engGlow = ctx.createRadialGradient(cx, h * 0.9, 0, cx, h * 0.9, 80 * engineP);
        engGlow.addColorStop(0, `rgba(100,200,255,${0.5 * engineP})`);
        engGlow.addColorStop(0.5, `rgba(50,100,255,${0.2 * engineP})`);
        engGlow.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = engGlow;
        ctx.beginPath();
        ctx.arc(cx, h * 0.9, 80 * engineP, 0, Math.PI * 2);
        ctx.fill();

        ctx.font = `bold 14px 'Oxanium', sans-serif`;
        ctx.fillStyle = `rgba(255,150,50,${engineP})`;
        ctx.textAlign = "center";
        ctx.fillText("► ENGINES IGNITING ◄", cx, h * 0.55);

        ctx.restore();
      }

    } else {
      const p = (progress - 0.75) / 0.25;

      ctx.fillStyle = "#020408";
      ctx.fillRect(0, 0, w, h);

      const starSpeed = 5 + p * 40;
      state.stars.forEach((s) => {
        const stretchLen = Math.min(starSpeed * 2, 60);
        ctx.globalAlpha = 0.6 + p * 0.4;
        const sGrad = ctx.createLinearGradient(s.x, s.y, s.x, s.y - stretchLen);
        sGrad.addColorStop(0, s.color);
        sGrad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = sGrad;
        ctx.fillRect(s.x - 0.5, s.y - stretchLen, 1.5, stretchLen);
        ctx.globalAlpha = 1;
      });

      const panelAlpha = Math.max(0, 1 - p * 2);
      if (panelAlpha > 0) {
        ctx.globalAlpha = panelAlpha;
        ctx.fillStyle = "#0a0f1a";
        ctx.beginPath();
        ctx.moveTo(0, h * 0.65);
        ctx.lineTo(w * 0.15, h * 0.58);
        ctx.lineTo(w * 0.35, h * 0.62);
        ctx.lineTo(w * 0.5, h * 0.6);
        ctx.lineTo(w * 0.65, h * 0.62);
        ctx.lineTo(w * 0.85, h * 0.58);
        ctx.lineTo(w, h * 0.65);
        ctx.lineTo(w, h);
        ctx.lineTo(0, h);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      const shake = (1 - p) * 4;
      ctx.save();
      ctx.translate(Math.sin(fc * 0.6) * shake, Math.cos(fc * 0.8) * shake);

      const speedLines = 15 + Math.floor(p * 30);
      for (let i = 0; i < speedLines; i++) {
        const lx = Math.random() * w;
        const ly = Math.random() * h;
        const ll = 20 + p * 100;
        ctx.globalAlpha = 0.1 + Math.random() * 0.3;
        ctx.strokeStyle = "#aaddff";
        ctx.lineWidth = 0.5 + Math.random();
        ctx.beginPath();
        ctx.moveTo(lx, ly);
        ctx.lineTo(lx, ly - ll);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      ctx.restore();

      const textAlpha = p < 0.3 ? p / 0.3 : p > 0.8 ? (1 - p) / 0.2 : 1;
      ctx.globalAlpha = textAlpha;
      ctx.font = `bold 72px 'Oxanium', sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.shadowColor = "#4488ff";
      ctx.shadowBlur = 40;
      ctx.fillStyle = "#ffffff";
      ctx.fillText(`WAVE ${nextWave}`, w / 2, h * 0.4);
      ctx.shadowBlur = 0;
      ctx.font = `bold 20px 'Oxanium', sans-serif`;
      ctx.fillStyle = "rgba(150,220,255,0.9)";
      ctx.fillText("LAUNCHING INTO COMBAT", w / 2, h * 0.4 + 55);
      ctx.globalAlpha = 1;

      if (p > 0.85) {
        const flashAlpha = (p - 0.85) / 0.15;
        ctx.fillStyle = `rgba(200,230,255,${flashAlpha * 0.4})`;
        ctx.fillRect(0, 0, w, h);
      }
    }
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    initGame(canvas);

    const handleKey = (e: KeyboardEvent) => {
      keysRef.current.add(e.key);
      if (e.key === " ") e.preventDefault();
    };
    const handleKeyUp = (e: KeyboardEvent) => keysRef.current.delete(e.key);

    window.addEventListener("keydown", handleKey);
    window.addEventListener("keyup", handleKeyUp);

    const gameLoop = (timestamp: number) => {
      const state = stateRef.current;
      if (!state || state.gameOver) return;

      const w = canvas.width;
      const h = canvas.height;
      const keys = keysRef.current;

      state.frameCount++;

      if (state.waveTransition) {
        state.waveTransition.frame++;
        if (state.waveTransition.frame >= state.waveTransition.maxFrames) {
          const pauseDuration = timestamp - state.waveTransition.pauseStart;
          state.activePowerUps.forEach(p => { p.expiresAt += pauseDuration; });
          state.enemies = initEnemies(state.wave, w);
          state.bullets = [];
          state.enemyBullets = [];
          state.waveTransition = null;
          setDisplayWaveText(null);
        }

        state.stars.forEach((s) => {
          s.y += s.speed * 3;
          if (s.y > h) { s.y = 0; s.x = Math.random() * w; }
        });

        ctx.clearRect(0, 0, w, h);
        const bg = ctx.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, "#06010a");
        bg.addColorStop(0.5, "#0a0218");
        bg.addColorStop(1, "#12050a");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        state.stars.forEach((s) => {
          ctx.globalAlpha = 0.7 + Math.sin(state.frameCount * 0.05 + s.x) * 0.3;
          ctx.fillStyle = s.color;
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 1;
        });

        drawWaveTransition(ctx, state, w, h);
        animFrameRef.current = requestAnimationFrame(gameLoop);
        return;
      }

      if (keys.has("ArrowLeft") || keys.has("a") || keys.has("A"))
        state.player.x = Math.max(0, state.player.x - PLAYER_SPEED);
      if (keys.has("ArrowRight") || keys.has("d") || keys.has("D"))
        state.player.x = Math.min(w - state.player.width, state.player.x + PLAYER_SPEED);

      const isMachineGun = hasPowerUp(state, "machine_gun");
      const isBigBullets = hasPowerUp(state, "big_bullets");
      const isTwoShips = hasPowerUp(state, "two_ships");
      const shootInterval = isMachineGun ? MACHINEGUN_INTERVAL : BASE_SHOOT_INTERVAL;

      if ((keys.has(" ") || keys.has("ArrowUp")) && timestamp - lastShotRef.current > shootInterval) {
        lastShotRef.current = timestamp;
        state.bullets.push({ x: state.player.x + state.player.width / 2, y: state.player.y, active: true, big: isBigBullets });
        if (isTwoShips) {
          state.bullets.push({ x: state.player.x - SHIP_OFFSET + state.player.width / 2, y: state.player.y, active: true, big: isBigBullets });
          state.bullets.push({ x: state.player.x + SHIP_OFFSET + state.player.width / 2, y: state.player.y, active: true, big: isBigBullets });
        }
      }

      state.bullets.forEach((b) => {
        b.y -= BULLET_SPEED;
        if (b.y < -30) b.active = false;
      });
      state.bullets = state.bullets.filter((b) => b.active);

      state.enemyMoveTimer++;
      const aliveEnemies = state.enemies.filter((e) => e.alive);
      const aliveCount = aliveEnemies.length;
      const moveInterval = Math.max(4, 20 - state.level * 2 - Math.floor((50 - aliveCount) / 8));
      if (state.enemyMoveTimer >= moveInterval) {
        state.enemyMoveTimer = 0;
        let hitWall = false;
        state.enemies.forEach((e) => {
          if (!e.alive || e.diving) return;
          e.x += state.enemyDir * (3 + state.level * 0.5);
          e.homeX += state.enemyDir * (3 + state.level * 0.5);
          if (e.x <= 0 || e.x + e.width >= w) hitWall = true;
        });
        if (hitWall) {
          state.enemyDir *= -1;
          state.enemies.forEach((e) => {
            if (e.alive && !e.diving) {
              e.y += 18;
              e.homeY += 18;
            }
          });
        }
      }

      state.diveTimer++;
      const diveInterval = Math.max(80, 200 - state.level * 15);
      if (state.diveTimer >= diveInterval) {
        state.diveTimer = 0;
        const canDive = aliveEnemies.filter(e => !e.diving);
        if (canDive.length > 0) {
          const numDivers = Math.min(Math.floor(Math.random() * 2) + 1, canDive.length);
          for (let i = 0; i < numDivers; i++) {
            const diver = canDive[Math.floor(Math.random() * canDive.length)];
            diver.diving = true;
            diver.divePhase = 0;
            diver.homeX = diver.x;
            diver.homeY = diver.y;
            diver.diveCx = state.player.x + state.player.width / 2;
            diver.diveCy = state.player.y;
          }
        }
      }

      state.enemies.forEach((e) => {
        if (!e.alive || !e.diving) return;
        e.divePhase += DIVE_SPEED;

        if (e.divePhase < Math.PI * 2) {
          const t = e.divePhase / (Math.PI * 2);
          const targetX = e.diveCx;
          const targetY = e.diveCy;
          const midX = (e.homeX + targetX) / 2;
          const midY = (e.homeY + targetY) / 2;

          if (e.divePhase < Math.PI) {
            const dp = e.divePhase / Math.PI;
            e.x = e.homeX + (midX - e.homeX) * dp + Math.sin(e.divePhase * 2) * DIVE_RADIUS * 0.5;
            e.y = e.homeY + (midY - e.homeY) * dp + Math.cos(e.divePhase * 2) * DIVE_RADIUS * 0.3;
          } else {
            const dp = (e.divePhase - Math.PI) / Math.PI;
            e.x = midX + (e.homeX - midX) * dp + Math.sin(e.divePhase * 2) * DIVE_RADIUS * 0.5;
            e.y = midY + (e.homeY - midY) * dp + Math.cos(e.divePhase * 2) * DIVE_RADIUS * 0.3;
          }
        } else {
          e.x = e.homeX;
          e.y = e.homeY;
          e.diving = false;
          e.divePhase = 0;
        }
      });

      state.shootTimer++;
      const enemyShootInterval = Math.max(40, 90 - state.level * 8);
      if (state.shootTimer >= enemyShootInterval) {
        state.shootTimer = 0;
        if (aliveEnemies.length > 0) {
          const shooter = aliveEnemies[Math.floor(Math.random() * aliveEnemies.length)];
          state.enemyBullets.push({
            x: shooter.x + shooter.width / 2,
            y: shooter.y + shooter.height,
            active: true,
            trail: [],
          });
        }
      }

      state.enemyBullets.forEach((b) => {
        b.trail.push({ x: b.x, y: b.y });
        if (b.trail.length > 8) b.trail.shift();
        b.y += ENEMY_BULLET_SPEED + state.level * 0.5;
        if (b.y > h + 10) b.active = false;
      });

      state.bullets.forEach((bullet) => {
        if (!bullet.active) return;
        state.enemies.forEach((enemy) => {
          if (!enemy.alive) return;
          const bx = bullet.x;
          const by = bullet.y;
          const halfW = bullet.big ? 12 : 2;
          const hit = bx + halfW > enemy.x && bx - halfW < enemy.x + enemy.width &&
            by > enemy.y && by < enemy.y + enemy.height;
          if (hit) {
            bullet.active = false;
            if (bullet.big) {
              enemy.hp = 0;
            } else {
              enemy.hp--;
            }
            if (enemy.hp <= 0) {
              enemy.alive = false;
              const pts = enemy.type === 2 ? 300 : enemy.type === 1 ? 150 : 80;
              state.score += pts;
              state.enemiesDefeated++;
              state.explosions.push({
                x: enemy.x + enemy.width / 2, y: enemy.y + enemy.height / 2,
                r: 5, maxR: 40, alpha: 1,
                color: enemy.type === 2 ? "rgba(255,80,80" : enemy.type === 1 ? "rgba(255,160,30" : "rgba(100,255,100",
              });

              if (state.enemiesDefeated >= state.nextPowerUpAt && !state.fallingPowerUp) {
                state.fallingPowerUp = {
                  x: 80 + Math.random() * (w - 160),
                  y: -30,
                  type: randomPowerUp(),
                  active: true,
                  glowPhase: 0,
                };
                state.enemiesDefeated = 0;
                state.nextPowerUpAt += 5;
                state.cycleCount++;
              }
            } else {
              state.explosions.push({
                x: enemy.x + enemy.width / 2, y: enemy.y + enemy.height / 2,
                r: 3, maxR: 15, alpha: 0.7, color: "rgba(255,200,50",
              });
            }
          }
        });
      });

      if (state.fallingPowerUp && state.fallingPowerUp.active) {
        const pu = state.fallingPowerUp;
        pu.y += POWERUP_FALL_SPEED;
        pu.glowPhase += 0.08;
        const p = state.player;
        const collectRadius = isTwoShips ? 55 : 40;
        const dx = (p.x + p.width / 2) - pu.x;
        const dy = (p.y + p.height / 2) - pu.y;
        if (Math.sqrt(dx * dx + dy * dy) < collectRadius + 22) {
          const existing = state.activePowerUps.findIndex(ap => ap.type === pu.type);
          if (existing >= 0) {
            const remainingMs = Math.max(0, state.activePowerUps[existing].expiresAt - timestamp);
            state.activePowerUps[existing].expiresAt = timestamp + remainingMs + POWERUP_DURATION_MS;
          } else {
            state.activePowerUps.push({ type: pu.type, expiresAt: timestamp + POWERUP_DURATION_MS });
          }
          state.fallingPowerUp = null;
          state.explosions.push({ x: pu.x, y: pu.y, r: 5, maxR: 60, alpha: 1, color: "rgba(255,220,50" });
        }
        if (pu.y > h + 40) state.fallingPowerUp = null;
      }

      state.activePowerUps = state.activePowerUps.filter(p => timestamp < p.expiresAt);

      if (state.playerInvincible > 0) state.playerInvincible--;

      if (state.playerInvincible === 0) {
        state.enemyBullets.forEach((b) => {
          if (!b.active) return;
          const p = state.player;
          const laserHalfW = 4;
          const laserLen = 24;
          const laserLeft = b.x - laserHalfW;
          const laserRight = b.x + laserHalfW;
          const laserTop = b.y - 2;
          const laserBottom = b.y + laserLen;
          if (laserRight > p.x + 5 && laserLeft < p.x + p.width - 5 && laserBottom > p.y + 5 && laserTop < p.y + p.height - 5) {
            b.active = false;
            state.lives--;
            state.playerInvincible = 120;
            state.explosions.push({ x: p.x + p.width / 2, y: p.y + p.height / 2, r: 5, maxR: 50, alpha: 1, color: "rgba(80,150,255" });
            if (state.lives <= 0) {
              state.gameOver = true;
              setGameOverState({ over: true, score: state.score, level: state.level });
            }
          }
        });
      }
      state.enemyBullets = state.enemyBullets.filter((b) => b.active);

      state.enemies.forEach((enemy) => {
        if (!enemy.alive) return;
        if (enemy.y + enemy.height >= state.player.y + 10) {
          state.gameOver = true;
          setGameOverState({ over: true, score: state.score, level: state.level });
        }
      });

      if (state.enemies.every((e) => !e.alive) && !state.waveTransition) {
        state.level++;
        state.wave++;
        state.waveTransition = { active: true, frame: 0, nextWave: state.wave, maxFrames: WAVE_TRANSITION_FRAMES, pauseStart: timestamp };
        setDisplayWaveText(`WAVE ${state.wave}`);
      }

      state.explosions.forEach((exp) => {
        exp.r = Math.min(exp.maxR, exp.r + 2.5);
        exp.alpha = Math.max(0, exp.alpha - 0.055);
      });
      state.explosions = state.explosions.filter((e) => e.alpha > 0);

      state.stars.forEach((s) => {
        s.y += s.speed;
        if (s.y > h) { s.y = 0; s.x = Math.random() * w; }
      });

      setDisplayScore(state.score);
      setDisplayLives(state.lives);
      setDisplayLevel(state.level);
      setDisplayEnemies(state.enemiesDefeated);
      setDisplayNextAt(state.nextPowerUpAt);
      setDisplayPowerUps([...state.activePowerUps]);

      ctx.clearRect(0, 0, w, h);

      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, "#06010a");
      bg.addColorStop(0.5, "#0a0218");
      bg.addColorStop(1, "#12050a");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      state.stars.forEach((s) => {
        ctx.globalAlpha = 0.7 + Math.sin(state.frameCount * 0.05 + s.x) * 0.3;
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      });

      state.bullets.forEach((b) => {
        if (!b.active) return;
        if (b.big) {
          const bGrad = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, 14);
          bGrad.addColorStop(0, "rgba(255,255,255,1)");
          bGrad.addColorStop(0.4, "rgba(0,220,255,0.9)");
          bGrad.addColorStop(1, "rgba(0,100,255,0)");
          ctx.fillStyle = bGrad;
          ctx.beginPath();
          ctx.arc(b.x, b.y, 14, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowColor = "#00ddff";
          ctx.shadowBlur = 18;
          ctx.fillStyle = "rgba(200,255,255,0.85)";
          ctx.beginPath();
          ctx.arc(b.x, b.y, 7, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowBlur = 0;
        } else {
          const bGrad = ctx.createLinearGradient(b.x, b.y, b.x, b.y - 22);
          bGrad.addColorStop(0, "rgba(150,230,255,1)");
          bGrad.addColorStop(1, "rgba(0,100,255,0)");
          ctx.fillStyle = bGrad;
          ctx.fillRect(b.x - 2, b.y - 22, 4, 22);
          ctx.shadowColor = "#88ddff";
          ctx.shadowBlur = 10;
          ctx.fillStyle = "rgba(200,240,255,0.9)";
          ctx.fillRect(b.x - 1, b.y - 6, 2, 6);
          ctx.shadowBlur = 0;
        }
      });

      state.enemyBullets.forEach((b) => drawEnemyLaser(ctx, b, state.frameCount));

      if (state.fallingPowerUp && state.fallingPowerUp.active) {
        drawFallingPowerUp(ctx, state.fallingPowerUp);
      }

      state.enemies.forEach((e) => drawEnemy(ctx, e, state.frameCount));
      state.explosions.forEach((e) => drawExplosion(ctx, e));
      drawPlayer(ctx, state);

      animFrameRef.current = requestAnimationFrame(gameLoop);
    };

    animFrameRef.current = requestAnimationFrame(gameLoop);

    return () => {
      cancelAnimationFrame(animFrameRef.current);
      window.removeEventListener("keydown", handleKey);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, [initGame]);

  const progressPct = displayNextAt > 0 ? Math.min(100, (displayEnemies / displayNextAt) * 100) : 0;
  const getPowerUpColor = (type: PowerUpType) => POWERUP_COLORS[type];
  const getPowerUpLabel = (type: PowerUpType) => POWERUP_LABELS[type];

  const rainbowStyle = {
    backgroundImage: "linear-gradient(90deg, #ff4444, #ff8800, #ffdd00, #44ff44, #4488ff, #aa44ff, #ff44aa)",
    WebkitBackgroundClip: "text" as const,
    WebkitTextFillColor: "transparent",
    backgroundClip: "text" as const,
  };

  const shortestPowerUpTime = displayPowerUps.length > 0
    ? Math.max(0, Math.ceil((Math.min(...displayPowerUps.map(p => p.expiresAt)) - performance.now()) / 1000))
    : 0;

  return (
    <div className="relative w-full h-screen overflow-hidden bg-black" style={{ fontFamily: "'Oxanium', sans-serif" }}>
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />

      <div
        className="absolute top-0 left-0 right-0 flex justify-between items-center px-5 py-2 z-10"
        style={{
          background: "linear-gradient(180deg, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.55) 70%, rgba(0,0,0,0) 100%)",
        }}
      >
        <div className="flex items-center gap-5">
          <div
            className="px-5 py-2 rounded-xl"
            style={{
              background: "rgba(0,0,0,0.5)",
              border: "1px solid rgba(255,255,255,0.08)",
              boxShadow: "0 0 20px rgba(255,100,30,0.08), inset 0 0 12px rgba(255,60,20,0.04)",
            }}
          >
            <div className="text-xs uppercase tracking-widest mb-0.5" style={{ color: "rgba(255,180,100,0.55)", fontSize: 10 }}>
              SCORE
            </div>
            <div className="text-4xl font-black" style={rainbowStyle} data-testid="text-score">
              {displayScore.toLocaleString()}
            </div>
          </div>
          <div
            className="px-5 py-2 rounded-xl"
            style={{
              background: "rgba(0,0,0,0.5)",
              border: "1px solid rgba(255,255,255,0.08)",
              boxShadow: "0 0 20px rgba(80,150,255,0.08), inset 0 0 12px rgba(60,100,255,0.04)",
            }}
          >
            <div className="text-xs uppercase tracking-widest mb-0.5" style={{ color: "rgba(150,200,255,0.55)", fontSize: 10 }}>
              LEVEL
            </div>
            <div className="text-4xl font-black" style={rainbowStyle} data-testid="text-level">
              {displayLevel}
            </div>
          </div>
        </div>

        <div className="flex gap-2.5 items-center px-4 py-2 rounded-xl" data-testid="text-lives" style={{
          background: "rgba(0,0,0,0.5)",
          border: "1px solid rgba(255,255,255,0.08)",
        }}>
          <span className="text-xs uppercase tracking-widest mr-1" style={{ color: "rgba(150,200,255,0.45)", fontSize: 9 }}>LIVES</span>
          {Array.from({ length: Math.max(0, displayLives) }).map((_, i) => (
            <div key={i} style={{ width: 22, height: 22 }}>
              <svg viewBox="0 0 24 24" fill="none">
                <polygon points="12,2 22,20 12,16 2,20" fill="#4488cc" stroke="#88ccff" strokeWidth="1.2" />
                <polygon points="12,5 16,15 12,13 8,15" fill="rgba(100,200,255,0.3)" />
              </svg>
            </div>
          ))}
        </div>

        <div className="px-3 py-1.5 rounded-lg" style={{
          color: "rgba(255,180,100,0.4)", fontSize: 11, letterSpacing: "0.2em",
          background: "rgba(0,0,0,0.3)", border: "1px solid rgba(255,255,255,0.05)"
        }}>
          ← → MOVE &nbsp; SPACE SHOOT
        </div>
      </div>

      <div
        className="absolute right-0 top-20 bottom-0 w-44 flex flex-col gap-3 p-3 z-10"
        style={{
          background: "rgba(0,0,0,0.35)",
          borderLeft: "1px solid rgba(255,100,30,0.12)",
          pointerEvents: "none",
        }}
      >
        <div>
          <div className="text-xs uppercase tracking-widest mb-1" style={{ color: "rgba(255,120,60,0.65)" }}>
            Enemies Defeated
          </div>
          <div className="text-3xl font-black" style={{ color: "#ff8844" }} data-testid="text-enemies-defeated">
            {displayEnemies}
          </div>
          <div className="text-xs mt-0.5" style={{ color: "rgba(255,150,80,0.45)" }}>
            / {displayNextAt} for power-up
          </div>
          <div
            className="mt-2 rounded-full overflow-hidden"
            style={{ height: 6, background: "rgba(255,100,30,0.15)" }}
          >
            <div
              className="h-full rounded-full transition-all duration-200"
              style={{
                width: `${progressPct}%`,
                background: progressPct >= 80
                  ? "linear-gradient(90deg, #ff6600, #ffcc00)"
                  : "linear-gradient(90deg, #ff4400, #ff8844)",
                boxShadow: "0 0 6px rgba(255,100,30,0.6)",
              }}
            />
          </div>
        </div>

        <div className="border-t" style={{ borderColor: "rgba(255,100,30,0.1)" }} />

        {displayPowerUps.length > 0 ? (
          <div className="flex flex-col gap-1.5">
            <div className="text-xs uppercase tracking-widest" style={{ color: "rgba(255,120,60,0.65)" }}>
              Active Power-Ups
            </div>
            {displayPowerUps.map((pu, i) => {
              const timeLeft = Math.max(0, Math.ceil((pu.expiresAt - performance.now()) / 1000));
              return (
                <div
                  key={`${pu.type}-${i}`}
                  className="flex flex-col gap-1 p-2 rounded-lg"
                  style={{
                    background: `${POWERUP_COLORS[pu.type]}10`,
                    border: `1px solid ${getPowerUpColor(pu.type)}44`,
                  }}
                  data-testid={`powerup-active-${pu.type}`}
                >
                  <div
                    className="text-xs font-black"
                    style={{ color: getPowerUpColor(pu.type), textShadow: `0 0 8px ${getPowerUpColor(pu.type)}` }}
                  >
                    {POWERUP_ICONS[pu.type]} {getPowerUpLabel(pu.type)}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <div
                      className="flex-1 rounded-full overflow-hidden"
                      style={{ height: 3, background: "rgba(255,255,255,0.1)" }}
                    >
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${(timeLeft / 20) * 100}%`,
                          background: getPowerUpColor(pu.type),
                          boxShadow: `0 0 4px ${getPowerUpColor(pu.type)}`,
                        }}
                      />
                    </div>
                    <div className="text-xs font-mono" style={{ color: "rgba(255,220,180,0.7)", minWidth: 18, fontSize: 10 }}>
                      {timeLeft}s
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="flex flex-col gap-1">
            <div className="text-xs uppercase tracking-widest mb-1" style={{ color: "rgba(255,120,60,0.4)" }}>
              Power-Ups
            </div>
            {(["two_ships", "big_bullets", "machine_gun"] as PowerUpType[]).map((type) => (
              <div
                key={type}
                className="text-xs px-2 py-1 rounded"
                style={{
                  color: `${POWERUP_COLORS[type]}88`,
                  background: `${POWERUP_COLORS[type]}10`,
                  border: `1px solid ${POWERUP_COLORS[type]}22`,
                  letterSpacing: "0.05em",
                }}
              >
                {POWERUP_ICONS[type]} {POWERUP_LABELS[type]}
              </div>
            ))}
          </div>
        )}
      </div>

      {gameOverState.over && (
        <div
          className="absolute inset-0 flex flex-col items-center justify-center z-20"
          style={{ background: "rgba(0,0,0,0.82)", backdropFilter: "blur(8px)" }}
        >
          <div
            className="flex flex-col items-center gap-5 p-10 rounded-2xl"
            style={{
              background: "rgba(8,2,0,0.9)",
              border: "1px solid rgba(255,100,30,0.3)",
              minWidth: 340,
            }}
          >
            <div className="text-5xl font-black" style={{ ...rainbowStyle, letterSpacing: "0.15em" }}>GAME OVER</div>
            <div className="text-center">
              <div className="text-sm" style={{ color: "rgba(255,150,60,0.6)" }}>Final Score</div>
              <div className="text-5xl font-black" style={{ ...rainbowStyle }}>{gameOverState.score.toLocaleString()}</div>
              <div className="text-sm mt-1" style={{ color: "rgba(150,200,255,0.7)" }}>Reached Level {gameOverState.level}</div>
            </div>

            {!scoreSaved ? (
              <div className="flex flex-col gap-3 w-full">
                <div className="text-xs uppercase tracking-widest text-center" style={{ color: "rgba(255,120,60,0.6)" }}>
                  Save Your Score
                </div>
                <input
                  data-testid="input-player-name"
                  type="text"
                  placeholder="Enter your name..."
                  value={playerName}
                  onChange={(e) => setPlayerName(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleSaveScore()}
                  maxLength={20}
                  className="w-full px-4 py-2 rounded-lg text-center text-sm font-semibold outline-none"
                  style={{
                    background: "rgba(255,100,30,0.1)",
                    border: "1px solid rgba(255,100,30,0.3)",
                    color: "#ffddaa",
                    fontFamily: "'Oxanium', sans-serif",
                  }}
                />
                <button
                  data-testid="button-save-score"
                  onClick={handleSaveScore}
                  disabled={!playerName.trim() || saveScore.isPending}
                  className="w-full py-2 rounded-lg font-black text-sm uppercase tracking-widest transition-all duration-200"
                  style={{
                    background: playerName.trim() ? "rgba(255,100,30,0.3)" : "rgba(255,100,30,0.1)",
                    border: "1px solid rgba(255,100,30,0.4)",
                    color: playerName.trim() ? "#ffddaa" : "rgba(255,150,60,0.3)",
                    cursor: playerName.trim() ? "pointer" : "not-allowed",
                    fontFamily: "'Oxanium', sans-serif",
                  }}
                >
                  {saveScore.isPending ? "Saving..." : "Save Score"}
                </button>
              </div>
            ) : (
              <div className="text-sm font-semibold" style={{ color: "#44cc88" }}>
                Score saved to leaderboard!
              </div>
            )}

            <div className="flex gap-3 w-full">
              <button
                data-testid="button-play-again"
                onClick={() => window.location.reload()}
                className="flex-1 py-2 rounded-lg font-black text-sm uppercase tracking-widest"
                style={{
                  background: "rgba(80,150,255,0.2)",
                  border: "1px solid rgba(80,150,255,0.4)",
                  color: "#88ccff",
                  cursor: "pointer",
                  fontFamily: "'Oxanium', sans-serif",
                }}
              >
                Play Again
              </button>
              <button
                data-testid="button-back-to-menu"
                onClick={() => onGameOver(gameOverState.score, gameOverState.level)}
                className="flex-1 py-2 rounded-lg font-black text-sm uppercase tracking-widest"
                style={{
                  background: "rgba(255,100,30,0.15)",
                  border: "1px solid rgba(255,100,30,0.3)",
                  color: "#ffaa66",
                  cursor: "pointer",
                  fontFamily: "'Oxanium', sans-serif",
                }}
              >
                Main Menu
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
