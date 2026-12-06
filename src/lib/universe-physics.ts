/**
 * MindScape Knowledge Universe Physics & Layout Engine (Phase 10)
 *
 * Implements deterministic 3D spatial layout algorithms:
 * 1. 3D Force-Directed Cluster: Deterministic pairwise Coulomb repulsion + Hooke attraction + centering gravity
 * 2. 2D Concentric Orbit: Planar rings grouped by domain and ordered by mastery score
 * 3. Hierarchical Prerequisite DAG: Top-down vertical level assignment based on prerequisite chains
 *
 * Pure transformation layer: Takes authoritative ConceptGraphNode[] and ConceptEdge[]
 * and outputs Map<string, NodePosition3D> (UUID -> { x, y, z }).
 */

import { ConceptGraphNode, ConceptEdge } from './concept-graph';

export type LayoutMode = 'force' | 'orbit' | 'dag';

export interface NodePosition3D {
  x: number;
  y: number;
  z: number;
}

export interface UniverseLayoutResult {
  positions: Map<string, NodePosition3D>;
  converged: boolean;
  ticks: number;
}

/**
 * Deterministic pseudo-random number generator (Mulberry32).
 * Seeded by hashing strings (e.g. concept UUIDs) to ensure 100% reproducibility.
 */
function createMulberry32(seed: number) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashStringToSeed(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return hash >>> 0;
}

/**
 * Computes deterministic initial spherical placement for nodes based on their IDs.
 */
function initializeSpherePositions(
  nodes: ConceptGraphNode[],
  radius: number = 60
): Map<string, NodePosition3D> {
  const positions = new Map<string, NodePosition3D>();
  const total = nodes.length;

  if (total === 0) return positions;
  if (total === 1) {
    positions.set(nodes[0].id, { x: 0, y: 0, z: 0 });
    return positions;
  }

  // Golden spiral on sphere for uniform, deterministic distribution
  const phi = (1 + Math.sqrt(5)) / 2;
  nodes.forEach((node, i) => {
    // Incorporate node UUID into seed for deterministic stability
    const nodeSeed = hashStringToSeed(node.id || `node-${i}`);
    const rng = createMulberry32(nodeSeed);
    const jitter = (rng() - 0.5) * 5;

    const y = 1 - (i / (total - 1)) * 2; // -1 to 1
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = 2 * Math.PI * i * phi;

    const x = Math.cos(theta) * r;
    const z = Math.sin(theta) * r;

    positions.set(node.id, {
      x: x * radius + jitter,
      y: y * radius + jitter,
      z: z * radius + jitter,
    });
  });

  return positions;
}

/**
 * Mode 1: 3D Force-Directed Cluster Layout
 * Deterministic pairwise spring-embedder simulation (N <= 200).
 */
export function computeForceLayout(
  nodes: ConceptGraphNode[],
  edges: ConceptEdge[],
  options?: {
    maxTicks?: number;
    convergenceThreshold?: number;
    coolingDecay?: number;
  }
): UniverseLayoutResult {
  const positions = initializeSpherePositions(nodes, 50);
  if (nodes.length <= 1) {
    return { positions, converged: true, ticks: 0 };
  }

  const maxTicks = Math.min(options?.maxTicks ?? 150, 200);
  const convergenceThreshold = options?.convergenceThreshold ?? 0.02;

  // Physical constants
  const kRepulsion = 1200; // Coulomb repulsion constant
  const kAttraction = 0.06; // Hooke spring stiffness
  const idealLength = 35; // Equilibrium edge length
  const kGravity = 0.015; // Centering gravity pulling toward (0,0,0)
  const damping = 0.85; // Velocity decay per tick
  const minDistance = 8.0; // Distance clamp to prevent division by zero

  // Track velocity per node
  const velocities = new Map<string, { vx: number; vy: number; vz: number }>();
  nodes.forEach((n) => velocities.set(n.id, { vx: 0, vy: 0, vz: 0 }));

  // Index active edges between visible nodes
  const nodeSet = new Set(nodes.map((n) => n.id));
  const activeEdges = edges.filter(
    (e) => nodeSet.has(e.sourceConceptId) && nodeSet.has(e.targetConceptId)
  );

  let converged = false;
  let tick = 0;

  for (tick = 0; tick < maxTicks; tick++) {
    const alpha = 1.0 - tick / maxTicks; // Cooling parameter: 1.0 -> 0.0
    let maxMovement = 0;

    // 1. Pairwise Coulomb Repulsion: F_r = k_r / d^2
    for (let i = 0; i < nodes.length; i++) {
      const nodeA = nodes[i];
      const posA = positions.get(nodeA.id)!;
      const velA = velocities.get(nodeA.id)!;

      for (let j = i + 1; j < nodes.length; j++) {
        const nodeB = nodes[j];
        const posB = positions.get(nodeB.id)!;
        const velB = velocities.get(nodeB.id)!;

        let dx = posA.x - posB.x;
        let dy = posA.y - posB.y;
        let dz = posA.z - posB.z;
        let dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

        if (dist < 0.001) {
          dx = 0.1;
          dist = 0.1;
        }

        const clampedDist = Math.max(dist, minDistance);
        const force = (kRepulsion / (clampedDist * clampedDist)) * alpha;

        const fx = (dx / dist) * force;
        const fy = (dy / dist) * force;
        const fz = (dz / dist) * force;

        velA.vx += fx;
        velA.vy += fy;
        velA.vz += fz;

        velB.vx -= fx;
        velB.vy -= fy;
        velB.vz -= fz;
      }

      // 2. Centering Gravity: F_g = -k_g * r
      velA.vx -= posA.x * kGravity * alpha;
      velA.vy -= posA.y * kGravity * alpha;
      velA.vz -= posA.z * kGravity * alpha;
    }

    // 3. Hooke Spring Attraction along active edges: F_a = k_a * (d - l_0)
    for (const edge of activeEdges) {
      const posSrc = positions.get(edge.sourceConceptId);
      const posTgt = positions.get(edge.targetConceptId);
      const velSrc = velocities.get(edge.sourceConceptId);
      const velTgt = velocities.get(edge.targetConceptId);

      if (!posSrc || !posTgt || !velSrc || !velTgt) continue;

      let dx = posTgt.x - posSrc.x;
      let dy = posTgt.y - posSrc.y;
      let dz = posTgt.z - posSrc.z;
      let dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

      if (dist < 0.001) {
        dx = 0.1;
        dist = 0.1;
      }

      const displacement = dist - idealLength;
      const weightFactor = typeof edge.weight === 'number' ? Math.max(edge.weight, 0.2) : 1.0;
      const force = displacement * kAttraction * weightFactor * alpha;

      const fx = (dx / dist) * force;
      const fy = (dy / dist) * force;
      const fz = (dz / dist) * force;

      velSrc.vx += fx;
      velSrc.vy += fy;
      velSrc.vz += fz;

      velTgt.vx -= fx;
      velTgt.vy -= fy;
      velTgt.vz -= fz;
    }

    // 4. Position update, velocity damping, and convergence check
    for (const node of nodes) {
      const pos = positions.get(node.id)!;
      const vel = velocities.get(node.id)!;

      // Apply velocity with damping
      pos.x += vel.vx;
      pos.y += vel.vy;
      pos.z += vel.vz;

      const movement = Math.sqrt(vel.vx * vel.vx + vel.vy * vel.vy + vel.vz * vel.vz);
      if (movement > maxMovement) {
        maxMovement = movement;
      }

      vel.vx *= damping;
      vel.vy *= damping;
      vel.vz *= damping;
    }

    // Convergence threshold check
    if (maxMovement < convergenceThreshold && tick > 20) {
      converged = true;
      break;
    }
  }

  // Sanity check: replace any NaN with 0
  positions.forEach((pos) => {
    if (isNaN(pos.x)) pos.x = 0;
    if (isNaN(pos.y)) pos.y = 0;
    if (isNaN(pos.z)) pos.z = 0;
  });

  return { positions, converged, ticks: tick };
}

/**
 * Mode 2: 2D Concentric Orbital Layout
 * Arranges concepts along planar concentric rings in the X-Z plane, grouped by domain and ordered by mastery.
 */
export function computeOrbitLayout(nodes: ConceptGraphNode[]): UniverseLayoutResult {
  const positions = new Map<string, NodePosition3D>();
  if (nodes.length === 0) return { positions, converged: true, ticks: 0 };
  if (nodes.length === 1) {
    positions.set(nodes[0].id, { x: 0, y: 0, z: 0 });
    return { positions, converged: true, ticks: 0 };
  }

  // Group nodes by domain
  const domainGroups = new Map<string, ConceptGraphNode[]>();
  nodes.forEach((n) => {
    const dom = n.domain || 'General';
    if (!domainGroups.has(dom)) domainGroups.set(dom, []);
    domainGroups.get(dom)!.push(n);
  });

  const domains = Array.from(domainGroups.keys()).sort();
  const ringStep = 40; // Radial distance between concentric rings
  const baseRadius = 35;

  domains.forEach((dom, ringIndex) => {
    const group = domainGroups.get(dom)!;
    // Sort concepts within ring by mastery score descending
    group.sort((a, b) => (b.masteryScore ?? 0) - (a.masteryScore ?? 0));

    const radius = baseRadius + ringIndex * ringStep;
    const count = group.length;

    group.forEach((node, idx) => {
      const angle = (idx / count) * 2 * Math.PI;
      // Slight sinusoidal Y offset to provide subtle 3D depth in orbit mode
      const yOffset = Math.sin(angle * 2) * 5;

      positions.set(node.id, {
        x: Math.cos(angle) * radius,
        y: yOffset,
        z: Math.sin(angle) * radius,
      });
    });
  });

  return { positions, converged: true, ticks: 0 };
}

/**
 * Mode 3: Hierarchical Prerequisite DAG Layout
 * Arranges concepts in top-down hierarchical layers:
 * Layer 0: Root prerequisites (concepts that have no incoming 'prerequisite_of' edges)
 * Layer 1..N: Intermediate and target concepts positioned below their prerequisites.
 */
export function computeDAGLayout(
  nodes: ConceptGraphNode[],
  edges: ConceptEdge[]
): UniverseLayoutResult {
  const positions = new Map<string, NodePosition3D>();
  if (nodes.length === 0) return { positions, converged: true, ticks: 0 };
  if (nodes.length === 1) {
    positions.set(nodes[0].id, { x: 0, y: 0, z: 0 });
    return { positions, converged: true, ticks: 0 };
  }

  const nodeSet = new Set(nodes.map((n) => n.id));
  const prereqEdges = edges.filter(
    (e) =>
      e.relationType === 'prerequisite_of' &&
      nodeSet.has(e.sourceConceptId) &&
      nodeSet.has(e.targetConceptId)
  );

  // Inverted adjacency: prerequisite -> dependent
  // In our taxonomy, source is prerequisite_of target.
  // So source should be at an UPPER level (y > 0), target at a LOWER level.
  const inDegree = new Map<string, number>();
  const children = new Map<string, string[]>();

  nodes.forEach((n) => {
    inDegree.set(n.id, 0);
    children.set(n.id, []);
  });

  prereqEdges.forEach((e) => {
    inDegree.set(e.targetConceptId, (inDegree.get(e.targetConceptId) || 0) + 1);
    children.get(e.sourceConceptId)!.push(e.targetConceptId);
  });

  // Assign levels using topological longest-path walk
  const levels = new Map<string, number>();
  const queue: string[] = [];

  // Start with nodes that have no prerequisites (foundations)
  nodes.forEach((n) => {
    if ((inDegree.get(n.id) || 0) === 0) {
      levels.set(n.id, 0);
      queue.push(n.id);
    }
  });

  while (queue.length > 0) {
    const curr = queue.shift()!;
    const currLevel = levels.get(curr) || 0;

    for (const child of children.get(curr) || []) {
      const existing = levels.get(child) || 0;
      if (currLevel + 1 > existing) {
        levels.set(child, currLevel + 1);
        queue.push(child);
      }
    }
  }

  // Any unassigned nodes (e.g. disconnected components) default to level 0
  nodes.forEach((n) => {
    if (!levels.has(n.id)) {
      levels.set(n.id, 0);
    }
  });

  // Group nodes by level
  const levelGroups = new Map<number, ConceptGraphNode[]>();
  nodes.forEach((n) => {
    const lvl = levels.get(n.id) || 0;
    if (!levelGroups.has(lvl)) levelGroups.set(lvl, []);
    levelGroups.get(lvl)!.push(n);
  });

  const levelKeys = Array.from(levelGroups.keys()).sort((a, b) => a - b);
  const layerHeight = 45; // Vertical distance between DAG layers

  levelKeys.forEach((lvl) => {
    const group = levelGroups.get(lvl)!;
    // Sort nodes in each layer alphabetically by canonical key for determinism
    group.sort((a, b) => a.canonicalKey.localeCompare(b.canonicalKey));

    const count = group.length;
    const spacing = 30; // Horizontal spacing between nodes in same layer
    const startX = -((count - 1) * spacing) / 2;
    const y = 80 - lvl * layerHeight; // Foundations on top (y = 80), dependents below

    group.forEach((node, idx) => {
      // Small Z offset based on index to prevent complete flat colinearity
      const z = (idx % 2 === 0 ? 1 : -1) * 8;
      positions.set(node.id, {
        x: startX + idx * spacing,
        y,
        z,
      });
    });
  });

  return { positions, converged: true, ticks: 0 };
}

/**
 * Universal layout entry point: Computes 3D coordinates according to selected LayoutMode.
 */
export function computeUniverseLayout(
  nodes: ConceptGraphNode[],
  edges: ConceptEdge[],
  mode: LayoutMode = 'force',
  options?: {
    maxTicks?: number;
    convergenceThreshold?: number;
  }
): UniverseLayoutResult {
  switch (mode) {
    case 'orbit':
      return computeOrbitLayout(nodes);
    case 'dag':
      return computeDAGLayout(nodes, edges);
    case 'force':
    default:
      return computeForceLayout(nodes, edges, options);
  }
}
