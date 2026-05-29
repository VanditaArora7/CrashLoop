const { getRedisClients } = require('../redis/client');

class RedisQueue {
  constructor(queueName = 'crashloop:queue:jobs', dlqName = 'crashloop:queue:dlq') {
    this.queueName = queueName;
    this.dlqName = dlqName;
    this.redisClient = null;
    this.pubClient = null;
    this.workerInterval = null;
    this.isProcessing = false;
    this.workerLatency = 150; // ms per job
    this.depth = 0;
    this.dlqDepth = 0;
  }

  async init() {
    const clients = await getRedisClients();
    this.redisClient = clients.client;
    this.pubClient = clients.pubClient;
    // Clear any previous jobs to start fresh
    await this.redisClient.del(this.queueName);
    await this.redisClient.del(this.dlqName);
    this.depth = 0;
    this.dlqDepth = 0;
  }

  async enqueue(job) {
    if (!this.redisClient) return;
    const jobString = JSON.stringify({
      ...job,
      enqueuedAt: Date.now(),
      retries: job.retries || 0
    });
    await this.redisClient.rPush(this.queueName, jobString);
    const depth = await this.getDepth();
    this.depth = depth;
    
    // Publish queue event
    await this.pubClient.publish('simulation_events', JSON.stringify({
      type: 'queue_push',
      queueName: this.queueName,
      job,
      depth,
      timestamp: Date.now()
    }));
  }

  async dequeue() {
    if (!this.redisClient) return null;
    const jobString = await this.redisClient.lPop(this.queueName);
    if (!jobString) return null;
    return JSON.parse(jobString);
  }

  async getDepth() {
    if (!this.redisClient) return 0;
    return await this.redisClient.lLen(this.queueName);
  }

  async getDlqDepth() {
    if (!this.redisClient) return 0;
    return await this.redisClient.lLen(this.dlqName);
  }

  setWorkerRate(jobsPerSecond) {
    const rate = Math.max(1, Math.min(50, Math.floor(jobsPerSecond)));
    this.workerIntervalMs = 1000 / rate;
    // Restart worker if running to apply new rate
    if (this.workerInterval) {
      this.stopWorker();
      this.startWorker(this.onProcessJobCallback);
    }
  }

  startWorker(onProcessJob) {
    if (this.workerInterval) return;
    this.onProcessJobCallback = onProcessJob;
    const intervalMs = this.workerIntervalMs || 200;
    this.workerInterval = setInterval(async () => {
      if (this.isProcessing) return;
      this.isProcessing = true;
      try {
        const job = await this.dequeue();
        if (job) {
          const depth = await this.getDepth();
          this.depth = depth;

          // Publish pop event
          await this.pubClient.publish('simulation_events', JSON.stringify({
            type: 'queue_pop',
            queueName: this.queueName,
            job,
            depth,
            timestamp: Date.now()
          }));

          // Simulate worker latency
          await new Promise(resolve => setTimeout(resolve, this.workerLatency));

          // Run processing callback
          const success = await onProcessJob(job);
          if (!success) {
            // Check retry limit
            if (job.retries < 3) {
              job.retries++;
              console.log(`Job failed. Retrying... (${job.retries}/3)`);
              await this.enqueue(job);
            } else {
              // Dead letter queue
              console.log(`Job exceeded retries. Sending to DLQ.`);
              await this.redisClient.rPush(this.dlqName, JSON.stringify(job));
              const dlqDepth = await this.getDlqDepth();
              this.dlqDepth = dlqDepth;

              await this.pubClient.publish('simulation_events', JSON.stringify({
                type: 'dlq_push',
                queueName: this.dlqName,
                job,
                dlqDepth,
                timestamp: Date.now()
              }));
            }
          }
        }
      } catch (err) {
        console.error('Error in Queue Worker:', err);
      } finally {
        this.isProcessing = false;
      }
    }, intervalMs);
  }

  stopWorker() {
    if (this.workerInterval) {
      clearInterval(this.workerInterval);
      this.workerInterval = null;
    }
  }

  async clear() {
    if (!this.redisClient) return;
    await this.redisClient.del(this.queueName);
    await this.redisClient.del(this.dlqName);
    this.depth = 0;
    this.dlqDepth = 0;
  }
}

module.exports = RedisQueue;
