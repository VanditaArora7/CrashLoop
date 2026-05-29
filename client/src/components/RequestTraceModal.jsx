import { useMemo } from 'react';
import { X } from 'lucide-react';

export default function RequestTraceModal({ requestId, logs, onClose }) {
  const trace = useMemo(() => {
    if (!requestId) return null;
    // Find all events related to this request
    const events = logs
      .filter(log => {
        if (log.message?.includes(requestId)) return true;
        // Also check raw event data if available
        return false;
      })
      .map((log, idx) => ({
        step: idx + 1,
        time: new Date(log.timestamp).toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit', fractionalSecondDigits: 3 }),
        message: log.message,
        level: log.level
      }));

    return {
      requestId,
      events,
      totalSteps: events.length
    };
  }, [requestId, logs]);

  if (!trace) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div
        className="bg-zinc-950 border border-zinc-800 rounded-xl shadow-2xl w-full max-w-lg mx-4 flex flex-col max-h-[80vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800">
          <div>
            <h3 className="text-sm font-bold text-zinc-100">Request Trace</h3>
            <p className="text-[10px] text-zinc-500 font-mono mt-0.5">{trace.requestId}</p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        {/* Waterfall */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {trace.events.length === 0 ? (
            <div className="text-zinc-500 text-xs text-center py-8">
              No detailed hop data found for this request.<br />
              Logs related to this request will appear here.
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {trace.events.map((event, i) => (
                <div key={i} className="flex items-start gap-3">
                  <div className="flex flex-col items-center gap-1">
                    <div className={`w-6 h-6 rounded-full flex items-center justify-center text-[9px] font-bold ${
                      event.level === 'ERROR' ? 'bg-red-950/50 text-red-400 border border-red-900/40' :
                      event.level === 'WARN' ? 'bg-amber-950/50 text-amber-400 border border-amber-900/40' :
                      'bg-emerald-950/50 text-emerald-400 border border-emerald-900/40'
                    }`}>
                      {event.step}
                    </div>
                    {i < trace.events.length - 1 && (
                      <div className="w-px h-full bg-zinc-800 min-h-[20px]" />
                    )}
                  </div>
                  <div className="flex-1 pb-3">
                    <div className="flex items-center gap-2 mb-0.5">
                      <span className="text-[9px] text-zinc-500 font-mono">{event.time}</span>
                      <span className={`text-[8px] uppercase px-1 rounded bg-zinc-900 border border-zinc-800 ${
                        event.level === 'ERROR' ? 'text-red-400' :
                        event.level === 'WARN' ? 'text-amber-400' :
                        'text-emerald-400'
                      }`}>
                        {event.level}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-300 leading-relaxed">{event.message}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-zinc-800 flex items-center justify-between">
          <span className="text-[10px] text-zinc-500">
            {trace.totalSteps} log entries
          </span>
          <button
            onClick={onClose}
            className="text-[11px] font-semibold text-zinc-300 hover:text-white px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
