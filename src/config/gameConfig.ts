/**
 * CENTRAL GAME CONFIGURATION
 * --------------------------
 * Edit values here to tune physics, board layout, orbs, relics, enemies, and visual juice.
 * All units are explicitly documented so balancing requires zero engine code changes.
 */

export interface OrbDefinition {
  id: string;
  name: string;
  rarity: 'common' | 'rare' | 'legendary';
  description: string;
  baseDamagePerPeg: number;
  bounciness: number; // Multiplier on standard peg restitution (1.0 = normal)
  radiusPx: number;
  tintHex: number;
  specialEffect:
    | 'none'
    | 'aoe_blast'
    | 'vampire_heal'
    | 'split_twin'
    | 'chain_lightning'
    | 'gold_magnet'
    | 'crit_seeker'
    | 'cauldron_echo';
  effectValue: number;
}

export interface RelicDefinition {
  id: string;
  name: string;
  rarity: 'common' | 'rare' | 'legendary';
  description: string;
  tintHex: number;
  trigger: 'on_peg_hit' | 'on_crit_peg' | 'on_bucket_land' | 'on_wave_start';
  statTarget: 'flat_damage' | 'crit_multiplier' | 'heal_player' | 'bonus_bounces';
  amount: number;
  everyNHits?: number;
}

export interface WaveDefinition {
  waveNumber: number;
  enemyId: string;
  enemyName: string;
  isBoss: boolean;
  maxHp: number;
  attackDamage: number;
  attackIntervalDrops: number; // Attacks every N orb drops
  tintHex: number;
}

export const GAME_CONFIG = {
  /** Logical 9:16 portrait design resolution (auto-scales to fit mobile & desktop) */
  viewport: {
    logicalWidth: 540,
    logicalHeight: 960,
    backgroundColor: 0x120c22,
    boardFrameColor: 0x2c1d4c,
  },

  /** Deterministic physics & pegboard layout tuning */
  physics: {
    fixedTimestepSec: 1 / 120, // 120 Hz sub-stepping for crisp, deterministic collisions
    gravityPxPerSec2: 980,
    launchSpeedPxPerSec: 640,
    minAimAngleDeg: 18, // Minimum downward angle from horizontal
    wallRestitution: 0.78,
    defaultPegRestitution: 0.82,
    airDragPerSec: 0.04,
    /** Anti-stuck system: gently nudges an orb if it stalls on top of a peg */
    stuckSpeedThresholdPxPerSec: 22,
    stuckTimeLimitSec: 0.45,
    unstuckImpulsePxPerSec: 190,
  },

  /** Pegboard rows, peg radii, and special peg ratios */
  board: {
    topBoundY: 255,
    bottomBucketY: 845,
    leftBoundX: 42,
    rightBoundX: 498,
    rows: 8,
    colsEvenRow: 7,
    colsOddRow: 6,
    pegRadiusPx: 11,
    critPegCount: 5, // Gold pegs: multiply current drop damage
    refreshPegCount: 3, // Emerald pegs: restore hit pegs on board
    bombPegCount: 3, // Crimson pegs: detonate nearby pegs
    critMultiplierBonus: 0.5, // +0.5x drop multiplier per crit peg hit
    bombBlastRadiusPx: 88,
    /** Bottom cauldron landing buckets (left to right) */
    bucketMultipliers: [2.0, 1.0, 1.5, 3.0, 1.5, 1.0, 2.0],
  },

  /** Player starting stats */
  player: {
    startingMaxHp: 80,
    startingOrbIds: ['arcane_spark', 'arcane_spark', 'ember_bomb', 'blood_leech'],
    draftChoicesCount: 3,
  },

  /** Screen shake, hit-stop, and WebAudio procedural sound tuning */
  juice: {
    critHitStopMs: 42,
    bossKillHitStopMs: 90,
    pegHitShakeTrauma: 0.14,
    bombShakeTrauma: 0.48,
    maxShakeOffsetPx: 12,
    baseChimeHz: 330,
    semitoneStepPerHit: 1, // Pitch rises by 1 semitone on consecutive hits
    maxPitchSteps: 18,
  },

  /**
   * Privacy-friendly web analytics via GoatCounter (https://udosat.goatcounter.com/).
   * Set `showPublicVisitorBadge: true` after enabling "Allow adding visitor counts on your website"
   * in https://udosat.goatcounter.com/settings to display total visitors on the startup screen.
   */
  analytics: {
    goatCounterSite: 'https://udosat.goatcounter.com',
    goatCounterEndpoint: 'https://udosat.goatcounter.com/count',
    trackGameplayEvents: true,
    showPublicVisitorBadge: false,
  },
} as const;

export const ORB_CATALOG: readonly OrbDefinition[] = [
  {
    id: 'arcane_spark',
    name: 'Arcane Spark',
    rarity: 'common',
    description: 'Balanced alchemy orb. Reliable bounce and steady peg charge.',
    baseDamagePerPeg: 4,
    bounciness: 1.0,
    radiusPx: 14,
    tintHex: 0x64d2ff,
    specialEffect: 'none',
    effectValue: 0,
  },
  {
    id: 'ember_bomb',
    name: 'Ember Bomb',
    rarity: 'common',
    description: 'Triggers a fiery blast every 5 peg hits, zapping nearby pegs.',
    baseDamagePerPeg: 5,
    bounciness: 0.95,
    radiusPx: 15,
    tintHex: 0xff6b4a,
    specialEffect: 'aoe_blast',
    effectValue: 76,
  },
  {
    id: 'blood_leech',
    name: 'Crimson Leech',
    rarity: 'common',
    description: 'Heals +1 HP for every 4 pegs struck during its drop.',
    baseDamagePerPeg: 3,
    bounciness: 1.02,
    radiusPx: 14,
    tintHex: 0xff3b7f,
    specialEffect: 'vampire_heal',
    effectValue: 4,
  },
  {
    id: 'echo_slime',
    name: 'Rubber Slime',
    rarity: 'common',
    description: 'Hyper-elastic ooze that bounces high for massive hit chains.',
    baseDamagePerPeg: 3,
    bounciness: 1.18,
    radiusPx: 13,
    tintHex: 0x5dff8f,
    specialEffect: 'cauldron_echo',
    effectValue: 1,
  },
  {
    id: 'mirror_twin',
    name: 'Mirror Twin',
    rarity: 'rare',
    description: 'Splits into 2 mini-orbs on its first Crit Peg impact.',
    baseDamagePerPeg: 4,
    bounciness: 1.04,
    radiusPx: 13,
    tintHex: 0xd98aff,
    specialEffect: 'split_twin',
    effectValue: 2,
  },
  {
    id: 'storm_coil',
    name: 'Storm Coil',
    rarity: 'rare',
    description: 'Arcs chain lightning to 2 extra pegs every 4th bounce.',
    baseDamagePerPeg: 5,
    bounciness: 1.0,
    radiusPx: 14,
    tintHex: 0xffe659,
    specialEffect: 'chain_lightning',
    effectValue: 2,
  },
  {
    id: 'fortune_coin',
    name: 'Gilded Coin',
    rarity: 'rare',
    description: 'Heavy gold disc. Bucket multipliers count +0.75x higher.',
    baseDamagePerPeg: 6,
    bounciness: 0.9,
    radiusPx: 14,
    tintHex: 0xffbf36,
    specialEffect: 'gold_magnet',
    effectValue: 0.75,
  },
  {
    id: 'void_nova',
    name: 'Void Singularity',
    rarity: 'legendary',
    description: 'High base charge and +0.25x bonus multiplier on every Crit Peg.',
    baseDamagePerPeg: 8,
    bounciness: 1.06,
    radiusPx: 15,
    tintHex: 0xb14cff,
    specialEffect: 'crit_seeker',
    effectValue: 0.25,
  },
];

export const RELIC_CATALOG: readonly RelicDefinition[] = [
  {
    id: 'brass_knuckle_pin',
    name: 'Alchemist Thimble',
    rarity: 'common',
    description: '+6 bonus charge every 3rd peg hit.',
    tintHex: 0xffad66,
    trigger: 'on_peg_hit',
    statTarget: 'flat_damage',
    amount: 6,
    everyNHits: 3,
  },
  {
    id: 'lucky_clover_lens',
    name: 'Clover Prism',
    rarity: 'common',
    description: 'Crit Pegs grant an extra +0.35x multiplier.',
    tintHex: 0x6dffb3,
    trigger: 'on_crit_peg',
    statTarget: 'crit_multiplier',
    amount: 0.35,
  },
  {
    id: 'ruby_chalice',
    name: 'Ruby Siphon',
    rarity: 'common',
    description: 'Landing in any 2x+ bucket heals 3 HP.',
    tintHex: 0xff4d79,
    trigger: 'on_bucket_land',
    statTarget: 'heal_player',
    amount: 3,
  },
  {
    id: 'copper_pendulum',
    name: 'Pendulum Weight',
    rarity: 'common',
    description: '+15 flat damage whenever an orb lands in the center 3x cauldron.',
    tintHex: 0x70e4ff,
    trigger: 'on_bucket_land',
    statTarget: 'flat_damage',
    amount: 15,
  },
  {
    id: 'obsidian_fang',
    name: 'Obsidian Fang',
    rarity: 'rare',
    description: '+12 bonus charge every 5th peg bounce in a single drop.',
    tintHex: 0xc57bff,
    trigger: 'on_peg_hit',
    statTarget: 'flat_damage',
    amount: 12,
    everyNHits: 5,
  },
  {
    id: 'mercury_hourglass',
    name: 'Mercury Hourglass',
    rarity: 'common',
    description: '+4 bonus charge every 2nd peg hit.',
    tintHex: 0x93c5fd,
    trigger: 'on_peg_hit',
    statTarget: 'flat_damage',
    amount: 4,
    everyNHits: 2,
  },
  {
    id: 'emerald_beetle',
    name: 'Emerald Scarab',
    rarity: 'rare',
    description: 'Landing in any 2x+ bucket heals +6 HP.',
    tintHex: 0x34d399,
    trigger: 'on_bucket_land',
    statTarget: 'heal_player',
    amount: 6,
  },
  {
    id: 'witch_bellows',
    name: 'Furnace Bellows',
    rarity: 'rare',
    description: '+28 bonus charge when landing in the center 3x cauldron.',
    tintHex: 0xfb923c,
    trigger: 'on_bucket_land',
    statTarget: 'flat_damage',
    amount: 28,
  },
  {
    id: 'astral_astrolabe',
    name: 'Astral Astrolabe',
    rarity: 'legendary',
    description: '+20 bonus charge every 7th peg hit in a single drop.',
    tintHex: 0xe879f9,
    trigger: 'on_peg_hit',
    statTarget: 'flat_damage',
    amount: 20,
    everyNHits: 7,
  },
  {
    id: 'sunburst_crown',
    name: 'Sunburst Crown',
    rarity: 'legendary',
    description: 'Crit Pegs add +0.50x multiplier AND +8 flat charge.',
    tintHex: 0xffdf4d,
    trigger: 'on_crit_peg',
    statTarget: 'crit_multiplier',
    amount: 0.5,
  },
];

export const WAVE_CATALOG: readonly WaveDefinition[] = [
  {
    waveNumber: 1,
    enemyId: 'bog_slime',
    enemyName: 'Cursed Bog Slime',
    isBoss: false,
    maxHp: 340,
    attackDamage: 5,
    attackIntervalDrops: 2,
    tintHex: 0x5fe88d,
  },
  {
    waveNumber: 2,
    enemyId: 'wax_imp',
    enemyName: 'Candlewick Imp',
    isBoss: false,
    maxHp: 500,
    attackDamage: 6,
    attackIntervalDrops: 2,
    tintHex: 0xff8854,
  },
  {
    waveNumber: 3,
    enemyId: 'bone_alchemist',
    enemyName: 'Marrow Alchemist',
    isBoss: false,
    maxHp: 700,
    attackDamage: 7,
    attackIntervalDrops: 2,
    tintHex: 0xd7cde8,
  },
  {
    waveNumber: 4,
    enemyId: 'gargoyle_warden',
    enemyName: 'Belfry Gargoyle',
    isBoss: false,
    maxHp: 920,
    attackDamage: 7,
    attackIntervalDrops: 2,
    tintHex: 0x8ea4d2,
  },
  {
    waveNumber: 5,
    enemyId: 'hex_mirror',
    enemyName: 'Phantasm Mirror',
    isBoss: false,
    maxHp: 1180,
    attackDamage: 8,
    attackIntervalDrops: 2,
    tintHex: 0xd175ff,
  },
  {
    waveNumber: 6,
    enemyId: 'iron_homunculus',
    enemyName: 'Furnace Homunculus',
    isBoss: false,
    maxHp: 1480,
    attackDamage: 9,
    attackIntervalDrops: 2,
    tintHex: 0xff5a5a,
  },
  {
    waveNumber: 7,
    enemyId: 'arch_witch_malvora',
    enemyName: 'BOSS: Malvora, Cauldron Queen',
    isBoss: true,
    maxHp: 2150,
    attackDamage: 11,
    attackIntervalDrops: 2,
    tintHex: 0xc249ff,
  },
];
