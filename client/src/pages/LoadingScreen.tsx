import { useEffect, useRef, useState, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import type { HighScore } from "@shared/schema";

interface LoadingScreenProps {
  onStart: () => void;
}

interface Planet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  glowColor: string;
  rings?: boolean;
  ringColor?: string;
  moons?: number;
  hovered: boolean;
}

interface Star {
  x: number;
  y: number;
  size: number;
  opacity: number;
  twinkleSpeed: number;
  twinkleOffset: number;
}

interface DustParticle {
  x: number;
  y: number;
  size: number;
  opacity: number;
  vx: number;
  vy: number;
  color: string;
}

const FRICTION = 0.97;
const PUSH_RADIUS = 140;
const PUSH_STRENGTH = 0.55;
const BOUNCE_DAMPEN = 0.55;

export default function LoadingScreen({ onStart }: LoadingScreenProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animFrameRef = useRef<number>(0);
  const [rainbowOffset, setRainbowOffset] = useState(0);
  const [hovered, setHovered] = useState(false);
  const starsRef = useRef<Star[]>([]);
  const planetsRef = useRef<Planet[]>([]);
  const dustRef = useRef<DustParticle[]>([]);
  const mouseRef = useRef<{ x: number; y: number }>({ x: -9999, y: -9999 });

  const { data: highScores = [] } = useQuery<HighScore[]>({
    queryKey: ["/api/high-scores"],
  });

  const initScene = useCallback((w: number, h: number) => {
    const stars: Star[] = [];
    for (let i = 0; i < 280; i++) {
      stars.push({
        x: Math.random() * w,
        y: Math.random() * h,
        size: Math.random() * 2.5 + 0.3,
        opacity: Math.random() * 0.8 + 0.2,
        twinkleSpeed: Math.random() * 0.03 + 0.008,
        twinkleOffset: Math.random() * Math.PI * 2,
      });
    }
    starsRef.current = stars;

    planetsRef.current = [
      {
        x: w * 0.13,
        y: h * 0.24,
        vx: 0,
        vy: 0,
        radius: 72,
        color: "#c1440e",
        glowColor: "rgba(193,68,14,0.45)",
        rings: false,
        hovered: false,
      },
      {
        x: w * 0.83,
        y: h * 0.17,
        vx: 0,
        vy: 0,
        radius: 48,
        color: "#e8a030",
        glowColor: "rgba(232,160,48,0.55)",
        rings: true,
        ringColor: "rgba(232,200,100,0.4)",
        hovered: false,
      },
      {
        x: w * 0.88,
        y: h * 0.72,
        vx: 0,
        vy: 0,
        radius: 55,
        color: "#5b8fd4",
        glowColor: "rgba(91,143,212,0.5)",
        rings: false,
        moons: 1,
        hovered: false,
      },
      {
        x: w * 0.07,
        y: h * 0.79,
        vx: 0,
        vy: 0,
        radius: 36,
        color: "#9b59b6",
        glowColor: "rgba(155,89,182,0.55)",
        hovered: false,
      },
      {
        x: w * 0.5,
        y: h * 0.07,
        vx: 0,
        vy: 0,
        radius: 30,
        color: "#2ecc71",
        glowColor: "rgba(46,204,113,0.55)",
        hovered: false,
      },
      {
        x: w * 0.64,
        y: h * 0.89,
        vx: 0,
        vy: 0,
        radius: 24,
        color: "#e74c3c",
        glowColor: "rgba(231,76,60,0.55)",
        hovered: false,
      },
      {
        x: w * 0.3,
        y: h * 0.88,
        vx: 0,
        vy: 0,
        radius: 40,
        color: "#ff1aff",
        glowColor: "rgba(255,26,255,0.6)",
        hovered: false,
      },
      {
        x: w * 0.76,
        y: h * 0.5,
        vx: 0,
        vy: 0,
        radius: 32,
        color: "#ff0033",
        glowColor: "rgba(255,0,51,0.65)",
        rings: true,
        ringColor: "rgba(255,80,80,0.35)",
        hovered: false,
      },
    ];

    const dustColors = [
      "rgba(193,68,14,",
      "rgba(220,100,40,",
      "rgba(180,80,20,",
      "rgba(240,120,60,",
    ];
    const dust: DustParticle[] = [];
    for (let i = 0; i < 120; i++) {
      dust.push({
        x: Math.random() * w,
        y: Math.random() * h,
        size: Math.random() * 3 + 0.5,
        opacity: Math.random() * 0.25 + 0.05,
        vx: (Math.random() - 0.5) * 0.3,
        vy: (Math.random() - 0.5) * 0.15,
        color: dustColors[Math.floor(Math.random() * dustColors.length)],
      });
    }
    dustRef.current = dust;
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      initScene(canvas.width, canvas.height);
    };
    resize();
    window.addEventListener("resize", resize);

    const onMouseMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      mouseRef.current = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };
    const onMouseLeave = () => {
      mouseRef.current = { x: -9999, y: -9999 };
    };
    canvas.addEventListener("mousemove", onMouseMove);
    canvas.addEventListener("mouseleave", onMouseLeave);

    const drawBackground = (w: number, h: number) => {
      const bg = ctx.createRadialGradient(
        w * 0.5,
        h * 0.5,
        0,
        w * 0.5,
        h * 0.5,
        Math.max(w, h) * 0.75,
      );
      bg.addColorStop(0, "#1a0800");
      bg.addColorStop(0.35, "#0f0500");
      bg.addColorStop(0.65, "#08020a");
      bg.addColorStop(1, "#020008");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      const dust1 = ctx.createRadialGradient(
        w * 0.2,
        h * 0.3,
        0,
        w * 0.2,
        h * 0.3,
        w * 0.5,
      );
      dust1.addColorStop(0, "rgba(150,40,10,0.08)");
      dust1.addColorStop(1, "rgba(150,40,10,0)");
      ctx.fillStyle = dust1;
      ctx.fillRect(0, 0, w, h);

      const dust2 = ctx.createRadialGradient(
        w * 0.8,
        h * 0.7,
        0,
        w * 0.8,
        h * 0.7,
        w * 0.4,
      );
      dust2.addColorStop(0, "rgba(80,20,100,0.1)");
      dust2.addColorStop(1, "rgba(80,20,100,0)");
      ctx.fillStyle = dust2;
      ctx.fillRect(0, 0, w, h);
    };

    const drawStar = (star: Star, t: number) => {
      const twinkle =
        Math.sin(t * star.twinkleSpeed * 60 + star.twinkleOffset) * 0.4 + 0.6;
      ctx.globalAlpha = star.opacity * twinkle;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(star.x, star.y, star.size * twinkle, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    };

    const getPlanetGradient = (planet: Planet) => {
      const { x, y, radius, color } = planet;
      const grad = ctx.createRadialGradient(
        x - radius * 0.3,
        y - radius * 0.3,
        radius * 0.05,
        x,
        y,
        radius,
      );

      if (color === "#c1440e") {
        grad.addColorStop(0, "#ff8c5a");
        grad.addColorStop(0.2, "#e05a20");
        grad.addColorStop(0.5, "#c1440e");
        grad.addColorStop(0.75, "#8b2800");
        grad.addColorStop(1, "#3d0a00");
      } else if (color === "#e8a030") {
        grad.addColorStop(0, "#ffd580");
        grad.addColorStop(0.3, "#e8a030");
        grad.addColorStop(0.7, "#b06010");
        grad.addColorStop(1, "#5a2a00");
      } else if (color === "#5b8fd4") {
        grad.addColorStop(0, "#a8d8ff");
        grad.addColorStop(0.3, "#5b8fd4");
        grad.addColorStop(0.7, "#2a5090");
        grad.addColorStop(1, "#0a1a40");
      } else if (color === "#9b59b6") {
        grad.addColorStop(0, "#e0aaff");
        grad.addColorStop(0.3, "#9b59b6");
        grad.addColorStop(0.7, "#5c2880");
        grad.addColorStop(1, "#1a0030");
      } else if (color === "#2ecc71") {
        grad.addColorStop(0, "#a0ffcc");
        grad.addColorStop(0.3, "#2ecc71");
        grad.addColorStop(0.7, "#0a8040");
        grad.addColorStop(1, "#002010");
      } else if (color === "#ff1aff") {
        grad.addColorStop(0, "#ffaaff");
        grad.addColorStop(0.25, "#ff55ff");
        grad.addColorStop(0.55, "#cc00cc");
        grad.addColorStop(0.8, "#880088");
        grad.addColorStop(1, "#330033");
      } else if (color === "#ff0033") {
        grad.addColorStop(0, "#ff8899");
        grad.addColorStop(0.25, "#ff2244");
        grad.addColorStop(0.55, "#cc0022");
        grad.addColorStop(0.8, "#880011");
        grad.addColorStop(1, "#300008");
      } else {
        grad.addColorStop(0, "#ff9999");
        grad.addColorStop(0.3, "#e74c3c");
        grad.addColorStop(0.7, "#8b0000");
        grad.addColorStop(1, "#300000");
      }
      return grad;
    };

    const drawPlanet = (planet: Planet, t: number) => {
      const {
        x,
        y,
        radius,
        color,
        glowColor,
        rings,
        ringColor,
        moons,
        hovered: isHovered,
      } = planet;

      ctx.save();

      const glowRadius = radius * (isHovered ? 3.2 : 2.5);
      const glow = ctx.createRadialGradient(
        x,
        y,
        radius * 0.3,
        x,
        y,
        glowRadius,
      );
      glow.addColorStop(0, glowColor);
      glow.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, glowRadius, 0, Math.PI * 2);
      ctx.fill();

      if (rings) {
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(1, 0.3);
        ctx.beginPath();
        ctx.arc(0, 0, radius * 1.8, 0, Math.PI * 2);
        ctx.strokeStyle = ringColor || "rgba(255,220,100,0.4)";
        ctx.lineWidth = radius * 0.45;
        ctx.stroke();
        ctx.restore();
      }

      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fillStyle = getPlanetGradient(planet);
      ctx.fill();

      if (color === "#c1440e") {
        ctx.save();
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.clip();
        ctx.globalAlpha = 0.18;
        ctx.fillStyle = "#ff6622";
        for (let i = 0; i < 6; i++) {
          const bx = x - radius + Math.random() * radius * 2;
          const by = y - radius * 0.2 + i * radius * 0.06;
          ctx.beginPath();
          ctx.ellipse(bx, by, radius * 1.2, radius * 0.07, 0.1, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      if (color === "#ff1aff") {
        ctx.save();
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.clip();
        ctx.globalAlpha = 0.14;
        ctx.fillStyle = "#ff88ff";
        for (let i = 0; i < 5; i++) {
          const by = y - radius * 0.6 + i * radius * 0.3;
          ctx.beginPath();
          ctx.ellipse(x, by, radius * 0.9, radius * 0.06, 0.2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      if (color === "#ff0033") {
        ctx.save();
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.clip();
        ctx.globalAlpha = 0.16;
        ctx.fillStyle = "#ff6666";
        for (let i = 0; i < 4; i++) {
          const by = y - radius * 0.5 + i * radius * 0.35;
          ctx.beginPath();
          ctx.ellipse(
            x,
            by,
            radius * 1.0,
            radius * 0.07,
            -0.15,
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
        ctx.restore();
      }

      if (moons) {
        const moonAngle = t * 0.0008 * 1000;
        const moonDist = radius * 1.9;
        const mx = x + Math.cos(moonAngle) * moonDist;
        const my = y + Math.sin(moonAngle) * moonDist * 0.4;
        const moonR = radius * 0.25;
        const moonGrad = ctx.createRadialGradient(
          mx - moonR * 0.3,
          my - moonR * 0.3,
          moonR * 0.05,
          mx,
          my,
          moonR,
        );
        moonGrad.addColorStop(0, "#d0d8e8");
        moonGrad.addColorStop(0.5, "#8090a8");
        moonGrad.addColorStop(1, "#202838");
        ctx.beginPath();
        ctx.arc(mx, my, moonR, 0, Math.PI * 2);
        ctx.fillStyle = moonGrad;
        ctx.fill();
      }

      const hlGrad = ctx.createRadialGradient(
        x - radius * 0.38,
        y - radius * 0.38,
        0,
        x - radius * 0.38,
        y - radius * 0.38,
        radius * 0.7,
      );
      hlGrad.addColorStop(0, "rgba(255,255,255,0.22)");
      hlGrad.addColorStop(1, "rgba(255,255,255,0)");
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fillStyle = hlGrad;
      ctx.fill();

      if (isHovered) {
        ctx.beginPath();
        ctx.arc(x, y, radius + 4, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(255,255,255,0.25)";
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      ctx.restore();
    };

    const drawDust = (w: number, h: number, t: number) => {
      dustRef.current.forEach((d) => {
        d.x += d.vx;
        d.y += d.vy;
        if (d.x < 0) d.x = w;
        if (d.x > w) d.x = 0;
        if (d.y < 0) d.y = h;
        if (d.y > h) d.y = 0;
        const flicker = Math.sin(t * 0.02 * 60 + d.x) * 0.08 + 0.92;
        ctx.globalAlpha = d.opacity * flicker;
        ctx.fillStyle = d.color + d.opacity + ")";
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      });
    };

    const updatePlanets = (w: number, h: number) => {
      const mouse = mouseRef.current;
      planetsRef.current.forEach((planet) => {
        const dx = planet.x - mouse.x;
        const dy = planet.y - mouse.y;
        const dist = Math.sqrt(dx * dx + dy * dy);

        planet.hovered = dist < planet.radius + 20;

        if (dist < PUSH_RADIUS && dist > 0.1) {
          const force = (1 - dist / PUSH_RADIUS) * PUSH_STRENGTH;
          planet.vx += (dx / dist) * force;
          planet.vy += (dy / dist) * force;
        }

        planet.vx *= FRICTION;
        planet.vy *= FRICTION;

        planet.x += planet.vx;
        planet.y += planet.vy;

        const margin = planet.radius;
        if (planet.x < margin) {
          planet.x = margin;
          planet.vx = Math.abs(planet.vx) * BOUNCE_DAMPEN;
        }
        if (planet.x > w - margin) {
          planet.x = w - margin;
          planet.vx = -Math.abs(planet.vx) * BOUNCE_DAMPEN;
        }
        if (planet.y < margin) {
          planet.y = margin;
          planet.vy = Math.abs(planet.vy) * BOUNCE_DAMPEN;
        }
        if (planet.y > h - margin) {
          planet.y = h - margin;
          planet.vy = -Math.abs(planet.vy) * BOUNCE_DAMPEN;
        }
      });
    };

    const animate = (timestamp: number) => {
      const w = canvas.width;
      const h = canvas.height;

      ctx.clearRect(0, 0, w, h);
      drawBackground(w, h);
      starsRef.current.forEach((star) => drawStar(star, timestamp));
      drawDust(w, h, timestamp);
      updatePlanets(w, h);
      planetsRef.current.forEach((planet) => drawPlanet(planet, timestamp));

      animFrameRef.current = requestAnimationFrame(animate);
    };

    animFrameRef.current = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(animFrameRef.current);
      window.removeEventListener("resize", resize);
      canvas.removeEventListener("mousemove", onMouseMove);
      canvas.removeEventListener("mouseleave", onMouseLeave);
    };
  }, [initScene]);

  useEffect(() => {
    let frameId: number;
    const animRainbow = () => {
      setRainbowOffset((prev) => (prev + 2) % 360);
      frameId = requestAnimationFrame(animRainbow);
    };
    frameId = requestAnimationFrame(animRainbow);
    return () => cancelAnimationFrame(frameId);
  }, []);

  const getRainbowGradient = (lightness = 60) => {
    const colors = [];
    for (let i = 0; i < 7; i++) {
      const hue = (rainbowOffset + i * 51) % 360;
      colors.push(`hsl(${hue}, 100%, ${lightness}%)`);
    }
    return `linear-gradient(90deg, ${colors.join(", ")})`;
  };

  const getRainbowBorderStyle = () => getRainbowGradient(55);

  const formatDate = (dateInput: string | Date) => {
    const d = new Date(dateInput);
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  };

  const getMedalColor = (index: number) => {
    if (index === 0) return "text-yellow-400";
    if (index === 1) return "text-slate-300";
    if (index === 2) return "text-amber-600";
    return "text-slate-500";
  };

  const getMedalSymbol = (index: number) => {
    if (index === 0) return "1ST";
    if (index === 1) return "2ND";
    if (index === 2) return "3RD";
    return `${index + 1}TH`;
  };

  return (
    <div
      className="relative w-full h-screen overflow-hidden"
      style={{ fontFamily: "'Oxanium', sans-serif" }}
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full"
        style={{ display: "block", cursor: "none" }}
      />

      <div
        className="absolute inset-0 flex flex-col items-center justify-center z-10"
        style={{ pointerEvents: "none" }}
      >
        <div className="flex flex-col items-center gap-2 mb-6">
          <div
            className="text-[6rem] font-black tracking-widest leading-none select-none"
            style={{
              backgroundImage: getRainbowGradient(60),
              WebkitBackgroundClip: "text",
              WebkitTextFillColor: "transparent",
              backgroundClip: "text",
              filter:
                "drop-shadow(0 0 30px rgba(255,100,50,0.8)) drop-shadow(0 0 60px rgba(255,50,200,0.4))",
              letterSpacing: "0.18em",
            }}
          >
            GALAGA
          </div>
          <div
            className="text-sm tracking-[0.5em] uppercase font-semibold"
            style={{ color: "rgba(255,180,100,0.75)", letterSpacing: "0.55em" }}
          >
            Mars Edition
          </div>
        </div>

        <div
          className="mb-8 rounded-xl px-6 py-4"
          style={{
            background: "rgba(10,3,0,0.72)",
            border: "1px solid rgba(255,100,30,0.18)",
            backdropFilter: "blur(12px)",
            minWidth: 340,
            maxWidth: 480,
            width: "100%",
          }}
        >
          <div
            className="text-center text-xs font-bold tracking-[0.4em] uppercase mb-3"
            style={{ color: "rgba(255,140,60,0.9)" }}
          >
            Hall of Fame
          </div>

          {highScores.length === 0 ? (
            <div
              className="text-center text-sm py-2"
              style={{ color: "rgba(255,120,60,0.45)" }}
            >
              No scores yet — be the first!
            </div>
          ) : (
            <div className="flex flex-col gap-1">
              {highScores.slice(0, 7).map((score, i) => (
                <div
                  key={score.id}
                  data-testid={`score-row-${i}`}
                  className="flex items-center justify-between px-2 py-1 rounded"
                  style={{
                    background:
                      i === 0 ? "rgba(255,200,50,0.07)" : "transparent",
                    borderBottom:
                      i < highScores.slice(0, 7).length - 1
                        ? "1px solid rgba(255,100,30,0.08)"
                        : "none",
                  }}
                >
                  <span
                    className={`text-xs font-black w-10 ${getMedalColor(i)}`}
                    style={{ letterSpacing: "0.05em" }}
                  >
                    {getMedalSymbol(i)}
                  </span>
                  <span
                    className="text-sm font-semibold flex-1 mx-2 truncate"
                    style={{ color: "rgba(255,220,180,0.9)" }}
                  >
                    {score.playerName}
                  </span>
                  <span
                    className="text-xs font-mono"
                    style={{ color: "rgba(255,150,60,0.6)" }}
                  >
                    LVL {score.level}
                  </span>
                  <span
                    className="text-sm font-black ml-3 font-mono"
                    style={{ color: "rgba(255,200,100,0.95)" }}
                  >
                    {score.score.toLocaleString()}
                  </span>
                  <span
                    className="text-xs ml-2 w-14 text-right"
                    style={{ color: "rgba(255,100,30,0.4)" }}
                  >
                    {formatDate(score.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="relative" style={{ pointerEvents: "all" }}>
          <button
            data-testid="button-start-game"
            onClick={onStart}
            onMouseEnter={() => setHovered(true)}
            onMouseLeave={() => setHovered(false)}
            className="relative px-14 py-4 text-2xl font-black tracking-widest uppercase rounded-xl cursor-pointer transition-all duration-200 select-none"
            style={{
              background: "rgba(8,2,0,0.85)",
              border: "2px solid transparent",
              backgroundClip: "padding-box",
              boxShadow: hovered
                ? `0 0 40px rgba(255,100,50,0.6), 0 0 80px rgba(255,50,200,0.3), inset 0 0 20px rgba(255,80,30,0.08)`
                : `0 0 20px rgba(255,100,50,0.3), 0 0 40px rgba(255,50,200,0.15)`,
              transform: hovered ? "scale(1.06)" : "scale(1)",
              letterSpacing: "0.25em",
            }}
          >
            <div
              className="absolute inset-0 rounded-xl"
              style={{
                background: getRainbowBorderStyle(),
                padding: "2px",
                mask: "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
                maskComposite: "exclude",
                WebkitMask:
                  "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
                WebkitMaskComposite: "xor",
                borderRadius: "inherit",
              }}
            />
            <span
              style={{
                backgroundImage: getRainbowGradient(60),
                WebkitBackgroundClip: "text",
                WebkitTextFillColor: "transparent",
                backgroundClip: "text",
              }}
            >
              {hovered ? "► BEGIN :) ◄" : "ENTER THE RED PLANET"}
            </span>
          </button>

          <div
            className="absolute -bottom-7 left-0 right-0 text-center text-xs tracking-widest uppercase"
            style={{ color: "rgba(255,120,60,0.4)" }}
          >
            Press to begin your mission
          </div>
        </div>
      </div>

      <div
        className="absolute bottom-4 left-0 right-0 text-center text-xs"
        style={{
          color: "rgba(255,100,30,0.25)",
          letterSpacing: "0.3em",
          pointerEvents: "none",
        }}
      >
        GALAGA © 2026 — MARS COMMAND
      </div>
    </div>
  );
}
