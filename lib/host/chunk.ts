// Split ids into groups so an `.in(...)` filter never makes a huge URL.
export const IN_CHUNK = 50;

export function chunk<T>(items: readonly T[], size: number = IN_CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
