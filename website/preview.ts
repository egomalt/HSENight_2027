const params = new URLSearchParams(window.location.search);
const preview = params.get('preview');

export const localPreview = import.meta.env.DEV && (preview === '1' || preview === '2' || preview === '3' || preview === '4' || preview === '5' || preview === '6' || preview === '7' || preview === '8') ? preview : null;
export const previewPalette = localPreview === '8' ? 'coastal'
  : localPreview === '7' ? 'forest'
  : localPreview === '6' ? 'amethyst'
  : localPreview === '5' ? 'heat'
  : localPreview === '4' ? 'aubergine'
  : localPreview === '3' ? 'cocoa'
  : localPreview === '2' ? 'pumpkin'
  : localPreview === '1' || params.get('palette') === 'butter' ? 'butter' : null;
export const previewSchedule = import.meta.env.DEV && (localPreview !== null || preview === 'now');

export function previewHref(path: string) {
  if (!localPreview) return path;
  const url = new URL(path, window.location.origin);
  url.searchParams.set('preview', localPreview);
  return url.pathname + url.search + url.hash;
}
