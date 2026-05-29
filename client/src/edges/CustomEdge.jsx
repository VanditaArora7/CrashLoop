import React from 'react';
import { getBezierPath, EdgeLabelRenderer } from '@xyflow/react';

export default function CustomEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  style = {},
  markerEnd,
  data = {}
}) {
  const [edgePath] = getBezierPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
  });

  const { trafficLoad = 0, isCircuitOpen = false, isCircuitHalfOpen = false, packets = [], label, thick } = data;

  // Defaults
  let strokeColor = 'rgba(63, 63, 70, 0.6)'; // zinc-800
  let strokeWidth = thick ? 4 : 2.5;
  let isAnimated = false;
  let animationSpeed = '0s';

  if (isCircuitOpen) {
    strokeColor = '#f97316'; // orange-500
    strokeWidth = 3;
    style = { ...style, strokeDasharray: '4 4' };
  } else if (isCircuitHalfOpen) {
    strokeColor = '#eab308'; // yellow-500
    strokeWidth = 2.5;
    style = { ...style, strokeDasharray: '4 4' };
    isAnimated = true;
    animationSpeed = '2s';
  } else if (trafficLoad > 0) {
    isAnimated = true;
    // Scale connection thickness and dash speed based on traffic
    strokeWidth = 2.5 + Math.min(3, trafficLoad / 30);
    strokeColor = trafficLoad > 30 ? '#3b82f6' : '#10b981'; // Blue for heavy, Green for normal
    
    // Dash scroll speed
    const duration = Math.max(0.4, 2.0 - (trafficLoad / 30));
    animationSpeed = `${duration}s`;
  }

  const markerId = `arrow-${id}`;

  return (
    <>
      <defs>
        <marker
          id={markerId}
          viewBox="0 0 10 10"
          refX="6"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto"
        >
          <path d="M 0 0 L 10 5 L 0 10 z" fill={strokeColor} />
        </marker>
      </defs>

      {/* Background ambient glow path */}
      {trafficLoad > 0 && !isCircuitOpen && (
        <path
          id={`${id}-glow`}
          className="react-flow__edge-path"
          d={edgePath}
          style={{
            ...style,
            stroke: strokeColor,
            strokeWidth: strokeWidth + 6,
            opacity: 0.15,
            fill: 'none',
            filter: 'blur(4px)',
          }}
        />
      )}

      {/* Static connector line */}
      <path
        id={id}
        className="react-flow__edge-path"
        d={edgePath}
        style={{
          ...style,
          stroke: strokeColor,
          strokeWidth,
          fill: 'none'
        }}
        markerEnd={`url(#${markerId})`}
      />

      {/* Sliding dash overlay to show movement */}
      {isAnimated && !isCircuitOpen && (
        <path
          id={`${id}-flow`}
          className="react-flow__edge-path animated-flow-line"
          d={edgePath}
          style={{
            ...style,
            stroke: strokeColor,
            strokeWidth,
            fill: 'none',
            animationDuration: animationSpeed,
            opacity: 0.85
          }}
        />
      )}

      {/* Render packet circles moving along the bezier path */}
      {!isCircuitOpen && packets.map(packet => (
        <circle
          key={packet.id}
          r="4.5"
          fill={packet.status === 'error' ? '#ef4444' : '#60a5fa'}
          style={{
            filter: 'drop-shadow(0 0 5px rgba(96, 165, 250, 0.9))',
          }}
        >
          <animateMotion
            dur="0.6s"
            repeatCount="1"
            path={edgePath}
            rotate="auto"
            fill="freeze"
          />
        </circle>
      ))}

      {/* Edge label */}
      {label && (
        <EdgeLabelRenderer>
          <div
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${(sourceX + targetX) / 2}px, ${(sourceY + targetY) / 2}px)`,
              pointerEvents: 'all',
            }}
            className="nodrag nopan"
          >
            <span className="text-[9px] font-bold font-mono px-1.5 py-0.5 rounded bg-zinc-950/80 border border-zinc-700 text-zinc-400 whitespace-nowrap">
              {label}
            </span>
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}
