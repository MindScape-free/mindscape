import {
  buildDeterministicRemedialGoal,
  sanitizeUntrustedString,
  buildRemedialMapPrompt,
  buildRemedialQuizPrompt,
  AuthoritativeRemedialContext,
} from '@/lib/remedial-prompts';
import { KnowledgeGapType } from '@/lib/learning-paths';

describe('Phase 12: Remedial Prompts Engine', () => {
  describe('buildDeterministicRemedialGoal()', () => {
    it('generates goal for fragile_knowledge gap', () => {
      const goal = buildDeterministicRemedialGoal(
        'fragile_knowledge',
        'Attention Mechanisms',
        ['Matrix Multiplication', 'Softmax']
      );
      expect(goal).toContain('Matrix Multiplication, Softmax');
      expect(goal).toContain('Attention Mechanisms');
      expect(goal).toContain('Reinforce foundation');
    });

    it('generates goal for critical_bottleneck gap', () => {
      const goal = buildDeterministicRemedialGoal(
        'critical_bottleneck',
        'Linear Algebra',
        ['Vectors', 'Matrices']
      );
      expect(goal).toContain('Linear Algebra');
      expect(goal).toContain('Unblock learning bottleneck');
    });

    it('generates goal for memory_decay gap', () => {
      const goal = buildDeterministicRemedialGoal(
        'memory_decay',
        'Calculus',
        ['Derivatives']
      );
      expect(goal).toContain('Calculus');
      expect(goal).toContain('Reactivate decaying cognitive mastery');
    });

    it('generates goal for unconnected_island gap', () => {
      const goal = buildDeterministicRemedialGoal(
        'unconnected_island',
        'Quantum Teleportation',
        []
      );
      expect(goal).toContain('Quantum Teleportation');
      expect(goal).toContain('Contextualize isolated concept');
    });

    it('handles empty prerequisite array gracefully', () => {
      const goal = buildDeterministicRemedialGoal(
        'fragile_knowledge',
        'Target Concept',
        []
      );
      expect(goal).toContain('foundational prerequisites');
    });
  });

  describe('sanitizeUntrustedString()', () => {
    it('strips delimiters, injection tags, and quotes', () => {
      const malicious = '<script>alert("hack")</script> `DROP TABLE` {injected}';
      const clean = sanitizeUntrustedString(malicious);
      expect(clean).not.toContain('<');
      expect(clean).not.toContain('>');
      expect(clean).not.toContain('"');
      expect(clean).not.toContain('`');
      expect(clean).not.toContain('{');
      expect(clean).not.toContain('}');
      expect(clean).toBe('script alert hack /script DROP TABLE injected');
    });

    it('clamps overly long strings to 120 chars', () => {
      const long = 'A'.repeat(200);
      const clean = sanitizeUntrustedString(long);
      expect(clean.length).toBeLessThanOrEqual(120);
    });

    it('handles empty, null, or undefined values safely', () => {
      expect(sanitizeUntrustedString('')).toBe('');
      expect(sanitizeUntrustedString(null as any)).toBe('');
      expect(sanitizeUntrustedString(undefined as any)).toBe('');
    });
  });

  describe('buildRemedialMapPrompt()', () => {
    const mockContext: AuthoritativeRemedialContext = {
      userId: 'user-123',
      targetConcept: {
        id: 'c-target',
        name: 'Backpropagation',
        canonicalKey: 'backpropagation',
        masteryScore: 0.75,
      },
      gapType: 'fragile_knowledge',
      deficientPrerequisites: [
        {
          id: 'c-prereq-1',
          name: 'Chain Rule',
          canonicalKey: 'chain-rule',
          masteryScore: 0.25,
          relationType: 'prerequisite_of',
        },
      ],
      remedialGoal: "Reinforce foundation in 'Chain Rule' to solidify comprehension of 'Backpropagation'.",
    };

    it('includes strict 8-12 node boundary rule', () => {
      const prompt = buildRemedialMapPrompt(mockContext);
      expect(prompt).toContain('STRICTLY between 8 and 12 nodes total');
    });

    it('includes Phase 9 relation types in allowed schema', () => {
      const prompt = buildRemedialMapPrompt(mockContext);
      expect(prompt).toContain('prerequisite_of');
      expect(prompt).toContain('part_of');
      expect(prompt).toContain('derived_from');
      expect(prompt).toContain('related_to');
      expect(prompt).toContain('contrasts_with');
    });

    it('embeds the target concept and deficient prerequisite mastery', () => {
      const prompt = buildRemedialMapPrompt(mockContext);
      expect(prompt).toContain('Backpropagation');
      expect(prompt).toContain('Chain Rule');
      expect(prompt).toContain('25%');
    });

    it('sanitizes untrusted target concept name in prompt', () => {
      const injectedContext: AuthoritativeRemedialContext = {
        ...mockContext,
        targetConcept: {
          ...mockContext.targetConcept,
          name: 'Target <script>evil()</script>',
        },
      };
      const prompt = buildRemedialMapPrompt(injectedContext);
      expect(prompt).not.toContain('<script>');
    });
  });

  describe('buildRemedialQuizPrompt()', () => {
    const mockContext: AuthoritativeRemedialContext = {
      userId: 'user-123',
      targetConcept: {
        id: 'c-target',
        name: 'Transformers',
        canonicalKey: 'transformers',
        masteryScore: 0.8,
      },
      gapType: 'critical_bottleneck',
      deficientPrerequisites: [
        {
          id: 'c-prereq',
          name: 'Self Attention',
          canonicalKey: 'self-attention',
          masteryScore: 0.35,
          relationType: 'prerequisite_of',
        },
      ],
      remedialGoal: 'Unblock learning bottleneck in Transformers.',
    };

    it('enforces exactly 3 questions and 4 options per question', () => {
      const prompt = buildRemedialQuizPrompt(mockContext);
      expect(prompt).toContain('Exactly THREE (3) multiple-choice questions');
      expect(prompt).toContain('Exactly FOUR (4) distinct options per question');
    });

    it('explicitly instructs testing deficient prerequisite rather than generic trivia', () => {
      const prompt = buildRemedialQuizPrompt(mockContext);
      expect(prompt).toContain('Test understanding of the DEFICIENT PREREQUISITE concepts');
      expect(prompt).toContain('Self Attention');
    });
  });
});
