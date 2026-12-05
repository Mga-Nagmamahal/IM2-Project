import { describe, it, expect, vi, beforeEach } from 'vitest';

const { signUpMock, signInWithPasswordMock } = vi.hoisted(() => ({
  signUpMock: vi.fn(),
  signInWithPasswordMock: vi.fn(),
}));

vi.mock('../lib/supabaseClient', () => ({
  supabase: {
    auth: {
      signUp: signUpMock,
      signInWithPassword: signInWithPasswordMock,
    },
  },
}));

import { signUpWithEmail, signInWithEmail } from '../services/authService';

describe('PR #10 authService (email auth)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('signUpWithEmail', () => {
    it('passes normalized email, raw password, and firstName/lastName/username in options.data', async () => {
      const expectedData = {
        user: {
          id: 'user-123',
          email: 'j.doe@example.com',
          identities: [{ id: 'identity-1' }],
        },
        session: null,
      };
      signUpMock.mockResolvedValue({ data: expectedData, error: null });

      const result = await signUpWithEmail({
        firstName: '  Jane  ',
        lastName: '  Doe ',
        username: '  janedoe  ',
        email: '  J.Doe@Example.COM ',
        password: '  secret123  ',
      });

      expect(signUpMock).toHaveBeenCalledTimes(1);
      expect(signUpMock).toHaveBeenCalledWith({
        email: 'j.doe@example.com',
        password: '  secret123  ',
        options: {
          data: {
            firstName: 'Jane',
            lastName: 'Doe',
            username: 'janedoe',
          },
        },
      });
      expect(result).toEqual({ data: expectedData, error: null });
    });

    it('rejects missing required fields without calling supabase.auth.signUp', async () => {
      const cases = [
        {
          input: { firstName: '   ', lastName: 'Doe', username: 'jdoe', email: 'j@example.com', password: 'password123' },
          pattern: /first name is required/i,
        },
        {
          input: { firstName: 'Jane', lastName: '', username: 'jdoe', email: 'j@example.com', password: 'password123' },
          pattern: /last name is required/i,
        },
        {
          input: { firstName: 'Jane', lastName: 'Doe', username: '  ', email: 'j@example.com', password: 'password123' },
          pattern: /username is required/i,
        },
        {
          input: { firstName: 'Jane', lastName: 'Doe', username: 'jdoe', email: '', password: 'password123' },
          pattern: /email is required/i,
        },
        {
          input: { firstName: 'Jane', lastName: 'Doe', username: 'jdoe', email: 'j@example.com', password: '' },
          pattern: /password is required/i,
        },
        {
          input: undefined,
          pattern: /first name is required/i,
        },
      ];

      for (const { input, pattern } of cases) {
        const result = await signUpWithEmail(input);
        expect(result.data).toBeNull();
        expect(result.error).toBeInstanceOf(Error);
        expect(result.error.message).toMatch(pattern);
      }

      expect(signUpMock).not.toHaveBeenCalled();
    });

    it('rejects invalid email format, short password, and schema max-length violations', async () => {
      const cases = [
        {
          input: {
            firstName: 'Jane',
            lastName: 'Doe',
            username: 'jdoe',
            email: 'not-an-email',
            password: 'password123',
          },
          pattern: /valid email/i,
        },
        {
          input: {
            firstName: 'Jane',
            lastName: 'Doe',
            username: 'jdoe',
            email: 'j@example.com',
            password: '12345',
          },
          pattern: /at least 6 characters/i,
        },
        {
          input: {
            firstName: 'a'.repeat(51),
            lastName: 'Doe',
            username: 'jdoe',
            email: 'j@example.com',
            password: 'password123',
          },
          pattern: /first name must be 50 characters/i,
        },
        {
          input: {
            firstName: 'Jane',
            lastName: 'b'.repeat(51),
            username: 'jdoe',
            email: 'j@example.com',
            password: 'password123',
          },
          pattern: /last name must be 50 characters/i,
        },
        {
          input: {
            firstName: 'Jane',
            lastName: 'Doe',
            username: 'u'.repeat(51),
            email: 'j@example.com',
            password: 'password123',
          },
          pattern: /username must be 50 characters/i,
        },
        {
          input: {
            firstName: 'Jane',
            lastName: 'Doe',
            username: 'jdoe',
            email: `${'e'.repeat(90)}@example.com`,
            password: 'password123',
          },
          pattern: /email must be 100 characters/i,
        },
      ];

      for (const { input, pattern } of cases) {
        const result = await signUpWithEmail(input);
        expect(result.data).toBeNull();
        expect(result.error).toBeInstanceOf(Error);
        expect(result.error.message).toMatch(pattern);
      }

      expect(signUpMock).not.toHaveBeenCalled();
    });

    it('normalizes Supabase auth errors while preserving status and code', async () => {
      signUpMock.mockResolvedValue({
        data: { user: null, session: null },
        error: {
          message: 'User already registered',
          status: 422,
          code: 'user_already_exists',
        },
      });

      const result = await signUpWithEmail({
        firstName: 'Jane',
        lastName: 'Doe',
        username: 'janedoe',
        email: 'jane@example.com',
        password: 'password123',
      });

      expect(result.data).toBeNull();
      expect(result.error).toBeInstanceOf(Error);
      expect(result.error.message).toBe('User already registered');
      expect(result.error.status).toBe(422);
      expect(result.error.code).toBe('user_already_exists');
    });

    it('returns duplicate-email error when user.identities is empty', async () => {
      signUpMock.mockResolvedValue({
        data: {
          user: {
            id: 'existing-user',
            email: 'jane@example.com',
            identities: [],
          },
          session: null,
        },
        error: null,
      });

      const result = await signUpWithEmail({
        firstName: 'Jane',
        lastName: 'Doe',
        username: 'janedoe',
        email: 'jane@example.com',
        password: 'password123',
      });

      expect(result.data).toBeNull();
      expect(result.error).toBeInstanceOf(Error);
      expect(result.error.message).toMatch(/already exists/i);
    });

    it('catches unexpected thrown exceptions from supabase.auth.signUp', async () => {
      signUpMock.mockRejectedValue(new Error('Network failure'));

      const result = await signUpWithEmail({
        firstName: 'Jane',
        lastName: 'Doe',
        username: 'janedoe',
        email: 'jane@example.com',
        password: 'password123',
      });

      expect(result.data).toBeNull();
      expect(result.error).toBeInstanceOf(Error);
      expect(result.error.message).toBe('Network failure');
    });
  });

  describe('signInWithEmail', () => {
    it('calls supabase.auth.signInWithPassword with normalized email and raw password', async () => {
      const expectedData = {
        user: { id: 'user-1', email: 'jane@example.com' },
        session: { access_token: 'tok-123' },
      };
      signInWithPasswordMock.mockResolvedValue({
        data: expectedData,
        error: null,
      });

      const result = await signInWithEmail('  Jane@Example.COM ', '  myPass! ');

      expect(signInWithPasswordMock).toHaveBeenCalledTimes(1);
      expect(signInWithPasswordMock).toHaveBeenCalledWith({
        email: 'jane@example.com',
        password: '  myPass! ',
      });
      expect(result).toEqual({ data: expectedData, error: null });
    });

    it('rejects missing/invalid email or empty password without calling Supabase', async () => {
      const cases = [
        { email: '', password: 'password123', pattern: /email is required/i },
        { email: 'bad-email', password: 'password123', pattern: /valid email/i },
        {
          email: `${'a'.repeat(90)}@example.com`,
          password: 'password123',
          pattern: /100 characters/i,
        },
        { email: 'jane@example.com', password: '', pattern: /password is required/i },
      ];

      for (const { email, password, pattern } of cases) {
        const result = await signInWithEmail(email, password);
        expect(result.data).toBeNull();
        expect(result.error).toBeInstanceOf(Error);
        expect(result.error.message).toMatch(pattern);
      }

      expect(signInWithPasswordMock).not.toHaveBeenCalled();
    });

    it('returns normalized error when supabase.auth.signInWithPassword returns an auth error', async () => {
      signInWithPasswordMock.mockResolvedValue({
        data: { user: null, session: null },
        error: {
          message: 'Invalid login credentials',
          status: 400,
          code: 'invalid_credentials',
        },
      });

      const result = await signInWithEmail('jane@example.com', 'wrongpass');

      expect(result.data).toBeNull();
      expect(result.error).toBeInstanceOf(Error);
      expect(result.error.message).toBe('Invalid login credentials');
      expect(result.error.status).toBe(400);
      expect(result.error.code).toBe('invalid_credentials');
    });

    it('catches unexpected thrown exceptions from supabase.auth.signInWithPassword', async () => {
      signInWithPasswordMock.mockRejectedValue({ message: '' });

      const result = await signInWithEmail('jane@example.com', 'password123');

      expect(result.data).toBeNull();
      expect(result.error).toBeInstanceOf(Error);
      expect(result.error.message).toBe('Unable to sign in.');
    });
  });
});
