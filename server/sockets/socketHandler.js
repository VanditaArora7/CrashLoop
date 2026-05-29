const { getRedisClients } = require('../redis/client');
const SimulationEngine = require('../engine/SimulationEngine');
const MetricsEngine = require('../metrics/MetricsEngine');
const AutoscalingService = require('../services/AutoscalingService');

const SCENARIO_TOPOLOGIES = {
  sandbox: {
    nodes: [
      { id: 'cdn-1', type: 'cdn', label: 'CDN Edge', position: { x: 50, y: 180 }, cacheHitRatio: 0.6 },
      { id: 'lb-1', type: 'load-balancer', label: 'Load Balancer', position: { x: 220, y: 180 } },
      { id: 'api-1', type: 'api', label: 'Server-1', position: { x: 420, y: 180 } },
      { id: 'cache-1', type: 'cache', label: 'Redis Cache', position: { x: 620, y: 60 } },
      { id: 'db-1', type: 'database', label: 'PostgreSQL DB', position: { x: 620, y: 180 } },
      { id: 'queue-1', type: 'queue', label: 'Message Queue', position: { x: 620, y: 300 } }
    ],
    edges: [
      { id: 'edge-cdn-lb', source: 'cdn-1', target: 'lb-1' },
      { id: 'edge-lb-api1', source: 'lb-1', target: 'api-1' },
      { id: 'edge-api1-cache', source: 'api-1', target: 'cache-1' },
      { id: 'edge-api1-db', source: 'api-1', target: 'db-1' },
      { id: 'edge-api1-queue', source: 'api-1', target: 'queue-1' }
    ]
  },
  'load-balancing': {
    nodes: [
      { id: 'cdn-1', type: 'cdn', label: 'CDN Edge', position: { x: 50, y: 240 }, cacheHitRatio: 0.0 },
      { id: 'lb-1', type: 'load-balancer', label: 'Load Balancer', position: { x: 220, y: 240 }, lbStrategy: 'round-robin' },
      { id: 'api-1', type: 'api', label: 'Server-1', position: { x: 450, y: 120 }, accentColor: '#3b82f6' },
      { id: 'api-2', type: 'api', label: 'Server-2', position: { x: 450, y: 240 }, accentColor: '#10b981' },
      { id: 'api-3', type: 'api', label: 'Server-3', position: { x: 450, y: 360 }, accentColor: '#f59e0b' },
      { id: 'db-1', type: 'database', label: 'PostgreSQL DB', position: { x: 650, y: 240 } }
    ],
    edges: [
      { id: 'edge-cdn-lb', source: 'cdn-1', target: 'lb-1' },
      { id: 'edge-lb-api1', source: 'lb-1', target: 'api-1' },
      { id: 'edge-lb-api2', source: 'lb-1', target: 'api-2' },
      { id: 'edge-lb-api3', source: 'lb-1', target: 'api-3' },
      { id: 'edge-api1-db', source: 'api-1', target: 'db-1' },
      { id: 'edge-api2-db', source: 'api-2', target: 'db-1' },
      { id: 'edge-api3-db', source: 'api-3', target: 'db-1' }
    ]
  },
  'circuit-breaker': {
    nodes: [
      { id: 'cdn-1', type: 'cdn', label: 'CDN Edge', position: { x: 80, y: 250 }, cacheHitRatio: 0.0 },
      { id: 'lb-1', type: 'load-balancer', label: 'Load Balancer', position: { x: 280, y: 250 } },
      { id: 'api-1', type: 'api', label: 'Server-1', position: { x: 480, y: 250 } },
      { id: 'db-1', type: 'database', label: 'Degraded DB', position: { x: 680, y: 250 }, failureRate: 0.7, latency: 120 }
    ],
    edges: [
      { id: 'edge-cdn-lb', source: 'cdn-1', target: 'lb-1' },
      { id: 'edge-lb-api1', source: 'lb-1', target: 'api-1' },
      { id: 'edge-api1-db', source: 'api-1', target: 'db-1', data: { thick: true, label: 'CB Link' } }
    ]
  },
  'message-queue': {
    nodes: [
      { id: 'cdn-1', type: 'cdn', label: 'CDN Edge', position: { x: 50, y: 250 }, cacheHitRatio: 0.0 },
      { id: 'lb-1', type: 'load-balancer', label: 'Load Balancer', position: { x: 200, y: 250 } },
      { id: 'api-1', type: 'api', label: 'Server-1', position: { x: 380, y: 250 } },
      { id: 'queue-1', type: 'queue', label: 'Message Queue', position: { x: 560, y: 250 }, isProminent: true },
      { id: 'db-1', type: 'database', label: 'PostgreSQL DB', position: { x: 740, y: 250 } }
    ],
    edges: [
      { id: 'edge-cdn-lb', source: 'cdn-1', target: 'lb-1' },
      { id: 'edge-lb-api1', source: 'lb-1', target: 'api-1' },
      { id: 'edge-api1-queue', source: 'api-1', target: 'queue-1' },
      { id: 'edge-queue-db', source: 'queue-1', target: 'db-1' }
    ]
  }
};

async function initSocketHandler(io) {
  const { client: redisClient, subClient } = await getRedisClients();

  // Load last saved topology or default
  let savedTopology = null;
  let currentScenario = 'sandbox';
  try {
    const data = await redisClient.get('crashloop:layout:default');
    if (data) {
      const parsed = JSON.parse(data);
      savedTopology = parsed;
      currentScenario = parsed.scenario || 'sandbox';
      console.log('Loaded saved topology layout from Redis.');
    }
    const scenario = await redisClient.get('crashloop:current_scenario');
    if (scenario) {
      currentScenario = scenario;
      console.log(`Loaded active scenario [${scenario}] from Redis.`);
    }
  } catch (err) {
    console.error('Failed to load topology from Redis, falling back to default', err);
  }

  SimulationEngine.currentScenario = currentScenario;
  const activeTopology = savedTopology || SCENARIO_TOPOLOGIES[currentScenario] || SCENARIO_TOPOLOGIES['sandbox'];
  SimulationEngine.loadTopology(activeTopology.nodes, activeTopology.edges);

  // Subscribe to Redis Pub/Sub events and forward to Socket.IO
  await subClient.subscribe('simulation_events', (message) => {
    try {
      const event = JSON.parse(message);
      // Forward the event to all socket clients
      io.emit('simulation_event', event);
    } catch (err) {
      console.error('Failed to forward Redis Pub/Sub event to sockets:', err);
    }
  });

  // Start the MetricsEngine & link callbacks to Socket.IO
  await MetricsEngine.start((tickMetrics, history) => {
    // Add active nodes count to the metrics
    const activeNodes = Array.from(SimulationEngine.nodes.values()).filter(n => n.status !== 'failed').length;
    const totalNodes = SimulationEngine.nodes.size;
    
    io.emit('metrics_update', {
      ...tickMetrics,
      activeNodes,
      totalNodes,
      history
    });

    // Sync full node telemetry state back to client to display health/latency in real-time
    const nodesTelemetry = Array.from(SimulationEngine.nodes.values()).map(n => ({
      id: n.id,
      health: n.health,
      status: n.status,
      latency: n.latency,
      failureRate: n.failureRate,
      requestsHandled: n.requestsHandled,
      activeConnections: n.activeConnections,
      queueDepth: n.type === 'queue' ? SimulationEngine.queueManager.depth : undefined,
      dlqDepth: n.type === 'queue' ? SimulationEngine.queueManager.dlqDepth : undefined
    }));

    // Find and map current circuit breaker states
    const cbStates = [];
    for (const [key, cb] of SimulationEngine.circuitBreakers.entries()) {
      const [apiId, dependencyId] = key.split(':');
      cbStates.push({
        apiId,
        dependencyId,
        state: cb.getState(),
        consecutiveFailures: cb.consecutiveFailures,
        failureThreshold: cb.failureThreshold,
        cooldownPeriod: cb.cooldownPeriod,
        lastStateChange: cb.lastStateChange
      });
    }

    io.emit('telemetry_update', {
      nodes: nodesTelemetry,
      circuitBreakers: cbStates
    });
  });

  // Start the Autoscaler
  await AutoscalingService.start();

  io.on('connection', (socket) => {
    console.log(`Socket client connected: ${socket.id}`);

    // Send current topology details and active strategies on connection
    socket.emit('init_state', {
      scenario: SimulationEngine.currentScenario || 'sandbox',
      nodes: Array.from(SimulationEngine.nodes.values()),
      edges: SimulationEngine.edges,
      lbStrategies: Object.fromEntries(SimulationEngine.lbStrategies),
      scenarios: SCENARIO_TOPOLOGIES
    });

    // Handle incoming client commands
    socket.on('start_simulation', (data) => {
      const rps = data?.requestsPerSecond || 5;
      if (typeof rps !== 'number' || rps < 1 || rps > 100) {
        console.warn(`Invalid requestsPerSecond: ${rps}. Using default 5.`);
        SimulationEngine.startTraffic(5);
        return;
      }
      SimulationEngine.startTraffic(rps);
    });

    socket.on('stop_simulation', () => {
      SimulationEngine.stopTraffic();
    });

    socket.on('update_topology', (data) => {
      if (!data || !Array.isArray(data.nodes) || !Array.isArray(data.edges)) {
        console.warn('Invalid update_topology payload: expected { nodes: Array, edges: Array }');
        return;
      }
      // Validate node structure
      const validNodes = data.nodes.every(n => n && typeof n.id === 'string' && typeof n.type === 'string');
      const validEdges = data.edges.every(e => e && typeof e.id === 'string' && typeof e.source === 'string' && typeof e.target === 'string');
      if (!validNodes || !validEdges) {
        console.warn('Invalid node or edge structure in update_topology payload');
        return;
      }
      SimulationEngine.loadTopology(data.nodes, data.edges);
      io.emit('topology_changed', {
        nodes: Array.from(SimulationEngine.nodes.values()),
        edges: SimulationEngine.edges
      });
    });

    socket.on('load_scenario', async (data) => {
      try {
        const scenario = data?.scenario || 'sandbox';
        if (typeof scenario !== 'string') {
          console.warn('Invalid load_scenario payload: scenario must be a string');
          return;
        }
        SimulationEngine.currentScenario = scenario;
        SimulationEngine.stopTraffic();
        SimulationEngine.circuitBreakers.clear();
        await SimulationEngine.queueManager.clear();
        
        if (data && Array.isArray(data.nodes) && Array.isArray(data.edges)) {
          SimulationEngine.loadTopology(data.nodes, data.edges);
        }
        
        // Save the scenario and current topology layout to Redis
        await redisClient.set('crashloop:current_scenario', scenario);
        const topologyToSave = {
          scenario,
          nodes: Array.from(SimulationEngine.nodes.values()),
          edges: SimulationEngine.edges
        };
        await redisClient.set('crashloop:layout:default', JSON.stringify(topologyToSave));
        
        SimulationEngine.log('INFO', `Scenario [${scenario}] loaded successfully.`);
        
        io.emit('init_state', {
          scenario,
          nodes: Array.from(SimulationEngine.nodes.values()),
          edges: SimulationEngine.edges,
          lbStrategies: Object.fromEntries(SimulationEngine.lbStrategies)
        });
      } catch (err) {
        console.error('Failed to load scenario:', err);
      }
    });

    socket.on('node_control', (data) => {
      const { nodeId, action, value } = data;
      if (!nodeId || typeof nodeId !== 'string') {
        console.warn('Invalid node_control: nodeId is required and must be a string');
        return;
      }
      const validActions = ['crash', 'repair', 'set_latency', 'set_failure_rate', 'set_cache_hit_ratio'];
      if (!validActions.includes(action)) {
        console.warn(`Invalid node_control action: ${action}. Expected one of ${validActions.join(', ')}`);
        return;
      }

      switch (action) {
        case 'crash':
          SimulationEngine.crashNode(nodeId);
          break;
        case 'repair':
          SimulationEngine.repairNode(nodeId);
          break;
        case 'set_latency':
          SimulationEngine.setLatency(nodeId, value);
          break;
        case 'set_failure_rate':
          SimulationEngine.setFailureRate(nodeId, value);
          break;
        case 'set_cache_hit_ratio':
          SimulationEngine.setCacheHitRatio(nodeId, value);
          break;
        default:
          break;
      }
      
      io.emit('topology_changed', {
        nodes: Array.from(SimulationEngine.nodes.values()),
        edges: SimulationEngine.edges
      });
    });

    socket.on('set_lb_strategy', (data) => {
      const { lbId, strategy } = data;
      const validStrategies = ['round-robin', 'least-connections', 'random'];
      if (!lbId || typeof lbId !== 'string' || !strategy || !validStrategies.includes(strategy)) {
        console.warn(`Invalid set_lb_strategy: lbId must be a string, strategy must be one of ${validStrategies.join(', ')}`);
        return;
      }
      SimulationEngine.setLoadBalancingStrategy(lbId, strategy);
      io.emit('lb_strategy_changed', { lbId, strategy });
    });

    socket.on('set_cb_config', (data) => {
      const { apiId, dependencyId, failureThreshold, cooldownPeriod } = data;
      if (!apiId || !dependencyId) {
        console.warn('Invalid set_cb_config: apiId and dependencyId are required');
        return;
      }
      SimulationEngine.setCircuitBreakerConfig(apiId, dependencyId, { failureThreshold, cooldownPeriod });
      io.emit('cb_config_changed', { apiId, dependencyId, failureThreshold, cooldownPeriod });
    });

    socket.on('set_queue_rate', (data) => {
      const { jobsPerSecond } = data;
      if (typeof jobsPerSecond !== 'number' || jobsPerSecond < 1 || jobsPerSecond > 50) {
        console.warn('Invalid set_queue_rate: jobsPerSecond must be a number between 1 and 50');
        return;
      }
      SimulationEngine.setQueueWorkerRate(jobsPerSecond);
      io.emit('queue_rate_changed', { jobsPerSecond });
    });

    socket.on('save_layout', async (data) => {
      try {
        const scenario = SimulationEngine.currentScenario || 'sandbox';
        const topology = {
          scenario,
          nodes: Array.from(SimulationEngine.nodes.values()),
          edges: SimulationEngine.edges
        };
        await redisClient.set('crashloop:layout:default', JSON.stringify(topology));
        SimulationEngine.log('INFO', 'Topology configuration layout saved to Redis.');
        socket.emit('layout_saved_success');
      } catch (err) {
        console.error('Failed to save layout:', err);
        socket.emit('layout_saved_error', { message: err.message });
      }
    });

    socket.on('reset_layout', async () => {
      try {
        const scenario = SimulationEngine.currentScenario || 'sandbox';
        const defaultTopology = SCENARIO_TOPOLOGIES[scenario] || SCENARIO_TOPOLOGIES['sandbox'];
        
        await redisClient.del('crashloop:layout:default');
        SimulationEngine.loadTopology(defaultTopology.nodes, defaultTopology.edges);
        SimulationEngine.lbStrategies.clear();
        SimulationEngine.circuitBreakers.clear();
        await SimulationEngine.queueManager.clear();
        
        SimulationEngine.log('INFO', `Topology reset to initial defaults for [${scenario}].`);
        io.emit('init_state', {
          scenario,
          nodes: Array.from(SimulationEngine.nodes.values()),
          edges: SimulationEngine.edges,
          lbStrategies: Object.fromEntries(SimulationEngine.lbStrategies)
        });
      } catch (err) {
        console.error('Failed to reset layout:', err);
      }
    });

    socket.on('disconnect', () => {
      console.log(`Socket client disconnected: ${socket.id}`);
    });
  });
}

module.exports = {
  initSocketHandler
};
