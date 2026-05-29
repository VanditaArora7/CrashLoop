const { getRedisClients } = require('../redis/client');
const { RoundRobinStrategy, LeastConnectionsStrategy, RandomStrategy } = require('../patterns/RoutingStrategy');
const CircuitBreaker = require('../patterns/CircuitBreaker');
const RedisQueue = require('../queues/RedisQueue');

class SimulationEngine {
  constructor() {
    this.nodes = new Map(); // id -> node object
    this.edges = []; // array of { id, source, target }
    this.trafficInterval = null;
    this.redisClient = null;
    this.pubClient = null;
    this.routingStrategies = {
      'round-robin': new RoundRobinStrategy(),
      'least-connections': new LeastConnectionsStrategy(),
      'random': new RandomStrategy()
    };
    this.lbStrategies = new Map(); // lbNodeId -> strategy name ('round-robin' by default)
    
    // Circuit Breakers: Map of "apiNodeId:dependencyNodeId" -> CircuitBreaker instance
    this.circuitBreakers = new Map();
    
    // Message Queue Manager
    this.queueManager = new RedisQueue();
    
    // Request counter
    this.requestCounter = 0;
  }

  async init() {
    const clients = await getRedisClients();
    this.redisClient = clients.client;
    this.pubClient = clients.pubClient;
    await this.queueManager.init();

    // Start Queue Worker
    this.queueManager.startWorker(async (job) => {
      const queueNode = Array.from(this.nodes.values()).find(n => n.type === 'queue');
      const targetDb = (queueNode ? this.findDownstreamNode(queueNode.id, 'database') : null) || 
                       this.findDownstreamNode(job.nodeId, 'database');
      
      if (!targetDb || targetDb.status === 'failed') {
        return false;
      }

      if (queueNode) {
        // Publish hop event from Queue to DB
        await this.pubClient.publish('simulation_events', JSON.stringify({
          type: 'request_hop',
          requestId: job.id,
          fromNodeId: queueNode.id,
          toNodeId: targetDb.id,
          timestamp: Date.now()
        }));
      }

      targetDb.activeConnections++;
      try {
        const latency = (targetDb.latency || 50) + Math.random() * 20;
        await new Promise(resolve => setTimeout(resolve, latency));

        if (Math.random() < (targetDb.failureRate || 0)) {
          return false;
        }
        return true;
      } finally {
        targetDb.activeConnections = Math.max(0, targetDb.activeConnections - 1);
      }
    });
  }

  loadTopology(nodesList, edgesList) {
    this.nodes.clear();
    this.edges = [...edgesList];
    
    nodesList.forEach(node => {
      // Preserve telemetry properties if already existing, otherwise initialize
      const existing = this.nodes.get(node.id);
      this.nodes.set(node.id, {
        id: node.id,
        type: node.type,
        label: node.label || node.id,
        status: node.status || 'active', // 'active' | 'degraded' | 'failed'
        health: node.health !== undefined ? node.health : 100,
        latency: node.latency || (node.type === 'database' ? 50 : node.type === 'cache' ? 5 : 10),
        failureRate: node.failureRate || 0,
        requestsHandled: existing ? existing.requestsHandled : 0,
        activeConnections: 0,
        ...node
      });

      if (node.type === 'load-balancer') {
        this.lbStrategies.set(node.id, node.lbStrategy || 'round-robin');
      }
    });

    console.log(`Loaded topology with ${this.nodes.size} nodes and ${this.edges.length} edges.`);
  }

  setLoadBalancingStrategy(lbId, strategy) {
    if (this.routingStrategies[strategy]) {
      this.lbStrategies.set(lbId, strategy);
      this.log('INFO', `Load Balancer ${lbId} strategy set to ${strategy}`);
    }
  }

  setCacheHitRatio(nodeId, ratio) {
    const node = this.nodes.get(nodeId);
    if (node) {
      node.cacheHitRatio = Math.max(0, Math.min(1, parseFloat(ratio)));
      this.log('INFO', `Set Cache Hit Ratio of ${node.label} to ${(node.cacheHitRatio * 100).toFixed(0)}%`);
      this.publishNodeState(node);
    }
  }

  setCircuitBreakerConfig(apiId, dependencyId, config) {
    const cbKey = `${apiId}:${dependencyId}`;
    if (!this.circuitBreakers.has(cbKey)) {
      this.circuitBreakers.set(cbKey, new CircuitBreaker(config));
    } else {
      const cb = this.circuitBreakers.get(cbKey);
      if (config.failureThreshold !== undefined) {
        cb.failureThreshold = Math.max(1, parseInt(config.failureThreshold));
      }
      if (config.cooldownPeriod !== undefined) {
        cb.cooldownPeriod = Math.max(1000, parseInt(config.cooldownPeriod));
      }
    }
    this.log('INFO', `Circuit Breaker config updated for ${apiId} -> ${dependencyId}`);
  }

  setQueueWorkerRate(jobsPerSecond) {
    this.queueManager.setWorkerRate(jobsPerSecond);
    this.log('INFO', `Queue worker rate set to ${jobsPerSecond} jobs/sec`);
  }

  // Crash a node
  crashNode(id) {
    const node = this.nodes.get(id);
    if (node) {
      node.status = 'failed';
      node.health = 0;
      this.log('ERROR', `Node CRASHED: ${node.label || id}`);
      this.publishNodeState(node);
    }
  }

  // Repair a node
  repairNode(id) {
    const node = this.nodes.get(id);
    if (node) {
      node.status = 'active';
      node.health = 100;
      this.log('INFO', `Node REPAIRED: ${node.label || id}`);
      this.publishNodeState(node);

      // Reset circuit breakers connected to this node
      for (const [key, cb] of this.circuitBreakers.entries()) {
        if (key.endsWith(':' + id)) {
          cb.transitionTo('CLOSED');
          this.pubClient.publish('simulation_events', JSON.stringify({
            type: 'cb_state_change',
            apiId: key.split(':')[0],
            dependencyId: id,
            state: 'CLOSED',
            timestamp: Date.now()
          }));
        }
      }
    }
  }

  // Set node failure rate
  setFailureRate(id, rate) {
    const node = this.nodes.get(id);
    if (node) {
      node.failureRate = parseFloat(rate);
      this.log('WARN', `Set Failure Rate of ${node.label} to ${rate * 100}%`);
      this.publishNodeState(node);
    }
  }

  // Set node latency
  setLatency(id, ms) {
    const node = this.nodes.get(id);
    if (node) {
      node.latency = parseInt(ms);
      this.log('WARN', `Set Latency of ${node.label} to ${ms}ms`);
      this.publishNodeState(node);
    }
  }

  // Helper: Find all downstream targets of a node by type
  findDownstreamNodes(sourceId, targetType) {
    const targets = this.edges
      .filter(e => e.source === sourceId)
      .map(e => this.nodes.get(e.target))
      .filter(Boolean);
    
    if (targetType) {
      return targets.filter(t => t.type === targetType);
    }
    return targets;
  }

  findDownstreamNode(sourceId, targetType) {
    const nodes = this.findDownstreamNodes(sourceId, targetType);
    return nodes.length > 0 ? nodes[0] : null;
  }

  async startTraffic(requestsPerSecond) {
    if (this.trafficInterval) {
      clearInterval(this.trafficInterval);
    }

    // Cap RPS to prevent event loop starvation
    const MAX_RPS = 80;
    const effectiveRps = Math.min(Math.max(1, Math.floor(requestsPerSecond)), MAX_RPS);
    if (effectiveRps !== requestsPerSecond) {
      this.log('WARN', `RPS capped from ${requestsPerSecond} to ${effectiveRps} (max ${MAX_RPS})`);
    }

    this.log('INFO', `Starting traffic generation at ${effectiveRps} req/sec`);
    
    // Use a fixed 50ms tick interval and accumulate fractional requests
    const TICK_MS = 50;
    const requestsPerTick = effectiveRps / (1000 / TICK_MS);
    let accumulated = 0;

    this.trafficInterval = setInterval(async () => {
      const entryNodes = Array.from(this.nodes.values()).filter(n => n.type === 'cdn' || n.type === 'load-balancer');
      if (entryNodes.length === 0) return;

      accumulated += requestsPerTick;
      const toFire = Math.floor(accumulated);
      accumulated -= toFire;

      for (let i = 0; i < toFire; i++) {
        // Start a request at one of the entry points (prefer CDN, then LB)
        let startNode = entryNodes.find(n => n.type === 'cdn');
        if (!startNode) {
          startNode = entryNodes.find(n => n.type === 'load-balancer');
        }

        if (startNode) {
          this.requestCounter++;
          const reqId = `req-${this.requestCounter}-${Date.now().toString().slice(-4)}`;
          this.runRequestPipeline(reqId, startNode.id);
        }
      }
    }, TICK_MS);
  }

  stopTraffic() {
    if (this.trafficInterval) {
      clearInterval(this.trafficInterval);
      this.trafficInterval = null;
      this.log('INFO', `Traffic generation STOPPED`);
    }
  }

  async runRequestPipeline(reqId, startNodeId) {
    const request = {
      id: reqId,
      source: 'client',
      destination: startNodeId,
      latency: 0,
      retries: 0,
      status: 'pending',
      timestamp: Date.now()
    };

    try {
      await this.pubClient.publish('simulation_events', JSON.stringify({
        type: 'request_start',
        request,
        timestamp: Date.now()
      }));

      // Route the request
      const response = await this.routeRequest(request, startNodeId);
      
      await this.pubClient.publish('simulation_events', JSON.stringify({
        type: 'request_success',
        request: response,
        timestamp: Date.now()
      }));
    } catch (err) {
      request.status = 'failed';
      request.error = err.message;
      await this.pubClient.publish('simulation_events', JSON.stringify({
        type: 'request_error',
        request,
        timestamp: Date.now()
      }));
    }
  }

  // Traverses request from node to node
  async routeRequest(req, nodeId) {
    const node = this.nodes.get(nodeId);
    if (!node) {
      throw new Error(`Node ${nodeId} not found`);
    }

    node.activeConnections++;
    try {
      // Publish request hop
      await this.pubClient.publish('simulation_events', JSON.stringify({
        type: 'request_hop',
        requestId: req.id,
        fromNodeId: req.source || 'client',
        toNodeId: nodeId,
        timestamp: Date.now()
      }));

      req.source = nodeId;
      node.requestsHandled++;

      // 1. Crash Check
      if (node.status === 'failed') {
        node.health = 0;
        throw new Error(`Node ${node.label} is DOWN`);
      }

      // 2. Base Latency simulation
      let currentHopLatency = node.latency || 10;
      if (node.status === 'degraded') {
        currentHopLatency *= 3; // Degraded nodes are 3x slower
        node.health = Math.max(10, node.health - 2);
      } else {
        // Re-stabilize health
        node.health = Math.min(100, node.health + 1);
      }
      
      await new Promise(resolve => setTimeout(resolve, currentHopLatency));
      req.latency += currentHopLatency;

      // 3. Failure Check based on configured failure rate
      if (Math.random() < node.failureRate) {
        throw new Error(`Failure on ${node.label} due to injected error rate`);
      }

      // 4. Branching Node Behaviors
      if (node.type === 'cdn') {
        const hitRatio = node.cacheHitRatio !== undefined ? parseFloat(node.cacheHitRatio) : 0.6;
        const isCdnHit = Math.random() < Math.max(0, Math.min(1, hitRatio));
        if (isCdnHit) {
          this.log('INFO', `CDN Cache HIT for request ${req.id}`, { requestId: req.id });
          req.status = 'success';
          return req;
        }
        
        this.log('WARN', `CDN Cache MISS for request ${req.id}`, { requestId: req.id });
        // Find downstream load balancer
        const lb = this.findDownstreamNode(nodeId, 'load-balancer');
        if (!lb) {
          throw new Error('CDN missed, but no downstream Load Balancer connected');
        }
        return await this.routeRequest(req, lb.id);
      } 
      
      else if (node.type === 'load-balancer') {
        // Select API Server target
        const apis = this.findDownstreamNodes(nodeId, 'api');
        if (apis.length === 0) {
          throw new Error('Load Balancer has no backend API Servers connected');
        }

        const strategyName = this.lbStrategies.get(nodeId) || 'round-robin';
        const strategy = this.routingStrategies[strategyName];
        
        // Let's implement Load Balancer retries
        let targetApi = null;
        let apiSuccess = false;
        let apiError = null;

        while (req.retries < 3 && !apiSuccess) {
          targetApi = strategy.selectNode(apis, { lbId: nodeId });
          if (!targetApi) {
            throw new Error('No healthy API servers available');
          }

          try {
            this.log('INFO', `Routing request ${req.id} → ${targetApi.label} (${strategyName})`, { requestId: req.id });
            const res = await this.routeRequest(req, targetApi.id);
            apiSuccess = true;
            return res;
          } catch (err) {
            req.retries++;
            apiError = err;
            this.log('WARN', `Routing to ${targetApi.label} failed: ${err.message}. Retrying (${req.retries}/3)...`, { requestId: req.id });
            await this.pubClient.publish('simulation_events', JSON.stringify({
              type: 'retry_triggered',
              requestId: req.id,
              nodeId: targetApi.id,
              retryCount: req.retries,
              timestamp: Date.now()
            }));
          }
        }

        if (!apiSuccess) {
          throw apiError || new Error('Max retries exceeded');
        }
      } 
      
      else if (node.type === 'api') {
        // Check downstream Database
        const db = this.findDownstreamNode(nodeId, 'database');
        if (db) {
          // Get or create Circuit Breaker for this link
          const cbKey = `${nodeId}:${db.id}`;
          if (!this.circuitBreakers.has(cbKey)) {
            this.circuitBreakers.set(cbKey, new CircuitBreaker());
          }
          const cb = this.circuitBreakers.get(cbKey);

          if (!cb.canRequest()) {
            this.log('ERROR', `Circuit Breaker [OPEN] on ${node.label} for ${db.label}. Request blocked.`, { requestId: req.id });
            throw new Error(`Circuit Breaker OPEN for ${db.label}`);
          }

          try {
            // Check cache
            const cache = this.findDownstreamNode(nodeId, 'cache');
            let cacheHit = false;

            if (cache && cache.status !== 'failed') {
              // Perform a request hop to Cache node to animate the check
              const originalSource = req.source;
              await this.routeRequest(req, cache.id);
              req.source = originalSource; // Restore so downstream hops start from API server

              const cacheHitRatio = cache.cacheHitRatio !== undefined ? parseFloat(cache.cacheHitRatio) : 0.75;
              const isCacheHit = Math.random() < Math.max(0, Math.min(1, cacheHitRatio));
              
              if (isCacheHit) {
                cacheHit = true;
                this.log('INFO', `${node.label} cache HIT on ${cache.label}`, { requestId: req.id });
                await this.pubClient.publish('simulation_events', JSON.stringify({
                  type: 'cache_hit',
                  apiId: nodeId,
                  cacheId: cache.id,
                  timestamp: Date.now()
                }));
              } else {
                this.log('WARN', `${node.label} cache MISS on ${cache.label}`, { requestId: req.id });
                await this.pubClient.publish('simulation_events', JSON.stringify({
                  type: 'cache_miss',
                  apiId: nodeId,
                  cacheId: cache.id,
                  timestamp: Date.now()
                }));
              }
            }

            if (!cacheHit) {
              // Hit Database
              await this.routeRequest(req, db.id);
            }

            cb.onSuccess();
            // Publish circuit breaker state if it was open or half open
            if (cb.state === 'CLOSED') {
              await this.pubClient.publish('simulation_events', JSON.stringify({
                type: 'cb_state_change',
                apiId: nodeId,
                dependencyId: db.id,
                state: 'CLOSED',
                timestamp: Date.now()
              }));
            }
          } catch (dbErr) {
            cb.onFailure();
            const currentCbState = cb.getState();
            await this.pubClient.publish('simulation_events', JSON.stringify({
              type: 'cb_state_change',
              apiId: nodeId,
              dependencyId: db.id,
              state: currentCbState,
              timestamp: Date.now()
            }));
            throw dbErr;
          }
        }

        // Check if message queue is connected for async job offload
        const queue = this.findDownstreamNode(nodeId, 'queue');
        if (queue && queue.status !== 'failed') {
          // Route request to Queue node. This will trigger the hop API -> Queue and enqueue the job.
          const originalSource = req.source;
          await this.routeRequest(req, queue.id);
          req.source = originalSource; // Restore
        }

        req.status = 'success';
        return req;
      } 
      
      else if (node.type === 'queue') {
        // Enqueue job to Redis queue
        const job = {
          id: `job-${req.id}`,
          requestId: req.id,
          nodeId: req.source, // The API node that enqueued it
          task: 'process_async_task',
          createdAt: Date.now(),
          retries: 0
        };
        this.log('INFO', `Enqueued job ${job.id} to Queue ${node.label}`, { requestId: req.id });
        await this.queueManager.enqueue(job);
        req.status = 'success';
        return req;
      }

      else if (node.type === 'database' || node.type === 'cache') {
        req.status = 'success';
        return req;
      }

      throw new Error(`Unsupported node type: ${node.type}`);
    } finally {
      node.activeConnections = Math.max(0, node.activeConnections - 1);
    }
  }

  // Publish node state details for sync
  publishNodeState(node) {
    if (this.pubClient) {
      this.pubClient.publish('simulation_events', JSON.stringify({
        type: 'node_state_update',
        node: {
          id: node.id,
          status: node.status,
          health: node.health,
          latency: node.latency,
          failureRate: node.failureRate
        },
        timestamp: Date.now()
      }));
    }
  }

  log(level, message, meta = {}) {
    console.log(`[${level}] ${message}`);
    if (this.pubClient) {
      this.pubClient.publish('simulation_events', JSON.stringify({
        type: 'log',
        level,
        message,
        timestamp: Date.now(),
        ...meta
      }));
    }
  }
}

// Singleton SimulationEngine instance
const engineInstance = new SimulationEngine();
module.exports = engineInstance;
