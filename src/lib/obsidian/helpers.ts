export function slugifyTrack(input: string): string {
  const cleaned = input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || `trilha-${Date.now()}`;
}

export function sanitizeSegmentFallback(input: string): string {
  return slugifyTrack(input);
}
