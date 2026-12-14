const CLIENT_ID_STORAGE_KEY = 'wwe_supercard_pvp_client_id';

export function getPersistentClientId(authUid?: string | null): string {
  if (typeof window === 'undefined') {
    return authUid || 'tbg_client';
  }
  if (authUid && authUid.trim().length > 0) {
    try {
      window.localStorage.setItem(CLIENT_ID_STORAGE_KEY, authUid);
    } catch {
      // Ignore storage quota errors
    }
    return authUid;
  }

  try {
    let existing = window.localStorage.getItem(CLIENT_ID_STORAGE_KEY);
    if (!existing) {
      const legacy = window.sessionStorage.getItem(CLIENT_ID_STORAGE_KEY);
      if (legacy) {
        existing = legacy;
      } else {
        existing = `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
      }
      window.localStorage.setItem(CLIENT_ID_STORAGE_KEY, existing);
    }
    return existing;
  } catch {
    return `p_${Date.now().toString(36)}`;
  }
}
