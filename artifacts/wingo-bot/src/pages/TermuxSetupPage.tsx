interface Props {
  botUrl: string;
}

export default function TermuxSetupPage({ botUrl }: Props) {
  return (
    <div className="space-y-4">
      <div className="bg-gray-900 border border-yellow-700/50 rounded-xl p-4">
        <p className="text-xs text-yellow-400 font-bold uppercase tracking-wider mb-2">📱 Termux Auto-Fetch Setup</p>
        <p className="text-xs text-gray-400">Keep your result submission automated. Run this on Android Termux to fetch results every 30s.</p>
      </div>

      <div className="bg-gray-900 border border-gray-700 rounded-xl p-4 space-y-3">
        <p className="text-xs font-bold text-white uppercase tracking-wider">Step 1 — Install Termux</p>
        <p className="text-xs text-gray-400">Download from <span className="text-yellow-400">F-Droid</span> (NOT Play Store):</p>
        <code className="block text-xs bg-gray-800 rounded-lg p-2 text-green-400">f-droid.org/packages/com.termux</code>
      </div>

      <div className="bg-gray-900 border border-gray-700 rounded-xl p-4 space-y-3">
        <p className="text-xs font-bold text-white uppercase tracking-wider">Step 2 — Install packages</p>
        <code className="block text-xs bg-gray-800 rounded-lg p-2 text-green-400">pkg update -y && pkg install -y curl termux-api</code>
      </div>

      <div className="bg-gray-900 border border-gray-700 rounded-xl p-4 space-y-3">
        <p className="text-xs font-bold text-white uppercase tracking-wider">Step 3 — Enable Wake Lock</p>
        <code className="block text-xs bg-gray-800 rounded-lg p-2 text-green-400">termux-wake-lock</code>
      </div>

      <div className="bg-gray-900 border border-gray-700 rounded-xl p-4 space-y-3">
        <p className="text-xs font-bold text-white uppercase tracking-wider">Step 4 — Create auto-fetch script</p>
        <code className="block text-xs bg-gray-800 rounded-lg p-2 text-green-400">nano ~/wingo_auto.sh</code>
        <p className="text-xs text-gray-500">Paste the script from your Telegram bot: <span className="text-yellow-400">/script</span></p>
        <p className="text-xs text-gray-500">Set the bot URL to: <span className="text-blue-400 break-all">{botUrl}/api/wingo/result</span></p>
      </div>

      <div className="bg-gray-900 border border-gray-700 rounded-xl p-4 space-y-3">
        <p className="text-xs font-bold text-white uppercase tracking-wider">Step 5 — Run in background</p>
        <code className="block text-xs bg-gray-800 rounded-lg p-2 text-green-400">chmod +x ~/wingo_auto.sh</code>
        <code className="block text-xs bg-gray-800 rounded-lg p-2 text-green-400">nohup bash ~/wingo_auto.sh {'>'} ~/wingo.log 2{'>&'}1 &</code>
        <code className="block text-xs bg-gray-800 rounded-lg p-2 text-green-400">tail -f ~/wingo.log</code>
      </div>

      <div className="bg-gray-900 border border-blue-700/50 rounded-xl p-4">
        <p className="text-xs text-blue-400 font-bold mb-2">Tips</p>
        <ul className="text-xs text-gray-400 space-y-1 list-disc list-inside">
          <li>Disable battery optimization for Termux in Android settings</li>
          <li>Keep Termux session running in background</li>
          <li>Use /chatid in bot to get your Chat ID</li>
          <li>Use /script in bot to get the full bash script</li>
        </ul>
      </div>
    </div>
  );
}
