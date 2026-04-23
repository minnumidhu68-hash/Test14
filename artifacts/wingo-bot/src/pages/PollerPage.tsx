import { useState, useEffect, useRef, useCallback } from "react";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
const API = `${BASE}/api/wingo`;

const TIRANGA_HISTORY = "https://draw.ar-lottery01.com/WinGo/WinGo_30S/GetHistoryIssuePage.json";
const TIRANGA_CURRENT = "https://draw.ar-lottery01.com/WinGo/WinGo_30S.json";
const POLL_MS = 3000;

interface LogLine {
  t: number;
  text: string;
  kind: "info" | "ok" | "err" | "new";
}

function extractResults(obj: unknown, out: { period: string; number: number }[] = []): { period: string; number: number }[] {
  if (!obj || typeof obj !== "object") return out;
  if (Array.isArray(obj)) { for (const v of obj) extractResults(v, out); return out; }
  const o = obj as Record<string, unknown>;
  const periodKey = ["period", "issueNumber", "issue_number", "issue", "periodNumber"].find(k => k in o);
  const numberKey = ["number", "result", "openNumber", "drawNumber"].find(k => k in o);
  if (periodKey && numberKey) {
    const p = String(o[periodKey]);
    const nRaw = o[numberKey];
    const n = typeof nRaw === "number" ? nRaw : parseInt(String(nRaw), 10);
    if (/^\d{15,20}$/.test(p) && !isNaN(n) && n >= 0 && n <= 9) out.push({ period: p, number: n });
  }
  for (const v of Object.values(o)) extractResults(v, out);
  return out;
}

export default function PollerPage() {
  const [running, setRunning] = useState(false);
  const [logs, setLogs] = useState<LogLine[]>([]);
  const [stats, setStats] = useState({ polls: 0, registered: 0, errors: 0, lastPeriod: "—", lastNum: "—" });
  const [wakeLockOn, setWakeLockOn] = useState(false);
  const seenRef = useRef<Set<string>>(new Set());
  const firstPollRef = useRef<boolean>(true);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const intervalRef = useRef<number | null>(null);

  const log = useCallback((text: string, kind: LogLine["kind"] = "info") => {
    setLogs(prev => [{ t: Date.now(), text, kind }, ...prev].slice(0, 80));
  }, []);

  const acquireWakeLock = useCallback(async () => {
    try {
      const lock = await (navigator as any).wakeLock.request("screen");
      wakeLockRef.current = lock;
      setWakeLockOn(true);
      lock.addEventListener("release", () => setWakeLockOn(false));
    } catch (e) { log(`Wake lock failed: ${(e as Error).message}`, "err"); }
  }, [log]);

  const startSilentAudio = useCallback(() => {
    if (audioRef.current) return;
    try {
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const dest = ctx.createMediaStreamDestination();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      gain.gain.value = 0.0001;
      osc.connect(gain).connect(dest);
      osc.start();
      const audio = new Audio();
      audio.srcObject = dest.stream;
      audio.loop = true;
      audio.play().catch(() => {});
      audioRef.current = audio;
    } catch {}
  }, []);

  const pollOnce = useCallback(async () => {
    setStats(s => ({ ...s, polls: s.polls + 1 }));
    const ts = Date.now();
    let payload: unknown = null;
    try {
      const r = await fetch(`${TIRANGA_HISTORY}?ts=${ts}`, { headers: { Accept: "application/json" } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      payload = await r.json();
    } catch {
      try {
        const r2 = await fetch(`${TIRANGA_CURRENT}?ts=${ts}`, { headers: { Accept: "application/json" } });
        if (!r2.ok) throw new Error(`HTTP ${r2.status}`);
        payload = await r2.json();
      } catch (e2) {
        setStats(s => ({ ...s, errors: s.errors + 1 }));
        log(`Fetch failed: ${(e2 as Error).message}`, "err");
        return;
      }
    }

    const results = extractResults(payload);
    if (results.length === 0) { log(`Polled — no parseable results`, "info"); return; }

    if (firstPollRef.current) {
      for (const { period } of results) seenRef.current.add(period);
      firstPollRef.current = false;
      log(`Synced ${results.length} historical periods. Live forwarding starts now.`, "ok");
      return;
    }

    let newCount = 0;
    for (const { period, number } of results) {
      if (seenRef.current.has(period)) continue;
      seenRef.current.add(period);
      try {
        const r = await fetch(`${API}/result-period`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ period, number }),
        });
        const j = await r.json();
        if (j.registered) {
          newCount++;
          setStats(s => ({ ...s, registered: s.registered + 1, lastPeriod: period, lastNum: String(number) }));
          log(`✓ Registered period ${period.slice(-6)} → ${number}`, "new");
        }
      } catch (e) {
        setStats(s => ({ ...s, errors: s.errors + 1 }));
        log(`Forward failed: ${(e as Error).message}`, "err");
      }
    }
    if (newCount === 0) log(`Polled — ${results.length} results, none new`, "info");
  }, [log]);

  const start = useCallback(async () => {
    if (running) return;
    setRunning(true);
    log("Auto-fetcher started", "ok");
    await acquireWakeLock();
    startSilentAudio();
    pollOnce();
    intervalRef.current = window.setInterval(pollOnce, POLL_MS);
  }, [running, acquireWakeLock, startSilentAudio, pollOnce, log]);

  const stop = useCallback(() => {
    setRunning(false);
    firstPollRef.current = true;
    log("Auto-fetcher stopped", "info");
    if (intervalRef.current) { window.clearInterval(intervalRef.current); intervalRef.current = null; }
    if (wakeLockRef.current) { wakeLockRef.current.release().catch(() => {}); wakeLockRef.current = null; setWakeLockOn(false); }
    if (audioRef.current) { audioRef.current.pause(); audioRef.current = null; }
  }, [log]);

  useEffect(() => {
    const onVis = () => { if (document.visibilityState === "visible" && running && !wakeLockRef.current) acquireWakeLock(); };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [running, acquireWakeLock]);

  useEffect(() => () => stop(), [stop]);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4">
      <div className="max-w-2xl mx-auto">
        <h1 className="text-2xl font-bold mb-2">Auto Result Fetcher</h1>
        <p className="text-slate-400 text-sm mb-6">
          Keep this page open in Chrome on your phone. It will poll the Tiranga draw feed every {POLL_MS / 1000}s and forward each new result to the bot automatically.
        </p>
        <div className="grid grid-cols-2 gap-3 mb-6">
          <button onClick={start} disabled={running} className="px-4 py-3 rounded-lg bg-green-600 hover:bg-green-500 disabled:bg-slate-700 disabled:text-slate-400 font-semibold">
            Start
          </button>
          <button onClick={stop} disabled={!running} className="px-4 py-3 rounded-lg bg-red-600 hover:bg-red-500 disabled:bg-slate-700 disabled:text-slate-400 font-semibold">
            Stop
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2 mb-4 text-sm">
          {[
            { label: "Status", value: running ? "Running" : "Idle" },
            { label: "Screen lock", value: wakeLockOn ? "Held" : "Off" },
            { label: "Polls", value: stats.polls },
            { label: "Registered", value: stats.registered },
            { label: "Errors", value: stats.errors },
            { label: "Last #", value: stats.lastNum },
          ].map(({ label, value }) => (
            <div key={label} className="bg-slate-900 border border-slate-800 rounded-lg px-3 py-2">
              <div className="text-xs text-slate-500">{label}</div>
              <div className="text-base font-semibold">{value}</div>
            </div>
          ))}
        </div>
        <div className="text-xs text-slate-400 mb-1">Last period: <span className="font-mono">{stats.lastPeriod}</span></div>
        <div className="bg-slate-900 rounded-lg p-3 max-h-96 overflow-y-auto border border-slate-800">
          <div className="text-xs uppercase tracking-wide text-slate-500 mb-2">Activity log</div>
          {logs.length === 0 && <div className="text-slate-600 text-sm">No activity yet.</div>}
          {logs.map((l, i) => (
            <div key={i} className="text-xs font-mono mb-1 flex gap-2">
              <span className="text-slate-600 shrink-0">{new Date(l.t).toLocaleTimeString()}</span>
              <span className={l.kind === "ok" ? "text-green-400" : l.kind === "err" ? "text-red-400" : l.kind === "new" ? "text-yellow-400" : "text-slate-300"}>{l.text}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
