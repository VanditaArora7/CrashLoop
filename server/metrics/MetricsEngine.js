const { getRedisClients } = require('../redis/client');

class MetricsEngine {
  constructor() {
    this.subClient = null;
    
    // Raw event counts in the current window (1 second)
    this.currentWindow = {
      requests: 0,
      successes: 0,
      failures: 0,
      retries: 0,
      latencies: [],
      cacheHits: 0,
      cacheMisses: 0,
      queueDepth: 0,
      dlqDepth: 0
    };
    
    this.history = []; // last 30 ticks
    this.maxHistoryLength = 30;
    this.onMetricsCallback = null;
    this.tickInterval = null;
  }

  async start(onMetricsEmit) {
    this.onMetricsCallback = onMetricsEmit;
    const clients = await getRedisClients();
    this.subClient = clients.subClient;

    // Subscribe to events
    await this.subClient.subscribe('simulation_events', (message) => {
      try {
        const event = JSON.parse(message);
        this.processEvent(event);
      } catch (err) {
        console.error('Failed to parse event in MetricsEngine', err);
      }
    });

    // Tick every 1 second
    this.tickInterval = setInterval(() => {
      this.calculateTick();
    }, 1000);
  }

  processEvent(event) {
    switch (event.type) {
      case 'request_start':
        this.currentWindow.requests++;
        break;
      case 'request_success':
        this.currentWindow.successes++;
        if (event.request && typeof event.request.latency === 'number') {
          this.currentWindow.latencies.push(event.request.latency);
        }
        break;
      case 'request_error':
        this.currentWindow.failures++;
        if (event.request && typeof event.request.latency === 'number') {
          this.currentWindow.latencies.push(event.request.latency);
        }
        break;
      case 'retry_triggered':
        this.currentWindow.retries++;
        break;
      case 'cache_hit':
        this.currentWindow.cacheHits++;
        break;
      case 'cache_miss':
        this.currentWindow.cacheMisses++;
        break;
      case 'queue_push':
      case 'queue_pop':
        this.currentWindow.queueDepth = event.depth || 0;
        break;
      case 'dlq_push':
        this.currentWindow.dlqDepth = event.dlqDepth || 0;
        break;
      default:
        break;
    }
  }

  calculateTick() {
    const latencies = this.currentWindow.latencies;
    const avgLatency = latencies.length > 0
      ? parseFloat((latencies.reduce((a, b) => a + b, 0) / latencies.length).toFixed(1))
      : 0;

    const p95Latency = this.calculatePercentile(latencies, 0.95);
    const p99Latency = this.calculatePercentile(latencies, 0.99);

    const totalCacheQueries = this.currentWindow.cacheHits + this.currentWindow.cacheMisses;
    const cacheHitRatio = totalCacheQueries > 0
      ? parseFloat((this.currentWindow.cacheHits / totalCacheQueries).toFixed(2))
      : 0;

    const tickMetrics = {
      requestsPerSec: this.currentWindow.requests,
      successPerSec: this.currentWindow.successes,
      failuresPerSec: this.currentWindow.failures,
      retries: this.currentWindow.retries,
      avgLatency,
      p95Latency,
      p99Latency,
      cacheHitRatio,
      queueDepth: this.currentWindow.queueDepth,
      dlqDepth: this.currentWindow.dlqDepth,
      timestamp: Date.now()
    };

    // Add to history
    this.history.push(tickMetrics);
    if (this.history.length > this.maxHistoryLength) {
      this.history.shift();
    }

    // Callback to Socket.IO to broadcast
    if (this.onMetricsCallback) {
      this.onMetricsCallback(tickMetrics, this.history);
    }

    // Reset current window counters (except queue and dlq depth which are absolute values)
    this.currentWindow.requests = 0;
    this.currentWindow.successes = 0;
    this.currentWindow.failures = 0;
    this.currentWindow.retries = 0;
    this.currentWindow.latencies = [];
    this.currentWindow.cacheHits = 0;
    this.currentWindow.cacheMisses = 0;
  }

  calculatePercentile(sortedArray, percentile) {
    if (!sortedArray || sortedArray.length === 0) return 0;
    const arr = [...sortedArray].sort((a, b) => a - b);
    const index = Math.ceil(arr.length * percentile) - 1;
    return parseFloat(arr[Math.max(0, index)].toFixed(1));
  }

  stop() {
    if (this.tickInterval) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
    }
  }
}

const metricsEngineInstance = new MetricsEngine();
module.exports = metricsEngineInstance;
