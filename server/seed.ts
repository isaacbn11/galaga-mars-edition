import { db } from "./db";
import { highScores } from "@shared/schema";
import { count } from "drizzle-orm";

export async function seedHighScores() {
  const [{ total }] = await db.select({ total: count() }).from(highScores);
  if (Number(total) > 0) return;

  await db.insert(highScores).values([
    { playerName: "ACE VEGA", score: 48200, level: 7 },
    { playerName: "NOVA_X", score: 35750, level: 5 },
    { playerName: "RED STAR", score: 28900, level: 4 },
    { playerName: "MARS_WOLF", score: 21300, level: 3 },
    { playerName: "PILOT77", score: 14600, level: 2 },
  ]);
}
