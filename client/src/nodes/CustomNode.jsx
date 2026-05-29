import React from 'react';
import { Handle, Position } from '@xyflow/react';
import { 
  Globe, 
  Shuffle, 
  Server, 
  Database, 
  Zap, 
  Layers, 
  Flame, 
  Cpu
} from 'lucide-react';

const ICON_MAP = {
  cdn: Globe,
  'load-balancer': Shuffle,
  api: Server,
  database: Database,
  cache: Zap,
  queue: Layers
};

const COLOR_MAP = {
  active: 'border-statusActive/40 text-zinc-100 shadow-glowActive bg-statusActive/5',
  degraded: 'border-statusDegraded/40 text-zinc-100 shadow-glowDegraded bg-statusDegraded/5',
  failed: 'border-statusFailed/40 text-zinc-100 shadow-glowFailed bg-statusFailed/5',
  'circuit-open': 'border-statusCBOpen/40 text-zinc-100 shadow-glowCBOpen bg-statusCBOpen/5',
  'circuit-half-open': 'border-statusCBHalf/40 text-zinc-100 bg-statusCBHalf/5'
};

export default function CustomNode({ data, selected }) {
  const { 
    type, 
    label, 
    status = 'active', 
    health = 100, 
    latency, 
    failureRate,
    activeConnections = 0,
    requestsHandled = 0,
    lbStrategy,
    queueDepth = 0,
    dlqDepth = 0,
    accentColor,
    isProminent
  } = data;

  const Icon = ICON_MAP[type] || Server;
  const statusColorClass = COLOR_MAP[status] || COLOR_MAP.active;

  // Build dynamic border style for accent colors
  const accentBorderStyle = accentColor && status === 'active'
    ? { borderColor: accentColor, boxShadow: `0 0 12px ${accentColor}20` }
    : {};

  const renderMetrics = () => {
    switch (type) {
      case 'cdn':
        return (
          <div className="mt-1 text-[10px] text-zinc-400">
            Hits: <span className="text-emerald-400 font-semibold">60% (Cache)</span>
          </div>
        );
      case 'load-balancer':
        return (
          <div className="mt-1 flex flex-col gap-0.5 text-[10px] text-zinc-400">
            <div>Strategy: <span className="text-blue-400 font-mono uppercase font-semibold">{lbStrategy || 'round-robin'}</span></div>
            <div>Active Conns: <span className="text-zinc-200 font-mono">{activeConnections}</span></div>
          </div>
        );
      case 'api':
        return (
          <div className="mt-1 flex flex-col gap-0.5 text-[10px] text-zinc-400">
            <div className="flex items-center gap-1">
              <Cpu size={10} className="text-zinc-500" />
              <span>Conns: <span className="text-zinc-200 font-mono">{activeConnections}</span></span>
            </div>
            <div>Health: <span className={`font-mono font-semibold ${health < 50 ? 'text-red-400' : 'text-emerald-400'}`}>{health}%</span></div>
          </div>
        );
      case 'database':
        return (
          <div className="mt-1 flex flex-col gap-0.5 text-[10px] text-zinc-400">
            <div>Latency: <span className="text-zinc-200 font-mono">{latency}ms</span></div>
            <div>Failure Rate: <span className="text-zinc-200 font-mono">{Math.round(failureRate * 100)}%</span></div>
          </div>
        );
      case 'cache':
        return (
          <div className="mt-1 flex flex-col gap-0.5 text-[10px] text-zinc-400">
            <div>Latency: <span className="text-emerald-400 font-mono font-semibold">{latency}ms</span></div>
            <div>Hit Rate: <span className="text-zinc-200 font-mono font-semibold">~75%</span></div>
          </div>
        );
      case 'queue':
        return (
          <div className="mt-1 flex flex-col gap-0.5 text-[10px] text-zinc-400">
            <div className="flex items-center justify-between">
              <span>Depth:</span>
              <span className={`font-mono font-bold px-1.5 py-0.5 rounded bg-zinc-800 ${queueDepth > 0 ? 'text-amber-400 border border-amber-500/20' : 'text-zinc-400'}`}>{queueDepth}</span>
            </div>
            {dlqDepth > 0 && (
              <div className="flex items-center justify-between text-red-400 font-semibold mt-1">
                <div className="flex items-center gap-1">
                  <Flame size={10} />
                  <span>DLQ:</span>
                </div>
                <span className="font-mono px-1.5 py-0.5 rounded bg-red-950/40 border border-red-500/30">{dlqDepth}</span>
              </div>
            )}
          </div>
        );
      default:
        return null;
    }
  };

  return (
    <div
      className={`px-4 py-3 rounded-xl border glass-panel transition-all duration-300 ${statusColorClass} ${selected ? 'ring-2 ring-blue-500/60 scale-[1.03]' : ''} ${isProminent ? 'w-[180px] scale-105' : 'w-[160px]'}`}
      style={accentBorderStyle}
    >
      {/* Node Handles */}
      {type !== 'cdn' && (
        <Handle
          type="target"
          position={Position.Left}
          style={{ width: 8, height: 8 }}
        />
      )}
      
      {type !== 'database' && type !== 'cache' && (
        <Handle
          type="source"
          position={Position.Right}
          style={{ width: 8, height: 8 }}
        />
      )}

      {/* Node Name & status indicator */}
      <div className="flex items-center justify-between gap-2 border-b border-zinc-800 pb-1.5 mb-1.5">
        <div className="flex items-center gap-1.5">
          <Icon size={14} className="opacity-80 text-zinc-300" />
          <span className="font-semibold text-xs text-zinc-200 truncate max-w-[90px]">{label}</span>
        </div>
        
        {/* Glowing health LED */}
        <span className="w-2.5 h-2.5 rounded-full relative flex">
          <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
            status === 'active' ? 'bg-statusActive' :
            status === 'degraded' ? 'bg-statusDegraded' :
            status === 'failed' ? 'bg-statusFailed' :
            status === 'circuit-open' ? 'bg-statusCBOpen' : 'bg-statusCBHalf'
          }`}></span>
          <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
            status === 'active' ? 'bg-statusActive' :
            status === 'degraded' ? 'bg-statusDegraded' :
            status === 'failed' ? 'bg-statusFailed' :
            status === 'circuit-open' ? 'bg-statusCBOpen' : 'bg-statusCBHalf'
          }`}></span>
        </span>
      </div>

      {/* Metrics Area */}
      {renderMetrics()}

      {/* Requests Count Badge */}
      <div className="mt-2.5 pt-2 border-t border-zinc-900 flex items-center justify-between text-[9px] text-zinc-500 font-mono">
        <span>REQS</span>
        <span>{requestsHandled}</span>
      </div>
    </div>
  );
}
