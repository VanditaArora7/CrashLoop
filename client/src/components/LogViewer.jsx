import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  Terminal, Pause, Play,
  Trash2, Copy, Download, Search, X, Filter,
  Zap, ShieldAlert, Layers, Server,
  RotateCcw, Activity, CheckCircle, Group, List,
  ArrowUp, ArrowDown, Settings2, ChevronUp, ChevronDown
} from 'lucide-react';

const LEVELS = ['INFO', 'WARN', 'ERROR'];

const EVENT_TYPES = [
  { pattern: /Cache HIT/i, type: 'cache_hit', color: 'border-l-sky-400', icon: Zap, iconColor: 'text-sky-400' },
  { pattern: /Cache MISS/i, type: 'cache_miss', color: 'border-l-zinc-500', icon: Zap, iconColor: 'text-zinc-500' },
  { pattern: /Circuit Breaker/i, type: 'cb_state_change', color: 'border-l-orange-500', icon: ShieldAlert, iconColor: 'text-orange-500' },
  { pattern: /Enqueued job|Queue|DLQ|Dead Letter/i, type: 'queue', color: 'border-l-indigo-400', icon: Layers, iconColor: 'text-indigo-400' },
  { pattern: /Node CRASHED/i, type: 'node_crash', color: 'border-l-red-500', icon: Server, iconColor: 'text-red-500' },
  { pattern: /Node REPAIRED/i, type: 'node_repair', color: 'border-l-emerald-500', icon: CheckCircle, iconColor: 'text-emerald-500' },
  { pattern: /Autoscaling/i, type: 'autoscale', color: 'border-l-purple-400', icon: Activity, iconColor: 'text-purple-400' },
  { pattern: /Retrying|Retry/i, type: 'retry', color: 'border-l-amber-500', icon: RotateCcw, iconColor: 'text-amber-500' },
  { pattern: /Starting traffic|Traffic generation|STOPPED/i, type: 'traffic', color: 'border-l-blue-400', icon: Play, iconColor: 'text-blue-400' },
  { pattern: /Scenario|loaded|Topology/i, type: 'scenario', color: 'border-l-cyan-400', icon: Terminal, iconColor: 'text-cyan-400' },
];

function getEventMeta(message) {
  if (!message) return { type: 'log', color: 'border-l-zinc-700', icon: null, iconColor: '' };
  for (const et of EVENT_TYPES) {
    if (et.pattern.test(message)) return et;
  }
  return { type: 'log', color: 'border-l-zinc-700', icon: null, iconColor: '' };
}

function formatRelativeTime(timestamp) {
  const now = Date.now();
  const diff = now - timestamp;
  if (diff < 5000) return 'just now';
  if (diff < 60000) return `${(diff / 1000).toFixed(1)}s ago`;
  if (diff < 3600000) {
    const m = Math.floor(diff / 60000);
    const s = Math.floor((diff % 60000) / 1000);
    return `${m}m ${s}s ago`;
  }
  return new Date(timestamp).toLocaleTimeString([], { hour12: false });
}

function extractRequestIds(message) {
  if (typeof message !== 'string') return [];
  const matches = message.match(/req-\d+-\d+/g);
  return matches || [];
}

function getRequestId(log) {
  if (!log) return null;
  return log.event?.requestId || extractRequestIds(log.message)[0] || null;
}

function HighlightedText({ text, query }) {
  if (!query || typeof text !== 'string') return <>{text}</>;
  const parts = text.split(new RegExp(`(${query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi'));
  return (
    <>
      {parts.map((part, i) =>
        part.toLowerCase() === query.toLowerCase() ? (
          <span key={i} className="bg-amber-500/20 text-amber-300 rounded px-0.5">{part}</span>
        ) : (
          <span key={i}>{part}</span>
        )
      )}
    </>
  );
}

function groupSeverity(logs) {
  if (logs.some(l => l.level === 'ERROR')) return 'ERROR';
  if (logs.some(l => l.level === 'WARN')) return 'WARN';
  return 'INFO';
}

function SliderControl({ value, min, max, step, onCommit, label }) {
  const [local, setLocal] = useState(value);
  useEffect(() => { setLocal(value); }, [value]);
  return (
    <div className="flex items-center gap-2">
      <span className="text-[9px] text-zinc-500 font-bold uppercase tracking-wider shrink-0">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={local}
        onChange={e => setLocal(Number(e.target.value))}
        onPointerUp={() => onCommit?.(local)}
        onKeyUp={() => onCommit?.(local)}
        className="w-20 h-1 accent-blue-500 cursor-pointer"
      />
      <span className="text-[9px] text-zinc-400 font-mono w-6 text-right">{local}</span>
    </div>
  );
}

export default function LogViewer({ logs = [], onTraceRequest, maxLogEntries, onMaxLogEntriesChange, onClearLogs }) {
  const [width, setWidth] = useState(320);
  const [activeFilters, setActiveFilters] = useState(new Set(LEVELS));
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [expandedLogId, setExpandedLogId] = useState(null);
  const [traceRequestId, setTraceRequestId] = useState(null);
  const [isPaused, setIsPaused] = useState(false);
  const [sparkline, setSparkline] = useState(Array(10).fill(0));
  const [copiedAll, setCopiedAll] = useState(false);
  const [copiedLogId, setCopiedLogId] = useState(null);

  // Phase 3 state
  const [groupByRequest, setGroupByRequest] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState(new Set());
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const [newLogsCount, setNewLogsCount] = useState(0);

  const containerRef = useRef(null);
  const logsRef = useRef(logs);
  const searchInputRef = useRef(null);
  const displayItemsRef = useRef([]);
  const expandedLogIdRef = useRef(null);
  const selectedIndexRef = useRef(-1);
  const isNearBottomRef = useRef(true);
  const prevLogCountRef = useRef(0);

  useEffect(() => { logsRef.current = logs; });
  useEffect(() => { expandedLogIdRef.current = expandedLogId; });
  useEffect(() => { selectedIndexRef.current = selectedIndex; });

  // ── Persist state ──
  useEffect(() => {
    try {
      const raw = localStorage.getItem('crashloop:logviewer:state');
      if (raw) {
        const saved = JSON.parse(raw);
        if (typeof saved.searchQuery === 'string') setSearchQuery(saved.searchQuery);
        if (Array.isArray(saved.activeFilters)) setActiveFilters(new Set(saved.activeFilters));
        if (typeof saved.groupByRequest === 'boolean') setGroupByRequest(saved.groupByRequest);
      }
    } catch {}
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      try {
        localStorage.setItem('crashloop:logviewer:state', JSON.stringify({
          searchQuery,
          activeFilters: Array.from(activeFilters),
          groupByRequest
        }));
      } catch {}
    }, 500);
    return () => clearTimeout(t);
  }, [searchQuery, activeFilters, groupByRequest]);

  // Debounce search
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(searchQuery.trim()), 150);
    return () => clearTimeout(t);
  }, [searchQuery]);

  // Reset selection when filters/search change
  useEffect(() => {
    setSelectedIndex(-1);
  }, [debouncedQuery, activeFilters, traceRequestId, groupByRequest]);

  // Throughput sparkline timer
  useEffect(() => {
    const history = Array(10).fill(0);
    let idx = 0;
    const timer = setInterval(() => {
      const prevCount = logsRef.current.length;
      setTimeout(() => {
        const delta = logsRef.current.length - prevCount;
        history[idx] = delta;
        idx = (idx + 1) % 10;
        const max = Math.max(...history, 1);
        setSparkline(history.map(v => (v / max) * 100));
      }, 0);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Filter logic
  const filteredLogs = useMemo(() => logs.filter(log => {
    if (!activeFilters.has(log.level)) return false;
    if (traceRequestId) {
      const msg = log.message || '';
      const eventReqId = log.event?.requestId || '';
      const extractedReqIds = extractRequestIds(msg);
      const matchesTrace = msg.includes(traceRequestId) || eventReqId === traceRequestId || extractedReqIds.includes(traceRequestId);
      if (!matchesTrace) return false;
    }
    if (debouncedQuery) {
      const q = debouncedQuery.toLowerCase();
      const msg = (log.message || '').toLowerCase();
      const eventReqId = (log.event?.requestId || '').toLowerCase();
      const extractedReqIds = extractRequestIds(log.message || '').map(r => r.toLowerCase());
      return (
        msg.includes(q) ||
        (log.level || '').toLowerCase().includes(q) ||
        String(log.timestamp).includes(q) ||
        eventReqId.includes(q) ||
        extractedReqIds.some(rid => rid.includes(q))
      );
    }
    return true;
  }), [logs, traceRequestId, activeFilters, debouncedQuery]);

  // Build display items (grouped or flat)
  const displayItems = useMemo(() => {
    if (!groupByRequest) {
      return filteredLogs.map(log => ({ type: 'log', log, key: log.id }));
    }
    const items = [];
    let currentGroup = null;
    for (const log of filteredLogs) {
      const reqId = getRequestId(log);
      if (reqId && currentGroup && currentGroup.requestId === reqId) {
        currentGroup.logs.push(log);
      } else {
        if (currentGroup) {
          items.push({ type: 'group', requestId: currentGroup.requestId, logs: currentGroup.logs, key: `grp-${currentGroup.requestId}` });
        }
        if (reqId) {
          currentGroup = { requestId: reqId, logs: [log] };
        } else {
          currentGroup = null;
          items.push({ type: 'log', log, key: log.id });
        }
      }
    }
    if (currentGroup) {
      items.push({ type: 'group', requestId: currentGroup.requestId, logs: currentGroup.logs, key: `grp-${currentGroup.requestId}` });
    }
    return items;
  }, [filteredLogs, groupByRequest]);

  useEffect(() => { displayItemsRef.current = displayItems; }, [displayItems]);

  // Match count
  const matchCount = debouncedQuery ? filteredLogs.length : 0;

  // Smart follow-tail scroll
  useEffect(() => {
    if (isPaused) return; // don't auto-scroll when paused
    const delta = logs.length - prevLogCountRef.current;
    prevLogCountRef.current = logs.length;
    if (delta <= 0) return; // no new logs or cleared

    const el = containerRef.current;
    if (!el) return;

    if (isNearBottomRef.current) {
      requestAnimationFrame(() => {
        el.scrollTop = el.scrollHeight;
      });
    } else {
      setNewLogsCount(prev => prev + delta);
    }
  }, [logs.length, isPaused]);

  // Scroll listener to detect if user is near bottom
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onScroll = () => {
      const threshold = 40;
      const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < threshold;
      isNearBottomRef.current = atBottom;
      if (atBottom) setNewLogsCount(0);
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, []);

  // Resize handle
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

  // Log level styling
  function logLevelClass(level) {
    switch (level) {
      case 'ERROR': return 'text-red-400 font-semibold';
      case 'WARN':  return 'text-amber-400 font-medium';
      case 'INFO':  return 'text-emerald-400';
      default:      return 'text-zinc-400';
    }
  }
  function logLevelBg(level) {
    switch (level) {
      case 'ERROR': return 'bg-red-950/40 border-red-900/40';
      case 'WARN':  return 'bg-amber-950/40 border-amber-900/40';
      case 'INFO':  return 'bg-emerald-950/40 border-emerald-900/40';
      default:      return 'bg-zinc-900/50 border-zinc-800';
    }
  }

  // Actions
  const handleClear = useCallback(() => {
    setActiveFilters(new Set(LEVELS));
    setSearchQuery('');
    setDebouncedQuery('');
    setTraceRequestId(null);
    setExpandedGroups(new Set());
    setExpandedLogId(null);
    onClearLogs?.();
  }, [onClearLogs]);

  const handleCopyAll = useCallback(() => {
    const text = logs.map(l => `[${new Date(l.timestamp).toLocaleTimeString()}] [${l.level}] ${l.message}`).join('\n');
    navigator.clipboard.writeText(text).then(() => {
      setCopiedAll(true);
      setTimeout(() => setCopiedAll(false), 1500);
    }).catch(() => {});
  }, [logs]);

  const handleExport = useCallback(() => {
    const blob = new Blob([JSON.stringify(logs, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `crashloop-logs-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [logs]);

  // Toggle filter
  const toggleFilter = (level) => {
    setActiveFilters(prev => {
      const next = new Set(prev);
      if (next.has(level)) {
        next.delete(level);
        if (next.size === 0) return new Set(LEVELS);
      } else {
        next.add(level);
      }
      return next;
    });
  };

  const levelCounts = LEVELS.reduce((acc, lvl) => {
    acc[lvl] = logs.filter(l => l.level === lvl).length;
    return acc;
  }, {});

  // Group toggle
  const toggleGroup = (requestId) => {
    setExpandedGroups(prev => {
      const next = new Set(prev);
      if (next.has(requestId)) next.delete(requestId);
      else next.add(requestId);
      return next;
    });
  };

  // Scroll selected into view
  function scrollToIndex(idx) {
    requestAnimationFrame(() => {
      const el = containerRef.current?.querySelector(`[data-item-index="${idx}"]`);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  }

  // ── Keyboard shortcuts ──
  useEffect(() => {
    const handler = (e) => {
      // Ctrl+F: focus search
      if ((e.ctrlKey || e.metaKey) && e.key === 'f') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }
      // Ctrl+G: clear all
      if ((e.ctrlKey || e.metaKey) && e.key === 'g') {
        e.preventDefault();
        handleClear();
        return;
      }
      // Ignore if typing in input
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable) {
        return;
      }
      // J: down
      if (e.key === 'j' || e.key === 'J') {
        e.preventDefault();
        setSelectedIndex(prev => {
          const next = Math.min(prev + 1, displayItemsRef.current.length - 1);
          scrollToIndex(next);
          return next;
        });
      }
      // K: up
      if (e.key === 'k' || e.key === 'K') {
        e.preventDefault();
        setSelectedIndex(prev => {
          const next = Math.max(prev - 1, 0);
          scrollToIndex(next);
          return next;
        });
      }
      // Enter: toggle expand
      if (e.key === 'Enter') {
        e.preventDefault();
        const idx = selectedIndexRef.current;
        const item = displayItemsRef.current[idx];
        if (!item) return;
        if (item.type === 'log') {
          setExpandedLogId(prev => (item.log.id === prev ? null : item.log.id));
        } else {
          toggleGroup(item.requestId);
        }
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [handleClear]);

  // ── Render helpers ──
  function renderLogRow(log, itemIdx, isInGroup = false) {
    const meta = getEventMeta(log.message);
    const EventIcon = meta.icon;
    const isExpanded = expandedLogId === log.id;
    const reqIds = extractRequestIds(log.message);
    const relTime = formatRelativeTime(log.timestamp);
    const isSelected = selectedIndex === itemIdx;

    return (
      <div
        key={log.id}
        data-item-index={isInGroup ? undefined : itemIdx}
        className={`border-b border-zinc-900/50 pb-1.5 flex flex-col gap-0.5 shrink-0 rounded px-1 -mx-1 transition-colors ${
          meta.color
        } border-l-2 ${isExpanded ? 'bg-zinc-900/60' : 'hover:bg-zinc-900/30'} ${
          isSelected ? 'ring-1 ring-blue-500/40 bg-blue-950/20' : ''
        } ${isInGroup ? 'ml-3' : ''}`}
        onClick={() => {
          if (!isInGroup) setSelectedIndex(itemIdx);
          setExpandedLogId(isExpanded ? null : log.id);
        }}
      >
        {/* Row header */}
        <div className="flex items-start gap-1.5 cursor-pointer">
          {EventIcon && <EventIcon size={10} className={`mt-0.5 shrink-0 ${meta.iconColor}`} />}
          <span
            className="text-zinc-600 text-[9px] select-none tabular-nums shrink-0"
            title={new Date(log.timestamp).toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })}
          >
            {relTime}
          </span>
          <span className={`text-[9px] uppercase px-1 rounded bg-zinc-900 border border-zinc-800/80 select-none shrink-0 ${logLevelClass(log.level)}`}>
            {log.level}
          </span>
          <div className="text-zinc-300 ml-0.5 break-words flex-1">
            <HighlightedText text={log.message} query={debouncedQuery} />
          </div>
        </div>

        {/* Request ID chips */}
        {reqIds.length > 0 && (
          <div className="flex flex-wrap gap-1 ml-4">
            {reqIds.map(reqId => (
              <button
                key={reqId}
                onClick={(e) => {
                  e.stopPropagation();
                  setTraceRequestId(reqId);
                }}
                className={`text-[8px] font-mono px-1 py-0.5 rounded border transition-colors ${
                  traceRequestId === reqId
                    ? 'bg-blue-950/50 border-blue-500/40 text-blue-300'
                    : 'bg-zinc-900/50 border-zinc-800 text-zinc-500 hover:text-blue-400 hover:border-blue-900/40'
                }`}
                title={`Filter logs for ${reqId}`}
              >
                {reqId}
              </button>
            ))}
            {onTraceRequest && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onTraceRequest(reqIds[0]);
                }}
                className="text-[8px] font-mono px-1 py-0.5 rounded border bg-zinc-900/50 border-zinc-800 text-zinc-500 hover:text-emerald-400 hover:border-emerald-900/40 transition-colors"
                title="Open trace waterfall"
              >
                waterfall
              </button>
            )}
          </div>
        )}

        {/* Expanded detail drawer */}
        {isExpanded && (
          <div className="ml-4 mt-1 p-2 rounded-lg bg-zinc-950 border border-zinc-800/80">
            <div className="text-[9px] text-zinc-500 font-mono mb-1">Raw Event Payload</div>
            <pre className="text-[9px] text-zinc-300 font-mono whitespace-pre-wrap break-all overflow-x-auto">
              {JSON.stringify(log.event || { id: log.id, level: log.level, message: log.message, timestamp: log.timestamp }, null, 2)}
            </pre>
            <button
              onClick={(e) => {
                e.stopPropagation();
                navigator.clipboard.writeText(JSON.stringify(log.event || log, null, 2)).then(() => {
                  setCopiedLogId(log.id);
                  setTimeout(() => setCopiedLogId(id => id === log.id ? null : id), 1500);
                }).catch(() => {});
              }}
              className={`mt-1.5 flex items-center gap-1 text-[9px] transition-colors ${
                copiedLogId === log.id ? 'text-emerald-400' : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <Copy size={9} />
              {copiedLogId === log.id ? 'Copied!' : 'Copy JSON'}
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className="h-full border-l border-glassBorder bg-zinc-950 flex flex-col relative shrink-0"
      style={{ width: `${width}px` }}
    >
      {/* Resize handle */}
      <div
        onPointerDown={onResizePointerDown}
        onPointerMove={onResizePointerMove}
        onPointerUp={onResizePointerUp}
        className="absolute top-0 left-0 bottom-0 w-1.5 z-30 cursor-col-resize hover:bg-blue-500/50 active:bg-blue-500 transition-colors duration-100"
      />

      <div className="flex flex-col h-full px-3 pt-4 pb-4 min-w-0">

        {/* Header */}
        <div className="flex items-center gap-2 border-b border-zinc-800 pb-3 mb-3 shrink-0">
          <Terminal size={14} className="text-blue-400" />
          <h2 className="text-xs font-bold text-zinc-300 uppercase tracking-wider select-none">
            Live Log Stream
          </h2>
          <span className="text-[9px] font-mono bg-zinc-900 border border-zinc-800 text-zinc-500 px-1.5 py-0.5 rounded ml-auto select-none">
            {filteredLogs.length} EVENTS
          </span>
        </div>

        {/* Throughput Sparkline */}
        <div className="flex items-center gap-2 mb-3 shrink-0">
          <span className="text-[8px] text-zinc-500 font-bold uppercase tracking-wider shrink-0">Log Rate</span>
          <div className="flex-1 flex items-end gap-0.5 h-6">
            {sparkline.map((h, i) => (
              <div
                key={i}
                className="flex-1 rounded-sm bg-blue-500/60 min-w-[2px] transition-all duration-300"
                style={{ height: `${Math.max(4, h)}%` }}
              />
            ))}
          </div>
        </div>

        {/* Search Bar */}
        <div className="relative mb-3 shrink-0">
          <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-500" />
          <input
            ref={searchInputRef}
            type="text"
            placeholder="Search logs... (Ctrl+F)"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-zinc-900/60 border border-zinc-800 rounded-lg pl-7 pr-7 py-1.5 text-[11px] text-zinc-300 placeholder-zinc-600 focus:outline-none focus:border-blue-500/50 transition-colors"
          />
          {searchQuery && (
            <button
              onClick={() => { setSearchQuery(''); setDebouncedQuery(''); }}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300"
            >
              <X size={12} />
            </button>
          )}
          {debouncedQuery && (
            <span className="absolute right-8 top-1/2 -translate-y-1/2 text-[9px] text-amber-400 font-mono">
              {matchCount} match{matchCount !== 1 ? 'es' : ''}
            </span>
          )}
        </div>

        {/* Filter Bar */}
        <div className="flex items-center gap-1.5 mb-3 shrink-0">
          <Filter size={10} className="text-zinc-500 mr-0.5" />
          {LEVELS.map(level => {
            const isActive = activeFilters.has(level);
            const count = levelCounts[level];
            return (
              <button
                key={level}
                onClick={() => toggleFilter(level)}
                className={`px-2 py-0.5 rounded text-[9px] font-bold uppercase border transition-all duration-150 ${
                  isActive
                    ? `${logLevelBg(level)} ${logLevelClass(level)}`
                    : 'bg-zinc-900/40 border-zinc-800 text-zinc-600 hover:text-zinc-400'
                }`}
              >
                {level} {isActive ? '' : `· ${count}`}
              </button>
            );
          })}
          {traceRequestId && (
            <div className="flex items-center gap-1.5 ml-auto">
              <div className="flex items-center gap-1 px-2 py-0.5 rounded bg-blue-950/40 border border-blue-900/40 text-blue-400 text-[9px] font-mono">
                <span>trace:</span>
                <span className="truncate max-w-[80px]">{traceRequestId}</span>
                <button onClick={() => setTraceRequestId(null)} className="hover:text-blue-200">
                  <X size={10} />
                </button>
              </div>
              <button
                onClick={() => { setTraceRequestId(null); setSearchQuery(''); setDebouncedQuery(''); }}
                className="px-2 py-0.5 rounded text-[9px] font-bold border bg-zinc-900/40 border-zinc-800 text-zinc-500 hover:text-zinc-200 hover:bg-zinc-800/40 transition-all"
                title="Show all logs"
              >
                SHOW ALL
              </button>
            </div>
          )}
        </div>

        {/* Action Toolbar */}
        <div className="flex items-center gap-1.5 mb-2 shrink-0">
          <button
            onClick={() => setIsPaused(p => !p)}
            className={`flex items-center gap-1 px-2 py-1 rounded text-[9px] font-bold border transition-all ${
              isPaused
                ? 'bg-amber-950/40 border-amber-900/40 text-amber-400'
                : 'bg-zinc-900/40 border-zinc-800 text-zinc-400 hover:text-zinc-200'
            }`}
            title={isPaused ? 'Resume log stream' : 'Pause log stream'}
          >
            {isPaused ? <Play size={10} /> : <Pause size={10} />}
            {isPaused ? 'RESUME' : 'PAUSE'}
          </button>
          <button
            onClick={handleClear}
            className="flex items-center gap-1 px-2 py-1 rounded text-[9px] font-bold border bg-zinc-900/40 border-zinc-800 text-zinc-400 hover:text-zinc-200 transition-all"
            title="Clear all filters and logs (Ctrl+G)"
          >
            <Trash2 size={10} />
            CLEAR
          </button>
          <button
            onClick={handleCopyAll}
            className={`flex items-center gap-1 px-2 py-1 rounded text-[9px] font-bold border transition-all ${
              copiedAll
                ? 'bg-emerald-950/40 border-emerald-900/40 text-emerald-400'
                : 'bg-zinc-900/40 border-zinc-800 text-zinc-400 hover:text-zinc-200'
            }`}
            title="Copy all logs to clipboard"
          >
            <Copy size={10} />
            {copiedAll ? 'COPIED!' : 'COPY'}
          </button>
          <button
            onClick={handleExport}
            className="flex items-center gap-1 px-2 py-1 rounded text-[9px] font-bold border bg-zinc-900/40 border-zinc-800 text-zinc-400 hover:text-zinc-200 transition-all"
            title="Export logs as JSON"
          >
            <Download size={10} />
            EXPORT
          </button>

          {/* Group toggle */}
          <button
            onClick={() => {
              setGroupByRequest(p => !p);
              setExpandedGroups(new Set());
            }}
            className={`flex items-center gap-1 px-2 py-1 rounded text-[9px] font-bold border transition-all ${
              groupByRequest
                ? 'bg-indigo-950/40 border-indigo-900/40 text-indigo-400'
                : 'bg-zinc-900/40 border-zinc-800 text-zinc-400 hover:text-zinc-200'
            }`}
            title="Toggle grouping by request ID"
          >
            {groupByRequest ? <Group size={10} /> : <List size={10} />}
            {groupByRequest ? 'GROUPED' : 'GROUP'}
          </button>

          {/* Jump to bottom indicator */}
          {newLogsCount > 0 && (
            <button
              onClick={() => {
                const el = containerRef.current;
                if (el) {
                  el.scrollTop = el.scrollHeight;
                  isNearBottomRef.current = true;
                  setNewLogsCount(0);
                }
              }}
              className="flex items-center gap-1 ml-auto px-2 py-1 rounded text-[9px] font-bold border bg-blue-950/40 border-blue-900/40 text-blue-400 hover:text-blue-300 hover:bg-blue-900/40 transition-all animate-pulse"
              title="Jump to latest logs"
            >
              <ArrowDown size={9} />
              {newLogsCount} NEW
            </button>
          )}
        </div>

        {/* Max entries + shortcuts hint */}
        <div className="flex items-center justify-between gap-2 mb-3 shrink-0">
          <SliderControl
            label="Max"
            value={maxLogEntries}
            min={50}
            max={500}
            step={50}
            onCommit={onMaxLogEntriesChange}
          />
          <div className="flex items-center gap-1.5 text-[8px] text-zinc-600 font-mono select-none">
            <span className="flex items-center gap-0.5"><ArrowUp size={8} /><ArrowDown size={8} /> J/K nav</span>
            <span>·</span>
            <span>Ctrl+G clear</span>
          </div>
        </div>

        {/* Log list */}
        <div
          ref={containerRef}
          className="flex-1 overflow-y-auto flex flex-col gap-1 font-mono text-[10px] leading-relaxed pr-1 min-h-0"
        >
          {displayItems.length === 0 ? (
            <div className="text-zinc-600 italic text-center mt-12 select-none text-xs leading-7">
              {traceRequestId ? (
                <>No logs for trace <span className="text-blue-400 font-mono">{traceRequestId}</span>.<br />
                <button onClick={() => setTraceRequestId(null)} className="text-blue-400 hover:underline mt-1">Show all logs</button></>
              ) : debouncedQuery ? (
                <>No matches for <span className="text-amber-400">"{debouncedQuery}"</span>.<br />Try a different search term.</>
              ) : logs.length > 0 ? (
                <>No matching events.<br />Adjust filters or search.</>
              ) : (
                <>{isPaused ? 'Log stream is paused.' : 'Start a simulation to see logs.'}</>
              )}
            </div>
          ) : (
            displayItems.map((item, idx) => {
              if (item.type === 'log') {
                return renderLogRow(item.log, idx);
              }

              // Group rendering
              const { requestId, logs: groupLogs } = item;
              const isExpanded = expandedGroups.has(requestId);
              const sev = groupSeverity(groupLogs);
              const isSelected = selectedIndex === idx;
              const severityBorder = sev === 'ERROR' ? 'border-l-red-500' : sev === 'WARN' ? 'border-l-amber-500' : 'border-l-emerald-500';

              return (
                <div
                  key={item.key}
                  data-item-index={idx}
                  className={`border-l-2 ${severityBorder} rounded px-1 -mx-1 transition-colors ${
                    isSelected ? 'ring-1 ring-blue-500/40 bg-blue-950/20' : ''
                  }`}
                >
                  {/* Group header */}
                  <div
                    className="flex items-center gap-2 py-1 cursor-pointer hover:bg-zinc-900/40 rounded"
                    onClick={() => {
                      setSelectedIndex(idx);
                      toggleGroup(requestId);
                    }}
                  >
                    <span className="text-zinc-400">
                      {isExpanded ? <ChevronDown size={10} /> : <ChevronUp size={10} />}
                    </span>
                    <span className="text-[9px] font-mono text-zinc-400 truncate flex-1">{requestId}</span>
                    <span className={`text-[8px] font-bold px-1.5 py-0.5 rounded border ${logLevelBg(sev)} ${logLevelClass(sev)}`}>
                      {groupLogs.length}
                    </span>
                    {onTraceRequest && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onTraceRequest(requestId);
                        }}
                        className="text-[8px] font-mono px-1 py-0.5 rounded border bg-zinc-900/50 border-zinc-800 text-zinc-500 hover:text-emerald-400 hover:border-emerald-900/40 transition-colors"
                        title="Open trace waterfall"
                      >
                        waterfall
                      </button>
                    )}
                  </div>

                  {/* Grouped logs */}
                  {isExpanded && (
                    <div className="flex flex-col gap-1 pb-1">
                      {groupLogs.map((log, gIdx) => renderLogRow(log, `${idx}-${gIdx}`, true))}
                    </div>
                  )}
                </div>
              );
            })
          )}
          <div className="h-1 shrink-0" />
        </div>
      </div>
    </div>
  );
}
