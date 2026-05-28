const {
  RoundRobinStrategy,
  LeastConnectionsStrategy,
  RandomStrategy
} = require('./RoutingStrategy');

describe('RoundRobinStrategy', () => {
  test('cycles through nodes in order', () => {
    const strategy = new RoundRobinStrategy();
    const nodes = [
      { id: 'a', status: 'active' },
      { id: 'b', status: 'active' },
      { id: 'c', status: 'active' }
    ];

    expect(strategy.selectNode(nodes, { lbId: 'lb-1' }).id).toBe('a');
    expect(strategy.selectNode(nodes, { lbId: 'lb-1' }).id).toBe('b');
    expect(strategy.selectNode(nodes, { lbId: 'lb-1' }).id).toBe('c');
    expect(strategy.selectNode(nodes, { lbId: 'lb-1' }).id).toBe('a');
  });

  test('skips failed nodes', () => {
    const strategy = new RoundRobinStrategy();
    const nodes = [
      { id: 'a', status: 'failed' },
      { id: 'b', status: 'active' },
      { id: 'c', status: 'active' }
    ];

    const selected = strategy.selectNode(nodes, { lbId: 'lb-1' });
    expect(selected.id).not.toBe('a');
  });

  test('returns null when all nodes failed', () => {
    const strategy = new RoundRobinStrategy();
    const nodes = [
      { id: 'a', status: 'failed' },
      { id: 'b', status: 'failed' }
    ];

    expect(strategy.selectNode(nodes, { lbId: 'lb-1' })).toBeNull();
  });

  test('returns null for empty array', () => {
    const strategy = new RoundRobinStrategy();
    expect(strategy.selectNode([], { lbId: 'lb-1' })).toBeNull();
  });

  test('tracks index independently per load balancer', () => {
    const strategy = new RoundRobinStrategy();
    const nodes = [
      { id: 'a', status: 'active' },
      { id: 'b', status: 'active' }
    ];

    expect(strategy.selectNode(nodes, { lbId: 'lb-1' }).id).toBe('a');
    expect(strategy.selectNode(nodes, { lbId: 'lb-2' }).id).toBe('a');
    expect(strategy.selectNode(nodes, { lbId: 'lb-1' }).id).toBe('b');
    expect(strategy.selectNode(nodes, { lbId: 'lb-2' }).id).toBe('b');
  });
});

describe('LeastConnectionsStrategy', () => {
  test('selects node with lowest active connections', () => {
    const strategy = new LeastConnectionsStrategy();
    const nodes = [
      { id: 'a', status: 'active', activeConnections: 5 },
      { id: 'b', status: 'active', activeConnections: 2 },
      { id: 'c', status: 'active', activeConnections: 8 }
    ];

    expect(strategy.selectNode(nodes, {}).id).toBe('b');
  });

  test('defaults to 0 when activeConnections is undefined', () => {
    const strategy = new LeastConnectionsStrategy();
    const nodes = [
      { id: 'a', status: 'active', activeConnections: 5 },
      { id: 'b', status: 'active' }
    ];

    expect(strategy.selectNode(nodes, {}).id).toBe('b');
  });

  test('skips failed nodes', () => {
    const strategy = new LeastConnectionsStrategy();
    const nodes = [
      { id: 'a', status: 'failed', activeConnections: 0 },
      { id: 'b', status: 'active', activeConnections: 5 }
    ];

    expect(strategy.selectNode(nodes, {}).id).toBe('b');
  });

  test('returns null when all nodes failed', () => {
    const strategy = new LeastConnectionsStrategy();
    const nodes = [
      { id: 'a', status: 'failed' },
      { id: 'b', status: 'failed' }
    ];

    expect(strategy.selectNode(nodes, {})).toBeNull();
  });

  test('returns null for empty array', () => {
    const strategy = new LeastConnectionsStrategy();
    expect(strategy.selectNode([], {})).toBeNull();
  });
});

describe('RandomStrategy', () => {
  test('selects a random active node', () => {
    const strategy = new RandomStrategy();
    const nodes = [
      { id: 'a', status: 'active' },
      { id: 'b', status: 'active' },
      { id: 'c', status: 'active' }
    ];

    const selected = strategy.selectNode(nodes, {});
    expect(selected).not.toBeNull();
    expect(['a', 'b', 'c']).toContain(selected.id);
  });

  test('skips failed nodes', () => {
    const strategy = new RandomStrategy();
    const nodes = [
      { id: 'a', status: 'failed' },
      { id: 'b', status: 'active' }
    ];

    // Run multiple times to reduce chance of random false positive
    for (let i = 0; i < 20; i++) {
      expect(strategy.selectNode(nodes, {}).id).toBe('b');
    }
  });

  test('returns null when all nodes failed', () => {
    const strategy = new RandomStrategy();
    const nodes = [
      { id: 'a', status: 'failed' },
      { id: 'b', status: 'failed' }
    ];

    expect(strategy.selectNode(nodes, {})).toBeNull();
  });

  test('returns null for empty array', () => {
    const strategy = new RandomStrategy();
    expect(strategy.selectNode([], {})).toBeNull();
  });
});
