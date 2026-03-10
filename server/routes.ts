import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { insertHighScoreSchema } from "@shared/schema";

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  app.get("/api/high-scores", async (req, res) => {
    try {
      const scores = await storage.getHighScores(10);
      res.json(scores);
    } catch (err) {
      res.status(500).json({ error: "Failed to fetch high scores" });
    }
  });

  app.post("/api/high-scores", async (req, res) => {
    try {
      const parsed = insertHighScoreSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid score data", details: parsed.error });
      }
      const score = await storage.addHighScore(parsed.data);
      res.json(score);
    } catch (err) {
      res.status(500).json({ error: "Failed to save score" });
    }
  });

  return httpServer;
}
