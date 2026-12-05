import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockClient = { from: vi.fn(), auth: {} };
const createClientMock = vi.fn(() => mockClient);

vi.mock('@supabase/supabase-js', () => ({
  createClient: createClientMock,
}));

describe('PR #02 supabaseClient', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('initializes Supabase client from VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY', async () => {
    const testUrl = 'https://example-project.supabase.co';
    const testAnonKey = 'test-anon-key-value';
    vi.stubEnv('VITE_SUPABASE_URL', testUrl);
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', testAnonKey);

    const mod = await import('../lib/supabaseClient.js');

    expect(createClientMock).toHaveBeenCalledTimes(1);
    expect(createClientMock).toHaveBeenCalledWith(testUrl, testAnonKey);
    expect(mod.supabase).toBe(mockClient);
    expect(mod.default).toBe(mockClient);
  });

  it('throws when VITE_SUPABASE_URL is missing', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', '');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'test-anon-key-value');

    await expect(import('../lib/supabaseClient.js')).rejects.toThrow(
      /Missing Supabase environment variables/i
    );
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it('throws when VITE_SUPABASE_ANON_KEY is missing', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://example-project.supabase.co');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', '');

    await expect(import('../lib/supabaseClient.js')).rejects.toThrow(
      /Missing Supabase environment variables/i
    );
    expect(createClientMock).not.toHaveBeenCalled();
  });
});
