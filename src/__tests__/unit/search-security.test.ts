import { generateSearchContext } from '@/app/actions/generateSearchContext';
import { requireAuth } from '@/lib/require-auth';
import { rateLimit } from '@/lib/rate-limit';
import { executeGoogleSearch } from '@/ai/search/google-search';

jest.mock('@/lib/require-auth', () => ({
  requireAuth: jest.fn(),
}));

jest.mock('@/lib/rate-limit', () => ({
  rateLimit: jest.fn(),
}));

jest.mock('@/ai/search/google-search', () => ({
  executeGoogleSearch: jest.fn(),
}));

jest.mock('@/ai/search/search-normalizer', () => ({
  normalizeSearchResults: jest.fn().mockReturnValue({ sources: [] }),
  filterAuthoritativeSources: jest.fn().mockReturnValue([]),
}));

describe('P0 Security - generateSearchContext', () => {
  const mockRequireAuth = requireAuth as jest.Mock;
  const mockRateLimit = rateLimit as jest.Mock;
  const mockExecuteSearch = executeGoogleSearch as jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rejects unauthenticated users', async () => {
    mockRequireAuth.mockRejectedValueOnce(new Error('Authentication required. Please sign in.'));

    const result = await generateSearchContext({ query: 'quantum computing' });

    expect(result.data).toBeNull();
    expect(result.error).toContain('Authentication required');
    expect(mockExecuteSearch).not.toHaveBeenCalled();
  });

  it('enforces per-user rate limiting', async () => {
    mockRequireAuth.mockResolvedValueOnce('user-123');
    mockRateLimit.mockReturnValueOnce({ success: false, remaining: 0, reset: Date.now() + 60000 });

    const result = await generateSearchContext({ query: 'quantum computing' });

    expect(result.data).toBeNull();
    expect(result.error).toContain('Too many search requests');
    expect(mockExecuteSearch).not.toHaveBeenCalled();
  });

  it('rejects queries exceeding 500 characters', async () => {
    mockRequireAuth.mockResolvedValueOnce('user-123');
    mockRateLimit.mockReturnValueOnce({ success: true, remaining: 9, reset: Date.now() + 60000 });

    const hugeQuery = 'A'.repeat(501);
    const result = await generateSearchContext({ query: hugeQuery });

    expect(result.data).toBeNull();
    expect(result.error).toContain('maximum length of 500 characters');
    expect(mockExecuteSearch).not.toHaveBeenCalled();
  });

  it('executes search successfully for authorized callers', async () => {
    mockRequireAuth.mockResolvedValueOnce('user-123');
    mockRateLimit.mockReturnValueOnce({ success: true, remaining: 9, reset: Date.now() + 60000 });
    mockExecuteSearch.mockResolvedValueOnce([]);

    const result = await generateSearchContext({ query: 'quantum computing' });

    expect(result.error).toBeNull();
    expect(result.data).toBeTruthy();
    expect(mockExecuteSearch).toHaveBeenCalled();
  });
});
