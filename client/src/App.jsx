import { useState, useEffect, useCallback, useRef } from 'react';
import { io } from 'socket.io-client';
import Sidebar from './components/Sidebar';
import Canvas from './components/Canvas';
import LogViewer from './components/LogViewer';
import Dashboard from './components/Dashboard';
import ErrorBoundary from './components/ErrorBoundary';
import RequestTraceModal from './components/RequestTraceModal';
import OnboardingTour from './components/OnboardingTour';

const SOCKET_URL = import.meta.env.VITE_API_URL || 'http://localhost:5001';
const socket = io(SOCKET_URL, {
  transports: ['websocket'],
  autoConnect: true
});

const getScenarioIntro = (scenario) => {
  switch (scenario) {
    case 'load-balancing':
      return "SCENARIO LOADED: Load Balancing. Demonstrates request distribution strategies across three replica servers (Server-1, Server-2, Server-3).";
    case 'circuit-breaker':
      return "SCENARIO LOADED: Fault Isolation & Circuit Breaking. DB-1 is degraded (70% fail rate). Observe consecutive errors trip the circuit breaker on Server-1.";
    case 'message-queue':
      return "SCENARIO LOADED: Asynchronous Deferrals. API offloads request processing to Message Queue. Increase load to watch Queue Depth backup.";
    default:
      return "SCENARIO LOADED: Free Sandbox. Drag, drop, and link any custom infrastructure topology.";
  }
};

export default function App() {
  const [currentScenario, setCurrentScenario] = useState('sandbox');
  const [isSimulating, setIsSimulating] = useState(false);
  const [requestsPerSecond, setRequestsPerSecond] = useState(10);
  const [logs, setLogs] = useState([]);
  const [maxLogEntries, setMaxLogEntries] = useState(() => {
    try {
      const saved = localStorage.getItem('crashloop:logviewer:maxEntries');
      return saved ? Math.max(50, Math.min(500, parseInt(saved, 10))) : 150;
    } catch { return 150; }
  });

  const handleMaxLogEntriesChange = useCallback((v) => {
    setMaxLogEntries(v);
    try { localStorage.setItem('crashloop:logviewer:maxEntries', String(v)); } catch {}
  }, []);

  const handleClearLogs = useCallback(() => {
    setLogs([]);
  }, []);
  const [telemetry, setTelemetry] = useState({ nodes: [], circuitBreakers: [] });
  const [lbRequestsLog, setLbRequestsLog] = useState([]);
  const [scenarios, setScenarios] = useState({});
  const scenariosRef = useRef({});
  useEffect(() => { scenariosRef.current = scenarios; }, [scenarios]);
  const [connectionStatus, setConnectionStatus] = useState('connecting');
  const [traceRequestId, setTraceRequestId] = useState(null);
  const [metrics, setMetrics] = useState({
    requestsPerSec: 0,
    successPerSec: 0,
    failuresPerSec: 0,
    retries: 0,
    avgLatency: 0,
    cacheHitRatio: 0,
    queueDepth: 0,
    dlqDepth: 0,
    activeNodes: 0,
    totalNodes: 0,
    history: []
  });

  // Socket event binding
  useEffect(() => {
    socket.on('connect', () => {
      console.log('Connected to socket server');
      setConnectionStatus('connected');
    });

    socket.on('disconnect', () => {
      console.log('Disconnected from socket server');
      setConnectionStatus('disconnected');
    });

    socket.on('connect_error', () => {
      setConnectionStatus('error');
    });

    socket.on('init_state', (data) => {
      if (data.scenarios) {
        setScenarios(data.scenarios);
      }
    });

    socket.on('simulation_event', (event) => {
      if (event.type === 'log') {
        setLogs(prev => {
          const newLog = {
            id: `${Date.now()}-${Math.random()}`,
            level: event.level,
            message: event.message,
            timestamp: event.timestamp || Date.now(),
            event: { ...event }
          };
          const next = [...prev, newLog];
          if (next.length > maxLogEntries) next.shift();
          return next;
        });
      }

      // Track Load Balancer hop destinations for dynamic sidebar listing
      if (event.type === 'request_hop' && event.fromNodeId && event.fromNodeId.startsWith('lb')) {
        setLbRequestsLog(prev => {
          const newEntry = {
            id: event.requestId,
            lbId: event.fromNodeId,
            apiId: event.toNodeId,
            timestamp: event.timestamp || Date.now()
          };
          const next = [...prev, newEntry];
          if (next.length > 5) next.shift();
          return next;
        });
      }
    });

    socket.on('telemetry_update', (data) => {
      setTelemetry(data);
    });

    socket.on('metrics_update', (data) => {
      setMetrics(data);
    });

    socket.on('layout_saved_success', () => {
      alert("Infrastructure layout successfully saved to Redis!");
    });



    return () => {
      socket.off('connect');
      socket.off('disconnect');
      socket.off('connect_error');
      socket.off('init_state');
      socket.off('simulation_event');
      socket.off('telemetry_update');
      socket.off('metrics_update');
      socket.off('layout_saved_success');
    };
  }, [maxLogEntries]);

  const handleToggleSimulation = useCallback(() => {
    if (isSimulating) {
      socket.emit('stop_simulation');
      setIsSimulating(false);
    } else {
      socket.emit('start_simulation', { requestsPerSecond });
      setIsSimulating(true);
    }
  }, [isSimulating, requestsPerSecond]);

  const handleRpsChange = useCallback((newRps) => {
    setRequestsPerSecond(newRps);
    if (isSimulating) {
      socket.emit('start_simulation', { requestsPerSecond: newRps });
    }
  }, [isSimulating]);

  const handleSelectScenario = useCallback((scenario) => {
    setCurrentScenario(scenario);
    setLbRequestsLog([]);
    
    // Load scenario topology onto server
    const topology = scenariosRef.current[scenario];
    if (!topology) {
      console.warn(`Scenario "${scenario}" not yet loaded from server`);
      return;
    }
    socket.emit('load_scenario', { scenario, ...topology });
      
    // Update local logs
    const introMessage = getScenarioIntro(scenario);
    setLogs([
      {
        id: `scenario-intro-${Date.now()}`,
        level: 'INFO',
        message: introMessage,
        timestamp: Date.now()
      }
    ]);

    // Auto-start simulation for prebuilt playgrounds to make them instantly interactive
    if (scenario !== 'sandbox') {
      setIsSimulating(true);
      socket.emit('start_simulation', { requestsPerSecond });
    } else {
      setIsSimulating(false);
      socket.emit('stop_simulation');
    }
  }, [requestsPerSecond]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e) => {
      // Ignore if typing in an input
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable) {
        return;
      }

      switch (e.key) {
        case ' ':
          e.preventDefault();
          handleToggleSimulation();
          break;
        case 'r':
        case 'R':
          if (!e.ctrlKey && !e.metaKey) {
            socket.emit('reset_layout');
          }
          break;
        default:
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleToggleSimulation]);

  return (
    <div className="w-screen h-screen flex flex-col bg-darkBg text-zinc-100 overflow-hidden font-sans">
      {/* Top Scenario Navigation Header */}
      <header className="h-14 border-b border-glassBorder bg-zinc-950/70 backdrop-blur-md px-5 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-6">
          <h1 className="text-sm font-bold bg-gradient-to-r from-blue-400 via-indigo-400 to-purple-400 bg-clip-text text-transparent flex items-center gap-1.5">
            <span>CrashLoop</span>
            <span className="text-[8px] uppercase font-mono px-1 py-0.5 border border-indigo-500/30 rounded text-indigo-300 bg-indigo-950/20 tracking-wider">Engine</span>
          </h1>

          <nav className="flex items-center gap-1">
            <button 
              onClick={() => handleSelectScenario('sandbox')} 
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all duration-200 border ${
                currentScenario === 'sandbox' 
                  ? 'bg-blue-600/15 border-blue-500/40 text-blue-400 shadow-[0_0_10px_rgba(59,130,246,0.15)]' 
                  : 'border-transparent text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/50'
              }`}
            >
              🛠️ Sandbox
            </button>
            <button 
              onClick={() => handleSelectScenario('load-balancing')} 
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all duration-200 border ${
                currentScenario === 'load-balancing' 
                  ? 'bg-blue-600/15 border-blue-500/40 text-blue-400 shadow-[0_0_10px_rgba(59,130,246,0.15)]' 
                  : 'border-transparent text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/50'
              }`}
            >
              ⚖️ Load Balancing
            </button>
            <button 
              onClick={() => handleSelectScenario('circuit-breaker')} 
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all duration-200 border ${
                currentScenario === 'circuit-breaker' 
                  ? 'bg-blue-600/15 border-blue-500/40 text-blue-400 shadow-[0_0_10px_rgba(59,130,246,0.15)]' 
                  : 'border-transparent text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/50'
              }`}
            >
              🛡️ Circuit Breaker
            </button>
            <button 
              onClick={() => handleSelectScenario('message-queue')} 
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all duration-200 border ${
                currentScenario === 'message-queue' 
                  ? 'bg-blue-600/15 border-blue-500/40 text-blue-400 shadow-[0_0_10px_rgba(59,130,246,0.15)]' 
                  : 'border-transparent text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/50'
              }`}
            >
              📥 Message Queue
            </button>
          </nav>
        </div>

        <div className="flex items-center gap-2 text-[10px] font-mono">
          {connectionStatus === 'connected' && (
            <>
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
              <span className="text-emerald-400">CLUSTER STATUS: ACTIVE</span>
            </>
          )}
          {connectionStatus === 'connecting' && (
            <>
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse"></span>
              <span className="text-amber-400">CONNECTING...</span>
            </>
          )}
          {connectionStatus === 'disconnected' && (
            <>
              <span className="w-1.5 h-1.5 rounded-full bg-red-400 animate-pulse"></span>
              <span className="text-red-400">DISCONNECTED</span>
            </>
          )}
          {connectionStatus === 'error' && (
            <>
              <span className="w-1.5 h-1.5 rounded-full bg-red-500"></span>
              <span className="text-red-500">CONNECTION ERROR</span>
            </>
          )}
        </div>
      </header>

      {/* Main workspace section */}
      <div className="flex-1 flex min-h-0 w-full">
        {/* Left Drag & Drop Sidebar with guide */}
        <ErrorBoundary title="Sidebar Error">
          <Sidebar
            currentScenario={currentScenario}
            telemetry={telemetry}
            lbRequestsLog={lbRequestsLog}
            metrics={metrics}
          />
        </ErrorBoundary>

        {/* Central Architecture canvas */}
        <ErrorBoundary title="Canvas Error" onReset={() => socket.emit('reset_layout')}>
          <Canvas
            socket={socket}
            isSimulating={isSimulating}
            requestsPerSecond={requestsPerSecond}
            onToggleSimulation={handleToggleSimulation}
            onRpsChange={handleRpsChange}
            currentScenario={currentScenario}
            setCurrentScenario={setCurrentScenario}
          />
        </ErrorBoundary>

        {/* Right Log stream terminal */}
        <ErrorBoundary title="Log Viewer Error">
          <LogViewer
            logs={logs}
            onTraceRequest={setTraceRequestId}
            maxLogEntries={maxLogEntries}
            onMaxLogEntriesChange={handleMaxLogEntriesChange}
            onClearLogs={handleClearLogs}
          />
        </ErrorBoundary>
      </div>

      {/* Bottom Metrics dashboard panel */}
      <ErrorBoundary title="Dashboard Error">
        <Dashboard metrics={metrics} />
      </ErrorBoundary>

      {/* Request Trace Modal */}
      {traceRequestId && (
        <RequestTraceModal
          requestId={traceRequestId}
          logs={logs}
          onClose={() => setTraceRequestId(null)}
        />
      )}

      {/* First-time onboarding tour */}
      <OnboardingTour />
    </div>
  );
}
