import { Router, type IRouter } from "express";
import { state, getBetForLevel, LEVEL_BETS } from "../lib/state";
import type { BetLevel } from "../lib/state";
import { registerResult, registerResultByPeriod, generateAndBroadcastPrediction, getCurrentPeriod, getSecondsUntilNext } from "../lib/telegram";
import { runEnsemble, analyzeStreak } from "../lib/algorithms";

const router: IRouter = Router();

router.get("/wingo/state", (_req, res) => {
  const settled = state.predictions.filter(p => p.outcome);
  const wins = settled.filter(p => p.outcome === "win").length;
  const totalPL = settled.reduce((a, b) => a + b.profitLoss, 0);
  const streak = analyzeStreak(state.history);

  res.json({
    isRunning: state.isRunning,
    balance: state.balance,
    currentLevel: state.currentLevel,
    betAmount: getBetForLevel(state.currentLevel),
    levelBets: LEVEL_BETS,
    history: state.history.slice(-50),
    predictions: state.predictions.slice(-50),
    wins,
    losses: settled.length - wins,
    winRate: settled.length > 0 ? wins / settled.length : 0,
    totalPL,
    currentPeriod: getCurrentPeriod(),
    secondsLeft: getSecondsUntilNext(),
    subscribedChats: state.subscribedChats.size,
    streakInfo: streak,
  });
});

router.post("/wingo/result", (req, res) => {
  const { number } = req.body;
  const num = parseInt(number);
  if (isNaN(num) || num < 0 || num > 9) {
    res.status(400).json({ error: "number must be 0-9" });
    return;
  }
  registerResult(num);
  res.json({ ok: true, registered: num });
});

router.post("/wingo/result-period", async (req, res) => {
  const { period, number } = req.body;
  const num = parseInt(number);
  if (typeof period !== "string" || !/^\d{15,20}$/.test(period)) {
    res.status(400).json({ error: "period must be a numeric string" });
    return;
  }
  if (isNaN(num) || num < 0 || num > 9) {
    res.status(400).json({ error: "number must be 0-9" });
    return;
  }
  const registered = await registerResultByPeriod(period, num);
  res.json({ ok: true, registered, period, number: num });
});

router.post("/wingo/predict", (_req, res) => {
  const period = getCurrentPeriod();
  const level = state.currentLevel;
  const betAmount = getBetForLevel(level);
  const pred = runEnsemble(state.history, period);
  state.lastPredictionPeriod = period;
  state.predictions.push({ prediction: pred, betAmount, level, profitLoss: 0, notifiedAt: Date.now() });
  res.json(pred);
});

router.post("/wingo/toggle", (_req, res) => {
  state.isRunning = !state.isRunning;
  if (state.isRunning) generateAndBroadcastPrediction();
  res.json({ isRunning: state.isRunning });
});

router.post("/wingo/reset", (_req, res) => {
  state.history = [];
  state.predictions = [];
  state.balance = 1000;
  state.currentLevel = 1;
  state.lastPredictionPeriod = "";
  res.json({ ok: true });
});

router.post("/wingo/setlevel", (req, res) => {
  const { level } = req.body;
  const l = parseInt(level);
  if (isNaN(l) || l < 1 || l > 4) {
    res.status(400).json({ error: "level must be 1-4" });
    return;
  }
  state.currentLevel = l as BetLevel;
  res.json({ ok: true, currentLevel: state.currentLevel, betAmount: getBetForLevel(state.currentLevel) });
});

export default router;
