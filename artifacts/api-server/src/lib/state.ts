import type { PeriodResult, Prediction } from "./algorithms";

export const LEVEL_BETS = [3, 11, 25, 61] as const;
export type BetLevel = 1 | 2 | 3 | 4;

export interface PredictionRecord {
  prediction: Prediction;
  actual?: PeriodResult;
  outcome?: "win" | "loss";
  betAmount: number;
  level: BetLevel;
  profitLoss: number;
  notifiedAt?: number;
}

export interface BotState {
  history: PeriodResult[];
  predictions: PredictionRecord[];
  balance: number;
  currentLevel: BetLevel;
  isRunning: boolean;
  subscribedChats: Set<number>;
  lastPredictionPeriod: string;
}

export const state: BotState = {
  history: [],
  predictions: [],
  balance: 1000,
  currentLevel: 1,
  isRunning: true,
  subscribedChats: new Set(),
  lastPredictionPeriod: "",
};

export function getBetForLevel(level: BetLevel): number {
  return LEVEL_BETS[level - 1];
}

export function advanceLevel(): BetLevel {
  if (state.currentLevel < 4) {
    state.currentLevel = (state.currentLevel + 1) as BetLevel;
  } else {
    state.currentLevel = 1;
  }
  return state.currentLevel;
}

export function resetLevel(): void {
  state.currentLevel = 1;
}
