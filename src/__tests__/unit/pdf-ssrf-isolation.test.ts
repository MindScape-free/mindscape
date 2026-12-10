/** @jest-environment node */
import { isPrivateIp, assertSafeOutboundUrl } from '@/lib/ssrf-guard';
import { extractWebsiteContent } from '@/app/actions/website';
import { setPdfContext, getPdfContext } from '@/lib/pdf-context-store';

describe('Phase 3 — PDF Isolation & SSRF Protection', () => {
  describe('PDF Context Multi-Tenant Isolation (RULE-11)', () => {
    it('isolates PDF context by user ID for identical topics', () => {
      const userA = 'user-uuid-aaa';
      const userB = 'user-uuid-bbb';
      const sharedTopic = 'Quantum Mechanics';

      setPdfContext(sharedTopic, {
        summary: 'Confidential research for User A',
        concepts: [],
        timestamp: Date.now(),
      }, userA);

      setPdfContext(sharedTopic, {
        summary: 'Public homework for User B',
        concepts: [],
        timestamp: Date.now(),
      }, userB);

      const contextA = getPdfContext(sharedTopic, userA);
      const contextB = getPdfContext(sharedTopic, userB);

      expect(contextA?.summary).toBe('Confidential research for User A');
      expect(contextB?.summary).toBe('Public homework for User B');
    });

    it('prevents User B from accessing User A document session context', () => {
      const userA = 'user-uuid-aaa';
      const userB = 'user-uuid-bbb';
      const docSessionId = 'session-12345';

      setPdfContext(docSessionId, {
        summary: 'Secret medical PDF notes',
        concepts: [],
        timestamp: Date.now(),
      }, userA);

      // User A can access it
      expect(getPdfContext(docSessionId, userA)?.summary).toBe('Secret medical PDF notes');
      // An unauthenticated/unscoped lookup cannot get user-scoped secret
      const contextB = getPdfContext(docSessionId, userB);
      // Because userB has no entry under docSessionId, it returns undefined
      expect(contextB).toBeUndefined();
    });
  });

  describe('SSRF Protection (RULE-12)', () => {
    it('correctly identifies private, loopback, and metadata IPs', () => {
      expect(isPrivateIp('127.0.0.1')).toBe(true);
      expect(isPrivateIp('10.0.0.1')).toBe(true);
      expect(isPrivateIp('172.16.0.1')).toBe(true);
      expect(isPrivateIp('192.168.1.1')).toBe(true);
      expect(isPrivateIp('169.254.169.254')).toBe(true);
      expect(isPrivateIp('::1')).toBe(true);
      expect(isPrivateIp('8.8.8.8')).toBe(false);
      expect(isPrivateIp('1.1.1.1')).toBe(false);
    });

    it('rejects forbidden internal schemes and loopback URLs', async () => {
      await expect(assertSafeOutboundUrl('http://127.0.0.1:8000')).rejects.toThrow();
      await expect(assertSafeOutboundUrl('http://localhost:3000')).rejects.toThrow();
      await expect(assertSafeOutboundUrl('http://169.254.169.254/latest/meta-data')).rejects.toThrow();
      await expect(assertSafeOutboundUrl('file:///etc/passwd')).rejects.toThrow();
    });

    it('extractWebsiteContent rejects internal IP targets prior to fetch', async () => {
      const result = await extractWebsiteContent('http://127.0.0.1:3000/internal-admin');
      expect(result.success).toBe(false);
      expect(result.error).toMatch(/blocked|restricted/i);
    });
  });
});
