import TelegramBot from "node-telegram-bot-api";
import { logger } from "./logger";
import { state, getBetForLevel, advanceLevel, resetLevel, LEVEL_BETS } from "./state";
import type { BetLevel } from "./state";
import { runEnsemble, numberToColor, numberToSize, numberMatchesColor, analyzeStreak } from "./algorithms";
import type { Color, PeriodResult } from "./algorithms";

const PERIOD_MS = 30_000;

export function buildPeriod(d: Date = new Date()): string {
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const secsIntoDay = d.getUTCHours() * 3600 + d.getUTCMinutes() * 60 + d.getUTCSeconds();
  const seq = Math.floor(secsIntoDay / 30) + 1;
  return `${yyyy}${mm}${dd}10001${String(seq).padStart(4, "0")}`;
}

export function getCurrentPeriod(): string {
  return buildPeriod(new Date());
}

export function getPreviousPeriod(): string {
  return buildPeriod(new Date(Date.now() - PERIOD_MS));
}

export function getSecondsUntilNext(): number {
  const now = Date.now();
  const elapsed = now % PERIOD_MS;
  return Math.ceil((PERIOD_MS - elapsed) / 1000);
}

let bot: TelegramBot | null = null;

function colorEmoji(c: string): string {
  if (c === "Red") return "🔴";
  if (c === "Green") return "🟢";
  return "🟣";
}

function sizeEmoji(s: string): string {
  return s === "Big" ? "⬆️ BIG" : "⬇️ SMALL";
}

function outcomeEmoji(o: string): string {
  return o === "win" ? "✅ WIN" : "❌ LOSS";
}

function colorBar(confidence: number): string {
  const filled = Math.round(confidence * 10);
  return "█".repeat(filled) + "░".repeat(10 - filled);
}

function getWinStreak(): string {
  const settled = state.predictions.filter(p => p.outcome);
  if (settled.length === 0) return "0";
  const last = settled[settled.length - 1].outcome!;
  let count = 0;
  for (let i = settled.length - 1; i >= 0; i--) {
    if (settled[i].outcome === last) count++;
    else break;
  }
  return `${count}${last === "win" ? "🔥 WIN" : "💀 LOSS"}`;
}

function levelBar(level: BetLevel): string {
  return ["●", "●", "●", "●"].map((_, i) => i < level ? "●" : "○").join("");
}

function formatStreakInfo(): string {
  const si = analyzeStreak(state.history);
  if (!si) return "";
  const typeLabel = si.type === "post" ? "⚡ POST-STREAK" : si.type === "long" ? "📈 LONG STREAK" : "📉 SHORT STREAK";
  return `\n🔁 *${typeLabel}:* ${colorEmoji(si.color)} ${si.color} × ${si.length}`;
}

function formatPredictionMsg(period: string, color: string, size: string, confidence: number, level: BetLevel): string {
  const secsLeft = getSecondsUntilNext();
  const bet = getBetForLevel(level);
  const si = analyzeStreak(state.history);
  let streakLine = "";
  if (si) {
    const label = si.type === "post" ? "⚡ Post-Streak Reversal" : si.type === "long" ? "📈 Long Streak Flip" : "📉 Short Streak Continue";
    streakLine = `\n🔁 *Streak Signal:* ${label} (${si.color} × ${si.length})`;
  }
  return [
    `╔══════════════════════╗`,
    `  🎯 *WINGO PREDICTION*`,
    `╚══════════════════════╝`,
    ``,
    `📌 *Period:* \`${period}\``,
    `⏱ *Time Left:* ${secsLeft}s`,
    ``,
    `🎨 *Color →* ${colorEmoji(color)} *${color}*`,
    `📏 *Size →* ${sizeEmoji(size)}`,
    ``,
    `📊 *Confidence:* ${(confidence * 100).toFixed(1)}%`,
    `\`${colorBar(confidence)}\``,
    ``,
    `🎚 *Level:* ${levelBar(level)} (Lv ${level}) — Bet ₹${bet}`,
    streakLine,
    ``,
    `💡 _27-Algorithm Ensemble + Streak Engine_`,
  ].join("\n");
}

function formatResultMsg(period: string, number: number, color: string, size: string, outcome: string, profitLoss: number, level: BetLevel): string {
  const pl = profitLoss >= 0 ? `+₹${profitLoss.toFixed(2)}` : `-₹${Math.abs(profitLoss).toFixed(2)}`;
  const settled = state.predictions.filter(p => p.outcome);
  const wins = settled.filter(p => p.outcome === "win").length;
  const winRate = settled.length > 0 ? (wins / settled.length * 100).toFixed(1) : "0.0";
  const nextLevel = outcome === "win" ? 1 : Math.min(4, level + 1) as BetLevel;
  const nextBet = getBetForLevel(nextLevel);
  return [
    `╔══════════════════════╗`,
    `  📢 *RESULT*`,
    `╚══════════════════════╝`,
    ``,
    `📌 *Period:* \`${period}\``,
    `🔢 *Number:* *${number}*`,
    `🎨 *Color:* ${colorEmoji(color)} *${color}*`,
    `📏 *Size:* ${sizeEmoji(size)}`,
    ``,
    `${outcomeEmoji(outcome)}`,
    `💰 *P&L:* \`${pl}\``,
    `💼 *Balance:* ₹${state.balance.toFixed(2)}`,
    `📈 *Win Rate:* ${winRate}% (${wins}/${settled.length})`,
    ``,
    `🎚 *Level:* Lv ${level} → Lv ${nextLevel} | Next Bet: ₹${nextBet}`,
  ].join("\n");
}

function formatStatsMsg(): string {
  const settled = state.predictions.filter(p => p.outcome);
  const wins = settled.filter(p => p.outcome === "win").length;
  const losses = settled.length - wins;
  const winRate = settled.length > 0 ? (wins / settled.length * 100).toFixed(1) : "0.0";
  const totalPL = settled.reduce((a, b) => a + b.profitLoss, 0);
  const streak = getWinStreak();
  const pending = state.predictions.filter(p => !p.outcome).length;
  return [
    `╔══════════════════════╗`,
    `  📊 *BOT STATISTICS*`,
    `╚══════════════════════╝`,
    ``,
    `✅ *Wins:*      ${wins}`,
    `❌ *Losses:*    ${losses}`,
    `⏳ *Pending:*   ${pending}`,
    `📈 *Win Rate:*  ${winRate}%`,
    ``,
    `💰 *Total P&L:* ${totalPL >= 0 ? "+" : ""}₹${totalPL.toFixed(2)}`,
    `💼 *Balance:*   ₹${state.balance.toFixed(2)}`,
    ``,
    `🎚 *Current Level:* Lv ${state.currentLevel} (Bet ₹${getBetForLevel(state.currentLevel)})`,
    `📋 *Level System:* L1=₹${LEVEL_BETS[0]} | L2=₹${LEVEL_BETS[1]} | L3=₹${LEVEL_BETS[2]} | L4=₹${LEVEL_BETS[3]}`,
    ``,
    `🔥 *Streak:*    ${streak}`,
    `🤖 *Status:*    ${state.isRunning ? "🟢 Running" : "🔴 Stopped"}`,
    `📋 *History:*   ${state.history.length} periods`,
    formatStreakInfo(),
  ].join("\n");
}

function formatHistoryMsg(): string {
  const recent = state.predictions.filter(p => p.outcome).slice(-10).reverse();
  if (recent.length === 0) {
    return `📋 *No history yet.*\nSubmit results with /result <number>`;
  }
  const lines = [
    `╔══════════════════════╗`,
    `  📋 *LAST ${recent.length} PREDICTIONS*`,
    `╚══════════════════════╝`,
    ``,
  ];
  for (const rec of recent) {
    const pred = rec.prediction;
    const ce = colorEmoji(pred.color);
    const ae = rec.actual ? colorEmoji(rec.actual.color) : "?";
    const oe = outcomeEmoji(rec.outcome!);
    const pl = rec.profitLoss >= 0 ? `+₹${rec.profitLoss.toFixed(0)}` : `-₹${Math.abs(rec.profitLoss).toFixed(0)}`;
    lines.push(
      `${oe} L${rec.level} P\`${pred.period.slice(-6)}\` ${ce}→${ae} \`${pl}\``
    );
  }
  return lines.join("\n");
}

function formatLevelMsg(): string {
  const level = state.currentLevel;
  return [
    `╔══════════════════════╗`,
    `  🎚 *LEVEL STATUS*`,
    `╚══════════════════════╝`,
    ``,
    `📍 *Current Level:* ${levelBar(level)} Lv ${level}`,
    `💵 *Current Bet:* ₹${getBetForLevel(level)}`,
    ``,
    `*Level Ladder:*`,
    `Lv 1 — ₹${LEVEL_BETS[0]} ${level === 1 ? "← *HERE*" : ""}`,
    `Lv 2 — ₹${LEVEL_BETS[1]} ${level === 2 ? "← *HERE*" : ""}`,
    `Lv 3 — ₹${LEVEL_BETS[2]} ${level === 3 ? "← *HERE*" : ""}`,
    `Lv 4 — ₹${LEVEL_BETS[3]} ${level === 4 ? "← *HERE*" : ""}`,
    ``,
    `ℹ️ _On WIN → reset to Lv1_`,
    `ℹ️ _On LOSS → advance level_`,
    `ℹ️ _Lv4 LOSS → reset to Lv1_`,
  ].join("\n");
}

function formatHelpMsg(): string {
  return [
    `╔══════════════════════╗`,
    `  🤖 *WINGO BOT HELP*`,
    `╚══════════════════════╝`,
    ``,
    `*📡 Subscription*`,
    `/start — Subscribe & receive live predictions`,
    `/stop  — Stop receiving predictions`,
    ``,
    `*🎯 Predictions*`,
    `/predict — Get prediction for current period`,
    `/toggle  — Pause / Resume the prediction engine`,
    ``,
    `*📥 Results*`,
    `/result <0-9> — Submit last period result`,
    `_Example: /result 5_`,
    ``,
    `*📊 Statistics*`,
    `/stats   — Win rate, balance, streak`,
    `/history — Last 10 prediction outcomes`,
    `/level   — Show current bet level status`,
    ``,
    `*⚙️ Settings*`,
    `/setlevel <1-4> — Set bet level manually`,
    `/reset          — Reset all stats & history`,
    `/chatid         — Show your Chat ID`,
    ``,
    `*📱 Termux Auto-Fetch*`,
    `/termux — Step-by-step Termux setup guide`,
    `/script — Get the full auto-fetch bash script`,
    ``,
    `*📈 Level System*`,
    `Lv1=₹${LEVEL_BETS[0]} | Lv2=₹${LEVEL_BETS[1]} | Lv3=₹${LEVEL_BETS[2]} | Lv4=₹${LEVEL_BETS[3]}`,
    `WIN → reset Lv1 | LOSS → advance level`,
    ``,
    `_27-Algorithm Ensemble + Streak Engine 🔬_`,
  ].join("\n");
}

async function broadcastToAll(text: string, opts?: TelegramBot.SendMessageOptions): Promise<void> {
  if (!bot) return;
  for (const chatId of state.subscribedChats) {
    try {
      await bot.sendMessage(chatId, text, { parse_mode: "Markdown", ...opts });
    } catch (err: any) {
      logger.warn({ chatId, err: err.message }, "Failed to send to chat");
      if (err.message?.includes("blocked") || err.message?.includes("not found")) {
        state.subscribedChats.delete(chatId);
      }
    }
  }
}

function resultKeypad(period: string): TelegramBot.InlineKeyboardMarkup {
  const buttons: TelegramBot.InlineKeyboardButton[][] = [
    [0, 1, 2, 3, 4].map(n => ({ text: `${n} ${colorEmoji(numberToColor(n))}`, callback_data: `r:${period}:${n}` })),
    [5, 6, 7, 8, 9].map(n => ({ text: `${n} ${colorEmoji(numberToColor(n))}`, callback_data: `r:${period}:${n}` })),
  ];
  return { inline_keyboard: buttons };
}

function he(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function getTermuxGuide(token: string): string {
  const getIdCmd = `curl -s "https://api.telegram.org/bot${token}/getUpdates" | grep -o '"id":[0-9]*' | head -1`;
  return [
    `╔══════════════════════╗`,
    `  📱 <b>TERMUX AUTO-SETUP</b>`,
    `╚══════════════════════╝`,
    ``,
    `Run this on your phone to auto-fetch lottery results every 30s.`,
    ``,
    `<b>Step 1 — Install Termux</b> (F-Droid):`,
    `f-droid.org/packages/com.termux`,
    ``,
    `<b>Step 2 — Install packages</b>`,
    `<pre>pkg update -y &amp;&amp; pkg install -y curl termux-api</pre>`,
    ``,
    `<b>Step 3 — Enable Wake Lock</b>`,
    `<pre>termux-wake-lock</pre>`,
    ``,
    `<b>Step 4 — Get your Chat ID</b>`,
    `<pre>${he(getIdCmd)}</pre>`,
    `Or send /chatid to this bot.`,
    ``,
    `<b>Step 5 — Create the script</b>`,
    `<pre>nano ~/wingo_auto.sh</pre>`,
    `Paste the script (send /script to get it).`,
    `<pre>chmod +x ~/wingo_auto.sh\nbash ~/wingo_auto.sh</pre>`,
    ``,
    `<b>Step 6 — Run in background</b>`,
    `<pre>nohup bash ~/wingo_auto.sh &gt; ~/wingo.log 2&gt;&amp;1 &amp;\ntail -f ~/wingo.log</pre>`,
  ].join("\n");
}

function getScript(token: string, appUrl: string): string[] {
  const script = `#!/data/data/com.termux/files/usr/bin/bash
# WINGO AUTO-RESULT FETCHER FOR TERMUX
BOT_TOKEN="${token}"
BOT_URL="${appUrl}"
CHAT_ID=""   # <-- paste your Chat ID here
PERIOD=30
RED='\\033[0;31m'; GRN='\\033[0;32m'; YEL='\\033[1;33m'; NC='\\033[0m'
echo -e "\${YEL}===== WINGO AUTO-FETCHER =====\${NC}"
send_tg() {
  [ -z "$CHAT_ID" ] && return
  curl -s -X POST "https://api.telegram.org/bot$BOT_TOKEN/sendMessage" -H "Content-Type: application/json" -d "{\\"chat_id\\":\\"$CHAT_ID\\",\\"text\\":\\"$1\\",\\"parse_mode\\":\\"Markdown\\"}" > /dev/null
}
submit() {
  curl -s -X POST "$BOT_URL/api/wingo/result" -H "Content-Type: application/json" -d "{\\"number\\":$1}" > /dev/null
}
fetch_ar() {
  curl -s -X POST "https://ar-lottery01.com/api/webapi/GetNoaverageEmerdList" -H "Content-Type: application/json" -H "User-Agent: Mozilla/5.0" -H "Origin: https://ar-lottery01.com" -d '{"pageSize":5,"pageNo":1,"typeId":1,"language":0,"action":0}' --max-time 8 2>/dev/null
}
parse_num() { echo "$1" | grep -oP '"number":\\s*"?\\K[0-9]+' | head -1; }
parse_per() { echo "$1" | grep -oP '"issueNumber":\\s*"?\\K[0-9]+' | head -1; }
send_tg "🤖 *Wingo Auto-Fetcher Started!*"
echo -e "\${GRN}Running... Press Ctrl+C to stop\${NC}"
LAST=""; FAILS=0
while true; do
  RESP=$(fetch_ar); NUM=$(parse_num "$RESP"); PER=$(parse_per "$RESP")
  if [ -n "$NUM" ] && [ "$PER" != "$LAST" ]; then
    LAST="$PER"; FAILS=0
    echo -e "\${GRN}OK Result: $NUM (period $PER)\${NC}"
    submit "$NUM"
  elif [ -z "$NUM" ]; then
    FAILS=$((FAILS+1))
    echo -e "\${RED}No result (attempt $FAILS)\${NC}"
    [ $FAILS -eq 5 ] && send_tg "⚠️ Auto-fetch failed 5x. Submit manually." && FAILS=0
  fi
  NOW=$(date +%s); WAIT=$(( PERIOD - (NOW % PERIOD) ))
  sleep "$WAIT"
done`;

  const chunks: string[] = [];
  const lines = script.split("\n");
  let chunk = "```bash\n";
  for (const line of lines) {
    if ((chunk + line + "\n```").length > 4000) {
      chunks.push(chunk + "```");
      chunk = "```bash\n" + line + "\n";
    } else {
      chunk += line + "\n";
    }
  }
  if (chunk.trim().length > 8) chunks.push(chunk + "```");
  return chunks;
}

// ── Win detection: WIN only when BOTH color AND size match ────────────────────

function calcOutcome(predColor: Color, predSize: string, actualNumber: number, betLevel: BetLevel): { win: boolean; profitLoss: number } {
  const betAmount = getBetForLevel(betLevel);
  const actualSize = numberToSize(actualNumber);
  const colorWin = numberMatchesColor(actualNumber, predColor);
  const sizeWin = predSize === actualSize;
  const win = colorWin && sizeWin;
  const profitLoss = win ? betAmount * 1.9 : -betAmount;
  return { win, profitLoss };
}

export async function registerResultByPeriod(period: string, num: number): Promise<boolean> {
  if (state.history.some(h => h.period === period)) return false;
  const color = numberToColor(num);
  const size = numberToSize(num);
  const result: PeriodResult = { period, color, size, number: num };
  state.history.push(result);
  if (state.history.length > 300) state.history = state.history.slice(-300);

  let pending = state.predictions.find(p => !p.outcome && p.prediction.period === period);
  if (!pending) pending = state.predictions.find(p => !p.outcome);

  if (pending) {
    const level = pending.level;
    const { win, profitLoss } = calcOutcome(pending.prediction.color, pending.prediction.size, num, level);
    pending.actual = result;
    pending.outcome = win ? "win" : "loss";
    pending.profitLoss = profitLoss;
    state.balance = Math.max(0, state.balance + profitLoss);
    if (win) {
      resetLevel();
    } else {
      advanceLevel();
    }
    await broadcastToAll(formatResultMsg(period, num, color, size, pending.outcome, profitLoss, level));
  }
  return true;
}

export function registerResult(number: number): void {
  const period = getPreviousPeriod();
  const color = numberToColor(number);
  const size = numberToSize(number);
  const result: PeriodResult = { period, color, size, number };

  state.history.push(result);
  if (state.history.length > 300) state.history = state.history.slice(-300);

  const pending = state.predictions.find(p => !p.outcome && p.prediction.period === period);
  if (pending) {
    const level = pending.level;
    const { win, profitLoss } = calcOutcome(pending.prediction.color, pending.prediction.size, number, level);
    pending.actual = result;
    pending.outcome = win ? "win" : "loss";
    pending.profitLoss = profitLoss;
    state.balance = Math.max(0, state.balance + profitLoss);
    if (win) {
      resetLevel();
    } else {
      advanceLevel();
    }
    broadcastToAll(formatResultMsg(period, number, color, size, pending.outcome, profitLoss, level));
  }

  if (state.isRunning) {
    generateAndBroadcastPrediction();
  }
}

export function generateAndBroadcastPrediction(): void {
  const period = getCurrentPeriod();
  if (period === state.lastPredictionPeriod) return;
  state.lastPredictionPeriod = period;

  const level = state.currentLevel;
  const betAmount = getBetForLevel(level);
  const pred = runEnsemble(state.history, period);
  state.predictions.push({ prediction: pred, betAmount, level, profitLoss: 0, notifiedAt: Date.now() });
  if (state.predictions.length > 500) state.predictions = state.predictions.slice(-500);

  broadcastToAll(formatPredictionMsg(pred.period, pred.color, pred.size, pred.confidence, level));
}

// ── Bot start ─────────────────────────────────────────────────────────────────

export function startBot(): void {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    logger.warn("TELEGRAM_BOT_TOKEN not set — Telegram bot disabled");
    return;
  }

  if (process.env.NODE_ENV !== "production" && process.env.ENABLE_BOT_DEV !== "true") {
    logger.warn("Telegram polling disabled in dev (NODE_ENV != production).");
    return;
  }

  bot = new TelegramBot(token, { polling: true });
  logger.info("Telegram bot started with polling");

  bot.setMyCommands([
    { command: "start",    description: "Subscribe to live predictions" },
    { command: "predict",  description: "Get current period prediction" },
    { command: "result",   description: "Submit result: /result 5 (0-9)" },
    { command: "stats",    description: "Win rate, balance & streak" },
    { command: "history",  description: "Last 10 prediction outcomes" },
    { command: "level",    description: "Show current bet level" },
    { command: "setlevel", description: "Set level manually: /setlevel 2" },
    { command: "toggle",   description: "Pause / Resume prediction engine" },
    { command: "reset",    description: "Reset all stats and history" },
    { command: "chatid",   description: "Show your Chat ID" },
    { command: "termux",   description: "Termux auto-fetch setup guide" },
    { command: "script",   description: "Get the full Termux bash script" },
    { command: "stop",     description: "Unsubscribe from predictions" },
    { command: "help",     description: "Show all commands" },
  ]).then(() => logger.info("Bot commands registered"))
    .catch(e => logger.warn({ e }, "Failed to register bot commands"));

  bot.onText(/\/start/, (msg) => {
    const chatId = msg.chat.id;
    state.subscribedChats.add(chatId);
    const name = msg.from?.first_name ?? "Trader";
    bot!.sendMessage(chatId, [
      `╔══════════════════════╗`,
      `  🤖 *WINGO PREDICTION BOT*`,
      `╚══════════════════════╝`,
      ``,
      `Welcome, *${name}*! 👋`,
      `You are now *subscribed* to live predictions.`,
      ``,
      `📈 *Level System:* L1=₹${LEVEL_BETS[0]} | L2=₹${LEVEL_BETS[1]} | L3=₹${LEVEL_BETS[2]} | L4=₹${LEVEL_BETS[3]}`,
      `WIN → reset Lv1 | LOSS → advance level`,
      ``,
      `Send /help to see all commands.`,
      `_27-Algorithm Ensemble + Streak Engine_`,
    ].join("\n"), { parse_mode: "Markdown" });
  });

  bot.onText(/\/stop/, (msg) => {
    state.subscribedChats.delete(msg.chat.id);
    bot!.sendMessage(msg.chat.id, `⏹️ *Unsubscribed.*\nSend /start to re-subscribe.`, { parse_mode: "Markdown" });
  });

  bot.onText(/\/help/, (msg) => {
    bot!.sendMessage(msg.chat.id, formatHelpMsg(), { parse_mode: "Markdown" });
  });

  bot.onText(/\/predict/, (msg) => {
    const chatId = msg.chat.id;
    state.subscribedChats.add(chatId);
    const period = getCurrentPeriod();
    const level = state.currentLevel;
    const betAmount = getBetForLevel(level);
    const pred = runEnsemble(state.history, period);
    state.lastPredictionPeriod = period;
    state.predictions.push({ prediction: pred, betAmount, level, profitLoss: 0, notifiedAt: Date.now() });
    bot!.sendMessage(chatId, formatPredictionMsg(pred.period, pred.color, pred.size, pred.confidence, level), { parse_mode: "Markdown" });
  });

  bot.onText(/\/result(?:\s+(\d))?/, (msg, match) => {
    const chatId = msg.chat.id;
    const numStr = match?.[1];
    if (!numStr || isNaN(parseInt(numStr))) {
      bot!.sendMessage(chatId, `❌ Usage: \`/result 5\`\nEnter the winning number (0-9)`, { parse_mode: "Markdown" });
      return;
    }
    const num = parseInt(numStr);
    if (num < 0 || num > 9) {
      bot!.sendMessage(chatId, `❌ Number must be between *0-9*`, { parse_mode: "Markdown" });
      return;
    }
    registerResult(num);
    const color = numberToColor(num);
    const size = numberToSize(num);
    bot!.sendMessage(chatId, `✅ Result *${num}* (${colorEmoji(color)} ${color}, ${sizeEmoji(size)}) registered!`, { parse_mode: "Markdown" });
  });

  bot.onText(/\/stats/, (msg) => {
    bot!.sendMessage(msg.chat.id, formatStatsMsg(), { parse_mode: "Markdown" });
  });

  bot.onText(/\/history/, (msg) => {
    bot!.sendMessage(msg.chat.id, formatHistoryMsg(), { parse_mode: "Markdown" });
  });

  bot.onText(/\/level/, (msg) => {
    bot!.sendMessage(msg.chat.id, formatLevelMsg(), { parse_mode: "Markdown" });
  });

  bot.onText(/\/setlevel(?:\s+([1-4]))?/, (msg, match) => {
    const chatId = msg.chat.id;
    const lvlStr = match?.[1];
    if (!lvlStr) {
      bot!.sendMessage(chatId, `❌ Usage: \`/setlevel 2\`\nValid levels: 1-4`, { parse_mode: "Markdown" });
      return;
    }
    const level = parseInt(lvlStr) as BetLevel;
    state.currentLevel = level;
    bot!.sendMessage(chatId, `✅ Bet level set to *Lv ${level}* (₹${getBetForLevel(level)})`, { parse_mode: "Markdown" });
  });

  bot.onText(/\/toggle/, (msg) => {
    state.isRunning = !state.isRunning;
    const status = state.isRunning ? "🟢 *RUNNING*" : "🔴 *PAUSED*";
    bot!.sendMessage(msg.chat.id, `🔄 Prediction engine is now ${status}`, { parse_mode: "Markdown" });
    if (state.isRunning) generateAndBroadcastPrediction();
  });

  bot.onText(/\/reset/, (msg) => {
    state.predictions = [];
    state.history = [];
    state.balance = 1000;
    state.currentLevel = 1;
    state.lastPredictionPeriod = "";
    bot!.sendMessage(msg.chat.id, `🔄 *All data has been reset.*\nBalance: ₹1000 | Level: Lv1`, { parse_mode: "Markdown" });
  });

  bot.onText(/\/chatid/, (msg) => {
    bot!.sendMessage(msg.chat.id, `🆔 Your Chat ID: \`${msg.chat.id}\``, { parse_mode: "Markdown" });
  });

  bot.onText(/\/termux/, (msg) => {
    bot!.sendMessage(msg.chat.id, getTermuxGuide(token), { parse_mode: "HTML" });
  });

  bot.onText(/\/script/, async (msg) => {
    const chatId = msg.chat.id;
    const appUrl = process.env.REPLIT_DEV_DOMAIN
      ? `https://${process.env.REPLIT_DEV_DOMAIN}`
      : "https://your-app.replit.app";
    await bot!.sendMessage(chatId, `📄 <b>Termux Auto-Fetch Script</b>\nCopy into <code>~/wingo_auto.sh</code>`, { parse_mode: "HTML" });
    const parts = getScript(token, appUrl);
    for (const part of parts) {
      await bot!.sendMessage(chatId, `<pre>${he(part.replace(/^```bash\n?/, "").replace(/\n?```$/, ""))}</pre>`, { parse_mode: "HTML" });
    }
    await bot!.sendMessage(chatId, `✅ <b>Script ready!</b>\n<pre>chmod +x ~/wingo_auto.sh\nbash ~/wingo_auto.sh</pre>`, { parse_mode: "HTML" });
  });

  bot.on("callback_query", async (query) => {
    if (!bot || !query.data) return;
    const chatId = query.message?.chat.id;
    const messageId = query.message?.message_id;
    const m = query.data.match(/^r:(\d+):(\d)$/);
    if (!m || !chatId) { bot.answerCallbackQuery(query.id, { text: "Invalid button" }); return; }
    const period = m[1];
    const num = parseInt(m[2], 10);
    const color = numberToColor(num);
    const size = numberToSize(num);
    const alreadyRegistered = state.history.some(h => h.period === period);
    if (!alreadyRegistered) {
      const result: PeriodResult = { period, color, size, number: num };
      state.history.push(result);
      if (state.history.length > 300) state.history = state.history.slice(-300);
      const pending = state.predictions.find(p => !p.outcome && p.prediction.period === period);
      if (pending) {
        const level = pending.level;
        const { win, profitLoss } = calcOutcome(pending.prediction.color, pending.prediction.size, color, size);
        pending.actual = result;
        pending.outcome = win ? "win" : "loss";
        pending.profitLoss = profitLoss;
        state.balance = Math.max(0, state.balance + profitLoss);
        if (win) resetLevel(); else advanceLevel();
        await broadcastToAll(formatResultMsg(period, num, color, size, pending.outcome, profitLoss, level));
      }
    }
    await bot.answerCallbackQuery(query.id, { text: `✓ Result ${num} (${color}, ${size}) saved` });
    if (messageId) {
      try {
        await bot.editMessageText(
          `✅ *Period* \`${period}\` *registered:* ${num} ${colorEmoji(color)} ${color} • ${sizeEmoji(size)}`,
          { chat_id: chatId, message_id: messageId, parse_mode: "Markdown" }
        );
      } catch { }
    }
  });

  bot.on("polling_error", (err) => {
    logger.error({ err: err.message }, "Telegram polling error");
  });

  setInterval(() => {
    if (!state.isRunning) return;
    const secsLeft = getSecondsUntilNext();
    if (secsLeft >= 27 && secsLeft <= 28) {
      generateAndBroadcastPrediction();
    }
  }, 500);

  logger.info("Telegram bot scheduler started");
}
