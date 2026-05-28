const { io } = require('socket.io-client');

const SOCKET_URL = 'http://localhost:5001';

console.log('Connecting to socket server at ' + SOCKET_URL);
const socket = io(SOCKET_URL, {
  transports: ['websocket'],
  autoConnect: true
});

socket.on('connect', () => {
  console.log('Connected to socket server!');
  
  // Test 1: init_state (sandbox by default or whatever is currently loaded)
  socket.once('init_state', (data) => {
    console.log('\n--- Initial state on connection ---');
    console.log('Scenario:', data.scenario);
    console.log('Node Count:', data.nodes.length);
    console.log('Edge Count:', data.edges.length);

    // Test 2: Load load-balancing scenario
    console.log('\n--- Loading Scenario: load-balancing ---');
    socket.emit('load_scenario', {
      scenario: 'load-balancing',
      nodes: [
        { id: 'cdn-1', type: 'cdn', label: 'CDN Edge', position: { x: 50, y: 200 }, cacheHitRatio: 0.0 },
        { id: 'lb-1', type: 'load-balancer', label: 'Load Balancer', position: { x: 200, y: 200 }, lbStrategy: 'round-robin' },
        { id: 'api-1', type: 'api', label: 'Server-1', position: { x: 400, y: 80 } },
        { id: 'api-2', type: 'api', label: 'Server-2', position: { x: 400, y: 200 } },
        { id: 'api-3', type: 'api', label: 'Server-3', position: { x: 400, y: 320 } },
        { id: 'db-1', type: 'database', label: 'PostgreSQL DB', position: { x: 600, y: 200 } }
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
    });

    socket.once('init_state', (data2) => {
      console.log('Scenario loaded:', data2.scenario);
      console.log('Node Count:', data2.nodes.length);
      console.log('Edge Count:', data2.edges.length);
      
      const lbNode = data2.nodes.find(n => n.id === 'lb-1');
      console.log('LB Strategy in nodes array:', lbNode ? lbNode.lbStrategy : 'Not found');
      console.log('LB Strategy in lbStrategies map:', data2.lbStrategies ? data2.lbStrategies['lb-1'] : 'Not found');
      
      const cdnNode = data2.nodes.find(n => n.id === 'cdn-1');
      console.log('CDN Cache Hit Ratio:', cdnNode ? cdnNode.cacheHitRatio : 'Not found');
      
      if (data2.scenario !== 'load-balancing' || data2.nodes.length !== 6 || data2.edges.length !== 7) {
        console.error('ERROR: load-balancing scenario topology did not match expected values.');
        process.exit(1);
      }

      // Test 3: Load circuit-breaker scenario
      console.log('\n--- Loading Scenario: circuit-breaker ---');
      socket.emit('load_scenario', {
        scenario: 'circuit-breaker',
        nodes: [
          { id: 'cdn-1', type: 'cdn', label: 'CDN Edge', position: { x: 50, y: 180 }, cacheHitRatio: 0.0 },
          { id: 'lb-1', type: 'load-balancer', label: 'Load Balancer', position: { x: 220, y: 180 } },
          { id: 'api-1', type: 'api', label: 'Server-1', position: { x: 420, y: 180 } },
          { id: 'db-1', type: 'database', label: 'PostgreSQL DB', position: { x: 620, y: 180 }, failureRate: 0.7, latency: 120 }
        ],
        edges: [
          { id: 'edge-cdn-lb', source: 'cdn-1', target: 'lb-1' },
          { id: 'edge-lb-api1', source: 'lb-1', target: 'api-1' },
          { id: 'edge-api1-db', source: 'api-1', target: 'db-1' }
        ]
      });

      socket.once('init_state', (data3) => {
        console.log('Scenario loaded:', data3.scenario);
        console.log('Node Count:', data3.nodes.length);
        console.log('Edge Count:', data3.edges.length);
        
        const dbNode = data3.nodes.find(n => n.id === 'db-1');
        console.log('DB Failure Rate:', dbNode ? dbNode.failureRate : 'Not found');
        console.log('DB Latency:', dbNode ? dbNode.latency : 'Not found');

        const cacheNode = data3.nodes.find(n => n.type === 'cache');
        console.log('Is Cache Present:', cacheNode ? 'Yes' : 'No');

        if (data3.scenario !== 'circuit-breaker' || data3.nodes.length !== 4 || cacheNode) {
          console.error('ERROR: circuit-breaker scenario topology did not match expected values.');
          process.exit(1);
        }

        // Test 4: Reset layout on circuit-breaker scenario
        console.log('\n--- Resetting Layout (should stay on circuit-breaker) ---');
        socket.emit('reset_layout');

        socket.once('init_state', (data4) => {
          console.log('After reset - Scenario:', data4.scenario);
          console.log('After reset - Node Count:', data4.nodes.length);
          console.log('After reset - Edge Count:', data4.edges.length);

          const resetDbNode = data4.nodes.find(n => n.id === 'db-1');
          console.log('After reset - DB Failure Rate:', resetDbNode ? resetDbNode.failureRate : 'Not found');
          
          if (data4.scenario !== 'circuit-breaker' || data4.nodes.length !== 4) {
            console.error('ERROR: Resetting circuit-breaker scenario did not load circuit-breaker defaults.');
            process.exit(1);
          }

          console.log('\n======================================');
          console.log('  ALL SCENARIO TESTS PASSED SUCCESSFULLY!');
          console.log('======================================');
          socket.disconnect();
          process.exit(0);
        });
      });
    });
  });
});

socket.on('connect_error', (err) => {
  console.error('Connection failed:', err);
  process.exit(1);
});
