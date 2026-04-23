import { useState, useEffect, useRef, useCallback } from "react";
import { numberToColor, numberToSize } from "@/lib/algorithms";
import type { Color, Size } from "@/lib/algorithms";
import TermuxSetupPage from "./TermuxSetupPage";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
const API = `${BASE}/api/wingo`;

const LEVEL_BETS = [3, 11, 25, 61];

const COLOR_BG: Record<Color, string> = {
  Red: "bg-red-500", Green: "bg-green-500", Violet: "bg-purple-500",
};
const COLOR_TEXT: Record<Color, string> = {
  Red: "text-red-400", Green: "text-green-400", Violet: "text-purple-400",
};
const COLOR_BORDER: Record<Color, string> = {
  Red: "border-red-500", Green: "border-green-500", Violet: "border-purple-500",
};

interface StreakInfo {
  color: Color;
  length: number;
  type: "short" | "long" | "post";
}

interface PredRec {
  prediction: { color: Color; size: Size; confidence: number; period: string };
  actual?: { color: Color; size: Size; number: number; period: string };
  outcome?: "win" | "loss";
  betAmount: number;
  level: number;
  profitLoss: number;
}

interface BotState {
  isRunning: boolean;
  balance: number;
  currentLevel: number;
  betAmount: number;
  levelBets: number[];
  wins: number;
  losses: number;
  winRate: number;
  totalPL: number;
  currentPeriod: string;
  secondsLeft: number;
  subscribedChats: number;
  predictions: PredRec[];
  history: { number: number; color: Color; size: Size; period: string }[];
  streakInfo: StreakInfo | null;
}

export default function WingoBotPage() {
  const [botState, setBotState] = useState<BotState | null>(null);
  const [manualNum, setManualNum] = useState("");
  const [tab, setTab] = useState<"dashboard" | "history" | "algorithms" | "termux">("dashboard");
  const [submitting, setSubmitting] = useState(false);
  const [wakeLock, setWakeLock] = useState(false);
  const [lastPred, setLastPred] = useState<PredRec | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);

  const fetchState = useCallback(async () => {
    try {
      const r = await fetch(`${API}/state`);
      if (!r.ok) return;
      const data: BotState = await r.json();
      setBotState(data);
      const preds = data.predictions.filter(p => p.outcome);
      if (preds.length > 0) setLastPred(preds[preds.length - 1]);
    } catch {}
  }, []);

  useEffect(() => {
    fetchState();
    const iv = setInterval(fetchState, 1000);
    return () => clearInterval(iv);
  }, [fetchState]);

  const requestWakeLock = useCallback(async () => {
    try {
      if ("wakeLock" in navigator) {
        wakeLockRef.current = await (navigator as any).wakeLock.request("screen");
        setWakeLock(true);
        wakeLockRef.current!.addEventListener("release", () => setWakeLock(false));
      }
    } catch {}
  }, []);

  useEffect(() => {
    requestWakeLock();
    const onVisible = () => { if (document.visibilityState === "visible") requestWakeLock(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [requestWakeLock]);

  const submitResult = async (num: number) => {
    if (num < 0 || num > 9) return;
    setSubmitting(true);
    try {
      await fetch(`${API}/result`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ number: num }),
      });
      setManualNum("");
      await fetchState();
    } finally { setSubmitting(false); }
  };

  const setLevel = async (level: number) => {
    await fetch(`${API}/setlevel`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ level }),
    });
    fetchState();
  };

  const toggleBot = async () => {
    await fetch(`${API}/toggle`, { method: "POST" });
    fetchState();
  };

  const resetAll = async () => {
    if (!confirm("Reset all data?")) return;
    await fetch(`${API}/reset`, { method: "POST" });
    fetchState();
  };

  const s = botState;
  const timerPct = s ? (s.secondsLeft / 30) * 100 : 100;
  const isUrgent = s ? s.secondsLeft <= 5 : false;
  const pending = s?.predictions.findLast(p => !p.outcome);

  const streakLabel = s?.streakInfo
    ? s.streakInfo.type === "post" ? "POST-STREAK REVERSAL"
      : s.streakInfo.type === "long" ? "LONG STREAK FLIP"
      : "SHORT STREAK CONTINUE"
    : null;

  const levelColors = ["bg-gray-700", "bg-yellow-600", "bg-orange-500", "bg-red-500"];

  return (
    <div className="min-h-screen bg-gray-950 text-white font-mono overflow-x-hidden">
      <div className="max-w-2xl mx-auto px-3 py-4">

        {/* Header */}
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-xl font-bold text-yellow-400 tracking-widest">WINGO BOT</h1>
            <p className="text-xs text-gray-500">27-Algorithm + Streak Engine</p>
          </div>
          <div className="flex items-center gap-2">
            {wakeLock && (
              <span className="text-xs bg-green-900/50 border border-green-700 text-green-400 px-2 py-1 rounded-full animate-pulse">WAKE ON</span>
            )}
            {s && (
              <span className={`text-xs px-2 py-1 rounded-full border ${s.subscribedChats > 0 ? "bg-blue-900/50 border-blue-700 text-blue-400" : "bg-gray-800 border-gray-700 text-gray-500"}`}>
                TG: {s.subscribedChats}
              </span>
            )}
            <button
              onClick={toggleBot}
              className={`text-xs px-3 py-1.5 rounded-lg font-bold border transition-all ${
                s?.isRunning
                  ? "bg-red-900/50 border-red-700 text-red-400 hover:bg-red-800/60"
                  : "bg-green-900/50 border-green-700 text-green-400 hover:bg-green-800/60"
              }`}
            >
              {s?.isRunning ? "STOP" : "START"}
            </button>
          </div>
        </div>

        {/* Level indicator */}
        {s && (
          <div className="bg-gray-900 border border-gray-700 rounded-2xl p-3 mb-4">
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs text-gray-500 uppercase tracking-wider">Bet Level</p>
              <p className="text-xs text-yellow-400 font-bold">Lv {s.currentLevel} — ₹{s.betAmount}</p>
            </div>
            <div className="flex gap-1.5">
              {[1, 2, 3, 4].map(lv => (
                <button
                  key={lv}
                  onClick={() => setLevel(lv)}
                  className={`flex-1 py-2 text-xs font-bold rounded-lg border-2 transition-all ${
                    s.currentLevel === lv
                      ? `${levelColors[lv - 1]} border-transparent text-white`
                      : "bg-gray-800 border-gray-600 text-gray-500 hover:border-gray-400"
                  }`}
                >
                  L{lv}<br />
                  <span className="text-xs">₹{LEVEL_BETS[lv - 1]}</span>
                </button>
              ))}
            </div>
            <p className="text-xs text-gray-600 mt-2 text-center">WIN → reset Lv1 | LOSS → advance level</p>
          </div>
        )}

        {/* Streak Info */}
        {s?.streakInfo && (
          <div className="bg-gray-900 border border-purple-700/50 rounded-xl p-3 mb-4">
            <div className="flex items-center justify-between">
              <span className="text-xs text-purple-400 font-bold">{streakLabel}</span>
              <div className="flex items-center gap-2">
                <span className={`text-xs font-bold ${COLOR_TEXT[s.streakInfo.color]}`}>{s.streakInfo.color}</span>
                <span className="text-xs text-gray-500">x{s.streakInfo.length}</span>
              </div>
            </div>
          </div>
        )}

        {/* Timer + Period */}
        <div className="bg-gray-900 border border-gray-700 rounded-2xl p-4 mb-4">
          <div className="flex items-center justify-between mb-3">
            <div>
              <p className="text-xs text-gray-500 uppercase tracking-wider">Current Period</p>
              <p className="text-2xl font-bold text-white tabular-nums">{s?.currentPeriod ?? "—"}</p>
            </div>
            <div className="text-right">
              <p className="text-xs text-gray-500 uppercase tracking-wider">Next in</p>
              <p className={`text-4xl font-bold tabular-nums ${isUrgent ? "text-red-400 animate-pulse" : "text-yellow-400"}`}>
                {s ? String(s.secondsLeft).padStart(2, "0") : "--"}s
              </p>
            </div>
          </div>
          <div className="w-full bg-gray-800 rounded-full h-2.5 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${isUrgent ? "bg-red-500" : "bg-yellow-400"}`}
              style={{ width: `${timerPct}%` }}
            />
          </div>
        </div>

        {/* Prediction */}
        {pending && (
          <div className={`bg-gray-900 border-2 ${COLOR_BORDER[pending.prediction.color]} rounded-2xl p-4 mb-4 shadow-lg`}>
            <div className="flex items-center justify-between mb-3">
              <div>
                <p className="text-xs text-gray-500 uppercase tracking-wider">Predicting Period</p>
                <p className="text-lg font-bold text-gray-300 tabular-nums">{pending.prediction.period}</p>
                <p className="text-xs text-yellow-500 mt-0.5">Level {pending.level} — Bet ₹{pending.betAmount}</p>
              </div>
              <div className="text-right">
                <p className="text-xs text-gray-500 mb-1">Confidence</p>
                <p className="text-2xl font-bold text-yellow-400">
                  {(pending.prediction.confidence * 100).toFixed(1)}%
                </p>
              </div>
            </div>
            <div className="flex gap-3">
              <div className={`flex-1 ${COLOR_BG[pending.prediction.color]} rounded-xl py-4 flex flex-col items-center`}>
                <p className="text-xs text-white/70 uppercase tracking-wider mb-1">Color</p>
                <p className="text-2xl font-black text-white">{pending.prediction.color}</p>
              </div>
              <div className="flex-1 bg-blue-600 rounded-xl py-4 flex flex-col items-center">
                <p className="text-xs text-white/70 uppercase tracking-wider mb-1">Size</p>
                <p className="text-2xl font-black text-white">{pending.prediction.size}</p>
              </div>
            </div>
            <div className="mt-3 w-full bg-gray-800 rounded-full h-1.5">
              <div
                className={`h-full rounded-full ${COLOR_BG[pending.prediction.color]}`}
                style={{ width: `${pending.prediction.confidence * 100}%` }}
              />
            </div>
          </div>
        )}

        {/* Last result outcome */}
        {lastPred?.outcome && (
          <div className={`rounded-xl p-3 mb-4 border text-center ${lastPred.outcome === "win" ? "bg-green-900/30 border-green-700" : "bg-red-900/30 border-red-700"}`}>
            <span className={`text-sm font-bold ${lastPred.outcome === "win" ? "text-green-400" : "text-red-400"}`}>
              {lastPred.outcome === "win" ? "WIN" : "LOSS"}
              {" — Lv"}{lastPred.level}
              {" — "}
              {lastPred.profitLoss >= 0 ? "+" : ""}₹{lastPred.profitLoss.toFixed(2)}
            </span>
          </div>
        )}

        {/* Tabs */}
        <div className="grid grid-cols-4 bg-gray-900 border border-gray-700 rounded-xl p-1 mb-4 gap-1">
          {(["dashboard", "history", "algorithms", "termux"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`py-2 text-xs font-bold uppercase tracking-wider rounded-lg transition-all ${tab === t ? "bg-yellow-400 text-gray-900" : "text-gray-500 hover:text-gray-300"}`}
            >
              {t === "termux" ? "Setup" : t}
            </button>
          ))}
        </div>

        {/* Dashboard */}
        {tab === "dashboard" && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-gray-900 border border-gray-700 rounded-xl p-3">
                <p className="text-xs text-gray-500 mb-1">Balance</p>
                <p className="text-xl font-bold text-green-400">₹{s?.balance.toFixed(2) ?? "—"}</p>
              </div>
              <div className="bg-gray-900 border border-gray-700 rounded-xl p-3">
                <p className="text-xs text-gray-500 mb-1">Total P&amp;L</p>
                <p className={`text-xl font-bold ${(s?.totalPL ?? 0) >= 0 ? "text-green-400" : "text-red-400"}`}>
                  {(s?.totalPL ?? 0) >= 0 ? "+" : ""}₹{(s?.totalPL ?? 0).toFixed(2)}
                </p>
              </div>
              <div className="bg-gray-900 border border-gray-700 rounded-xl p-3">
                <p className="text-xs text-gray-500 mb-1">Win Rate</p>
                <p className={`text-xl font-bold ${(s?.winRate ?? 0) >= 0.5 ? "text-green-400" : "text-red-400"}`}>
                  {((s?.winRate ?? 0) * 100).toFixed(1)}%
                </p>
              </div>
              <div className="bg-gray-900 border border-gray-700 rounded-xl p-3">
                <p className="text-xs text-gray-500 mb-1">W / L</p>
                <p className="text-xl font-bold text-yellow-400">{s?.wins ?? 0}W / {s?.losses ?? 0}L</p>
              </div>
            </div>

            {/* Manual Result Entry */}
            <div className="bg-gray-900 border border-gray-700 rounded-xl p-4">
              <p className="text-xs text-gray-500 uppercase tracking-wider mb-3">Enter Result Number (0–9)</p>
              <div className="grid grid-cols-5 gap-2 mb-3">
                {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => {
                  const isMixed0 = n === 0;
                  const isMixed5 = n === 5;
                  const col = numberToColor(n);
                  const mixedClass = isMixed0
                    ? "bg-gradient-to-r from-red-500 to-purple-500"
                    : isMixed5
                    ? "bg-gradient-to-r from-green-500 to-purple-500"
                    : COLOR_BG[col];
                  return (
                    <button
                      key={n}
                      disabled={submitting}
                      onClick={() => submitResult(n)}
                      className={`py-3 font-bold text-lg rounded-lg border-2 border-transparent transition-all hover:scale-105 active:scale-95 ${mixedClass} text-white disabled:opacity-50`}
                    >
                      {n}
                    </button>
                  );
                })}
              </div>
              <div className="flex gap-2">
                <input
                  type="number"
                  min={0} max={9}
                  value={manualNum}
                  onChange={e => setManualNum(e.target.value)}
                  placeholder="Or type number..."
                  className="flex-1 bg-gray-800 border border-gray-600 text-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-yellow-500"
                />
                <button
                  disabled={submitting}
                  onClick={() => submitResult(parseInt(manualNum))}
                  className="px-4 py-2 bg-yellow-400 text-gray-900 font-bold rounded-lg text-sm hover:bg-yellow-300 transition-all disabled:opacity-50"
                >
                  Submit
                </button>
              </div>
              <p className="text-xs text-gray-600 mt-2">WIN = color + size both match | LOSS = advance level</p>
            </div>

            {/* Color reference */}
            <div className="bg-gray-900 border border-gray-700 rounded-xl p-4">
              <p className="text-xs text-gray-500 uppercase tracking-wider mb-3">Color Reference</p>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { label: "1,3,7,9 → Green", dot: "bg-green-500" },
                  { label: "2,4,6,8 → Red", dot: "bg-red-500" },
                  { label: "0 → Red + Violet", dot: "bg-gradient-to-r from-red-500 to-purple-500" },
                  { label: "5 → Green + Violet", dot: "bg-gradient-to-r from-green-500 to-purple-500" },
                ].map(item => (
                  <div key={item.label} className="flex items-center gap-2 bg-gray-800 rounded-lg p-2">
                    <div className={`w-4 h-4 rounded-full shrink-0 ${item.dot}`} />
                    <span className="text-xs text-gray-400">{item.label}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Telegram commands */}
            <div className="bg-gray-900 border border-blue-800/60 rounded-xl p-4">
              <p className="text-xs text-blue-400 uppercase tracking-wider mb-2">Telegram Bot Commands</p>
              <div className="grid grid-cols-2 gap-1.5 text-xs text-gray-400">
                <div><span className="text-yellow-400">/start</span> — Subscribe</div>
                <div><span className="text-yellow-400">/predict</span> — Get prediction</div>
                <div><span className="text-yellow-400">/result 5</span> — Submit result</div>
                <div><span className="text-yellow-400">/stats</span> — Stats</div>
                <div><span className="text-yellow-400">/history</span> — Last 10 outcomes</div>
                <div><span className="text-yellow-400">/level</span> — Level status</div>
                <div><span className="text-yellow-400">/setlevel 2</span> — Set level</div>
                <div><span className="text-yellow-400">/toggle</span> — Pause/Resume</div>
                <div><span className="text-yellow-400">/reset</span> — Reset all</div>
                <div><span className="text-yellow-400">/chatid</span> — Your Chat ID</div>
                <div><span className="text-yellow-400">/termux</span> — Termux guide</div>
                <div><span className="text-yellow-400">/script</span> — Bash script</div>
                <div><span className="text-yellow-400">/stop</span> — Unsubscribe</div>
                <div><span className="text-yellow-400">/help</span> — All commands</div>
              </div>
            </div>

            <button
              onClick={() => setTab("termux")}
              className="w-full py-3 bg-yellow-900/30 border border-yellow-700/60 text-yellow-400 text-xs font-bold rounded-xl hover:bg-yellow-900/50 transition-all"
            >
              Termux Auto-Fetch Setup
            </button>

            <button
              onClick={resetAll}
              className="w-full py-3 bg-gray-800 border border-red-900 text-red-400 text-xs font-bold rounded-xl hover:bg-red-900/30 transition-all"
            >
              RESET ALL DATA
            </button>
          </div>
        )}

        {/* History Tab */}
        {tab === "history" && (
          <div className="space-y-2">
            <p className="text-xs text-gray-500 mb-3">Last {Math.min(s?.predictions.length ?? 0, 50)} predictions</p>
            {(s?.predictions ?? []).slice(-50).reverse().map((rec, i) => {
              const pred = rec.prediction;
              const isPending = !rec.outcome;
              const isWin = rec.outcome === "win";
              return (
                <div
                  key={i}
                  className={`bg-gray-900 border rounded-xl p-3 ${isPending ? "border-yellow-700/50" : isWin ? "border-green-700/50" : "border-red-700/50"}`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${isPending ? "bg-yellow-900/50 text-yellow-400" : isWin ? "bg-green-900/50 text-green-400" : "bg-red-900/50 text-red-400"}`}>
                        {isPending ? "PENDING" : isWin ? "WIN" : "LOSS"}
                      </span>
                      <span className="text-xs text-gray-600">Lv{rec.level}</span>
                      <span className="text-xs text-gray-500">Period {pred.period.slice(-6)}</span>
                    </div>
                    {!isPending && (
                      <span className={`text-sm font-bold ${rec.profitLoss >= 0 ? "text-green-400" : "text-red-400"}`}>
                        {rec.profitLoss >= 0 ? "+" : ""}₹{rec.profitLoss.toFixed(2)}
                      </span>
                    )}
                  </div>
                  <div className="flex gap-3 mt-2 text-xs">
                    <span className="text-gray-500">Pred:</span>
                    <span className={`font-bold ${COLOR_TEXT[pred.color]}`}>{pred.color}</span>
                    <span className="text-blue-400">{pred.size}</span>
                    {rec.actual && (
                      <>
                        <span className="text-gray-500">Actual:</span>
                        <span className={`font-bold ${COLOR_TEXT[rec.actual.color]}`}>{rec.actual.color}</span>
                        <span className="text-blue-400">{rec.actual.size}</span>
                        <span className="text-gray-400">({rec.actual.number})</span>
                      </>
                    )}
                  </div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="flex-1 bg-gray-800 rounded-full h-1">
                      <div className={`h-full rounded-full ${COLOR_BG[pred.color]}`} style={{ width: `${pred.confidence * 100}%` }} />
                    </div>
                    <span className="text-xs text-gray-500">{(pred.confidence * 100).toFixed(0)}%</span>
                  </div>
                </div>
              );
            })}
            {(!s?.predictions.length) && (
              <div className="text-center py-12 text-gray-600">
                <p>No predictions yet</p>
                <p className="text-xs mt-1">Message your Telegram bot /start to begin</p>
              </div>
            )}
          </div>
        )}

        {/* Algorithms Tab */}
        {tab === "algorithms" && (
          <div className="space-y-2">
            <div className="bg-gray-900 border border-yellow-700/50 rounded-xl p-3 mb-3">
              <p className="text-xs text-yellow-400 font-bold">27-Algorithm Ensemble + Streak Engine</p>
              <p className="text-xs text-gray-500 mt-1">All algorithms vote with weighted confidence. Streak signals (Post/Long/Short) get priority weighting.</p>
            </div>
            {(s?.predictions.slice(-1)[0]?.prediction as any)?.algorithms ? (
              (s!.predictions.slice(-1)[0].prediction as any).algorithms.map((algo: any, i: number) => (
                <div key={i} className="bg-gray-900 border border-gray-700 rounded-xl p-3">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-bold text-yellow-400">{algo.name}</span>
                    <span className="text-xs text-gray-500">w:{algo.weight?.toFixed(1)}</span>
                  </div>
                  {algo.color ? (
                    <div className="flex items-center gap-3">
                      <span className={`text-xs font-bold ${COLOR_TEXT[algo.color as Color]}`}>{algo.color}</span>
                      <span className="text-xs text-blue-400">{algo.size}</span>
                      <div className="flex-1 bg-gray-800 rounded-full h-1">
                        <div className={`h-full rounded-full ${COLOR_BG[algo.color as Color]}`} style={{ width: `${algo.confidence * 100}%` }} />
                      </div>
                      <span className="text-xs text-gray-500">{(algo.confidence * 100).toFixed(0)}%</span>
                    </div>
                  ) : (
                    <p className="text-xs text-gray-600">Need more history...</p>
                  )}
                </div>
              ))
            ) : (
              <div className="text-center py-12 text-gray-600">
                <p>No prediction data yet</p>
                <p className="text-xs mt-1">Message /predict to your Telegram bot</p>
              </div>
            )}
          </div>
        )}

        {/* Termux Setup Tab */}
        {tab === "termux" && (
          <TermuxSetupPage botUrl={typeof window !== "undefined" ? window.location.origin : ""} />
        )}

      </div>
    </div>
  );
}
