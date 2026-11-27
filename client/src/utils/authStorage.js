const TOKEN_KEY = 'mms_token';
const USER_KEY = 'mms_user';
const REMEMBER_KEY = 'mms_remember';

// Remember-me chooses persistence, not trust: the JWT is still verified by the
// server on every request. sessionStorage is used when remember-me is off.
function safeGet(storage, key) {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(storage, key, value) {
  try {
    storage.setItem(key, value);
  } catch {
    /* storage can be disabled by the browser/user */
  }
}

function safeRemove(storage, key) {
  try {
    storage.removeItem(key);
  } catch {
    /* storage can be disabled by the browser/user */
  }
}

export function isRememberMe() {
  // A legacy token kept in localStorage is already persistent.
  return safeGet(localStorage, REMEMBER_KEY) === 'true' || Boolean(safeGet(localStorage, TOKEN_KEY));
}

export function readToken() {
  return safeGet(localStorage, TOKEN_KEY) || safeGet(sessionStorage, TOKEN_KEY) || '';
}

export function readStoredUser() {
  // Read the user from the same store that holds the active token. This avoids
  // mixing a legacy localStorage user with a sessionStorage token.
  const source = safeGet(localStorage, TOKEN_KEY) ? localStorage : sessionStorage;
  if (!safeGet(source, TOKEN_KEY)) return null;
  try {
    const raw = safeGet(source, USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveSession({ token, user, remember = false }) {
  const primary = remember ? localStorage : sessionStorage;
  const secondary = remember ? sessionStorage : localStorage;

  safeRemove(secondary, TOKEN_KEY);
  safeRemove(secondary, USER_KEY);
  safeSet(primary, TOKEN_KEY, token);
  safeSet(primary, USER_KEY, JSON.stringify(user));

  if (remember) safeSet(localStorage, REMEMBER_KEY, 'true');
  else safeRemove(localStorage, REMEMBER_KEY);
}

export function updateStoredUser(user) {
  const target = isRememberMe() ? localStorage : sessionStorage;
  safeSet(target, USER_KEY, JSON.stringify(user));
}

export function clearSession() {
  safeRemove(localStorage, TOKEN_KEY);
  safeRemove(localStorage, USER_KEY);
  safeRemove(localStorage, REMEMBER_KEY);
  safeRemove(sessionStorage, TOKEN_KEY);
  safeRemove(sessionStorage, USER_KEY);
}
