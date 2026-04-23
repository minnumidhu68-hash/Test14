export type Color = "Red" | "Green" | "Violet";
export type Size = "Big" | "Small";

export interface PeriodResult {
  period: string;
  color: Color;
  size: Size;
  number: number;
}

export interface AlgorithmResult {
  name: string;
  color: Color | null;
  size: Size | null;
  confidence: number;
  weight: number;
}

export interface Prediction {
  color: Color;
  size: Size;
  confidence: number;
  algorithms: AlgorithmResult[];
  period: string;
  timestamp: number;
}

export function numberToColor(n: number): Color {
  if (n === 0 || n === 5) return "Violet";
  if ([1, 3, 7, 9].includes(n)) return "Green";
  return "Red";
}

export function numberToSize(n: number): Size {
  return n >= 5 ? "Big" : "Small";
}

export function numberMatchesColor(n: number, predicted: Color): boolean {
  if (n === 0) return predicted === "Red" || predicted === "Violet";
  if (n === 5) return predicted === "Green" || predicted === "Violet";
  return numberToColor(n) === predicted;
}

const WEIGHTS: Record<string, number> = {
  Markov2: 2.2,
  Markov: 2.0,
  Bayesian: 1.8,
  Streak: 1.7,
  Pattern_3: 1.6,
  EMA_Fast: 1.5,
  MomentumHot_Cold: 1.5,
  Trend_Flip: 1.4,
  SMA_Cross: 1.3,
  MACD: 1.3,
  RSI: 1.2,
  Regression: 1.2,
  ZScore: 1.1,
  Bollinger: 1.0,
  Stochastic: 1.0,
  Chi_Square: 1.0,
  Delta_Shift: 1.0,
  Reversal: 1.0,
  WilliamsR: 0.9,
  CCI: 0.9,
  Entropy: 0.9,
  RunLength: 0.9,
  Correlation: 0.9,
};

function majority(colors: Color[]): Color {
  const c: Record<string, number> = { Red: 0, Green: 0, Violet: 0 };
  for (const x of colors) c[x]++;
  return Object.keys(c).reduce((a, b) => c[a] > c[b] ? a : b) as Color;
}

function majoritySize(sizes: Size[]): Size {
  return sizes.filter(s => s === "Big").length >= sizes.length / 2 ? "Big" : "Small";
}

function algo(name: string, color: Color | null, size: Size | null, confidence: number): AlgorithmResult {
  return { name, color, size, confidence, weight: WEIGHTS[name] ?? 1.0 };
}

function noData(name: string): AlgorithmResult {
  return algo(name, null, null, 0.5);
}

// ── Streak analysis utilities ─────────────────────────────────────────────────

export interface StreakInfo {
  color: Color;
  length: number;
  type: "short" | "long" | "post";
}

export function analyzeStreak(h: PeriodResult[]): StreakInfo | null {
  if (h.length < 2) return null;
  const last = h[h.length - 1];
  let len = 1;
  for (let i = h.length - 2; i >= 0; i--) {
    if (h[i].color === last.color) len++;
    else break;
  }
  const type: StreakInfo["type"] = len <= 2 ? "short" : len <= 4 ? "long" : "post";
  return { color: last.color, length: len, type };
}

// Post-streak: if last streak was >= 5, predict reversal with high confidence
export function postStreakAlgo(h: PeriodResult[]): AlgorithmResult {
  const name = "PostStreak";
  if (h.length < 6) return noData(name);
  const streak = analyzeStreak(h);
  if (!streak) return noData(name);
  if (streak.length >= 5) {
    const reverse: Color = streak.color === "Red" ? "Green" : streak.color === "Green" ? "Red" : "Violet";
    return algo(name, reverse, "Big", 0.88);
  }
  return noData(name);
}

// Long streak (3-4): slight reversal lean
export function longStreakAlgo(h: PeriodResult[]): AlgorithmResult {
  const name = "LongStreak";
  if (h.length < 4) return noData(name);
  const streak = analyzeStreak(h);
  if (!streak) return noData(name);
  if (streak.length >= 3 && streak.length <= 4) {
    const reverse: Color = streak.color === "Red" ? "Green" : streak.color === "Green" ? "Red" : "Violet";
    return algo(name, reverse, "Small", 0.72);
  }
  return noData(name);
}

// Short streak (1-2): continue the trend
export function shortStreakAlgo(h: PeriodResult[]): AlgorithmResult {
  const name = "ShortStreak";
  if (h.length < 3) return noData(name);
  const streak = analyzeStreak(h);
  if (!streak) return noData(name);
  if (streak.length <= 2) {
    return algo(name, streak.color, h[h.length - 1].size, 0.65);
  }
  return noData(name);
}

// Pattern detection: detect repeating sequences and predict next
export function patternDetectAlgo(h: PeriodResult[]): AlgorithmResult {
  const name = "PatternDetect";
  if (h.length < 8) return noData(name);
  const colors = h.slice(-12).map(r => r.color);
  // Try to find repeating pattern of length 2, 3, 4
  for (const pLen of [2, 3, 4]) {
    if (colors.length < pLen * 2) continue;
    const pat = colors.slice(-pLen);
    const prev = colors.slice(-(pLen * 2), -pLen);
    if (pat.join(",") === prev.join(",")) {
      // Pattern repeats — the next after this pattern in history tells us the prediction
      const afterIdx = h.length - pLen - 1;
      if (afterIdx >= 0) {
        const predicted = h[afterIdx].color;
        const predictedSize = h[afterIdx].size;
        return algo(name, predicted, predictedSize, 0.80);
      }
    }
  }
  return noData(name);
}

// ── Core algorithms ───────────────────────────────────────────────────────────

export function trendFlip(h: PeriodResult[]): AlgorithmResult {
  if (h.length < 3) return noData("Trend_Flip");
  const last3 = h.slice(-3);
  const allSame = last3.every(r => r.color === last3[0].color);
  const color = allSame ? (last3[0].color === "Red" ? "Green" : "Red") : last3[2].color;
  const l3s = last3.map(r => r.size);
  const size = l3s.every(s => s === l3s[0]) ? (l3s[0] === "Big" ? "Small" : "Big") : l3s[2];
  return algo("Trend_Flip", color, size, allSame ? 0.78 : 0.62);
}

export function pattern3(h: PeriodResult[]): AlgorithmResult {
  if (h.length < 6) return noData("Pattern_3");
  const last3 = h.slice(-3).map(r => r.color).join(",");
  const prev3 = h.slice(-6, -3).map(r => r.color).join(",");
  const color = last3 === prev3 ? h[h.length - 1].color : majority(h.slice(-3).map(r => r.color));
  return algo("Pattern_3", color, majoritySize(h.slice(-3).map(r => r.size)), 0.71);
}

export function bayesian(h: PeriodResult[]): AlgorithmResult {
  if (h.length < 4) return noData("Bayesian");
  const counts: Record<string, number> = { Red: 1, Green: 1, Violet: 1 };
  for (const r of h) counts[r.color]++;
  const total = h.length + 3;
  const probs: Record<string, number> = {};
  for (const k of Object.keys(counts)) probs[k] = counts[k] / total;
  const last2 = h.slice(-2).map(r => r.color);
  if (last2[0] === last2[1]) probs[last2[0]] *= 0.7;
  const maxKey = Object.keys(probs).reduce((a, b) => probs[a] > probs[b] ? a : b) as Color;
  const bigCount = h.filter(r => r.size === "Big").length + 1;
  const size: Size = bigCount / (h.length + 2) > 0.5 ? "Big" : "Small";
  return algo("Bayesian", maxKey, size, Math.min(0.6 + probs[maxKey] * 0.3, 0.92));
}

export function deltaShift(h: PeriodResult[]): AlgorithmResult {
  if (h.length < 4) return noData("Delta_Shift");
  const nums = h.slice(-4).map(r => r.number);
  const deltas = nums.slice(1).map((n, i) => n - nums[i]);
  const avgDelta = deltas.reduce((a, b) => a + b, 0) / deltas.length;
  const pred = Math.max(0, Math.min(9, Math.round(nums[3] + avgDelta)));
  return algo("Delta_Shift", numberToColor(pred), numberToSize(pred), 0.66);
}

export function momentumHotCold(h: PeriodResult[]): AlgorithmResult {
  if (h.length < 5) return noData("MomentumHot_Cold");
  const recent = h.slice(-10);
  const counts: Record<string, number> = { Red: 0, Green: 0, Violet: 0 };
  for (const r of recent) counts[r.color]++;
  const hot = Object.keys(counts).reduce((a, b) => counts[a] > counts[b] ? a : b) as Color;
  const cold = Object.keys(counts).reduce((a, b) => counts[a] < counts[b] ? a : b) as Color;
  const last2 = h.slice(-2).map(r => r.color);
  const color = last2.every(c => c === hot) ? cold : hot;
  const bigCount = recent.filter(r => r.size === "Big").length;
  return algo("MomentumHot_Cold", color, bigCount >= 5 ? "Small" : "Big", 0.70);
}

export function streak(h: PeriodResult[]): AlgorithmResult {
  if (h.length < 2) return noData("Streak");
  const last = h[h.length - 1];
  let len = 1;
  for (let i = h.length - 2; i >= 0; i--) { if (h[i].color === last.color) len++; else break; }
  const color: Color = len >= 3 ? (last.color === "Red" ? "Green" : "Red") : last.color;
  const size: Size = len >= 3 ? (last.size === "Big" ? "Small" : "Big") : last.size;
  return algo("Streak", color, size, Math.min(0.65 + len * 0.04, 0.85));
}

export function reversal(h: PeriodResult[]): AlgorithmResult {
  if (h.length < 5) return noData("Reversal");
  const nums = h.slice(-5).map(r => r.number);
  const avg = nums.reduce((a, b) => a + b, 0) / nums.length;
  const last = nums[4];
  const pred = last > avg ? Math.max(0, Math.round(avg - 1)) : Math.min(9, Math.round(avg + 1));
  return algo("Reversal", numberToColor(pred), numberToSize(pred), 0.62);
}

export function markov(h: PeriodResult[]): AlgorithmResult {
  if (h.length < 3) return noData("Markov");
  const t: Record<string, Record<string, number>> = {
    Red: { Red: 0, Green: 0, Violet: 0 },
    Green: { Red: 0, Green: 0, Violet: 0 },
    Violet: { Red: 0, Green: 0, Violet: 0 },
  };
  for (let i = 0; i < h.length - 1; i++) t[h[i].color][h[i + 1].color]++;
  const cur = h[h.length - 1].color;
  const next = Object.keys(t[cur]).reduce((a, b) => t[cur][a] > t[cur][b] ? a : b) as Color;
  const st: Record<string, Record<string, number>> = { Big: { Big: 0, Small: 0 }, Small: { Big: 0, Small: 0 } };
  for (let i = 0; i < h.length - 1; i++) st[h[i].size][h[i + 1].size]++;
  const cs = h[h.length - 1].size;
  const ns = Object.keys(st[cs]).reduce((a, b) => st[cs][a] > st[cs][b] ? a : b) as Size;
  return algo("Markov", next, ns, 0.73);
}

export function markov2(h: PeriodResult[]): AlgorithmResult {
  if (h.length < 6) return noData("Markov2");
  const t: Record<string, Record<string, number>> = {};
  for (let i = 0; i < h.length - 2; i++) {
    const key = `${h[i].color}|${h[i + 1].color}`;
    if (!t[key]) t[key] = { Red: 0, Green: 0, Violet: 0 };
    t[key][h[i + 2].color]++;
  }
  const lastKey = `${h[h.length - 2].color}|${h[h.length - 1].color}`;
  const row = t[lastKey] || { Red: 1, Green: 1, Violet: 1 };
  const total = Object.values(row).reduce((a, b) => a + b, 0) || 1;
  const next = Object.keys(row).reduce((a, b) => row[a] > row[b] ? a : b) as Color;
  const conf = Math.min(0.92, 0.55 + (row[next] / total) * 0.35);
  const ts: Record<string, Record<string, number>> = {};
  for (let i = 0; i < h.length - 2; i++) {
    const key = `${h[i].size}|${h[i + 1].size}`;
    if (!ts[key]) ts[key] = { Big: 0, Small: 0 };
    ts[key][h[i + 2].size]++;
  }
  const lastSizeKey = `${h[h.length - 2].size}|${h[h.length - 1].size}`;
  const sRow = ts[lastSizeKey] || { Big: 1, Small: 1 };
  const ns = Object.keys(sRow).reduce((a, b) => sRow[a] > sRow[b] ? a : b) as Size;
  return algo("Markov2", next, ns, conf);
}

export function emaFast(h: PeriodResult[]): AlgorithmResult {
  if (h.length < 5) return noData("EMA_Fast");
  const nums = h.slice(-10).map(r => r.number);
  const k = 2 / (3 + 1);
  let ema = nums[0];
  for (let i = 1; i < nums.length; i++) ema = nums[i] * k + ema * (1 - k);
  const pred = Math.max(0, Math.min(9, Math.round(ema)));
  return algo("EMA_Fast", numberToColor(pred), numberToSize(pred), 0.70);
}

export function rsi(h: PeriodResult[]): AlgorithmResult {
  if (h.length < 7) return noData("RSI");
  const nums = h.slice(-7).map(r => r.number);
  const gains: number[] = [], losses: number[] = [];
  for (let i = 1; i < nums.length; i++) {
    const d = nums[i] - nums[i - 1];
    if (d >= 0) gains.push(d); else losses.push(-d);
  }
  const avgGain = gains.length ? gains.reduce((a, b) => a + b, 0) / 6 : 0;
  const avgLoss = losses.length ? losses.reduce((a, b) => a + b, 0) / 6 : 0;
  const rsiVal = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  let pred: number;
  if (rsiVal > 70) pred = Math.max(0, Math.round(nums[nums.length - 1] - 2));
  else if (rsiVal < 30) pred = Math.min(9, Math.round(nums[nums.length - 1] + 2));
  else pred = nums[nums.length - 1];
  return algo("RSI", numberToColor(pred), numberToSize(pred), 0.68);
}

export function smaCross(h: PeriodResult[]): AlgorithmResult {
  if (h.length < 10) return noData("SMA_Cross");
  const nums = h.slice(-10).map(r => r.number);
  const sma3 = nums.slice(-3).reduce((a, b) => a + b, 0) / 3;
  const sma7 = nums.reduce((a, b) => a + b, 0) / 10;
  const pred = Math.max(0, Math.min(9, Math.round(sma3 > sma7 ? sma3 + 0.5 : sma3 - 0.5)));
  return algo("SMA_Cross", numberToColor(pred), numberToSize(pred), 0.68);
}

export function macd(h: PeriodResult[]): AlgorithmResult {
  if (h.length < 12) return noData("MACD");
  const nums = h.slice(-12).map(r => r.number);
  const ema = (arr: number[], n: number) => {
    const k = 2 / (n + 1);
    let e = arr[0];
    for (let i = 1; i < arr.length; i++) e = arr[i] * k + e * (1 - k);
    return e;
  };
  const fast = ema(nums, 3);
  const slow = ema(nums, 7);
  const macdVal = fast - slow;
  const pred = Math.max(0, Math.min(9, Math.round(nums[nums.length - 1] + (macdVal > 0 ? 0.5 : -0.5))));
  return algo("MACD", numberToColor(pred), numberToSize(pred), 0.70);
}

export function bollinger(h: PeriodResult[]): AlgorithmResult {
  if (h.length < 10) return noData("Bollinger");
  const nums = h.slice(-10).map(r => r.number);
  const mean = nums.reduce((a, b) => a + b, 0) / nums.length;
  const std = Math.sqrt(nums.reduce((a, b) => a + (b - mean) ** 2, 0) / nums.length);
  const upper = mean + 2 * std, lower = mean - 2 * std;
  const last = nums[nums.length - 1];
  let pred: number;
  if (last > upper) pred = Math.max(0, Math.round(mean - 1));
  else if (last < lower) pred = Math.min(9, Math.round(mean + 1));
  else pred = Math.round(mean);
  return algo("Bollinger", numberToColor(pred), numberToSize(pred), 0.68);
}

export function stochastic(h: PeriodResult[]): AlgorithmResult {
  if (h.length < 8) return noData("Stochastic");
  const nums = h.slice(-8).map(r => r.number);
  const high = Math.max(...nums), low = Math.min(...nums);
  const last = nums[nums.length - 1];
  const k = high === low ? 50 : ((last - low) / (high - low)) * 100;
  let pred: number;
  if (k > 80) pred = Math.max(0, Math.round(last - 1));
  else if (k < 20) pred = Math.min(9, Math.round(last + 1));
  else pred = last;
  return algo("Stochastic", numberToColor(pred), numberToSize(pred), 0.65);
}

export function williamsR(h: PeriodResult[]): AlgorithmResult {
  if (h.length < 8) return noData("WilliamsR");
  const nums = h.slice(-8).map(r => r.number);
  const high = Math.max(...nums), low = Math.min(...nums);
  const last = nums[nums.length - 1];
  const wr = high === low ? -50 : -((high - last) / (high - low)) * 100;
  let pred: number;
  if (wr < -80) pred = Math.min(9, Math.round(last + 1));
  else if (wr > -20) pred = Math.max(0, Math.round(last - 1));
  else pred = last;
  return algo("WilliamsR", numberToColor(pred), numberToSize(pred), 0.64);
}

export function cci(h: PeriodResult[]): AlgorithmResult {
  if (h.length < 8) return noData("CCI");
  const nums = h.slice(-8).map(r => r.number);
  const mean = nums.reduce((a, b) => a + b, 0) / nums.length;
  const mad = nums.reduce((a, b) => a + Math.abs(b - mean), 0) / nums.length;
  const cciVal = mad === 0 ? 0 : (nums[nums.length - 1] - mean) / (0.015 * mad);
  let pred: number;
  if (cciVal > 100) pred = Math.max(0, Math.round(mean - 0.5));
  else if (cciVal < -100) pred = Math.min(9, Math.round(mean + 0.5));
  else pred = Math.round(mean);
  return algo("CCI", numberToColor(pred), numberToSize(pred), 0.64);
}

export function entropy(h: PeriodResult[]): AlgorithmResult {
  if (h.length < 8) return noData("Entropy");
  const recent = h.slice(-10);
  const counts: Record<string, number> = {};
  for (const r of recent) counts[r.color] = (counts[r.color] ?? 0) + 1;
  const n = recent.length;
  let ent = 0;
  for (const c of Object.values(counts)) { const p = c / n; ent -= p * Math.log2(p); }
  const color = majority(recent.map(r => r.color));
  return algo("Entropy", color, majoritySize(recent.map(r => r.size)), Math.min(0.5 + ent * 0.1, 0.80));
}

export function runLength(h: PeriodResult[]): AlgorithmResult {
  if (h.length < 5) return noData("RunLength");
  const runs: number[] = [];
  let cur = h[0].color, len = 1;
  for (let i = 1; i < h.length; i++) {
    if (h[i].color === cur) len++;
    else { runs.push(len); cur = h[i].color; len = 1; }
  }
  runs.push(len);
  const avgRun = runs.reduce((a, b) => a + b, 0) / runs.length;
  const last = h[h.length - 1];
  let streakLen = 1;
  for (let i = h.length - 2; i >= 0; i--) { if (h[i].color === last.color) streakLen++; else break; }
  const color: Color = streakLen >= avgRun ? (last.color === "Red" ? "Green" : "Red") : last.color;
  return algo("RunLength", color, majoritySize(h.slice(-3).map(r => r.size)), 0.65);
}

export function correlation(h: PeriodResult[]): AlgorithmResult {
  if (h.length < 8) return noData("Correlation");
  const nums = h.slice(-8).map(r => r.number);
  const indices = nums.map((_, i) => i);
  const n = nums.length;
  const sumX = indices.reduce((a, b) => a + b, 0);
  const sumY = nums.reduce((a, b) => a + b, 0);
  const sumXY = indices.reduce((a, i) => a + i * nums[i], 0);
  const sumX2 = indices.reduce((a, i) => a + i * i, 0);
  const slope = (n * sumXY - sumX * sumY) / (n * sumX2 - sumX * sumX);
  const pred = Math.max(0, Math.min(9, Math.round(nums[nums.length - 1] + slope)));
  return algo("Correlation", numberToColor(pred), numberToSize(pred), 0.64);
}

export function zScore(h: PeriodResult[]): AlgorithmResult {
  if (h.length < 8) return noData("ZScore");
  const nums = h.slice(-8).map(r => r.number);
  const mean = nums.reduce((a, b) => a + b, 0) / nums.length;
  const std = Math.sqrt(nums.reduce((a, b) => a + (b - mean) ** 2, 0) / nums.length);
  if (std === 0) return noData("ZScore");
  const z = (nums[nums.length - 1] - mean) / std;
  const pred = Math.max(0, Math.min(9, Math.round(z > 1.5 ? mean - 1 : z < -1.5 ? mean + 1 : mean)));
  return algo("ZScore", numberToColor(pred), numberToSize(pred), 0.67);
}

export function regression(h: PeriodResult[]): AlgorithmResult {
  if (h.length < 8) return noData("Regression");
  const nums = h.slice(-8).map(r => r.number);
  const n = nums.length;
  const xs = Array.from({ length: n }, (_, i) => i);
  const sumX = xs.reduce((a, b) => a + b, 0);
  const sumY = nums.reduce((a, b) => a + b, 0);
  const sumXY = xs.reduce((a, i) => a + i * nums[i], 0);
  const sumX2 = xs.reduce((a, i) => a + i * i, 0);
  const slope = (n * sumXY - sumX * sumY) / (n * sumX2 - sumX * sumX);
  const intercept = (sumY - slope * sumX) / n;
  const pred = Math.max(0, Math.min(9, Math.round(slope * n + intercept)));
  return algo("Regression", numberToColor(pred), numberToSize(pred), 0.68);
}

export function chiSquare(h: PeriodResult[]): AlgorithmResult {
  if (h.length < 10) return noData("Chi_Square");
  const counts: Record<string, number> = { Red: 0, Green: 0, Violet: 0 };
  for (const r of h.slice(-15)) counts[r.color]++;
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const expected = total / 3;
  const chi = Object.values(counts).reduce((a, c) => a + (c - expected) ** 2 / expected, 0);
  if (chi < 0.5) {
    const color = majority(h.slice(-3).map(r => r.color));
    return algo("Chi_Square", color, majoritySize(h.slice(-3).map(r => r.size)), 0.60);
  }
  const least = Object.keys(counts).reduce((a, b) => counts[a] < counts[b] ? a : b) as Color;
  return algo("Chi_Square", least, majoritySize(h.slice(-3).map(r => r.size)), 0.67);
}

// ── Ensemble runner ────────────────────────────────────────────────────────────

export function runEnsemble(h: PeriodResult[], period: string): Prediction {
  const algos = [
    markov2(h),
    markov(h),
    bayesian(h),
    streak(h),
    pattern3(h),
    emaFast(h),
    momentumHotCold(h),
    trendFlip(h),
    smaCross(h),
    macd(h),
    rsi(h),
    regression(h),
    zScore(h),
    bollinger(h),
    stochastic(h),
    chiSquare(h),
    deltaShift(h),
    reversal(h),
    williamsR(h),
    cci(h),
    entropy(h),
    runLength(h),
    correlation(h),
    postStreakAlgo(h),
    longStreakAlgo(h),
    shortStreakAlgo(h),
    patternDetectAlgo(h),
  ];

  const active = algos.filter(a => a.color !== null);

  const colorVotes: Record<string, number> = { Red: 0, Green: 0, Violet: 0 };
  const sizeVotes: Record<string, number> = { Big: 0, Small: 0 };
  let totalWeight = 0;
  let weightedConf = 0;

  for (const a of active) {
    if (!a.color || !a.size) continue;
    colorVotes[a.color] += a.weight * a.confidence;
    sizeVotes[a.size] += a.weight * a.confidence;
    totalWeight += a.weight;
    weightedConf += a.confidence * a.weight;
  }

  const color: Color = (Object.keys(colorVotes).reduce((a, b) => colorVotes[a] > colorVotes[b] ? a : b) as Color) || "Red";
  const size: Size = (colorVotes["Red"] + colorVotes["Green"] + colorVotes["Violet"] === 0 ? "Big" :
    sizeVotes["Big"] >= sizeVotes["Small"] ? "Big" : "Small") as Size;
  const confidence = totalWeight > 0 ? Math.min(0.97, weightedConf / totalWeight) : 0.5;

  return { color, size, confidence, algorithms: algos, period, timestamp: Date.now() };
}
