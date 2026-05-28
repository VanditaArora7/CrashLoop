class CircuitBreaker {
  constructor(options = {}) {
    this.failureThreshold = options.failureThreshold || 3;
    this.cooldownPeriod = options.cooldownPeriod || 5000; // ms
    this.state = 'CLOSED'; // 'CLOSED' | 'OPEN' | 'HALF_OPEN'
    this.consecutiveFailures = 0;
    this.lastStateChange = Date.now();
  }

  canRequest() {
    if (this.state === 'CLOSED') {
      return true;
    }

    if (this.state === 'OPEN') {
      const now = Date.now();
      if (now - this.lastStateChange >= this.cooldownPeriod) {
        this.transitionTo('HALF_OPEN');
        return true;
      }
      return false;
    }

    // HALF_OPEN allows requests to probe the downstream service
    return true;
  }

  onSuccess() {
    this.consecutiveFailures = 0;
    if (this.state === 'HALF_OPEN') {
      this.transitionTo('CLOSED');
    }
  }

  onFailure() {
    this.consecutiveFailures++;
    if (this.state === 'CLOSED' || this.state === 'HALF_OPEN') {
      if (this.consecutiveFailures >= this.failureThreshold) {
        this.transitionTo('OPEN');
      }
    }
  }

  transitionTo(newState) {
    const oldState = this.state;
    this.state = newState;
    this.lastStateChange = Date.now();
    if (newState === 'CLOSED') {
      this.consecutiveFailures = 0;
    }
    console.log(`Circuit Breaker changed state: ${oldState} -> ${newState}`);
  }

  getState() {
    // Proactively check if OPEN cooldown has expired to update status
    if (this.state === 'OPEN' && Date.now() - this.lastStateChange >= this.cooldownPeriod) {
      this.transitionTo('HALF_OPEN');
    }
    return this.state;
  }
}

module.exports = CircuitBreaker;
