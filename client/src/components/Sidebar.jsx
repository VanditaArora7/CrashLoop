import React, { useState, useEffect } from 'react';
import { 
  Globe, 
  Shuffle, 
  Server, 
  Database, 
  Zap, 
  Layers, 
  HelpCircle,
  Award,
  Activity,
  AlertTriangle,
  Flame,
  Clock
} from 'lucide-react';

const NODE_TYPES = [
  {
    type: 'cdn',
    label: 'CDN Edge',
    description: 'Caches static resources and offloads traffic.',
    icon: Globe,
    color: 'text-indigo-400 border-indigo-500/20 bg-indigo-500/5'
  },
  {
    type: 'load-balancer',
    label: 'Load Balancer',
    description: 'Distributes traffic using custom strategies.',
    icon: Shuffle,
    color: 'text-sky-400 border-sky-500/20 bg-sky-500/5'
  },
  {
    type: 'api',
    label: 'API Server',
    description: 'Processes business logic and manages connections.',
    icon: Server,
    color: 'text-purple-400 border-purple-500/20 bg-purple-500/5'
  },
  {
    type: 'cache',
    label: 'Redis Cache',
    description: 'Ultra-fast in-memory key-value cache layer.',
    icon: Zap,
    color: 'text-emerald-400 border-emerald-500/20 bg-emerald-500/5'
  },
  {
    type: 'database',
    label: 'PostgreSQL DB',
    description: 'Persistent storage node for structured records.',
    icon: Database,
    color: 'text-pink-400 border-pink-500/20 bg-pink-500/5'
  },
  {
    type: 'queue',
    label: 'Message Queue',
    description: 'Redis list-backed buffer for asynchronous jobs.',
    icon: Layers,
    color: 'text-amber-400 border-amber-500/20 bg-amber-500/5'
  }
];

export default function Sidebar({ currentScenario, telemetry = { nodes: [], circuitBreakers: [] }, lbRequestsLog = [], metrics = {} }) {
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(timer);
  }, []);

  const onDragStart = (event, nodeType, label) => {
    event.dataTransfer.setData('application/reactflow', JSON.stringify({ type: nodeType, label }));
    event.dataTransfer.effectAllowed = 'move';
  };

  const renderScenarioGuide = () => {
    const safeTelemetry = telemetry || { nodes: [], circuitBreakers: [] };
    const safeNodes = safeTelemetry.nodes || [];
    const safeCbs = safeTelemetry.circuitBreakers || [];

    switch (currentScenario) {
      case 'load-balancing': {
        const apiNodes = safeNodes.filter(n => n.type === 'api');
        const sortedApiNodes = [...apiNodes].sort((a, b) => a.label.localeCompare(b.label));
        const totalApiReqs = sortedApiNodes.reduce((sum, n) => sum + (n.requestsHandled || 0), 0);

        return (
          <div className="mb-5 p-4 rounded-xl border border-sky-500/20 bg-sky-500/5 text-[11px] text-zinc-300 leading-relaxed animate-in fade-in duration-300">
            <div className="font-bold text-sky-400 mb-1 flex items-center gap-1">
              <Award size={12} />
              <span>⚖️ Load Balancing Guide</span>
            </div>
            <p className="text-zinc-400">
              Observe how the Load Balancer routes client requests to Server-1, Server-2, and Server-3.
            </p>
            <ul className="list-disc list-inside mt-2 flex flex-col gap-1 text-[10px] text-zinc-400 font-mono">
              <li>Click <strong className="text-zinc-200">Load Balancer</strong> to change strategies.</li>
              <li>Crash servers to check failover distribution.</li>
            </ul>

            {/* Dynamic Telemetry Panel */}
            <div className="mt-3.5 border-t border-zinc-800/80 pt-3">
              <div className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                <Activity size={10} className="text-sky-400 animate-pulse" />
                <span>Backend Replication Telemetry</span>
              </div>
              
              <div className="flex flex-col gap-2">
                {sortedApiNodes.map(node => {
                  const share = totalApiReqs > 0 ? Math.round(((node.requestsHandled || 0) / totalApiReqs) * 100) : 0;
                  const isCrashed = node.status === 'failed';
                  
                  return (
                    <div key={node.id} className="bg-zinc-950/40 border border-zinc-900 rounded-lg p-2 flex flex-col gap-1">
                      <div className="flex justify-between items-center">
                        <span className="font-semibold text-zinc-200">{node.label}</span>
                        <span className={`text-[8px] px-1.5 py-0.5 rounded font-bold uppercase font-mono ${
                          isCrashed 
                            ? 'bg-red-950/50 text-red-400 border border-red-900/40' 
                            : 'bg-emerald-950/50 text-emerald-400 border border-emerald-900/40'
                        }`}>
                          {isCrashed ? 'Crashed' : 'Active'}
                        </span>
                      </div>
                      
                      {!isCrashed && (
                        <div className="flex flex-col gap-1">
                          <div className="flex justify-between text-[9px] text-zinc-400 font-mono">
                            <span>Requests: {node.requestsHandled || 0}</span>
                            <span>Share: {share}%</span>
                          </div>
                          <div className="w-full bg-zinc-900 rounded-full h-1 overflow-hidden">
                            <div 
                              className="bg-sky-500 h-1 transition-all duration-300" 
                              style={{ width: `${share}%` }}
                            ></div>
                          </div>
                          <div className="text-[9px] text-zinc-500 font-mono">
                            Active Connections: <span className="text-zinc-300">{node.activeConnections || 0}</span>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {lbRequestsLog.length > 0 && (
                <div className="mt-3.5 border-t border-zinc-800/80 pt-2.5">
                  <div className="text-[9px] font-bold text-zinc-500 uppercase tracking-wider mb-1.5">Live Traffic Hop Sequence</div>
                  <div className="flex flex-col gap-1 font-mono text-[9px]">
                    {lbRequestsLog.map((log) => (
                      <div key={log.id} className="flex justify-between items-center text-zinc-400 py-0.5 border-b border-zinc-900/50 last:border-0">
                        <span className="text-zinc-500">{log.id}</span>
                        <div className="flex items-center gap-1">
                          <span className="text-sky-400 font-semibold">LB-1</span>
                          <span>➔</span>
                          <span className="text-indigo-400 font-semibold">
                            {log.apiId === 'api-1' ? 'Server-1' : log.apiId === 'api-2' ? 'Server-2' : 'Server-3'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      }
      case 'circuit-breaker': {
        const cb = safeCbs.find(c => c.apiId === 'api-1' && c.dependencyId === 'db-1');
        const state = cb ? cb.state : 'CLOSED';
        const failCount = cb ? cb.consecutiveFailures : 0;
        const threshold = cb ? cb.failureThreshold : 3;

        // Calculate cooldown remaining if OPEN
        let cooldownRemaining = 0;
        if (cb && cb.state === 'OPEN') {
          const elapsed = now - (cb.lastStateChange || 0);
          cooldownRemaining = Math.max(0, (cb.cooldownPeriod || 5000) - elapsed);
        }

        const streakIndicators = [];
        for (let i = 0; i < threshold; i++) {
          streakIndicators.push(
            <span 
              key={i} 
              className={`w-3.5 h-3.5 rounded border flex items-center justify-center text-[9px] font-bold transition-all ${
                i < failCount 
                  ? 'bg-red-950/40 border-red-500/50 text-red-400 shadow-[0_0_5px_rgba(239,68,68,0.2)]' 
                  : 'bg-zinc-900/50 border-zinc-800 text-zinc-600'
              }`}
            >
              {i < failCount ? '✗' : '✓'}
            </span>
          );
        }

        return (
          <div className="mb-5 p-4 rounded-xl border border-orange-500/20 bg-orange-500/5 text-[11px] text-zinc-300 leading-relaxed animate-in fade-in duration-300">
            <div className="font-bold text-orange-400 mb-1 flex items-center gap-1">
              <Award size={12} />
              <span>🛡️ Circuit Breaker Guide</span>
            </div>
            <p className="text-zinc-400">
              The PostgreSQL DB is degraded with a 70% failure rate and 120ms latency. Observe consecutive errors trip the circuit breaker on Server-1.
            </p>

            {/* Dynamic Telemetry Panel */}
            <div className="mt-3.5 border-t border-zinc-800/80 pt-3">
              <div className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                <Activity size={10} className="text-orange-400 animate-pulse" />
                <span>Link Breaker (Server-1 ➔ DB)</span>
              </div>

              <div className="bg-zinc-950/40 border border-zinc-900 rounded-lg p-2.5 flex flex-col gap-2.5">
                <div className="flex justify-between items-center">
                  <span className="text-zinc-400 font-mono text-[9px]">Breaker State:</span>
                  <span className={`text-[9px] px-2 py-0.5 rounded font-bold uppercase font-mono ${
                    state === 'OPEN' 
                      ? 'bg-red-950/50 text-red-400 border border-red-900/40 animate-pulse' 
                      : state === 'HALF_OPEN'
                      ? 'bg-yellow-950/50 text-yellow-400 border border-yellow-900/40'
                      : 'bg-emerald-950/50 text-emerald-400 border border-emerald-900/40'
                  }`}>
                    {state}
                  </span>
                </div>

                <div className="flex justify-between items-center">
                  <span className="text-zinc-400 font-mono text-[9px]">Streak ({failCount}/{threshold}):</span>
                  <div className="flex gap-1.5">{streakIndicators}</div>
                </div>

                {state === 'OPEN' && (
                  <div className="bg-red-950/20 border border-red-900/30 rounded p-2 flex flex-col gap-1">
                    <div className="flex items-center gap-1.5 text-red-400 text-[10px] font-semibold">
                      <Clock size={10} className="animate-spin" />
                      <span>Cooldown Active</span>
                    </div>
                    <div className="text-[9px] text-zinc-400 font-mono mt-0.5">
                      Probing DB in: <span className="text-red-400 font-bold">{(cooldownRemaining / 1000).toFixed(1)}s</span>
                    </div>
                  </div>
                )}

                {state === 'HALF_OPEN' && (
                  <div className="bg-yellow-950/20 border border-yellow-900/30 rounded p-2 text-yellow-400 text-[9px] font-mono leading-normal">
                    ⚠️ Sending test probe. A single DB query success will CLOSE breaker; a failure will re-trip to OPEN.
                  </div>
                )}

                {state === 'CLOSED' && (
                  <div className="text-[9px] text-zinc-500 font-mono">
                    ℹ️ Breaker is closed. Direct database requests are flowing normally.
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      }
      case 'message-queue': {
        const queueNode = safeNodes.find(n => n.type === 'queue');
        const queueDepth = queueNode ? (queueNode.queueDepth !== undefined ? queueNode.queueDepth : 0) : (metrics.queueDepth || 0);
        const dlqDepth = queueNode ? (queueNode.dlqDepth !== undefined ? queueNode.dlqDepth : 0) : (metrics.dlqDepth || 0);
        const reqRate = metrics.requestsPerSec || 0;
        
        let congestionState = 'IDLE';
        let congestionColor = 'text-emerald-400 bg-emerald-950/50 border border-emerald-900/40';
        
        if (queueDepth > 30) {
          congestionState = 'CONGESTED';
          congestionColor = 'text-red-400 bg-red-950/50 border border-red-900/40 animate-pulse';
        } else if (queueDepth > 10) {
          congestionState = 'BUFFERING';
          congestionColor = 'text-yellow-400 bg-yellow-950/50 border border-yellow-900/40';
        } else if (queueDepth > 0) {
          congestionState = 'PROCESSING';
          congestionColor = 'text-sky-400 bg-sky-950/50 border border-sky-900/40';
        }

        const progressPercent = Math.min(100, (queueDepth / 50) * 100);

        return (
          <div className="mb-5 p-4 rounded-xl border border-amber-500/20 bg-amber-500/5 text-[11px] text-zinc-300 leading-relaxed animate-in fade-in duration-300">
            <div className="font-bold text-amber-400 mb-1 flex items-center gap-1">
              <Award size={12} />
              <span>📥 Message Queue Guide</span>
            </div>
            <p className="text-zinc-400">
              Client requests are enqueued and buffered to a Message Queue. Increase Request Rate to 40+ req/s to see queue depth backup.
            </p>

            {/* Dynamic Telemetry Panel */}
            <div className="mt-3.5 border-t border-zinc-800/80 pt-3">
              <div className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                <Activity size={10} className="text-amber-400 animate-pulse" />
                <span>Queue Telemetry (Redis List)</span>
              </div>

              <div className="bg-zinc-950/40 border border-zinc-900 rounded-lg p-2.5 flex flex-col gap-2">
                <div className="flex justify-between items-center">
                  <span className="text-zinc-400 font-mono text-[9px]">Status:</span>
                  <span className={`text-[8px] px-1.5 py-0.5 rounded font-bold uppercase font-mono ${congestionColor}`}>
                    {congestionState}
                  </span>
                </div>

                <div className="flex justify-between items-center">
                  <span className="text-zinc-400 font-mono text-[9px]">Queue Depth:</span>
                  <span className="font-mono font-bold text-zinc-200">{queueDepth} jobs</span>
                </div>

                <div className="w-full bg-zinc-900 rounded-full h-1.5 overflow-hidden">
                  <div 
                    className={`h-1.5 transition-all duration-300 ${
                      queueDepth > 30 ? 'bg-red-500' : queueDepth > 10 ? 'bg-yellow-500' : 'bg-emerald-500'
                    }`} 
                    style={{ width: `${progressPercent}%` }}
                  ></div>
                </div>

                <div className="flex justify-between items-center text-[9px] text-zinc-500 font-mono mt-0.5">
                  <span>Capacity: 50 max</span>
                  <span>{Math.round(progressPercent)}% filled</span>
                </div>

                <div className="flex justify-between items-center border-t border-zinc-900 pt-2 mt-1">
                  <span className="text-zinc-400 font-mono text-[9px]">Dead Letter (DLQ):</span>
                  <span className={`font-mono font-semibold ${dlqDepth > 0 ? 'text-red-400 animate-pulse' : 'text-zinc-500'}`}>
                    {dlqDepth} jobs
                  </span>
                </div>

                <div className="mt-2 bg-zinc-900/40 border border-zinc-900 rounded p-2 text-[9px] text-zinc-400 font-mono flex flex-col gap-1 leading-normal">
                  <div>📥 Enqueue Rate: <span className="text-zinc-200 font-bold">{reqRate} req/s</span></div>
                  <div>⚙️ Dequeue Rate: <span className="text-zinc-200 font-bold">5.0 jobs/s</span></div>
                  
                  {reqRate > 5 ? (
                    <div className="text-red-400/90 mt-1 flex items-start gap-1 font-semibold leading-tight">
                      <AlertTriangle size={10} className="shrink-0 mt-0.5" />
                      <span>Ingest ({reqRate} r/s) exceeds worker rate (5/s). Buffering active!</span>
                    </div>
                  ) : (
                    <div className="text-emerald-400/90 mt-1 leading-tight">
                      ✓ Queue is stable (ingest is below worker capacity).
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      }
      default:
        return (
          <div className="mb-5 p-4 rounded-xl border border-glassBorder bg-zinc-900/30 text-[11px] text-zinc-400 leading-relaxed">
            <div className="font-semibold text-zinc-300 mb-1 flex items-center gap-1">
              <Award size={12} className="text-indigo-400" />
              <span>🛠️ Sandbox Guide</span>
            </div>
            Drag components from the list below to assemble your custom cloud architecture topology. Link inputs (left handles) and outputs (right handles).
          </div>
        );
    }
  };

  return (
    <aside className="w-80 h-full flex flex-col border-r border-glassBorder bg-zinc-950/40 p-5 select-none">
      <div className="mb-5 border-b border-zinc-900 pb-4">
        <h2 className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Scenario Inspector</h2>
        <p className="text-[10px] text-zinc-500 mt-1 leading-normal">
          Toggle topics from the header to explore pre-built infrastructures.
        </p>
      </div>

      {/* Scenario Specific Instructions */}
      {renderScenarioGuide()}

      <div className="flex-1 flex flex-col gap-2.5 overflow-y-auto pr-1">
        <div className="text-[9px] font-bold text-zinc-500 tracking-wider uppercase mb-1">Architecture Node Types</div>
        
        {NODE_TYPES.map((node) => {
          const Icon = node.icon;
          return (
            <div
              key={node.type}
              className={`p-2.5 rounded-xl border cursor-grab hover:shadow-md transition-all duration-200 active:cursor-grabbing hover:bg-zinc-900/50 flex gap-2.5 ${node.color}`}
              onDragStart={(event) => onDragStart(event, node.type, node.label)}
              draggable
            >
              <div className="p-2 rounded-lg bg-zinc-900/60 flex items-center justify-center shrink-0">
                <Icon size={14} />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-zinc-200">{node.label}</div>
                <div className="text-[9px] text-zinc-400 mt-0.5 leading-snug line-clamp-2">{node.description}</div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-auto pt-4 border-t border-zinc-900 flex items-center gap-2 text-[9px] text-zinc-500 leading-normal">
        <HelpCircle size={12} className="shrink-0" />
        <span>Select nodes to adjust their latency or inject failure parameters.</span>
      </div>
    </aside>
  );
}
