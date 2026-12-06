/**
 * Unit tests for MindScape Knowledge Universe Physics & Layout Engine (Phase 10)
 */

import {
  computeUniverseLayout,
  computeForceLayout,
  computeOrbitLayout,
  computeDAGLayout,
} from '@/lib/universe-physics';
import { ConceptGraphNode, ConceptEdge } from '@/lib/concept-graph';

describe('Universe Physics & Layout Engine', () => {
  const mockNodes: ConceptGraphNode[] = [
    {
      id: '11111111-1111-4000-a000-000000000001',
      name: 'Linear Algebra',
      canonicalKey: 'linear-algebra',
      domain: 'Mathematics',
      description: 'Foundational vector and matrix mathematics',
      depth: 0,
      masteryScore: 0.85,
    },
    {
      id: '22222222-2222-4000-a000-000000000002',
      name: 'Calculus',
      canonicalKey: 'calculus',
      domain: 'Mathematics',
      description: 'Differentiation and integration',
      depth: 0,
      masteryScore: 0.65,
    },
    {
      id: '33333333-3333-4000-a000-000000000003',
      name: 'Neural Networks',
      canonicalKey: 'neural-networks',
      domain: 'Artificial Intelligence',
      description: 'Deep learning function approximators',
      depth: 0,
      masteryScore: 0.35,
    },
    {
      id: '44444444-4444-4000-a000-000000000004',
      name: 'Data Structures',
      canonicalKey: 'data-structures',
      domain: 'Computer Science',
      description: 'Arrays, trees, graphs, and hashes',
      depth: 0,
      masteryScore: 0.95,
    },
  ];

  const mockEdges: ConceptEdge[] = [
    {
      id: 'edge-1',
      userId: 'user-1',
      sourceConceptId: mockNodes[0].id, // Linear Algebra -> Neural Networks (prereq)
      targetConceptId: mockNodes[2].id,
      relationType: 'prerequisite_of',
      weight: 1.0,
      metadata: {},
      createdAt: '2026-09-14T00:00:00Z',
      updatedAt: '2026-09-14T00:00:00Z',
    },
    {
      id: 'edge-2',
      userId: 'user-1',
      sourceConceptId: mockNodes[1].id, // Calculus -> Neural Networks (prereq)
      targetConceptId: mockNodes[2].id,
      relationType: 'prerequisite_of',
      weight: 0.9,
      metadata: {},
      createdAt: '2026-09-14T00:00:00Z',
      updatedAt: '2026-09-14T00:00:00Z',
    },
    {
      id: 'edge-3',
      userId: 'user-1',
      sourceConceptId: mockNodes[0].id, // Linear Algebra <-> Calculus (related_to)
      targetConceptId: mockNodes[1].id,
      relationType: 'related_to',
      weight: 0.8,
      metadata: {},
      createdAt: '2026-09-14T00:00:00Z',
      updatedAt: '2026-09-14T00:00:00Z',
    },
  ];

  // 1. Boundary Cases
  describe('Boundary Cases', () => {
    it('returns empty positions map when given 0 nodes', () => {
      const result = computeUniverseLayout([], []);
      expect(result.positions.size).toBe(0);
      expect(result.converged).toBe(true);
      expect(result.ticks).toBe(0);
    });

    it('positions a single node at origin (0, 0, 0)', () => {
      const singleNode = [mockNodes[0]];
      const result = computeUniverseLayout(singleNode, []);
      expect(result.positions.size).toBe(1);
      const pos = result.positions.get(singleNode[0].id);
      expect(pos).toEqual({ x: 0, y: 0, z: 0 });
      expect(result.converged).toBe(true);
    });
  });

  // 2. 3D Force-Directed Layout
  describe('computeForceLayout()', () => {
    it('computes 3D coordinates without NaN or Infinity', () => {
      const result = computeForceLayout(mockNodes, mockEdges);
      expect(result.positions.size).toBe(mockNodes.length);

      for (const node of mockNodes) {
        const pos = result.positions.get(node.id);
        expect(pos).toBeDefined();
        expect(Number.isFinite(pos!.x)).toBe(true);
        expect(Number.isFinite(pos!.y)).toBe(true);
        expect(Number.isFinite(pos!.z)).toBe(true);
        expect(isNaN(pos!.x)).toBe(false);
        expect(isNaN(pos!.y)).toBe(false);
        expect(isNaN(pos!.z)).toBe(false);
      }
    });

    it('is 100% deterministic given identical inputs', () => {
      const run1 = computeForceLayout(mockNodes, mockEdges);
      const run2 = computeForceLayout(mockNodes, mockEdges);

      for (const node of mockNodes) {
        const pos1 = run1.positions.get(node.id)!;
        const pos2 = run2.positions.get(node.id)!;
        expect(pos1.x).toBeCloseTo(pos2.x, 5);
        expect(pos1.y).toBeCloseTo(pos2.y, 5);
        expect(pos1.z).toBeCloseTo(pos2.z, 5);
      }
    });

    it('handles up to 50 nodes cleanly within 150 ticks', () => {
      const fiftyNodes: ConceptGraphNode[] = Array.from({ length: 50 }, (_, i) => ({
        id: `00000000-0000-4000-a000-${String(i).padStart(12, '0')}`,
        name: `Concept ${i}`,
        canonicalKey: `concept-${i}`,
        domain: i % 3 === 0 ? 'Math' : i % 3 === 1 ? 'AI' : 'CS',
        description: `Description for concept ${i}`,
        depth: 0,
        masteryScore: (i % 10) / 10,
      }));

      const randomEdges: ConceptEdge[] = [];
      for (let i = 0; i < 40; i++) {
        randomEdges.push({
          id: `edge-rand-${i}`,
          userId: 'user-1',
          sourceConceptId: fiftyNodes[i].id,
          targetConceptId: fiftyNodes[i + 1].id,
          relationType: 'prerequisite_of',
          weight: 0.8,
          metadata: {},
          createdAt: '2026-09-14T00:00:00Z',
          updatedAt: '2026-09-14T00:00:00Z',
        });
      }

      const result = computeForceLayout(fiftyNodes, randomEdges);
      expect(result.positions.size).toBe(50);
      expect(result.ticks).toBeLessThanOrEqual(150);

      fiftyNodes.forEach((n) => {
        const p = result.positions.get(n.id)!;
        expect(Number.isFinite(p.x)).toBe(true);
        expect(Number.isFinite(p.y)).toBe(true);
        expect(Number.isFinite(p.z)).toBe(true);
      });
    });
  });

  // 3. 2D Concentric Orbit Layout
  describe('computeOrbitLayout()', () => {
    it('groups domains onto concentric planar rings in X-Z plane', () => {
      const result = computeOrbitLayout(mockNodes);
      expect(result.positions.size).toBe(mockNodes.length);

      // Distinct domains in mockNodes: AI, Computer Science, Mathematics (3 domains)
      const mathPos1 = result.positions.get(mockNodes[0].id)!;
      const mathPos2 = result.positions.get(mockNodes[1].id)!;

      // Both math nodes should be on the same radial distance ring (r = sqrt(x^2 + z^2))
      const r1 = Math.sqrt(mathPos1.x * mathPos1.x + mathPos1.z * mathPos1.z);
      const r2 = Math.sqrt(mathPos2.x * mathPos2.x + mathPos2.z * mathPos2.z);
      expect(r1).toBeCloseTo(r2, 1);
    });
  });

  // 4. Hierarchical Prerequisite DAG Layout
  describe('computeDAGLayout()', () => {
    it('places foundational prerequisites at higher Y coordinates than dependent targets', () => {
      const result = computeDAGLayout(mockNodes, mockEdges);
      expect(result.positions.size).toBe(mockNodes.length);

      const linearAlgebraPos = result.positions.get(mockNodes[0].id)!;
      const calculusPos = result.positions.get(mockNodes[1].id)!;
      const neuralNetworksPos = result.positions.get(mockNodes[2].id)!;

      // In mockEdges: Linear Algebra and Calculus are prerequisites of Neural Networks.
      // Top-down layout: Prerequisites must have Y > Dependent target
      expect(linearAlgebraPos.y).toBeGreaterThan(neuralNetworksPos.y);
      expect(calculusPos.y).toBeGreaterThan(neuralNetworksPos.y);
    });
  });

  // 5. Universal Entry Point
  describe('computeUniverseLayout()', () => {
    it('dispatches to selected layout mode seamlessly', () => {
      const forceRes = computeUniverseLayout(mockNodes, mockEdges, 'force');
      const orbitRes = computeUniverseLayout(mockNodes, mockEdges, 'orbit');
      const dagRes = computeUniverseLayout(mockNodes, mockEdges, 'dag');

      expect(forceRes.positions.size).toBe(mockNodes.length);
      expect(orbitRes.positions.size).toBe(mockNodes.length);
      expect(dagRes.positions.size).toBe(mockNodes.length);

      // Force, Orbit, and DAG produce different coordinate topologies
      const pForce = forceRes.positions.get(mockNodes[0].id)!;
      const pOrbit = orbitRes.positions.get(mockNodes[0].id)!;
      expect(pForce).not.toEqual(pOrbit);
    });
  });
});
