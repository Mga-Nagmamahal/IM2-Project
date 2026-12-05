const MAX_STAMP_LENGTH = 60;
const DEFAULT_ACTION = 'EDIT';
const DEFAULT_USERNAME = 'system';
const MANILA_TIMEZONE = 'Asia/Manila';

export const STAMP_ACTIONS = Object.freeze({
  ADD: 'ADD',
  EDIT: 'EDIT',
  DELETE: 'DELETE',
  RECOVER: 'RECOVER',
});

const manilaFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: MANILA_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
});

function normalizeAction(action) {
  if (typeof action !== 'string') {
    return DEFAULT_ACTION;
  }
  const trimmed = action.trim().toUpperCase();
  return trimmed || DEFAULT_ACTION;
}

function normalizeUsername(username) {
  if (typeof username !== 'string') {
    return DEFAULT_USERNAME;
  }
  const collapsed = username.trim().replace(/\s+/g, '_');
  return collapsed || DEFAULT_USERNAME;
}

function normalizeDate(date) {
  if (date instanceof Date) {
    return Number.isNaN(date.getTime()) ? new Date() : date;
  }
  if (typeof date === 'number' || typeof date === 'string') {
    const parsed = new Date(date);
    return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  }
  return new Date();
}

function formatManilaTimestamp(date) {
  const parts = manilaFormatter.formatToParts(date);
  const lookup = Object.create(null);

  for (const part of parts) {
    if (part.type !== 'literal') {
      lookup[part.type] = part.value;
    }
  }

  const year = lookup.year;
  const month = lookup.month.padStart(2, '0');
  const day = lookup.day.padStart(2, '0');
  const hour = lookup.hour.padStart(2, '0');
  const minute = lookup.minute.padStart(2, '0');
  const period = (lookup.dayPeriod || 'AM').toUpperCase();

  return `${year}-${month}-${day} ${hour}:${minute} ${period}`;
}

/**
 * Formats an audit stamp matching `ACTION username YYYY-MM-DD HH:MM AM/PM`
 * in Asia/Manila time while staying within the PostgreSQL VARCHAR(60) limit.
 */
export function formatStamp(action, username, date = new Date()) {
  const cleanAction = normalizeAction(action);
  const cleanUser = normalizeUsername(username);
  const validDate = normalizeDate(date);
  const formattedTimestamp = formatManilaTimestamp(validDate);

  // Reserve space for action, two separating spaces, and the full timestamp.
  const maxUserLength = Math.max(
    1,
    MAX_STAMP_LENGTH - cleanAction.length - 2 - formattedTimestamp.length
  );
  const boundedUser = cleanUser.slice(0, maxUserLength);

  return `${cleanAction} ${boundedUser} ${formattedTimestamp}`;
}
