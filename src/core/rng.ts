/**
 * DETERMINISTIC SEEDED PRNG (Mulberry32)
 * --------------------------------------
 * Ensures Daily Challenge runs and physics replays behave identically
 * across all browsers and devices for the same seed string.
 */

export function hashSeedString(seedText: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedText.length; i++) {
    h ^= seedText.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function getTodayDailySeedString(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `DAILY-${yyyy}-${mm}-${dd}`;
}

export function createRandomSeedString(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'RUN-';
  for (let i = 0; i < 6; i++) {
    const idx = Math.floor(Math.random() * chars.length);
    code += chars[idx];
  }
  return code;
}

export class SeededRng {
  private state: number;
  public readonly seedLabel: string;

  constructor(seedLabel: string) {
    this.seedLabel = seedLabel;
    this.state = hashSeedString(seedLabel) || 1;
  }

  /** Returns a float in [0, 1) */
  public nextFloat(): number {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Returns an integer in [minInclusive, maxInclusive] */
  public nextInt(minInclusive: number, maxInclusive: number): number {
    return Math.floor(this.nextFloat() * (maxInclusive - minInclusive + 1)) + minInclusive;
  }

  /** Returns a shuffled shallow copy of an array */
  public shuffle<T>(items: readonly T[]): T[] {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(this.nextFloat() * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }
}
