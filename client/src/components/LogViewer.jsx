import { useState, useEffect, useRef } from 'react';
import { Terminal, ChevronUp, ChevronDown, Pause } from 'lucide-react';

export default function LogViewer({ logs = [] }) {
  const [width, setWidth] = useState(320);
  const [snapToBottom, setSnapToBottom] = useState(false);
  const [pilotDir, setPilotDir] = useState('idle'); // 'up' | 'idle' | 'down'
  const [speed, setSpeed] = useState(80);

  const containerRef = useRef(null);
  const intervalRef = useRef(null);
  const speedRef = useRef(80);

  // Keep speedRef current without re-running any interval effect
  speedRef.current = speed;

  // ── Imperative interval helpers (StrictMode-safe: no useEffect) ───────────
  function stopPilot() {
    if (intervalRef.current !== null) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }

  function startPilot(dir) {
    stopPilot();
    if (dir === 'idle') return;
    intervalRef.current = setInterval(() => {
      const el = containerRef.current;
      if (!el) return;
      const step = speedRef.current * (30 / 1000);
      if (dir === 'down') {
        el.scrollTop = Math.min(el.scrollTop + step, el.scrollHeight - el.clientHeight);
      } else {
        el.scrollTop = Math.max(el.scrollTop - step, 0);
      }
    }, 30);
  }

  function handlePilotClick(dir) {
    setPilotDir(dir);
    if (dir !== 'idle') setSnapToBottom(false);
    startPilot(dir);
  }

  function handleSnapToggle() {
    const next = !snapToBottom;
    setSnapToBottom(next);
    if (next) {
      handlePilotClick('idle');
      const el = containerRef.current;
      if (el) el.scrollTop = el.scrollHeight;
    }
  }

  // Cleanup on unmount
  useEffect(() => () => stopPilot(), []); // eslint-disable-line react-hooks/exhaustive-deps

  // Snap to bottom when new logs arrive
  useEffect(() => {
    if (!snapToBottom) return;
    const el = containerRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [logs, snapToBottom]);

  // ── Resize handle using Pointer Capture API (StrictMode-safe) ─────────────
  // Pointer capture locks ALL pointer events to this element until pointerup —
  // no window listeners needed, no StrictMode double-fire issues.
  function onResizePointerDown(e) {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function onResizePointerMove(e) {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const newWidth = window.innerWidth - e.clientX;
    if (newWidth >= 200 && newWidth <= 800) setWidth(newWidth);
  }

  function onResizePointerUp(e) {
    e.currentTarget.releasePointerCapture(e.pointerId);
  }

  // ── Log level styling ──────────────────────────────────────────────────────
  function logLevelClass(level) {
    switch (level) {
      case 'ERROR': return 'text-red-400 font-semibold';
      case 'WARN':  return 'text-amber-400 font-medium';
      case 'INFO':  return 'text-emerald-400';
      default:      return 'text-zinc-400';
    }
  }

  return (
    <div
      className="h-full border-l border-glassBorder bg-zinc-950 flex flex-col relative shrink-0"
      style={{ width: `${width}px` }}
    >
      {/* ── Resize handle (Pointer Capture — no window listeners) ─────────── */}
      <div
        onPointerDown={onResizePointerDown}
        onPointerMove={onResizePointerMove}
        onPointerUp={onResizePointerUp}
        className="absolute top-0 left-0 bottom-0 w-1.5 z-30 cursor-col-resize hover:bg-blue-500/50 active:bg-blue-500 transition-colors duration-100"
      />

      {/* ── Inner layout ─────────────────────────────────────────────────── */}
      <div className="flex flex-col h-full px-3 pt-4 pb-4 min-w-0">

        {/* Header */}
        <div className="flex items-center gap-2 border-b border-zinc-800 pb-3 mb-3 shrink-0">
          <Terminal size={14} className="text-blue-400" />
          <h2 className="text-xs font-bold text-zinc-300 uppercase tracking-wider select-none">
            Live Log Stream
          </h2>
          <span className="text-[9px] font-mono bg-zinc-900 border border-zinc-800 text-zinc-500 px-1.5 py-0.5 rounded ml-auto select-none">
            {logs.length} EVENTS
          </span>
        </div>

        {/* ── Controls ─────────────────────────────────────────────────────── */}
        {/* stopPropagation on the whole panel prevents any accidental bubbling */}
        <div
          className="bg-zinc-900/60 border border-zinc-800 rounded-xl p-2.5 mb-3 shrink-0 flex flex-col gap-2.5 select-none"
          onMouseDown={(e) => e.stopPropagation()}
        >
          {/* Snap to bottom toggle */}
          <div className="flex items-center justify-between">
            <span className="text-[9px] text-zinc-500 font-bold uppercase tracking-wider flex items-center gap-1.5">
              <span className={`w-1.5 h-1.5 rounded-full transition-colors ${snapToBottom ? 'bg-emerald-400 animate-pulse' : 'bg-zinc-600'}`} />
              Snap to Bottom
            </span>
            <button
              onMouseDown={(e) => e.stopPropagation()}
              onClick={handleSnapToggle}
              className={`text-[9px] font-bold px-2.5 py-0.5 rounded border uppercase tracking-wide transition-all duration-150 ${
                snapToBottom
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                  : 'bg-zinc-800 border-zinc-700 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {snapToBottom ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="border-t border-zinc-800" />

          {/* Auto-pilot direction */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-[8px] text-zinc-500 font-bold uppercase tracking-wider shrink-0">Auto-Pilot</span>
            <div className="flex rounded-lg border border-zinc-800 overflow-hidden bg-zinc-950 shrink-0">
              {[
                { dir: 'up',   label: 'UP',    icon: <ChevronUp size={9} />,    border: true  },
                { dir: 'idle', label: 'PAUSE', icon: <Pause size={9} />,         border: true  },
                { dir: 'down', label: 'DOWN',  icon: <ChevronDown size={9} />,  border: false },
              ].map(({ dir, label, icon, border }) => (
                <button
                  key={dir}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={() => handlePilotClick(dir)}
                  className={`flex items-center gap-0.5 px-2 py-1 text-[9px] font-bold transition-all duration-100 ${
                    border ? 'border-r border-zinc-800' : ''
                  } ${
                    pilotDir === dir
                      ? dir === 'idle'
                        ? 'bg-zinc-700 text-white'
                        : 'bg-blue-600/30 text-blue-300'
                      : 'text-zinc-500 hover:text-zinc-200 hover:bg-zinc-900'
                  }`}
                >
                  {icon}
                  <span className="ml-0.5">{label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Speed slider — only usable during auto-pilot */}
          <div className="flex items-center gap-2">
            <span className="text-[8px] text-zinc-500 font-mono shrink-0">SPD</span>
            <input
              type="range"
              min="10"
              max="400"
              step="10"
              value={speed}
              disabled={pilotDir === 'idle'}
              onMouseDown={(e) => e.stopPropagation()}
              onPointerDown={(e) => e.stopPropagation()}
              onChange={(e) => setSpeed(Number(e.target.value))}
              className={`flex-1 h-1 accent-blue-500 cursor-pointer transition-opacity duration-150 ${
                pilotDir === 'idle' ? 'opacity-25 cursor-not-allowed' : 'opacity-100'
              }`}
            />
            <span className={`text-[8px] font-mono w-12 text-right shrink-0 transition-colors ${
              pilotDir !== 'idle' ? 'text-blue-400' : 'text-zinc-600'
            }`}>
              {speed}px/s
            </span>
          </div>
        </div>

        {/* ── Log list ─────────────────────────────────────────────────────── */}
        <div
          ref={containerRef}
          className="flex-1 overflow-y-auto flex flex-col gap-1.5 font-mono text-[10px] leading-relaxed pr-1 min-h-0"
        >
          {logs.length === 0 ? (
            <div className="text-zinc-600 italic text-center mt-12 select-none text-xs leading-7">
              No events yet.<br />Start a simulation to see logs.
            </div>
          ) : (
            logs.map((log) => (
              <div key={log.id} className="border-b border-zinc-900/50 pb-1.5 flex flex-col gap-0.5 shrink-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-zinc-600 text-[9px] select-none tabular-nums">
                    {new Date(log.timestamp).toLocaleTimeString([], { hour12: false })}
                  </span>
                  <span className={`text-[9px] uppercase px-1 rounded bg-zinc-900 border border-zinc-800/80 select-none ${logLevelClass(log.level)}`}>
                    {log.level}
                  </span>
                </div>
                <div className="text-zinc-300 ml-0.5 break-words">{log.message}</div>
              </div>
            ))
          )}
          <div className="h-1 shrink-0" />
        </div>
      </div>
    </div>
  );
}
