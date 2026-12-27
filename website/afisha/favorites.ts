const key = 'night27-favourites';

export function favorites(): Set<string> {
  try {
    const ids = JSON.parse(localStorage.getItem(key) ?? '[]');
    return new Set(ids.filter((id: unknown) => typeof id === 'string'));
  } catch {
    return new Set();
  }
}

export function storeFavorites(ids: Set<string>) {
  try {
    localStorage.setItem(key, JSON.stringify([...ids]));
    return true;
  } catch {
    return false;
  }
}
