class RoutingStrategy {
  selectNode(nodes, context) {
    throw new Error('selectNode method must be implemented');
  }
}

class RoundRobinStrategy extends RoutingStrategy {
  constructor() {
    super();
    this.currentIndexMap = new Map(); // lbId -> index
  }

  selectNode(nodes, context) {
    const { lbId } = context;
    if (!nodes || nodes.length === 0) return null;

    let index = this.currentIndexMap.get(lbId) || 0;
    // Find next active/degraded node (exclude failed ones)
    const activeNodes = nodes.filter(n => n.status !== 'failed');
    if (activeNodes.length === 0) return null;

    const selected = activeNodes[index % activeNodes.length];
    this.currentIndexMap.set(lbId, (index + 1) % activeNodes.length);
    return selected;
  }
}

class LeastConnectionsStrategy extends RoutingStrategy {
  selectNode(nodes, context) {
    if (!nodes || nodes.length === 0) return null;
    const activeNodes = nodes.filter(n => n.status !== 'failed');
    if (activeNodes.length === 0) return null;

    // Find the one with minimum activeConnections
    return activeNodes.reduce((prev, curr) => {
      const prevConns = prev.activeConnections || 0;
      const currConns = curr.activeConnections || 0;
      return prevConns < currConns ? prev : curr;
    });
  }
}

class RandomStrategy extends RoutingStrategy {
  selectNode(nodes, context) {
    if (!nodes || nodes.length === 0) return null;
    const activeNodes = nodes.filter(n => n.status !== 'failed');
    if (activeNodes.length === 0) return null;

    const randomIndex = Math.floor(Math.random() * activeNodes.length);
    return activeNodes[randomIndex];
  }
}

module.exports = {
  RoundRobinStrategy,
  LeastConnectionsStrategy,
  RandomStrategy
};
