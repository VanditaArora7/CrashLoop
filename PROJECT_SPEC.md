# CrashLoop — Comprehensive Development Spec

> **Document Purpose:** A living specification for modifications, improvements, customizations, and new features for the CrashLoop distributed systems simulation playground.  
> **Last Updated:** 2026-05-27  
> **Current Stack:** React 19 + Vite + Tailwind v4 (Client) · Node.js + Express + Socket.IO + Redis (Server)

---

## Table of Contents

1. [Current Architecture Overview](#1-current-architecture-overview)
2. [Modifications](#2-modifications)
3. [Improvements](#3-improvements)
   - [3.1 Log Viewer Overhaul (Priority)](#31-log-viewer-overhaul-priority)
   - [3.2 General Improvements](#32-general-improvements)
4. [Customizations](#4-customizations)
5. [Possible New Features](#5-possible-new-features)
6. [Multi-Phased Carry-Out Plan](#6-multi-phased-carry-out-plan)

---

## 1. Current Architecture Overview

### Client (`/client`)
- **Framework:** React 19 with Vite
- **Styling:** Tailwind CSS v4 (with v3 legacy config), glassmorphism dark theme
- **State:** Pure React `useState` / `useEffect` (no Redux/Zustand)
- **Canvas:** `@xyflow/react` (React Flow) for drag-and-drop topology graphs
- **Charts:** Recharts for real-time metrics
- **Icons:** `lucide-react`
- **Real-time:** Socket.IO client (websocket transport only)
- **Unused Dep:** `framer-motion` installed but never imported

### Server (`/server`)
- **Runtime:** Node.js + Express
- **Real-time:** Socket.IO (CORS `*`)
- **Data Store:** Redis (Pub/Sub, lists for queues, JSON persistence)
- **Core Engine:** `SimulationEngine` — generates synthetic traffic, routes requests, simulates latency/failures/caching/CB
- **Metrics:** `MetricsEngine` — 1-second tick aggregation, 30-tick rolling history
- **Patterns:** CircuitBreaker, RoutingStrategy (RoundRobin, LeastConnections, Random)
- **Queue:** `RedisQueue` — worker loop (200ms), retry ×3, DLQ
- **Autoscaling:** `AutoscalingService` — scale-out/in for API nodes (sandbox only)

### Existing Scenarios
| Scenario | Description |
|----------|-------------|
| Sandbox | Free-form topology builder with full node palette |
| Load Balancing | 3 API servers behind LB; strategy switching |
| Circuit Breaker | Degraded DB (70% fail) triggers CB on API |
| Message Queue | API offloads to queue; observe DLQ growth |

---

## 2. Modifications

> Changes to existing behavior, logic, or architecture.

### MOD-01: Unify Scenario Topology Definitions
- **Current:** `SCENARIO_TOPOLOGIES` is duplicated in both `client/src/App.jsx` and `server/sockets/socketHandler.js`
- **Change:** Centralize in a shared JSON/YAML file or fetch from server on client boot
- **Impact:** Eliminates drift between client preview and server simulation

### MOD-02: Proper Request Rate Limiting
- **Current:** Traffic uses `setInterval(1000 / rps)` with no ceiling protection; at 100 rps interval becomes 10ms and can starve the event loop
- **Change:** Cap effective RPS to 80, or batch multiple requests per tick, or use a proper token-bucket rate limiter
- **Impact:** Prevents server overload and CPU thrashing at high RPS

### MOD-03: Fix Node Drag Sync Race Condition
- **Current:** `onNodeDragStop` captures `nodes` from closure, then uses `setTimeout` to emit; stale `nodes` reference can miss concurrent updates
- **Change:** Use a ref to always access latest nodes, or emit using React Flow's `getNodes()` via the instance
- **Impact:** Reliable position persistence

### MOD-04: Remove Unused Dependency
- **Current:** `framer-motion` is in `package.json` but never imported
- **Change:** Remove from dependencies to reduce bundle size and install time
- **Impact:** Cleaner dependency tree

### MOD-05: Circuit Breaker Config Per Node
- **Current:** `CircuitBreaker` uses hardcoded `failureThreshold: 3` and `cooldownPeriod: 5000ms`
- **Change:** Allow per-link configuration via `node_control` events or node properties
- **Impact:** More realistic chaos engineering scenarios

### MOD-06: Queue Worker Rate Should Be Configurable
- **Current:** Hardcoded 200ms interval (5 jobs/sec) in `RedisQueue`
- **Change:** Expose worker rate as a node property or slider in the UI
- **Impact:** Users can simulate faster/slower consumers

### MOD-07: Telemetry Updates Should Be Throttled
- **Current:** `telemetry_update` and `metrics_update` emit every 1s to ALL sockets unconditionally
- **Change:** Skip emit if no clients are connected; batch if multiple events stack
- **Impact:** Reduced Redis Pub/Sub and Socket.IO overhead

### MOD-08: Autoscaling Should Respect Canvas Bounds
- **Current:** `scaleOut()` positions new nodes with `maxY + 120` which can push nodes off-screen
- **Change:** Use canvas viewport size or auto-fit after scale events
- **Impact:** Better UX in sandbox autoscaling demos

### MOD-09: Cache Hit Ratio Should Be Adjustable
- **Current:** CDN `cacheHitRatio` is set per scenario but not adjustable at runtime
- **Change:** Add slider for CDN and Cache nodes in the inspector drawer
- **Impact:** More interactive experimentation

---

## 3. Improvements

### 3.1 Log Viewer Overhaul (Priority)

The Log Viewer is a critical observability surface. The current implementation shows timestamp, level, and message — but lacks filtering, search, structured inspection, traceability, and operational controls expected in a simulation dashboard.

---

#### LOG-01: Log Level Filter Bar
**Current:** All logs stream indiscriminately.  
**Target:** Add a compact filter bar with toggle chips for `ALL | INFO | WARN | ERROR`.  
- Active filters determine which logs render (client-side filter)
- Filter state persists per scenario session
- Show a muted badge count next to each inactive filter (e.g., `ERROR · 12`)
- Consider adding event-type filters beyond levels: `request`, `cache`, `circuit`, `queue`, `autoscale`

---

#### LOG-02: Live Search with Highlighting
**Current:** No way to find specific messages.  
**Target:** Add a search input in the Log Viewer header.
- Debounced search (150ms) across `message`, `requestId`, `nodeId`, `event.type`
- Highlight matched substrings with a subtle background (e.g., `bg-amber-500/20`)
- Show "X of Y matches" indicator with up/down navigation arrows
- `Escape` clears search; `Ctrl+F` focuses search input when Log Viewer is hovered
- Empty-state message when search yields no results

---

#### LOG-03: Expandable Log Detail Drawer
**Current:** Each log shows only timestamp + level + message string.  
**Target:** Click any log row to expand and reveal its full raw event payload.
- Expansion shows structured JSON of the underlying `simulation_event` payload
- Syntax-highlighted JSON (even basic key-coloring improves scanability)
- Collapse on second click or when clicking another row (accordion behavior)
- Copy raw JSON button inside expanded view
- For `request_hop` events: show a mini path breadcrumb (`CDN → LB → API-1 → DB`)

---

#### LOG-04: Request ID Traceability
**Current:** Request IDs appear in messages as plain text.  
**Target:** Make `requestId` values interactive and traceable.
- Detect and badge `requestId` patterns (e.g., `req-123-4567`) with a monospace pill
- Clicking a `requestId` filters the entire log stream to only entries for that request
- Visual "trace mode" indicator with a clear-trace button
- Optional: Show a mini waterfall of hops for the selected request (time-ordered list)
- Server enhancement: ensure ALL events in a request lifecycle carry the same `requestId`

---

#### LOG-05: Log Action Toolbar
**Current:** No operational controls beyond scroll and snap.  
**Target:** Add a persistent toolbar row above the log list.
| Button | Action |
|--------|--------|
| 🗑️ Clear | Purge all logs (with `Shift+Click` confirmation) |
| 📋 Copy All | Copy entire log buffer as formatted text |
| ⬇️ Export | Download logs as `.json` or `.txt` |
| 📌 Pin | Pin important log entries so they survive clear |
| ⏸️ Pause | Pause incoming log stream (retain buffer, drop new) |
| 🔍 Filter | Quick-toggle filter panel |

---

#### LOG-06: Pause-on-Hover
**Current:** During high-RPS simulations, critical logs can scroll past too fast.  
**Target:** Auto-pause log ingestion when the mouse is hovering over the log list.
- Visual indicator: a subtle "Paused — hover to resume" overlay
- New events still accumulate in a hidden buffer (max 50)
- On mouse leave, optionally auto-resume OR show a "Catch Up · 23 new" button
- Respects the manual Pause toggle (LOG-05) — manual pause overrides hover behavior

---

#### LOG-07: Event-Type Color Coding
**Current:** Only log `level` (INFO/WARN/ERROR) has color.  
**Target:** Add a left border or icon color based on `event.type`.
| Event Type | Border Color | Icon |
|------------|-------------|------|
| `request_start` | `emerald-500` | ArrowRight |
| `request_hop` | `blue-500` | ArrowRightCircle |
| `request_success` | `emerald-400` | CheckCircle |
| `request_error` | `red-500` | XCircle |
| `retry_triggered` | `amber-500` | RotateCcw |
| `cache_hit` | `sky-400` | Zap |
| `cache_miss` | `zinc-500` | ZapOff |
| `cb_state_change` | `orange-500` | ShieldAlert |
| `autoscale_out` | `purple-400` | PlusCircle |
| `autoscale_in` | `pink-400` | MinusCircle |
| `queue_push` | `indigo-400` | Layers |
| `dlq_push` | `rose-500` | AlertTriangle |

---

#### LOG-08: Relative Timestamps
**Current:** Absolute `HH:MM:SS` only.  
**Target:** Show relative time when recent, absolute when older.
- `< 60s` ago: show `"2.4s ago"`, `"just now"`
- `60s – 1h`: show `"3m 12s ago"`
- `> 1h`: show absolute `HH:MM:SS`
- Toggle in settings: absolute vs. relative
- Hover over relative timestamp to see absolute time in tooltip

---

#### LOG-09: Log Density / Throughput Mini-Sparkline
**Current:** No visual sense of log velocity.  
**Target:** Add a micro sparkline in the header showing logs-per-second over the last 10 seconds.
- 10 data points, 1s resolution
- Bar or area chart, ~30px tall
- Color adapts: green (< 10/s), yellow (10–40/s), red (> 40/s)
- Clicking the sparkline opens a zoomed "Log Traffic" modal

---

#### LOG-10: Keyboard Navigation
**Current:** Arrow keys scroll the page, not the log list.  
**Target:** When Log Viewer is focused, enable vim-style navigation.
| Key | Action |
|-----|--------|
| `↑ / ↓` | Select previous / next log row |
| `Enter` | Expand/collapse selected log |
| `Home` | Jump to first log |
| `End` | Jump to last log (and enable snap) |
| `PageUp / PageDown` | Scroll by viewport height |
| `/` | Focus search input |
| `f` | Cycle filter (ALL → INFO → WARN → ERROR → ALL) |
| `c` | Clear logs |
| `p` | Toggle pause |

---

#### LOG-11: Smart Log Grouping (Deduplication)
**Current:** Identical messages repeat with new timestamps, wasting space.  
**Target:** Collapse consecutive identical messages into a grouped row.
- Group by `(level, message, event.type)` over a 3-second sliding window
- Render as: `[WARN] Cache MISS on Redis Cache  ·  ×12 in 2.3s`
- Expand group to see individual timestamps
- Grouped rows get a subtle left indent or badge
- Auto-ungroup when filtered/searching

---

#### LOG-12: Jump-to-Node Integration
**Current:** Logs mention nodes (e.g., `"Node CRASHED: Server-1"`) but are not interactive.  
**Target:** Detect node references and make them clickable.
- Regex-detect `nodeId` patterns in messages and wrap in a clickable pill
- Clicking pans/zooms the canvas to center that node and briefly highlights it with a glow ring
- Works for `requestId`, `nodeId`, `jobId`, `edgeId`
- Requires passing a `focusNode(nodeId)` callback from `Canvas` → `App` → `LogViewer`

---

#### LOG-13: Log Buffer Size Indicator & Control
**Current:** Hard cap of 150 entries in `App.jsx` with no UI indication.  
**Target:** Surface buffer state and let users adjust it.
- Header badge: `"147 / 150"` turning amber when > 80%, red when at cap
- Dropdown selector: `100 · 250 · 500 · 1000 · 5000` max entries
- When cap is reached, show a subtle "oldest entries dropped" toast once
- Memory warning if user selects 5000+ on low-end devices

---

#### LOG-14: Severity Histogram Bar
**Current:** No aggregate view of log distribution.  
**Target:** Add a thin stacked bar above the log list.
- Segments: INFO (green), WARN (amber), ERROR (red)
- Each segment width = proportion in current buffer
- Click a segment to filter by that level
- Tooltip on hover shows exact counts
- Updates every 1s

---

#### LOG-15: Log Viewer Settings Panel
**Current:** No user preferences for log display.  
**Target:** Add a small settings gear icon opening a popover panel.
| Setting | Options | Default |
|---------|---------|---------|
| Timestamp format | Relative · Absolute · Both | Relative |
| Font size | Small · Medium · Large | Small |
| Line wrap | On · Off | On |
| Max entries | 100 · 250 · 500 · 1000 · 5000 | 150 |
| Auto-pause on hover | On · Off | On |
| Group duplicates | On · Off | On |
| Show event icons | On · Off | On |
| Color theme | Default · High Contrast · Minimal | Default |

---

### 3.2 General Improvements

#### IMP-01: Add TypeScript (Client + Server)
- **Scope:** Gradual migration; start with shared types (Node, Edge, Event payloads)
- **Benefit:** Catch drift between client/server contracts, better IDE support

#### IMP-02: Add Unit & Integration Tests
- **Client:** Vitest + React Testing Library for components, socket event mocking
- **Server:** Jest/Mocha for SimulationEngine, MetricsEngine, CircuitBreaker, RedisQueue
- **E2E:** Playwright or Cypress for scenario flows

#### IMP-03: Add Prettier & Husky Git Hooks
- **Scope:** Format on commit, enforce lint rules
- **Benefit:** Consistent code style across contributors

#### IMP-04: Add Error Boundaries (Client)
- **Scope:** Wrap Canvas, Dashboard, and LogViewer in React Error Boundaries
- **Benefit:** One crashed widget doesn't kill the entire app

#### IMP-05: Add Connection Status Indicator
- **Scope:** Visual indicator in header when socket disconnects/reconnects
- **Benefit:** Users know when telemetry is stale

#### IMP-06: Add Keyboard Shortcuts
- **Scope:** `Space` = start/stop simulation, `Delete` = remove selected node, `R` = reset layout, `Ctrl+Z` = undo topology change, `Ctrl+Shift+Z` / `Ctrl+Y` = redo
- **Benefit:** Power-user productivity

#### IMP-07: Add Undo / Redo for Topology Changes
- **Scope:** Maintain a history stack of topology states (max 20)
- **Benefit:** Safer experimentation in sandbox

#### IMP-08: Improve Mobile Responsiveness
- **Scope:** Collapse sidebar into drawer, stack dashboard cards, touch-friendly controls
- **Benefit:** Usable on tablets for demos

#### IMP-09: Add Export / Import Topology JSON
- **Scope:** Download current topology as `.json`, drag-drop to upload
- **Benefit:** Share scenarios between users/sessions

#### IMP-10: Add P95 / P99 Latency Metrics
- **Scope:** Track percentile latencies in `MetricsEngine`, display in dashboard
- **Benefit:** More realistic SRE-style observability

#### IMP-11: Add Request Tracing / Waterfall View
- **Scope:** Click a log entry to see its full hop path with per-hop latency
- **Benefit:** Deep inspection of individual request journeys

#### IMP-12: Add Tooltips & Onboarding Tour
- **Scope:** `react-joyride` or custom tour for first-time users
- **Benefit:** Lower barrier to entry for distributed systems learners

#### IMP-13: Server-Side Input Validation
- **Scope:** Validate `update_topology`, `node_control`, and `start_simulation` payloads with Zod/Joi
- **Benefit:** Prevent malformed data from crashing the simulation engine

#### IMP-14: Improve Recharts Performance
- **Scope:** Replace `ResponsiveContainer` with fixed dimensions or debounce resizes; memoize chart data
- **Benefit:** Reduce re-render cost on every metrics tick

#### IMP-15: Visually Redesign Pre-Built Scenario Diagrams
- **Scope:** The three pre-built playgrounds (Load Balancing, Circuit Breaker, Message Queue) should have topology layouts that are visually designed to reflect their topic:
  - **Load Balancing:** Fan-out layout — LB node centered left, API replica nodes stacked vertically on the right, clear visual symmetry showing traffic distribution. Use distinct colors for each replica server.
  - **Circuit Breaker:** Linear pipeline layout — CDN → LB → API → DB in a straight horizontal line, emphasizing the single critical path. The API→DB edge should visually stand out (thicker, labeled) since that's where the breaker lives.
  - **Message Queue:** Buffer-style layout — API node on the left, Queue node in the center as a large "buffer" shape, DB on the right. The queue should be visually prominent (larger or centered) to emphasize its role as the pressure-relief valve.
- **Benefit:** Users can instantly grasp the concept just by looking at the diagram shape, before reading any text or starting the simulation

---

## 4. Customizations

### CUST-01: Theme System (Light / Dark / High-Contrast)
- **Scope:** CSS custom properties for colors, toggle in header
- **Benefit:** Accessibility and user preference

### CUST-02: Configurable Metrics Dashboard Layout
- **Scope:** Let users show/hide specific cards, reorder charts, resize panels
- **Benefit:** Personalized observability view

### CUST-03: Custom Node Icons & Labels
- **Scope:** Allow users to rename nodes and pick from an icon set
- **Benefit:** More realistic architecture diagrams

### CUST-04: Adjustable Simulation Parameters per Scenario
- **Scope:** Global settings panel for default latency ranges, failure probability floors, queue worker rate, CB thresholds
- **Benefit:** Faster scenario tweaking without rebuilding

### CUST-05: Custom Color Coding for Node Status
- **Scope:** User-defined status colors (active, degraded, failed, circuit-open)
- **Benefit:** Accessibility and branding

### CUST-06: Configurable Log Viewer
- **Scope:** See [LOG-15](#log-15-log-viewer-settings-panel)
- **Benefit:** Better readability for different screens

### CUST-07: Custom Edge Styles
- **Scope:** Dash patterns, colors, thickness based on traffic type or user preference
- **Benefit:** More expressive topology diagrams

---

## 5. Possible New Features

### FEAT-01: New Scenario — "Distributed Consensus / Leader Election"
- **Concept:** Simulate Raft-style leader election with 3–5 database nodes
- **Visuals:** Show leader/follower states, heartbeat edges, election timeouts, split-brain scenarios
- **Engine Work:** New node type `db-cluster`, leader election logic, term counters

### FEAT-02: New Scenario — "Rate Limiting & Throttling"
- **Concept:** Token bucket / leaky bucket rate limiter in front of API nodes
- **Visuals:** Bucket fill level on node, 429 responses, retry-after headers
- **Engine Work:** RateLimiter class, per-client token tracking

### FEAT-03: New Scenario — "Retry Storm & Backpressure"
- **Concept:** Clients retry with exponential backoff; show thundering herd vs. jitter
- **Visuals:** Retry count per request, backoff delay chart, cascading failure graph
- **Engine Work:** Client-side retry simulation with configurable strategies

### FEAT-04: New Scenario — "Database Sharding"
- **Concept:** Shard keys route to different DB partitions
- **Visuals:** Shard ring/hash distribution, hot shard detection, cross-shard queries
- **Engine Work:** Shard router, hash function, per-shard metrics

### FEAT-05: New Scenario — "Service Mesh & mTLS"
- **Concept:** Sidecar proxies between every service, certificate rotation
- **Visuals:** Lock icons on edges, cert expiry countdown, handshake latency
- **Engine Work:** Proxy nodes, certificate state machine

### FEAT-06: New Scenario — "Chaos Engineering — Random Failures"
- **Concept:** Monkey-style random node kills, network partitions, latency spikes
- **Visuals:** Chaos schedule, blast radius, recovery timeline
- **Engine Work:** Chaos scheduler with cron-like expressions

### FEAT-07: New Node Type — "Firewall / WAF"
- **Concept:** Block malicious requests based on rules
- **Visuals:** Blocked request count, rule hit log, IP reputation score
- **Engine Work:** Rule engine, request classification

### FEAT-08: New Node Type — "Object Storage (S3-style)"
- **Concept:** Simulate upload/download with multipart, eventual consistency
- **Visuals:** Transfer progress, consistency lag, storage class tiers
- **Engine Work:** Storage simulation with size/throughput limits

### FEAT-09: New Node Type — "Search Index (Elasticsearch-style)"
- **Concept:** Indexing latency, query routing, replica shards
- **Visuals:** Shard allocation, query cache hit, indexing rate
- **Engine Work:** Index sharding, search query simulation

### FEAT-10: Multi-User Collaborative Sessions
- **Concept:** Multiple users edit the same topology in real-time
- **Visuals:** Cursor avatars, user labels, conflict resolution UI
- **Engine Work:** Socket.IO rooms, presence tracking, operational transforms

### FEAT-11: Replay / Time-Travel Mode
- **Concept:** Record a simulation session, scrub through timeline
- **Visuals:** Timeline slider, play/pause/rewind, snapshot bookmarks
- **Engine Work:** Event sourcing, snapshot compression

### FEAT-12: Alerting & Notification Simulation
- **Concept:** Define SLIs/SLOs, trigger alerts when breached
- **Visuals:** Alert firing state, notification channel icons (PagerDuty, Slack), alert history
- **Engine Work:** Alert rule engine, notification latency simulation

### FEAT-13: Cost Simulation Dashboard
- **Concept:** Assign $/hour to each node type, show real-time burn rate
- **Visuals:** Cost per scenario, projected monthly bill, savings from autoscaling/cache hits
- **Engine Work:** Pricing catalog, cost attribution per request

### FEAT-14: API Sandbox — REST / gRPC Playground
- **Concept:** Let users send real HTTP/gRPC requests INTO the simulation
- **Visuals:** Request builder, response viewer, OpenAPI spec
- **Engine Work:** HTTP ingress endpoint, request correlation with sim events

### FEAT-15: Scenario Marketplace
- **Concept:** Community-contributed scenarios with ratings, import/export
- **Visuals:** Gallery grid, preview screenshots, one-click load
- **Engine Work:** JSON schema validation for scenarios, storage backend

---

## 6. Multi-Phased Carry-Out Plan

> Execution roadmap organized by priority, dependency order, and impact.

---

### Phase 1: Foundation & Stability (Week 1–2)
*Goal: Fix bugs, reduce tech debt, and establish testing/code-quality baselines.*

| # | Task | Status |
|---|------|--------|
| 1.1 | Unify scenario topology definitions (MOD-01) | ✅ |
| 1.2 | Fix node drag sync race condition (MOD-03) | ✅ |
| 1.3 | Remove unused `framer-motion` dependency (MOD-04) | ✅ |
| 1.4 | Add server-side input validation (IMP-13) | ✅ |
| 1.5 | Add connection status indicator in header (IMP-05) | ✅ |
| 1.6 | Add Prettier + ESLint pre-commit hooks (IMP-03) | ✅ |
| 1.7 | Add client error boundaries (IMP-04) | ✅ |
| 1.8 | Add basic Jest tests for CircuitBreaker and RoutingStrategy (IMP-02) | ✅ |
| 1.9 | Add keyboard shortcuts (Space, Delete, R, Ctrl+Z undo, Ctrl+Shift+Z/Ctrl+Y redo) (IMP-06) | ✅ |
| 1.10 | Add rate limiting to traffic generation (MOD-02) | ✅ |

---

### Phase 2: Log Viewer Overhaul — Part A (Week 3)
*Goal: Make the log stream filterable, searchable, and inspectable.*

| # | Task | Status |
|---|------|--------|
| 2.1 | Log level filter bar with toggle chips (LOG-01) | ✅ |
| 2.2 | Live search with debounce and match highlighting (LOG-02) | ✅ |
| 2.3 | Expandable log detail drawer with raw JSON (LOG-03) | ✅ |
| 2.4 | Request ID traceability — click to filter by request (LOG-04) | ✅ |
| 2.5 | Log action toolbar — Clear, Copy All, Export, Pause (LOG-05) | ✅ |
| 2.6 | Event-type color coding with left border + icons (LOG-07) | ✅ |
| 2.7 | Relative timestamps with hover absolute tooltip (LOG-08) | ✅ |

---

### Phase 3: Log Viewer Overhaul — Part B (Week 4)
*Goal: Add operational intelligence, navigation, and smart grouping.*

| # | Task | Status |
|---|------|--------|
| 3.1 | Pause-on-hover with catch-up buffer (LOG-06) | ✅ |
| 3.2 | Keyboard navigation for log list (↑↓ Enter Home End / c p) (LOG-10) | ✅ |
| 3.3 | Smart log grouping / deduplication (LOG-11) | ✅ |
| 3.4 | Jump-to-node integration — click node refs to focus canvas (LOG-12) | ✅ |
| 3.5 | Log buffer size indicator and adjustable cap (LOG-13) | ✅ |
| 3.6 | Severity histogram bar above log list (LOG-14) | ✅ |
| 3.7 | Log viewer settings panel (LOG-15) | ✅ |

---

### Phase 4: Core UX & Interactivity (Week 5–6)
*Goal: Make the existing scenarios more polished, informative, and interactive.*

| # | Task | Status |
|---|------|--------|
| 4.1 | Add cache hit ratio slider for CDN/Cache nodes (MOD-09) | ✅ |
| 4.2 | Make queue worker rate configurable (MOD-06) | ✅ |
| 4.3 | Add per-link circuit breaker configuration (MOD-05) | ✅ |
| 4.4 | Add P95/P99 latency metrics to dashboard (IMP-10) | ✅ |
| 4.5 | Add request tracing / waterfall view on log click (IMP-11) | ✅ |
| 4.6 | Add undo/redo for topology changes (IMP-07) | ✅ |
| 4.7 | Add export/import topology JSON (IMP-09) | ✅ |
| 4.8 | Add onboarding tour for first-time users (IMP-12) | ✅ |
| 4.9 | Improve Recharts performance with memoization (IMP-14) | ✅ |
| 4.10 | Add log throughput mini-sparkline in header (LOG-09) | ✅ |
| 4.11 | Visually redesign pre-built scenario diagrams (IMP-15) | ✅ |

---

### Phase 5: Customization & Theming (Week 7)
*Goal: Let users personalize the experience and adjust simulation parameters.*

| # | Task | Status |
|---|------|--------|
| 5.1 | Implement light / dark / high-contrast theme system (CUST-01) | ⬜ |
| 5.2 | Add configurable metrics dashboard layout (show/hide/reorder) (CUST-02) | ⬜ |
| 5.3 | Allow custom node labels and icon selection (CUST-03) | ⬜ |
| 5.4 | Build global simulation settings panel (CUST-04) | ⬜ |
| 5.5 | Add custom edge style options (CUST-07) | ⬜ |

---

### Phase 6: New Scenarios & Node Types (Week 8–9)
*Goal: Expand educational value with new distributed systems patterns.*

| # | Task | Status |
|---|------|--------|
| 6.1 | New Scenario: "Rate Limiting & Throttling" (FEAT-02) | ⬜ |
| 6.2 | New Scenario: "Retry Storm & Backpressure" (FEAT-03) | ⬜ |
| 6.3 | New Node Type: "Firewall / WAF" (FEAT-07) | ⬜ |
| 6.4 | New Node Type: "Object Storage" (FEAT-08) | ⬜ |
| 6.5 | Improve autoscaling canvas bounds (MOD-08) | ⬜ |
| 6.6 | Add telemetry throttling when no clients connected (MOD-07) | ⬜ |

---

### Phase 7: Advanced Features (Week 10–12)
*Goal: Add power-user and educational features that differentiate CrashLoop.*

| # | Task | Status |
|---|------|--------|
| 7.1 | New Scenario: "Distributed Consensus / Leader Election" (FEAT-01) | ⬜ |
| 7.2 | New Scenario: "Chaos Engineering — Random Failures" (FEAT-06) | ⬜ |
| 7.3 | Cost Simulation Dashboard (FEAT-13) | ⬜ |
| 7.4 | Alerting & Notification Simulation (FEAT-12) | ⬜ |
| 7.5 | Replay / Time-Travel Mode (FEAT-11) | ⬜ |
| 7.6 | Add TypeScript migration (shared types first) (IMP-01) | ⬜ |

---

### Phase 8: Collaboration & Extensibility (Week 13–14)
*Goal: Enable sharing, collaboration, and community contributions.*

| # | Task | Status |
|---|------|--------|
| 8.1 | Multi-user collaborative sessions (FEAT-10) | ⬜ |
| 8.2 | Scenario Marketplace / Gallery (FEAT-15) | ⬜ |
| 8.3 | API Sandbox — REST ingress (FEAT-14) | ⬜ |
| 8.4 | Mobile responsiveness improvements (IMP-08) | ⬜ |
| 8.5 | Comprehensive E2E test suite (IMP-02) | ⬜ |

---

## Quick Reference: Status Key

| Symbol | Meaning |
|--------|---------|
| ⬜ | Not started |
| 🔄 | In progress |
| ✅ | Completed |
| ⏸️ | Blocked / On hold |

---

## Appendix A: File Inventory

| Path | Purpose |
|------|---------|
| `client/src/App.jsx` | Root component, socket setup, scenario definitions |
| `client/src/components/Canvas.jsx` | React Flow workspace, drag-drop, node inspector |
| `client/src/components/Sidebar.jsx` | Node palette, scenario guides, telemetry panels |
| `client/src/components/LogViewer.jsx` | Resizable log terminal |
| `client/src/components/Dashboard.jsx` | Metrics cards + Recharts |
| `client/src/nodes/CustomNode.jsx` | Node rendering with status LEDs |
| `client/src/edges/CustomEdge.jsx` | Animated edge with packet dots |
| `server/server.js` | Express + Socket.IO bootstrap |
| `server/engine/SimulationEngine.js` | Core traffic simulation |
| `server/metrics/MetricsEngine.js` | Per-second metrics aggregation |
| `server/sockets/socketHandler.js` | All Socket.IO events & scenarios |
| `server/patterns/CircuitBreaker.js` | CB state machine |
| `server/patterns/RoutingStrategy.js` | LB algorithms |
| `server/queues/RedisQueue.js` | Redis-backed job queue |
| `server/services/AutoscalingService.js` | Horizontal autoscaling |
| `server/redis/client.js` | Redis connection manager |

---

*End of Spec — update checkboxes and add notes as work progresses.*
