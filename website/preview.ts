const params = new URLSearchParams(window.location.search);
const preview = params.get('preview');

const palettes = ['butter', 'pumpkin', 'cocoa', 'aubergine', 'heat', 'amethyst', 'forest', 'coastal'] as const;
const localPreview = import.meta.env.DEV && preview && /^[1-8]$/.test(preview) ? preview : null;
export const previewPalette = localPreview
  ? palettes[Number(localPreview) - 1]
  : params.get('palette') === 'butter' ? 'butter' : null;
export const previewSchedule = import.meta.env.DEV && (localPreview !== null || preview === 'now');

export function previewHref(path: string) {
  if (!localPreview) return path;
  const url = new URL(path, window.location.origin);
  url.searchParams.set('preview', localPreview);
  return url.pathname + url.search + url.hash;
}
