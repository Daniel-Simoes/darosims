/** Set after a successful login in this browser tab; cleared when the tab/window is closed. */
const TAB_AUTH_KEY = 'daros_tab_authenticated';

export function markTabAuthenticated(): void {
  try {
    sessionStorage.setItem(TAB_AUTH_KEY, '1');
  } catch {
    // Private mode / storage blocked — session cookie still applies.
  }
}

export function isTabAuthenticated(): boolean {
  try {
    return sessionStorage.getItem(TAB_AUTH_KEY) === '1';
  } catch {
    return false;
  }
}

export function clearTabAuthenticated(): void {
  try {
    sessionStorage.removeItem(TAB_AUTH_KEY);
  } catch {
    // ignore
  }
}