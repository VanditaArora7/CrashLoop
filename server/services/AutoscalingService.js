const SimulationEngine = require('../engine/SimulationEngine');

class AutoscalingService {
  constructor() {
    this.interval = null;
    this.pubClient = null;
    this.minServers = 1;
    this.maxServers = 5;
    this.scaleUpThreshold = 40; // requests/sec per API node
    this.scaleDownThreshold = 10; // requests/sec per API node
    this.lastScaleTime = 0;
    this.scaleCooldown = 8000; // 8s cooldown to let system settle
  }

  async start() {
    const clients = await require('../redis/client').getRedisClients();
    this.pubClient = clients.pubClient;

    // Check load every 3 seconds
    this.interval = setInterval(async () => {
      this.evaluate();
    }, 3000);
  }

  evaluate() {
    // Only run autoscaler when simulation traffic is active and in sandbox mode
    if (!SimulationEngine.trafficInterval || SimulationEngine.currentScenario !== 'sandbox') {
      return;
    }

    const now = Date.now();
    if (now - this.lastScaleTime < this.scaleCooldown) return;

    // Get all API servers in the current topology
    const apiServers = Array.from(SimulationEngine.nodes.values()).filter(n => n.type === 'api');
    const activeApiServers = apiServers.filter(n => n.status !== 'failed');
    
    if (apiServers.length === 0) return;

    // Get latest metrics from MetricsEngine current throughput
    const MetricsEngine = require('../metrics/MetricsEngine');
    const latestMetrics = MetricsEngine.history[MetricsEngine.history.length - 1];
    if (!latestMetrics) return;

    const currentRps = latestMetrics.requestsPerSec || 0;
    const activeCount = activeApiServers.length;
    
    if (activeCount === 0) return;

    const loadPerServer = currentRps / activeCount;

    if (loadPerServer > this.scaleUpThreshold && apiServers.length < this.maxServers) {
      this.scaleOut();
    } else if (loadPerServer < this.scaleDownThreshold && apiServers.length > this.minServers) {
      this.scaleIn(apiServers);
    }
  }

  async scaleOut() {
    this.lastScaleTime = Date.now();
    
    const apiServers = Array.from(SimulationEngine.nodes.values()).filter(n => n.type === 'api');
    
    // Find the next available numeric index
    const indexes = apiServers.map(s => {
      const match = s.id.match(/\d+/);
      return match ? parseInt(match[0], 10) : 1;
    });
    const nextIndex = Math.max(...indexes, 0) + 1;
    const newId = `api-${nextIndex}`;
    const label = `Server-${nextIndex}`;

    const lbNode = Array.from(SimulationEngine.nodes.values()).find(n => n.type === 'load-balancer');
    const dbNode = Array.from(SimulationEngine.nodes.values()).find(n => n.type === 'database');
    const cacheNode = Array.from(SimulationEngine.nodes.values()).find(n => n.type === 'cache');

    if (!lbNode) return; // Cannot autoscale if no load balancer exists

    // Calculate layout position for new node relative to existing nodes
    const existingNodePositions = apiServers.map(s => s.position || { x: 300, y: 100 });
    const avgX = existingNodePositions.reduce((sum, p) => sum + p.x, 0) / existingNodePositions.length;
    const maxY = Math.max(...existingNodePositions.map(p => p.y), 100);
    
    const newPosition = {
      x: avgX + (Math.random() - 0.5) * 40,
      y: maxY + 120
    };

    const newNode = {
      id: newId,
      type: 'api',
      label,
      status: 'active',
      health: 100,
      latency: 15,
      failureRate: 0,
      requestsHandled: 0,
      activeConnections: 0,
      position: newPosition
    };

    // Add to simulation nodes
    SimulationEngine.nodes.set(newId, newNode);

    // Create edges: LB -> API, API -> DB, API -> Cache
    const newEdges = [
      { id: `edge-lb-${newId}`, source: lbNode.id, target: newId, animated: true }
    ];
    if (dbNode) {
      newEdges.push({ id: `edge-${newId}-db`, source: newId, target: dbNode.id, animated: true });
    }
    if (cacheNode) {
      newEdges.push({ id: `edge-${newId}-cache`, source: newId, target: cacheNode.id, animated: true });
    }

    SimulationEngine.edges.push(...newEdges);

    SimulationEngine.log('INFO', `Autoscaling [SCALE-OUT] triggered: Spawned ${label}`);

    // Notify client to update state
    await this.pubClient.publish('simulation_events', JSON.stringify({
      type: 'autoscale_out',
      node: newNode,
      edges: newEdges,
      timestamp: Date.now()
    }));
  }

  async scaleIn(apiServers) {
    this.lastScaleTime = Date.now();

    // Sort to remove the highest index API server (avoid removing api-1)
    const sorted = [...apiServers].sort((a, b) => b.id.localeCompare(a.id));
    const nodeToRemove = sorted[0];

    if (!nodeToRemove || nodeToRemove.id === 'api-1') return; // Keep primary server

    // Remove from SimulationEngine
    SimulationEngine.nodes.delete(nodeToRemove.id);
    SimulationEngine.edges = SimulationEngine.edges.filter(e => e.source !== nodeToRemove.id && e.target !== nodeToRemove.id);

    SimulationEngine.log('INFO', `Autoscaling [SCALE-IN] triggered: Terminated ${nodeToRemove.label}`);

    // Notify client to update state
    await this.pubClient.publish('simulation_events', JSON.stringify({
      type: 'autoscale_in',
      nodeId: nodeToRemove.id,
      timestamp: Date.now()
    }));
  }

  stop() {
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = null;
    }
  }
}

const autoscalingInstance = new AutoscalingService();
module.exports = autoscalingInstance;
