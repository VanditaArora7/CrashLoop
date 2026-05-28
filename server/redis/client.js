const { createClient } = require('redis');

let client = null;
let pubClient = null;
let subClient = null;

async function getRedisClients() {
  if (!client) {
    const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
    client = createClient({ url: redisUrl });
    pubClient = createClient({ url: redisUrl });
    subClient = createClient({ url: redisUrl });

    client.on('error', (err) => console.error('Redis Client Error', err));
    pubClient.on('error', (err) => console.error('Redis Pub Error', err));
    subClient.on('error', (err) => console.error('Redis Sub Error', err));

    await Promise.all([
      client.connect(),
      pubClient.connect(),
      subClient.connect()
    ]);
    console.log('Successfully connected to Redis (Client, Pub, Sub)');
  }
  return { client, pubClient, subClient };
}

module.exports = {
  getRedisClients
};
