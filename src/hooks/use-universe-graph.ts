'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from '@/lib/auth-context';
import {
  ConceptGraphNode,
  ConceptEdge,
  getUniverseGraph,
  getConceptSubgraph,
  getConceptPrerequisites,
  MAX_INITIAL_LOAD_NODES,
  MAX_RENDER_NODES,
  MAX_BACKEND_DEPTH,
} from '@/lib/concept-graph';
import {
  LayoutMode,
  NodePosition3D,
  computeUniverseLayout,
} from '@/lib/universe-physics';
import {
  KnowledgeGap,
  AdaptiveLearningPath,
  RecommendedConcept,
  detectKnowledgeGaps,
  computeAdaptiveLearningPath,
  rankRecommendedConcepts,
} from '@/lib/learning-paths';

export interface UseUniverseGraphReturn {
  // Graph Data
  rawNodes: ConceptGraphNode[];
  rawEdges: ConceptEdge[];
  visibleNodes: ConceptGraphNode[];
  visibleEdges: ConceptEdge[];
  positions: Map<string, NodePosition3D>;
  totalActiveConcepts: number;
  availableDomains: string[];

  // State & Loading
  loading: boolean;
  error: string | null;
  currentRootId: string | null;
  subgraphDepth: number;

  // Filters & Controls
  selectedDomain: string | null;
  minMastery: number;
  searchQuery: string;
  layoutMode: LayoutMode;

  // Selection & Inspector
  selectedConceptId: string | null;
  selectedNode: ConceptGraphNode | null;
  hoveredConceptId: string | null;
  prerequisiteChain: string[];
  isLoadingPrereqs: boolean;

  // Phase 11: Knowledge Gaps & Adaptive Learning Paths
  gaps: KnowledgeGap[];
  gapCount: number;
  gapNodeIds: Set<string>;
  gapEdgeIds: Set<string>;
  isGapRadarActive: boolean;
  activeLearningPath: AdaptiveLearningPath | null;
  recommendedConcepts: RecommendedConcept[];

  // Actions
  setSelectedDomain: (domain: string | null) => void;
  setMinMastery: (min: number) => void;
  setSearchQuery: (query: string) => void;
  setLayoutMode: (mode: LayoutMode) => void;
  setSelectedConceptId: (id: string | null) => void;
  setHoveredConceptId: (id: string | null) => void;
  focusSubgraph: (rootConceptId: string, depth?: number) => Promise<void>;
  resetToUniverse: () => Promise<void>;
  fetchPrerequisites: (conceptId: string) => Promise<void>;
  toggleGapRadar: () => void;
  setIsGapRadarActive: (active: boolean) => void;
  computePathForConcept: (conceptId: string) => void;
  clearLearningPath: () => void;
}

export function useUniverseGraph(): UseUniverseGraphReturn {
  const { supabase, user } = useAuth();
  const userId = user?.id;

  const [rawNodes, setRawNodes] = useState<ConceptGraphNode[]>([]);
  const [rawEdges, setRawEdges] = useState<ConceptEdge[]>([]);
  const [totalActiveConcepts, setTotalActiveConcepts] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Focus & Subgraph tracking
  const [currentRootId, setCurrentRootId] = useState<string | null>(null);
  const [subgraphDepth, setSubgraphDepth] = useState<number>(2);

  // Filters & Layout
  const [selectedDomain, setSelectedDomain] = useState<string | null>(null);
  const [minMastery, setMinMastery] = useState<number>(0);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [layoutMode, setLayoutMode] = useState<LayoutMode>('force');

  // Interactive Selection & Prereq
  const [selectedConceptId, setSelectedConceptId] = useState<string | null>(null);
  const [hoveredConceptId, setHoveredConceptId] = useState<string | null>(null);
  const [prerequisiteChain, setPrerequisiteChain] = useState<string[]>([]);
  const [isLoadingPrereqs, setIsLoadingPrereqs] = useState<boolean>(false);

  // Helper to generate deterministic demo data for browser acceptance passes
  const getDemoData = useCallback((count: number) => {
    const BASE_NAMES = [
      { name: 'Linear Algebra', domain: 'Mathematics', desc: 'Vector spaces, matrices, and linear mappings' },
      { name: 'Calculus', domain: 'Mathematics', desc: 'Differentiation, integration, and limits' },
      { name: 'Probability Theory', domain: 'Mathematics', desc: 'Random variables, distributions, and expectation' },
      { name: 'Graph Theory', domain: 'Mathematics', desc: 'Nodes, edges, paths, and graph algorithms' },
      { name: 'Abstract Algebra', domain: 'Mathematics', desc: 'Groups, rings, and algebraic structures' },
      { name: 'Data Structures', domain: 'Computer Science', desc: 'Trees, heaps, hash tables, and graphs' },
      { name: 'Algorithms', domain: 'Computer Science', desc: 'Sorting, searching, and dynamic programming' },
      { name: 'Operating Systems', domain: 'Computer Science', desc: 'Processes, threads, concurrency, and virtual memory' },
      { name: 'Computer Networks', domain: 'Computer Science', desc: 'TCP/IP, routing, protocols, and packet switching' },
      { name: 'Database Systems', domain: 'Computer Science', desc: 'Relational models, SQL, indexing, and transactions' },
      { name: 'Machine Learning', domain: 'Artificial Intelligence', desc: 'Supervised, unsupervised, and reinforcement learning' },
      { name: 'Neural Networks', domain: 'Artificial Intelligence', desc: 'Perceptrons, multi-layer networks, and backpropagation' },
      { name: 'Deep Learning', domain: 'Artificial Intelligence', desc: 'Convolutional networks, recurrent architectures, and deep representations' },
      { name: 'Transformers', domain: 'Artificial Intelligence', desc: 'Self-attention, encoder-decoder architectures, and LLMs' },
      { name: 'Reinforcement Learning', domain: 'Artificial Intelligence', desc: 'Markov decision processes, Q-learning, and policy gradients' },
      { name: 'Classical Mechanics', domain: 'Physics', desc: 'Newtonian motion, energy, momentum, and gravitation' },
      { name: 'Electromagnetism', domain: 'Physics', desc: 'Maxwell equations, electric fields, and magnetic flux' },
      { name: 'Quantum Mechanics', domain: 'Physics', desc: 'Wavefunctions, superposition, and Schrödinger equation' },
      { name: 'Thermodynamics', domain: 'Physics', desc: 'Entropy, heat transfer, and laws of thermodynamics' },
      { name: 'Statistical Mechanics', domain: 'Physics', desc: 'Microstates, partition functions, and ensemble theory' },
    ];

    const total = Math.min(Math.max(count, 10), 200);
    const nodes: ConceptGraphNode[] = [];
    for (let i = 0; i < total; i++) {
      const base = BASE_NAMES[i % BASE_NAMES.length];
      const suffix = i >= BASE_NAMES.length ? ` ${Math.floor(i / BASE_NAMES.length) + 1}` : '';
      const name = `${base.name}${suffix}`;
      const id = `demo-${i + 1}`;
      const mastery = Number((0.2 + ((i * 17) % 75) / 100).toFixed(2));
      nodes.push({
        id,
        name,
        canonicalKey: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        domain: base.domain,
        description: `${base.desc}. Concept index #${i + 1}.`,
        depth: 0,
        masteryScore: mastery,
      });
    }

    const RELATIONS: Array<'prerequisite_of' | 'derived_from' | 'part_of' | 'related_to' | 'contrasts_with'> = [
      'prerequisite_of',
      'derived_from',
      'part_of',
      'related_to',
      'contrasts_with',
    ];

    const edges: ConceptEdge[] = [];
    for (let i = 0; i < nodes.length; i++) {
      if (i + 1 < nodes.length) {
        edges.push({
          id: `demo-edge-${edges.length + 1}`,
          userId: 'demo-user',
          sourceConceptId: nodes[i].id,
          targetConceptId: nodes[i + 1].id,
          relationType: RELATIONS[i % RELATIONS.length],
          weight: 1.0,
          metadata: {},
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      }
      if (i + 3 < nodes.length && i % 2 === 0) {
        edges.push({
          id: `demo-edge-${edges.length + 1}`,
          userId: 'demo-user',
          sourceConceptId: nodes[i].id,
          targetConceptId: nodes[i + 3].id,
          relationType: RELATIONS[(i + 2) % RELATIONS.length],
          weight: 1.0,
          metadata: {},
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      }
    }

    return { nodes, edges, totalActiveConcepts: nodes.length };
  }, []);

  // 1. Initial Load: Authoritative global universe (<= 50 nodes)
  const loadGlobalUniverse = useCallback(async () => {
    // Check for demo mode in browser
    const searchParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const demoParam = searchParams?.get('demo');

    if (demoParam || (!supabase || !userId)) {
      if (demoParam) {
        const count = demoParam === '200' ? 200 : 50;
        const demoData = getDemoData(count);
        setRawNodes(demoData.nodes);
        setRawEdges(demoData.edges);
        setTotalActiveConcepts(demoData.totalActiveConcepts);
        setLoading(false);
        return;
      }
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    setCurrentRootId(null);

    try {
      const data = await getUniverseGraph(supabase, userId, {
        limit: MAX_INITIAL_LOAD_NODES,
      });

      setRawNodes(data.nodes);
      setRawEdges(data.edges);
      setTotalActiveConcepts(data.totalActiveConcepts);
    } catch (err: any) {
      console.error('[useUniverseGraph] Failed to load universe:', err);
      setError(err?.message || 'Failed to load Knowledge Universe');
    } finally {
      setLoading(false);
    }
  }, [supabase, userId, getDemoData]);

  useEffect(() => {
    let ignore = false;
    const searchParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const demoParam = searchParams?.get('demo');

    if (demoParam || !supabase || !userId) {
      Promise.resolve().then(() => {
        if (ignore) return;
        if (demoParam) {
          const count = demoParam === '200' ? 200 : 50;
          const demoData = getDemoData(count);
          setRawNodes(demoData.nodes);
          setRawEdges(demoData.edges);
          setTotalActiveConcepts(demoData.totalActiveConcepts);
        }
        setLoading(false);
      });
      return () => {
        ignore = true;
      };
    }

    getUniverseGraph(supabase, userId, { limit: MAX_INITIAL_LOAD_NODES })
      .then((data) => {
        if (ignore) return;
        setRawNodes(data.nodes);
        setRawEdges(data.edges);
        setTotalActiveConcepts(data.totalActiveConcepts);
        setError(null);
        setCurrentRootId(null);
      })
      .catch((err: any) => {
        if (ignore) return;
        console.error('[useUniverseGraph] Failed to load universe:', err);
        setError(err?.message || 'Failed to load Knowledge Universe');
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });

    return () => {
      ignore = true;
    };
  }, [supabase, userId, getDemoData]);

  // 2. Focus Subgraph: Clamped to depth 1..3 and max 200 nodes
  const focusSubgraph = useCallback(
    async (rootConceptId: string, depth: number = 2) => {
      if (rootConceptId.startsWith('demo-')) {
        setLoading(true);
        setCurrentRootId(rootConceptId);
        const connectedEdges = rawEdges.filter(
          (e) => e.sourceConceptId === rootConceptId || e.targetConceptId === rootConceptId
        );
        const connectedNodeIds = new Set<string>([rootConceptId]);
        connectedEdges.forEach((e) => {
          connectedNodeIds.add(e.sourceConceptId);
          connectedNodeIds.add(e.targetConceptId);
        });
        const subNodes = rawNodes.filter((n) => connectedNodeIds.has(n.id));
        setRawNodes(subNodes);
        setRawEdges(connectedEdges);
        setLoading(false);
        return;
      }

      if (!supabase || !userId || !rootConceptId) return;

      setLoading(true);
      setError(null);
      setCurrentRootId(rootConceptId);
      const clampedDepth = Math.min(Math.max(depth, 1), MAX_BACKEND_DEPTH);
      setSubgraphDepth(clampedDepth);

      try {
        const subgraph = await getConceptSubgraph(supabase, userId, rootConceptId, {
          maxDepth: clampedDepth,
          maxNodes: MAX_RENDER_NODES,
        });

        if (subgraph && subgraph.nodes.length > 0) {
          setRawNodes(subgraph.nodes);
          setRawEdges(
            subgraph.edges.map((e) => ({
              id: e.id,
              userId,
              sourceConceptId: e.sourceConceptId,
              targetConceptId: e.targetConceptId,
              relationType: e.relationType,
              weight: e.weight,
              metadata: e.metadata,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            }))
          );
        }
      } catch (err: any) {
        console.error('[useUniverseGraph] Failed to focus subgraph:', err);
        setError(err?.message || 'Failed to load subgraph');
      } finally {
        setLoading(false);
      }
    },
    [supabase, userId, rawEdges, rawNodes]
  );

  // 3. Reset back to Global Universe
  const resetToUniverse = useCallback(async () => {
    setSelectedConceptId(null);
    setHoveredConceptId(null);
    setPrerequisiteChain([]);
    const searchParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const demoParam = searchParams?.get('demo');
    if (demoParam) {
      const count = demoParam === '200' ? 200 : 50;
      const demoData = getDemoData(count);
      setRawNodes(demoData.nodes);
      setRawEdges(demoData.edges);
      setTotalActiveConcepts(demoData.totalActiveConcepts);
      setCurrentRootId(null);
      return;
    }
    await loadGlobalUniverse();
  }, [loadGlobalUniverse, getDemoData]);

  // 4. Fetch Prerequisites for selected node
  const fetchPrerequisites = useCallback(
    async (conceptId: string) => {
      if (conceptId.startsWith('demo-')) {
        setIsLoadingPrereqs(true);
        const prereqIds = rawEdges
          .filter(
            (e) =>
              (e.targetConceptId === conceptId || e.sourceConceptId === conceptId) &&
              e.relationType === 'prerequisite_of'
          )
          .map((e) => (e.targetConceptId === conceptId ? e.sourceConceptId : e.targetConceptId));
        setPrerequisiteChain(prereqIds.length > 0 ? prereqIds : [conceptId]);
        setIsLoadingPrereqs(false);
        return;
      }

      if (!supabase || !userId || !conceptId) return;

      setIsLoadingPrereqs(true);
      try {
        const prereqs = await getConceptPrerequisites(supabase, userId, conceptId, {
          maxDepth: 5,
        });
        setPrerequisiteChain(prereqs.map((p) => p.conceptId));
      } catch (err) {
        console.warn('[useUniverseGraph] Failed to fetch prerequisites:', err);
        setPrerequisiteChain([]);
      } finally {
        setIsLoadingPrereqs(false);
      }
    },
    [supabase, userId, rawEdges]
  );

  // 5. Unique available domains
  const availableDomains = useMemo(() => {
    const domains = new Set<string>();
    rawNodes.forEach((n) => {
      if (n.domain) domains.add(n.domain);
    });
    return Array.from(domains).sort();
  }, [rawNodes]);

  // 6. Transformation Pipeline: Filtering -> Visible Graph
  const visibleNodes = useMemo(() => {
    let filtered = [...rawNodes];

    // Domain filter
    if (selectedDomain) {
      filtered = filtered.filter(
        (n) => n.domain.toLowerCase() === selectedDomain.toLowerCase()
      );
    }

    // Mastery threshold filter
    if (minMastery > 0) {
      filtered = filtered.filter((n) => (n.masteryScore ?? 0) >= minMastery);
    }

    // Search query filter
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      filtered = filtered.filter(
        (n) =>
          n.name.toLowerCase().includes(q) ||
          n.canonicalKey.toLowerCase().includes(q) ||
          (n.description && n.description.toLowerCase().includes(q))
      );
    }

    // Enforce frontend rendering ceiling
    return filtered.slice(0, MAX_RENDER_NODES);
  }, [rawNodes, selectedDomain, minMastery, searchQuery]);

  const visibleEdges = useMemo(() => {
    const visibleIds = new Set(visibleNodes.map((n) => n.id));
    return rawEdges.filter(
      (e) => visibleIds.has(e.sourceConceptId) && visibleIds.has(e.targetConceptId)
    );
  }, [rawEdges, visibleNodes]);

  // 7. Transformation Pipeline: Layout Calculation
  const positions = useMemo(() => {
    const layout = computeUniverseLayout(visibleNodes, visibleEdges, layoutMode);
    return layout.positions;
  }, [visibleNodes, visibleEdges, layoutMode]);

  // Selected Node lookup
  const selectedNode = useMemo(() => {
    if (!selectedConceptId) return null;
    return rawNodes.find((n) => n.id === selectedConceptId) || null;
  }, [rawNodes, selectedConceptId]);

  // 8. Phase 11: Knowledge Gap Detection & Adaptive Learning Paths
  const [isGapRadarActive, setIsGapRadarActive] = useState<boolean>(false);
  const [activeLearningPath, setActiveLearningPath] = useState<AdaptiveLearningPath | null>(null);

  const toggleGapRadar = useCallback(() => {
    setIsGapRadarActive((prev) => !prev);
  }, []);

  const gaps = useMemo(() => {
    if (rawNodes.length === 0) return [];
    const top50Set = new Set(rawNodes.slice(0, 50).map((n) => n.id));
    return detectKnowledgeGaps(rawNodes, rawEdges, {
      top50ConceptIds: top50Set,
      evaluationTime: new Date(),
    });
  }, [rawNodes, rawEdges]);

  const gapNodeIds = useMemo(() => {
    const ids = new Set<string>();
    gaps.forEach((g) => {
      ids.add(g.conceptId);
      if (g.relatedConceptId) ids.add(g.relatedConceptId);
    });
    return ids;
  }, [gaps]);

  const gapEdgeIds = useMemo(() => {
    const ids = new Set<string>();
    rawEdges.forEach((e) => {
      if (e.relationType === 'prerequisite_of') {
        const isFragile = gaps.some(
          (g) =>
            g.type === 'fragile_knowledge' &&
            g.conceptId === e.targetConceptId &&
            g.relatedConceptId === e.sourceConceptId
        );
        if (isFragile) ids.add(e.id);
      }
    });
    return ids;
  }, [rawEdges, gaps]);

  const recommendedConcepts = useMemo(() => {
    if (rawNodes.length === 0) return [];
    return rankRecommendedConcepts(rawNodes, rawEdges, gaps);
  }, [rawNodes, rawEdges, gaps]);

  const computePathForConcept = useCallback(
    (conceptId: string) => {
      const path = computeAdaptiveLearningPath(conceptId, rawNodes, rawEdges, MAX_BACKEND_DEPTH);
      setActiveLearningPath(path);
    },
    [rawNodes, rawEdges]
  );

  const clearLearningPath = useCallback(() => {
    setActiveLearningPath(null);
  }, []);

  return {
    rawNodes,
    rawEdges,
    visibleNodes,
    visibleEdges,
    positions,
    totalActiveConcepts,
    availableDomains,

    loading,
    error,
    currentRootId,
    subgraphDepth,

    selectedDomain,
    minMastery,
    searchQuery,
    layoutMode,

    selectedConceptId,
    selectedNode,
    hoveredConceptId,
    prerequisiteChain,
    isLoadingPrereqs,

    // Phase 11
    gaps,
    gapCount: gaps.length,
    gapNodeIds,
    gapEdgeIds,
    isGapRadarActive,
    activeLearningPath,
    recommendedConcepts,

    setSelectedDomain,
    setMinMastery,
    setSearchQuery,
    setLayoutMode,
    setSelectedConceptId,
    setHoveredConceptId,
    focusSubgraph,
    resetToUniverse,
    fetchPrerequisites,
    toggleGapRadar,
    setIsGapRadarActive,
    computePathForConcept,
    clearLearningPath,
  };
}
