import { supabase } from '../lib/supabaseClient';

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
