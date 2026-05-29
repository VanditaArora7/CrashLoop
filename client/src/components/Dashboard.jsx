import { useMemo } from 'react';
import { 
  ResponsiveContainer, 
  LineChart, 
  Line, 
  XAxis, 
  YAxis, 
  Tooltip, 
  CartesianGrid 
} from 'recharts';
import {
  Activity,
  Clock,
  AlertTriangle,
  Zap,
  Layers,
  TrendingUp
} from 'lucide-react';

export default function Dashboard({ metrics }) {
  const {
    requestsPerSec = 0,
    successPerSec = 0,
    failuresPerSec = 0,
    retries = 0,
    avgLatency = 0,
    p95Latency = 0,
    p99Latency = 0,
    cacheHitRatio = 0,
    queueDepth = 0,
    dlqDepth = 0,
    activeNodes = 0,
    totalNodes = 0,
    history = []
  } = metrics || {};

  // Formats historical timestamp for charts — memoized to prevent re-render churn
  const chartData = useMemo(() =>
    history.map(item => ({
      ...item,
      time: new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    })),
    [history]
  );

  const failureRate = requestsPerSec > 0 ? ((failuresPerSec / requestsPerSec) * 100).toFixed(1) : '0.0';

  return (
    <div className="w-full h-80 border-t border-glassBorder bg-zinc-950/70 p-5 flex flex-col md:flex-row gap-5 backdrop-blur-md">
      {/* Real-time counters list */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 w-full md:w-1/3 shrink-0">
        {/* Throughput CARD */}
        <div className="p-3 rounded-xl border border-glassBorder bg-zinc-900/30 flex flex-col justify-between">
          <div className="flex items-center justify-between text-zinc-500">
            <span className="text-[10px] font-bold tracking-wider uppercase">Throughput</span>
            <Activity size={14} className="text-emerald-400" />
          </div>
          <div className="mt-2">
            <span className="text-xl font-bold font-mono text-zinc-100">{requestsPerSec}</span>
            <span className="text-[10px] text-zinc-400 font-medium ml-1">req/s</span>
          </div>
          <div className="text-[9px] text-zinc-500 font-mono mt-1">
            Success: <span className="text-emerald-400">{successPerSec}s</span>
          </div>
        </div>

        {/* Latency CARD */}
        <div className="p-3 rounded-xl border border-glassBorder bg-zinc-900/30 flex flex-col justify-between">
          <div className="flex items-center justify-between text-zinc-500">
            <span className="text-[10px] font-bold tracking-wider uppercase">Avg Latency</span>
            <Clock size={14} className="text-blue-400" />
          </div>
          <div className="mt-2">
            <span className="text-xl font-bold font-mono text-zinc-100">{avgLatency}</span>
            <span className="text-[10px] text-zinc-400 font-medium ml-1">ms</span>
          </div>
          <div className="text-[9px] text-zinc-500 font-mono mt-1">
            Cluster: <span className="text-blue-400">{activeNodes}/{totalNodes} nodes</span>
          </div>
        </div>

        {/* Failure Rate CARD */}
        <div className="p-3 rounded-xl border border-glassBorder bg-zinc-900/30 flex flex-col justify-between">
          <div className="flex items-center justify-between text-zinc-500">
            <span className="text-[10px] font-bold tracking-wider uppercase">Failures</span>
            <AlertTriangle size={14} className={failuresPerSec > 0 ? 'text-red-400' : 'text-zinc-500'} />
          </div>
          <div className="mt-2">
            <span className={`text-xl font-bold font-mono ${failuresPerSec > 0 ? 'text-red-400' : 'text-zinc-100'}`}>
              {failuresPerSec}
            </span>
            <span className="text-[10px] text-zinc-400 font-medium ml-1">req/s</span>
          </div>
          <div className="text-[9px] text-zinc-500 font-mono mt-1">
            Rate: <span className={failuresPerSec > 0 ? 'text-red-400' : 'text-zinc-400'}>{failureRate}%</span>
          </div>
        </div>

        {/* Cache hit CARD */}
        <div className="p-3 rounded-xl border border-glassBorder bg-zinc-900/30 flex flex-col justify-between">
          <div className="flex items-center justify-between text-zinc-500">
            <span className="text-[10px] font-bold tracking-wider uppercase">Cache Hit</span>
            <Zap size={14} className="text-amber-400" />
          </div>
          <div className="mt-2">
            <span className="text-xl font-bold font-mono text-zinc-100">{Math.round(cacheHitRatio * 100)}</span>
            <span className="text-[10px] text-zinc-400 font-medium ml-1">%</span>
          </div>
          <div className="text-[9px] text-zinc-500 font-mono mt-1">
            Retries: <span className="text-amber-500">{retries}</span>
          </div>
        </div>

        {/* Queue depth CARD */}
        <div className="p-3 rounded-xl border border-glassBorder bg-zinc-900/30 flex flex-col justify-between">
          <div className="flex items-center justify-between text-zinc-500">
            <span className="text-[10px] font-bold tracking-wider uppercase">Queue Depth</span>
            <Layers size={14} className="text-purple-400" />
          </div>
          <div className="mt-2">
            <span className={`text-xl font-bold font-mono ${queueDepth > 0 ? 'text-amber-400' : 'text-zinc-100'}`}>
              {queueDepth}
            </span>
            <span className="text-[10px] text-zinc-400 font-medium ml-1">jobs</span>
          </div>
          <div className="text-[9px] text-zinc-500 font-mono mt-1">
            DLQ Size: <span className={dlqDepth > 0 ? 'text-red-400 font-bold' : 'text-zinc-500'}>{dlqDepth}</span>
          </div>
        </div>

        {/* P95 Latency CARD */}
        <div className="p-3 rounded-xl border border-glassBorder bg-zinc-900/30 flex flex-col justify-between">
          <div className="flex items-center justify-between text-zinc-500">
            <span className="text-[10px] font-bold tracking-wider uppercase">P95 Latency</span>
            <TrendingUp size={14} className="text-indigo-400" />
          </div>
          <div className="mt-2">
            <span className="text-xl font-bold font-mono text-zinc-100">{p95Latency}</span>
            <span className="text-[10px] text-zinc-400 font-medium ml-1">ms</span>
          </div>
          <div className="text-[9px] text-zinc-500 font-mono mt-1">
            P99: <span className="text-indigo-400">{p99Latency}ms</span>
          </div>
        </div>
      </div>

      {/* Chart Visualizations */}
      <div className="flex-1 flex gap-5 min-w-0">
        {/* Throughput Chart */}
        <div className="flex-1 flex flex-col min-w-0 bg-zinc-950/40 border border-zinc-900 p-3 rounded-xl">
          <h4 className="text-[10px] font-bold text-zinc-500 tracking-wider uppercase mb-2">Throughput Trend (Requests vs Failures)</h4>
          <div className="flex-1 min-h-0">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 5, right: 5, left: -25, bottom: 0 }}>
                <CartesianGrid stroke="#18181b" vertical={false} />
                <XAxis dataKey="time" hide />
                <YAxis stroke="#52525b" fontSize={9} fontClassName="font-mono" />
                <Tooltip
                  contentStyle={{ background: '#09090b', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '8px', fontSize: '10px' }}
                  labelClassName="text-zinc-400 font-mono"
                />
                <Line type="monotone" dataKey="requestsPerSec" stroke="#10b981" strokeWidth={1.5} dot={false} name="Requests/s" />
                <Line type="monotone" dataKey="failuresPerSec" stroke="#ef4444" strokeWidth={1.5} dot={false} name="Failures/s" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Latency Chart */}
        <div className="flex-1 flex flex-col min-w-0 bg-zinc-950/40 border border-zinc-900 p-3 rounded-xl">
          <h4 className="text-[10px] font-bold text-zinc-500 tracking-wider uppercase mb-2">Average Cluster Latency (ms)</h4>
          <div className="flex-1 min-h-0">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 5, right: 5, left: -25, bottom: 0 }}>
                <CartesianGrid stroke="#18181b" vertical={false} />
                <XAxis dataKey="time" hide />
                <YAxis stroke="#52525b" fontSize={9} fontClassName="font-mono" />
                <Tooltip
                  contentStyle={{ background: '#09090b', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '8px', fontSize: '10px' }}
                  labelClassName="text-zinc-400 font-mono"
                />
                <Line type="monotone" dataKey="avgLatency" stroke="#3b82f6" strokeWidth={1.5} dot={false} name="Latency (ms)" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
