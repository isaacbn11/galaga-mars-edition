import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useState, useEffect, useRef } from "react";
import LoadingScreen from "@/pages/LoadingScreen";
import GameScreen from "@/pages/GameScreen";

type AppPhase = "loading" | "transitioning" | "playing";

function RedPlanetTransition({ onComplete }: { onComplete: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    const maxR = Math.sqrt(cx * cx + cy * cy) * 1.25;

    let radius = 1;
    let alpha = 0;
    let frameId: number;
    let phase: "grow" | "flash" | "done" = "grow";
    let flashFrames = 0;

    const draw = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      if (phase === "grow") {
        ctx.globalAlpha = Math.min(1, alpha);
        const bg = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(radius * 2, w));
        bg.addColorStop(0, "rgba(80,0,0,0.6)");
        bg.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);
        ctx.globalAlpha = 1;

        const outerGlow = ctx.createRadialGradient(cx, cy, radius * 0.5, cx, cy, radius * 2.2);
        outerGlow.addColorStop(0, "rgba(255,60,20,0.55)");
        outerGlow.addColorStop(0.5, "rgba(180,20,0,0.3)");
        outerGlow.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = outerGlow;
        ctx.beginPath();
        ctx.arc(cx, cy, radius * 2.2, 0, Math.PI * 2);
        ctx.fill();

        const grad = ctx.createRadialGradient(
          cx - radius * 0.3, cy - radius * 0.3, radius * 0.05,
          cx, cy, radius
        );
        grad.addColorStop(0, "#ff8c5a");
        grad.addColorStop(0.15, "#e05a20");
        grad.addColorStop(0.45, "#c1440e");
        grad.addColorStop(0.72, "#8b2800");
        grad.addColorStop(1, "#3d0a00");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.clip();
        ctx.globalAlpha = 0.15;
        ctx.fillStyle = "#ff6622";
        for (let i = 0; i < 8; i++) {
          const by = cy - radius + (i * radius * 0.28);
          ctx.beginPath();
          ctx.ellipse(cx, by, radius * 1.1, radius * 0.055, 0.08, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        ctx.restore();

        const hl = ctx.createRadialGradient(
          cx - radius * 0.38, cy - radius * 0.38, 0,
          cx - radius * 0.38, cy - radius * 0.38, radius * 0.65
        );
        hl.addColorStop(0, "rgba(255,255,255,0.18)");
        hl.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = hl;
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.fill();

        alpha += 0.06;
        radius = Math.min(maxR, radius * 1.065 + 2);

        if (radius >= maxR) {
          phase = "flash";
        }
      } else if (phase === "flash") {
        ctx.fillStyle = `rgba(180,30,0,${1 - flashFrames / 12})`;
        ctx.fillRect(0, 0, w, h);
        flashFrames++;
        if (flashFrames >= 12) {
          phase = "done";
        }
      }

      if (phase !== "done") {
        frameId = requestAnimationFrame(draw);
      } else {
        onComplete();
      }
    };

    frameId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frameId);
  }, [onComplete]);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full z-50"
      style={{ display: "block" }}
    />
  );
}

function GalagaApp() {
  const [phase, setPhase] = useState<AppPhase>("loading");

  const handleStart = () => {
    setPhase("transitioning");
  };

  const handleTransitionComplete = () => {
    setPhase("playing");
  };

  const handleGameOver = () => {
    setPhase("loading");
  };

  return (
    <div className="w-full h-screen overflow-hidden bg-black">
      {phase === "loading" && (
        <div className="absolute inset-0 w-full h-full">
          <LoadingScreen onStart={handleStart} />
        </div>
      )}

      {phase === "transitioning" && (
        <div className="absolute inset-0 w-full h-full">
          <LoadingScreen onStart={() => {}} />
          <RedPlanetTransition onComplete={handleTransitionComplete} />
        </div>
      )}

      {phase === "playing" && (
        <div className="absolute inset-0 w-full h-full">
          <GameScreen onGameOver={handleGameOver} />
        </div>
      )}
    </div>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <GalagaApp />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
