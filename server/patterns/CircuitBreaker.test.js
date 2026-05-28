const CircuitBreaker = require('./CircuitBreaker');

describe('CircuitBreaker', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('starts in CLOSED state and allows requests', () => {
    const cb = new CircuitBreaker();
    expect(cb.getState()).toBe('CLOSED');
    expect(cb.canRequest()).toBe(true);
  });

  test('opens after threshold consecutive failures', () => {
    const cb = new CircuitBreaker({ failureThreshold: 3 });
    cb.onFailure();
    cb.onFailure();
    expect(cb.getState()).toBe('CLOSED');
    cb.onFailure();
    expect(cb.getState()).toBe('OPEN');
  });

  test('blocks requests when OPEN', () => {
    const cb = new CircuitBreaker({ failureThreshold: 1 });
    cb.onFailure();
    expect(cb.getState()).toBe('OPEN');
    expect(cb.canRequest()).toBe(false);
  });

  test('transitions to HALF_OPEN after cooldown', () => {
    const cb = new CircuitBreaker({ failureThreshold: 1, cooldownPeriod: 5000 });
    cb.onFailure();
    expect(cb.getState()).toBe('OPEN');

    jest.advanceTimersByTime(5000);
    expect(cb.canRequest()).toBe(true);
    expect(cb.getState()).toBe('HALF_OPEN');
  });

  test('closes from HALF_OPEN on success', () => {
    const cb = new CircuitBreaker({ failureThreshold: 1, cooldownPeriod: 1000 });
    cb.onFailure();
    jest.advanceTimersByTime(1000);
    expect(cb.getState()).toBe('HALF_OPEN');

    cb.onSuccess();
    expect(cb.getState()).toBe('CLOSED');
    expect(cb.consecutiveFailures).toBe(0);
  });

  test('re-opens from HALF_OPEN on failure', () => {
    const cb = new CircuitBreaker({ failureThreshold: 2, cooldownPeriod: 1000 });
    cb.onFailure();
    cb.onFailure();
    expect(cb.getState()).toBe('OPEN');

    jest.advanceTimersByTime(1000);
    expect(cb.getState()).toBe('HALF_OPEN');

    cb.onFailure();
    expect(cb.getState()).toBe('OPEN');
  });

  test('resets failure count on success in CLOSED state', () => {
    const cb = new CircuitBreaker({ failureThreshold: 3 });
    cb.onFailure();
    cb.onFailure();
    expect(cb.consecutiveFailures).toBe(2);

    cb.onSuccess();
    expect(cb.consecutiveFailures).toBe(0);
    expect(cb.getState()).toBe('CLOSED');
  });

  test('uses default options when none provided', () => {
    const cb = new CircuitBreaker();
    expect(cb.failureThreshold).toBe(3);
    expect(cb.cooldownPeriod).toBe(5000);
  });

  test('uses custom options when provided', () => {
    const cb = new CircuitBreaker({ failureThreshold: 5, cooldownPeriod: 10000 });
    expect(cb.failureThreshold).toBe(5);
    expect(cb.cooldownPeriod).toBe(10000);
  });
});
