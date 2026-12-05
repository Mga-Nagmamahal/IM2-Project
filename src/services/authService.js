import { supabase } from '../lib/supabaseClient';
import { ROUTES } from '../constants/cmsContract';

const MAX_NAME_LENGTH = 50;
const MAX_USERNAME_LENGTH = 50;
const MAX_EMAIL_LENGTH = 100;
const MIN_PASSWORD_LENGTH = 6;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeTrimmedString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function normalizeAuthError(error, fallbackMessage) {
  if (error instanceof Error && error.message?.trim()) {
    return error;
  }

  if (
    error &&
    typeof error === 'object' &&
    typeof error.message === 'string' &&
    error.message.trim()
  ) {
    const normalized = new Error(error.message.trim());
    if (error.status !== undefined) {
      normalized.status = error.status;
    }
    if (error.code !== undefined) {
      normalized.code = error.code;
    }
    return normalized;
  }

  return new Error(fallbackMessage);
}

/**
 * Registers a new user via Supabase email/password auth and passes
 * firstName, lastName, and username cleanly in options.data.
 */
export async function signUpWithEmail({
  firstName,
  lastName,
  username,
  email,
  password,
} = {}) {
  const cleanFirstName = normalizeTrimmedString(firstName);
  const cleanLastName = normalizeTrimmedString(lastName);
  const cleanUsername = normalizeTrimmedString(username);
  const cleanEmail = normalizeTrimmedString(email).toLowerCase();
  const rawPassword = typeof password === 'string' ? password : '';

  if (!cleanFirstName) {
    return { data: null, error: new Error('First name is required.') };
  }
  if (cleanFirstName.length > MAX_NAME_LENGTH) {
    return {
      data: null,
      error: new Error('First name must be 50 characters or fewer.'),
    };
  }

  if (!cleanLastName) {
    return { data: null, error: new Error('Last name is required.') };
  }
  if (cleanLastName.length > MAX_NAME_LENGTH) {
    return {
      data: null,
      error: new Error('Last name must be 50 characters or fewer.'),
    };
  }

  if (!cleanUsername) {
    return { data: null, error: new Error('Username is required.') };
  }
  if (cleanUsername.length > MAX_USERNAME_LENGTH) {
    return {
      data: null,
      error: new Error('Username must be 50 characters or fewer.'),
    };
  }

  if (!cleanEmail) {
    return { data: null, error: new Error('Email is required.') };
  }
  if (cleanEmail.length > MAX_EMAIL_LENGTH) {
    return {
      data: null,
      error: new Error('Email must be 100 characters or fewer.'),
    };
  }
  if (!EMAIL_REGEX.test(cleanEmail)) {
    return { data: null, error: new Error('Please enter a valid email address.') };
  }

  if (!rawPassword) {
    return { data: null, error: new Error('Password is required.') };
  }
  if (rawPassword.length < MIN_PASSWORD_LENGTH) {
    return {
      data: null,
      error: new Error('Password must be at least 6 characters.'),
    };
  }

  try {
    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password: rawPassword,
      options: {
        data: {
          firstName: cleanFirstName,
          lastName: cleanLastName,
          username: cleanUsername,
        },
      },
    });

    if (error) {
      return {
        data: null,
        error: normalizeAuthError(error, 'Unable to create account.'),
      };
    }

    if (
      Array.isArray(data?.user?.identities) &&
      data.user.identities.length === 0
    ) {
      return {
        data: null,
        error: new Error('An account with this email already exists.'),
      };
    }

    return { data, error: null };
  } catch (err) {
    return {
      data: null,
      error: normalizeAuthError(err, 'Unable to create account.'),
    };
  }
}

/**
 * Signs in an existing user with email and password via Supabase auth.
 * Account active-status enforcement is handled by AuthContext.
 */
export async function signInWithEmail(email, password) {
  const cleanEmail = normalizeTrimmedString(email).toLowerCase();
  const rawPassword = typeof password === 'string' ? password : '';

  if (!cleanEmail) {
    return { data: null, error: new Error('Email is required.') };
  }
  if (cleanEmail.length > MAX_EMAIL_LENGTH) {
    return {
      data: null,
      error: new Error('Email must be 100 characters or fewer.'),
    };
  }
  if (!EMAIL_REGEX.test(cleanEmail)) {
    return { data: null, error: new Error('Please enter a valid email address.') };
  }

  if (!rawPassword) {
    return { data: null, error: new Error('Password is required.') };
  }

  try {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password: rawPassword,
    });

    if (error) {
      return {
        data: null,
        error: normalizeAuthError(error, 'Unable to sign in.'),
      };
    }

    return { data, error: null };
  } catch (err) {
    return {
      data: null,
      error: normalizeAuthError(err, 'Unable to sign in.'),
    };
  }
}

function parseCallbackUrl(callbackUrl) {
  const rawUrl =
    typeof callbackUrl === 'string' && callbackUrl.trim()
      ? callbackUrl.trim()
      : typeof window !== 'undefined' && window.location?.href
        ? window.location.href
        : '';

  if (!rawUrl) {
    return null;
  }

  const baseOrigin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : undefined;

  try {
    if (
      rawUrl.startsWith('/') ||
      rawUrl.startsWith('?') ||
      rawUrl.startsWith('#')
    ) {
      if (!baseOrigin) {
        return null;
      }
      return new URL(rawUrl, baseOrigin);
    }

    return new URL(rawUrl);
  } catch {
    return null;
  }
}

/**
 * Initiates Google OAuth sign-in via Supabase auth, redirecting back to
 * `${window.location.origin}${ROUTES.AUTH_CALLBACK}`.
 */
export async function signInWithGoogle() {
  const origin =
    typeof window !== 'undefined'
      ? normalizeTrimmedString(window.location?.origin)
      : '';

  if (!origin) {
    return {
      data: null,
      error: new Error('Unable to determine OAuth callback URL.'),
    };
  }

  try {
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${origin}${ROUTES.AUTH_CALLBACK}`,
      },
    });

    if (error) {
      return {
        data: null,
        error: normalizeAuthError(error, 'Unable to sign in with Google.'),
      };
    }

    return { data, error: null };
  } catch (err) {
    return {
      data: null,
      error: normalizeAuthError(err, 'Unable to sign in with Google.'),
    };
  }
}

/**
 * Completes OAuth callback session exchange for PKCE (`?code=...`),
 * implicit hash fragment (`#access_token=...&refresh_token=...`), or an
 * already-established Supabase session (`getSession()`).
 */
export async function exchangeOAuthSession(callbackUrl) {
  const parsedUrl = parseCallbackUrl(callbackUrl);
  if (!parsedUrl) {
    return {
      data: null,
      error: new Error('Invalid OAuth callback URL.'),
    };
  }

  const queryParams = parsedUrl.searchParams;
  const hashParams = new URLSearchParams(
    parsedUrl.hash.startsWith('#') ? parsedUrl.hash.slice(1) : parsedUrl.hash
  );

  const oauthError =
    normalizeTrimmedString(queryParams.get('error')) ||
    normalizeTrimmedString(hashParams.get('error'));
  const oauthErrorDescription =
    normalizeTrimmedString(queryParams.get('error_description')) ||
    normalizeTrimmedString(hashParams.get('error_description'));
  const oauthErrorCode =
    normalizeTrimmedString(queryParams.get('error_code')) ||
    normalizeTrimmedString(hashParams.get('error_code'));

  if (oauthError || oauthErrorDescription) {
    const err = new Error(
      oauthErrorDescription || oauthError || 'OAuth authentication failed.'
    );
    if (oauthErrorCode || oauthError) {
      err.code = oauthErrorCode || oauthError;
    }
    return { data: null, error: err };
  }

  try {
    const code = normalizeTrimmedString(queryParams.get('code'));
    if (code) {
      const { data, error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) {
        return {
          data: null,
          error: normalizeAuthError(
            error,
            'Unable to exchange OAuth authorization code.'
          ),
        };
      }
      if (!data?.session) {
        return {
          data: null,
          error: new Error('OAuth session exchange did not return a session.'),
        };
      }
      return { data, error: null };
    }

    const accessToken = normalizeTrimmedString(hashParams.get('access_token'));
    const refreshToken = normalizeTrimmedString(
      hashParams.get('refresh_token')
    );
    if (accessToken || refreshToken) {
      if (!accessToken || !refreshToken) {
        return {
          data: null,
          error: new Error('Incomplete OAuth callback tokens.'),
        };
      }

      const { data, error } = await supabase.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      });

      if (error) {
        return {
          data: null,
          error: normalizeAuthError(error, 'Unable to establish OAuth session.'),
        };
      }
      if (!data?.session) {
        return {
          data: null,
          error: new Error('OAuth session could not be established.'),
        };
      }
      return { data, error: null };
    }

    const { data, error } = await supabase.auth.getSession();
    if (error) {
      return {
        data: null,
        error: normalizeAuthError(error, 'Unable to retrieve OAuth session.'),
      };
    }
    if (!data?.session) {
      return {
        data: null,
        error: new Error(
          'No OAuth session or authorization code found in callback URL.'
        ),
      };
    }

    return {
      data: {
        session: data.session,
        user: data.session.user ?? null,
      },
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: normalizeAuthError(err, 'Unable to complete OAuth sign-in.'),
    };
  }
}
