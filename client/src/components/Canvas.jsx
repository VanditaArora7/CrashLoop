import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  useNodesState,
  useEdgesState,
  addEdge,
  MarkerType
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';

import CustomNode from '../nodes/CustomNode';
import CustomEdge from '../edges/CustomEdge';
import { 
  Play, 
  Trash2, 
  AlertOctagon, 
  RefreshCw,
  Clock, 
  Percent,
  Globe,
  Shuffle,
  Server,
  Database,
  Zap,
  Layers
} from 'lucide-react';

const nodeIcons = {
  cdn: Globe,
  'load-balancer': Shuffle,
  api: Server,
  database: Database,
  cache: Zap,
  queue: Layers
};

const nodeTypes = {
  cdn: CustomNode,
  'load-balancer': CustomNode,
  api: CustomNode,
  database: CustomNode,
  cache: CustomNode,
  queue: CustomNode
};

const edgeTypes = {
  customEdge: CustomEdge
};

export default function Canvas({ socket, isSimulating, requestsPerSecond, onToggleSimulation, onRpsChange, setCurrentScenario }) {
  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);
  const [reactFlowInstance, setReactFlowInstance] = useState(null);
  const [selectedNode, setSelectedNode] = useState(null);
  const [lbStrategies, setLbStrategies] = useState({});
  const reactFlowWrapper = useRef(null);

  // Sync state with socket updates
  useEffect(() => {
    if (!socket) return;

    // Load initial layout
    socket.on('init_state', (data) => {
      if (data.scenario && setCurrentScenario) {
        setCurrentScenario(data.scenario);
      }
      
      const formattedNodes = data.nodes.map(n => ({
        id: n.id,
        type: n.type,
        position: n.position || { x: 100, y: 100 },
        data: { ...n }
      }));
      const formattedEdges = data.edges.map(e => ({
        id: e.id,
        source: e.source,
        target: e.target,
        type: 'customEdge',
        markerEnd: { type: MarkerType.ArrowClosed, color: 'rgba(255,255,255,0.15)' },
        data: { trafficLoad: 0, packets: [] }
      }));

      setNodes(formattedNodes);
      setEdges(formattedEdges);
      if (data.lbStrategies) {
        setLbStrategies(data.lbStrategies);
      }
    });

    // Handle topology updates from server (like autoscaling or another client)
    socket.on('topology_changed', (data) => {
      setNodes(currentNodes => {
        return data.nodes.map(serverNode => {
          const existing = currentNodes.find(n => n.id === serverNode.id);
          return {
            id: serverNode.id,
            type: serverNode.type,
            position: serverNode.position || (existing ? existing.position : { x: 100, y: 100 }),
            data: { ...serverNode }
          };
        });
      });

      setEdges(currentEdges => {
        return data.edges.map(serverEdge => {
          const existing = currentEdges.find(e => e.id === serverEdge.id);
          return {
            id: serverEdge.id,
            source: serverEdge.source,
            target: serverEdge.target,
            type: 'customEdge',
            markerEnd: { type: MarkerType.ArrowClosed, color: 'rgba(255,255,255,0.15)' },
            data: existing?.data || { trafficLoad: 0, packets: [] }
          };
        });
      });
    });

    // Receive metric / active connections telemetry sync
    socket.on('telemetry_update', (telemetry) => {
      // 1. Update node fields
      setNodes(currentNodes => 
        currentNodes.map(node => {
          const t = telemetry.nodes.find(item => item.id === node.id);
          if (t) {
            return {
              ...node,
              data: {
                ...node.data,
                health: t.health,
                status: t.status,
                latency: t.latency,
                failureRate: t.failureRate,
                requestsHandled: t.requestsHandled,
                activeConnections: t.activeConnections,
                queueDepth: t.queueDepth !== undefined ? t.queueDepth : node.data.queueDepth,
                dlqDepth: t.dlqDepth !== undefined ? t.dlqDepth : node.data.dlqDepth
              }
            };
          }
          return node;
        })
      );

      // 2. Compute edge traffic loads based on active connections of downstream servers
      setEdges(currentEdges =>
        currentEdges.map(edge => {
          // Find source node and destination node
          const targetNode = telemetry.nodes.find(n => n.id === edge.target);
          const cb = telemetry.circuitBreakers.find(c => c.apiId === edge.source && c.dependencyId === edge.target);
          
          let isCircuitOpen = false;
          let isCircuitHalfOpen = false;

          if (cb) {
            isCircuitOpen = cb.state === 'OPEN';
            isCircuitHalfOpen = cb.state === 'HALF_OPEN';
          }

          // If source node is an API server, the traffic load of its outgoing edges should reflect the API server's active connections.
          // Otherwise, default to the active connections of the target node.
          const sourceNode = telemetry.nodes.find(n => n.id === edge.source);
          const load = (sourceNode && sourceNode.type === 'api')
            ? (sourceNode.activeConnections || 0)
            : (targetNode ? (targetNode.activeConnections || 0) : 0);

          return {
            ...edge,
            data: {
              ...edge.data,
              trafficLoad: load,
              isCircuitOpen,
              isCircuitHalfOpen
            }
          };
        })
      );
    });

    // Handle autoscaling events
    socket.on('autoscale_out', (event) => {
      // Add node
      const newNode = {
        id: event.node.id,
        type: event.node.type,
        position: event.node.position,
        data: { ...event.node }
      };
      setNodes(currentNodes => [...currentNodes, newNode]);

      // Add edges
      const newEdges = event.edges.map(e => ({
        id: e.id,
        source: e.source,
        target: e.target,
        type: 'customEdge',
        markerEnd: { type: MarkerType.ArrowClosed, color: 'rgba(255,255,255,0.15)' },
        data: { trafficLoad: 0, packets: [] }
      }));
      setEdges(currentEdges => [...currentEdges, ...newEdges]);
    });

    socket.on('autoscale_in', (event) => {
      setNodes(currentNodes => currentNodes.filter(n => n.id !== event.nodeId));
      setEdges(currentEdges => currentEdges.filter(e => e.source !== event.nodeId && e.target !== event.nodeId));
    });

    // Handle Load Balancer strategy updates
    socket.on('lb_strategy_changed', (data) => {
      setLbStrategies(prev => ({
        ...prev,
        [data.lbId]: data.strategy
      }));
      setNodes(currentNodes =>
        currentNodes.map(node => {
          if (node.id === data.lbId) {
            return {
              ...node,
              data: {
                ...node.data,
                lbStrategy: data.strategy
              }
            };
          }
          return node;
        })
      );
    });

    // Handle visual packet hop animations
    socket.on('simulation_event', (event) => {
      if (event.type === 'request_hop') {
        const { requestId, fromNodeId, toNodeId } = event;
        
        // Spawn packet along the connecting edge
        setEdges(currentEdges => 
          currentEdges.map(edge => {
            if (edge.source === fromNodeId && edge.target === toNodeId) {
              const newPacket = { id: `${requestId}-${Date.now()}-${Math.random()}`, status: 'success' };
              
              // Remove packet dot after animation duration (600ms)
              setTimeout(() => {
                setEdges(eds => 
                  eds.map(e => {
                    if (e.id === edge.id) {
                      return {
                        ...e,
                        data: {
                          ...e.data,
                          packets: (e.data?.packets || []).filter(p => p.id !== newPacket.id)
                        }
                      };
                    }
                    return e;
                  })
                );
              }, 600);

              return {
                ...edge,
                data: {
                  ...edge.data,
                  packets: [...(edge.data?.packets || []), newPacket]
                }
              };
            }
            return edge;
          })
        );
      }
    });

    return () => {
      socket.off('init_state');
      socket.off('topology_changed');
      socket.off('telemetry_update');
      socket.off('autoscale_out');
      socket.off('autoscale_in');
      socket.off('lb_strategy_changed');
      socket.off('simulation_event');
    };
  }, [socket, setNodes, setEdges, setCurrentScenario]);

  // Sync node telemetry select hooks
  const onSelectionChange = useCallback((params) => {
    const selected = params.nodes[0] ? nodes.find(n => n.id === params.nodes[0].id) : null;
    setSelectedNode(selected);
  }, [nodes]);

  // Notify server of physical changes in graph (e.g. dragging position)
  const onNodeDragStop = useCallback((event, node) => {
    // Update local state first to prevent jumpy motions
    setNodes(nds => nds.map(n => n.id === node.id ? { ...n, position: node.position } : n));
    
    // Push updated topology to backend using the latest React Flow state
    setTimeout(() => {
      if (!reactFlowInstance) return;
      const currentNodes = reactFlowInstance.getNodes();
      const currentEdges = reactFlowInstance.getEdges();
      const updatedNodes = currentNodes.map(n => n.id === node.id ? { ...n.data, position: node.position } : n.data);
      const updatedEdges = currentEdges.map(e => ({ id: e.id, source: e.source, target: e.target }));
      socket.emit('update_topology', { nodes: updatedNodes, edges: updatedEdges });
    }, 50);
  }, [socket, setNodes, reactFlowInstance]);

  // Drag and Drop files from Sidebar
  const onDragOver = useCallback((event) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  }, []);

  const onDrop = useCallback(
    (event) => {
      event.preventDefault();

      // const reactFlowBounds = reactFlowWrapper.current.getBoundingClientRect();
      const dragDataString = event.dataTransfer.getData('application/reactflow');

      if (!dragDataString) return;

      const { type, label } = JSON.parse(dragDataString);

      // Get drop position
      const position = reactFlowInstance.screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      });

      // Generate unique numerical identifier
      const typedNodes = nodes.filter(n => n.type === type);
      const nextIndex = typedNodes.length + 1;
      const id = `${type}-${nextIndex}`;

      const newNode = {
        id,
        type,
        position,
        data: {
          id,
          type,
          label: `${label}-${nextIndex}`,
          status: 'active',
          health: 100,
          latency: type === 'database' ? 50 : type === 'cache' ? 5 : 12,
          failureRate: 0,
          requestsHandled: 0,
          activeConnections: 0,
          lbStrategy: type === 'load-balancer' ? 'round-robin' : undefined
        }
      };

      const updatedNodes = [...nodes.map(n => n.data), newNode.data];
      const updatedEdges = edges.map(e => ({ id: e.id, source: e.source, target: e.target }));
      
      setNodes(nds => [...nds, newNode]);
      socket.emit('update_topology', { nodes: updatedNodes, edges: updatedEdges });
    },
    [reactFlowInstance, nodes, edges, socket, setNodes]
  );

  // Manage connection creations (source -> target handles)
  const onConnect = useCallback((connection) => {
    const newEdge = {
      ...connection,
      id: `edge-${connection.source}-${connection.target}`,
      type: 'customEdge',
      markerEnd: { type: MarkerType.ArrowClosed, color: 'rgba(255,255,255,0.15)' },
      data: { trafficLoad: 0, packets: [] }
    };

    setEdges(eds => addEdge(newEdge, eds));
    
    // Sync topology back to server
    setTimeout(() => {
      const updatedNodes = nodes.map(n => n.data);
      const updatedEdges = [...edges, newEdge].map(e => ({ id: e.id, source: e.source, target: e.target }));
      socket.emit('update_topology', { nodes: updatedNodes, edges: updatedEdges });
    }, 50);
  }, [nodes, edges, socket, setEdges]);

  // Remove elements from workspace
  const onDeleteSelectedNode = useCallback(() => {
    if (!selectedNode) return;

    const updatedNodes = nodes.filter(n => n.id !== selectedNode.id);
    const updatedEdges = edges.filter(e => e.source !== selectedNode.id && e.target !== selectedNode.id);

    setNodes(updatedNodes);
    setEdges(updatedEdges);
    setSelectedNode(null);

    socket.emit('update_topology', {
      nodes: updatedNodes.map(n => n.data),
      edges: updatedEdges.map(e => ({ id: e.id, source: e.source, target: e.target }))
    });
  }, [selectedNode, nodes, edges, socket, setNodes, setEdges]);

  // Node controls emitters
  const triggerNodeControl = (action, value = null) => {
    if (!selectedNode) return;
    socket.emit('node_control', {
      nodeId: selectedNode.id,
      action,
      value
    });
  };

  const triggerLbStrategyChange = (strategy) => {
    if (!selectedNode || selectedNode.type !== 'load-balancer') return;
    socket.emit('set_lb_strategy', {
      lbId: selectedNode.id,
      strategy
    });
  };

  // Keyboard shortcuts for canvas
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable) {
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedNode) {
          onDeleteSelectedNode();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedNode, onDeleteSelectedNode]);

  return (
    <div className="flex-1 h-full flex flex-col relative" ref={reactFlowWrapper}>
      {/* Top Floating Controls Bar */}
      <div className="absolute top-4 left-4 right-4 z-10 flex justify-between items-center bg-zinc-950/70 border border-glassBorder rounded-xl p-3 backdrop-blur-md">
        <div className="flex items-center gap-4">
          <button
            onClick={onToggleSimulation}
            className={`px-4 py-2 rounded-lg font-semibold text-xs flex items-center gap-2 transition-all duration-200 ${
              isSimulating 
                ? 'bg-statusFailed/20 border border-statusFailed/30 text-statusFailed hover:bg-statusFailed/30' 
                : 'bg-statusActive/20 border border-statusActive/30 text-statusActive hover:bg-statusActive/30'
            }`}
          >
            <Play size={14} className={isSimulating ? 'fill-current' : ''} />
            <span>{isSimulating ? 'Stop Traffic' : 'Start Simulation'}</span>
          </button>

          {isSimulating && (
            <div className="flex items-center gap-3">
              <span className="text-[10px] text-zinc-400 uppercase font-mono">Request Rate:</span>
              <input
                type="range"
                min="1"
                max="100"
                value={requestsPerSecond}
                onChange={(e) => onRpsChange(parseInt(e.target.value))}
                className="w-32 accent-blue-500 bg-zinc-800 h-1 rounded-lg cursor-pointer"
              />
              <span className="text-xs font-semibold text-blue-400 font-mono w-16">{requestsPerSecond} r/sec</span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => socket.emit('save_layout')}
            className="px-3 py-1.5 rounded-lg border border-zinc-800 hover:bg-zinc-900 text-[11px] text-zinc-300 font-medium transition-colors"
          >
            Save Layout
          </button>
          <button
            onClick={() => socket.emit('reset_layout')}
            className="px-3 py-1.5 rounded-lg border border-zinc-800 hover:bg-red-950/30 hover:border-red-900/50 hover:text-red-400 text-[11px] text-zinc-400 font-medium transition-colors flex items-center gap-1"
          >
            <RefreshCw size={10} />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* React Flow Workspace */}
      <div className="flex-1 h-full">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onNodeDragStop={onNodeDragStop}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onInit={setReactFlowInstance}
          onDrop={onDrop}
          onDragOver={onDragOver}
          onSelectionChange={onSelectionChange}
          fitView
          minZoom={0.5}
          maxZoom={1.5}
        >
          <Background color="#27272a" gap={20} size={1} />
          <Controls className="!bg-zinc-900 !border-zinc-800 !text-zinc-200 [&>button]:!bg-zinc-900 [&>button]:!border-zinc-800 [&>button:hover]:!bg-zinc-800" />
        </ReactFlow>
      </div>

      {/* Selected Node Details Drawer */}
      {selectedNode && (
        <div className="absolute bottom-4 left-4 right-4 z-10 glass-panel rounded-xl p-4 flex flex-col md:flex-row gap-4 justify-between items-start md:items-center animate-in fade-in slide-in-from-bottom-2 duration-300">
          <div className="flex items-center gap-3">
            <div className="p-3 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-300 flex items-center justify-center">
              {React.createElement(nodeIcons[selectedNode.type] || Server, { size: 20 })}
            </div>
            <div>
              <h3 className="text-sm font-semibold text-zinc-100 flex items-center gap-1.5">
                <span>{selectedNode.data.label}</span>
                <span className="text-[10px] text-zinc-500 font-mono uppercase bg-zinc-900 px-1.5 py-0.5 border border-zinc-800 rounded">
                  {selectedNode.type}
                </span>
              </h3>
              <p className="text-[10px] text-zinc-400 mt-1">ID: {selectedNode.id}</p>
            </div>
          </div>

          {/* Node controls panel */}
          <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
            {/* Strategy selector (only load balancer) */}
            {selectedNode.type === 'load-balancer' && (
              <div className="flex items-center gap-2 border border-zinc-800 rounded-lg p-1 bg-zinc-950/40">
                <span className="text-[9px] font-bold text-zinc-500 tracking-wider uppercase px-2">Balancing:</span>
                {['round-robin', 'least-connections', 'random'].map(strat => (
                  <button
                    key={strat}
                    onClick={() => triggerLbStrategyChange(strat)}
                    className={`px-2 py-1 rounded text-[10px] font-semibold transition-colors uppercase ${
                      lbStrategies[selectedNode.id] === strat || (strat === 'round-robin' && !lbStrategies[selectedNode.id])
                        ? 'bg-blue-600 text-white' 
                        : 'text-zinc-400 hover:bg-zinc-800'
                    }`}
                  >
                    {strat.replace('-', ' ')}
                  </button>
                ))}
              </div>
            )}

            {/* Custom sliders for DB/Cache Latency and Failure Rate */}
            {(selectedNode.type === 'database' || selectedNode.type === 'api' || selectedNode.type === 'cache') && (
              <div className="flex gap-4 border border-zinc-800/80 rounded-lg px-3 py-1.5 bg-zinc-950/20">
                <div className="flex items-center gap-2">
                  <Clock size={12} className="text-zinc-500" />
                  <span className="text-[10px] text-zinc-400 font-mono">LAT:</span>
                  <input
                    type="range"
                    min={selectedNode.type === 'cache' ? '1' : '10'}
                    max="1000"
                    value={selectedNode.data.latency || 10}
                    onChange={(e) => triggerNodeControl('set_latency', parseInt(e.target.value))}
                    className="w-20 accent-blue-500"
                  />
                  <span className="text-[10px] text-blue-400 font-semibold font-mono w-10">{selectedNode.data.latency}ms</span>
                </div>

                <div className="flex items-center gap-2">
                  <Percent size={12} className="text-zinc-500" />
                  <span className="text-[10px] text-zinc-400 font-mono">FAIL%:</span>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={Math.round((selectedNode.data.failureRate || 0) * 100)}
                    onChange={(e) => triggerNodeControl('set_failure_rate', parseFloat(e.target.value) / 100)}
                    className="w-20 accent-red-500"
                  />
                  <span className="text-[10px] text-red-400 font-semibold font-mono w-8">{Math.round((selectedNode.data.failureRate || 0) * 100)}%</span>
                </div>
              </div>
            )}

            {/* Crash / Repair controls */}
            <div className="flex gap-2">
              {selectedNode.data.status === 'failed' ? (
                <button
                  onClick={() => triggerNodeControl('repair')}
                  className="px-3 py-1.5 bg-statusActive/15 border border-statusActive/30 hover:bg-statusActive/25 text-statusActive text-xs font-semibold rounded-lg flex items-center gap-1 transition-colors"
                >
                  <RefreshCw size={12} />
                  <span>Repair Node</span>
                </button>
              ) : (
                <button
                  onClick={() => triggerNodeControl('crash')}
                  className="px-3 py-1.5 bg-statusFailed/15 border border-statusFailed/30 hover:bg-statusFailed/25 text-statusFailed text-xs font-semibold rounded-lg flex items-center gap-1 transition-colors"
                >
                  <AlertOctagon size={12} />
                  <span>Crash Node</span>
                </button>
              )}

              {/* Delete Button */}
              <button
                onClick={onDeleteSelectedNode}
                className="p-1.5 bg-zinc-900 border border-zinc-800 hover:border-red-900/50 hover:bg-red-950/20 text-zinc-400 hover:text-red-400 rounded-lg transition-colors"
                title="Delete component"
              >
                <Trash2 size={14} />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
