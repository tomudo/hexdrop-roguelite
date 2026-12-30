/**
 * ENGLISH / THAI (EN / ไทย) LOCALIZATION & UPGRADE IMPACT SYSTEM
 * --------------------------------------------------------------
 * Provides instant runtime switching between English and Thai across all HUD
 * controls, real-time attack timers, live item activation popups, and explicit
 * Before -> After impact breakdowns on the Draft screen.
 */

export type GameLanguage = 'en' | 'th';

const STORAGE_KEY = 'hexdrop_lang';

export const GAME_UI_FONT =
  "'Noto Sans Thai', 'Leelawadee UI', 'Sarabun', 'Tahoma', 'Segoe UI', system-ui, -apple-system, sans-serif";

function detectInitialLanguage(): GameLanguage {
  try {
    const saved = window.localStorage?.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'th') {
      return saved;
    }
  } catch {
    // Ignore storage access errors
  }
  return 'en';
}

let currentLang: GameLanguage = detectInitialLanguage();

export function getLanguage(): GameLanguage {
  return currentLang;
}

export function setLanguage(lang: GameLanguage): void {
  currentLang = lang;
  try {
    window.localStorage?.setItem(STORAGE_KEY, lang);
  } catch {
    // Ignore storage errors
  }
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lang;
    document.title =
      lang === 'th'
        ? 'HexDrop — หม้อต้มต้องสาป โร้กไลต์'
        : 'HexDrop — Cursed Cauldron Roguelite';
  }
}

export interface LocalizedItemMeta {
  name: string;
  shortName: string;
  roleTag: string;
  description: string;
}

const ORB_META: Record<string, { en: LocalizedItemMeta; th: LocalizedItemMeta }> = {
  arcane_spark: {
    en: {
      name: 'Arcane Spark',
      shortName: 'Spark',
      roleTag: '⚖️ Steady DPS',
      description: 'Balanced alchemy orb. Reliable bounce and steady peg charge.',
    },
    th: {
      name: 'ประกายเวท',
      shortName: 'ประกายเวท',
      roleTag: '⚖️ สมดุลแม่นยำ',
      description: 'ลูกแก้วสมดุล เล็งง่าย เด้งแม่นยำ และสะสมพลังโจมตีสม่ำเสมอ',
    },
  },
  ember_bomb: {
    en: {
      name: 'Ember Bomb',
      shortName: 'Ember',
      roleTag: '🔥 AoE Blast',
      description: 'Triggers a fiery blast every 5 peg hits, zapping nearby pegs.',
    },
    th: {
      name: 'ระเบิดถ่านเพลิง',
      shortName: 'ถ่านเพลิง',
      roleTag: '🔥 ระเบิดหมู่',
      description: 'ระเบิดเพลิงทุกๆ การชนหมุด 5 ครั้ง กวาดทำลายหมุดรอบข้างฟรี',
    },
  },
  blood_leech: {
    en: {
      name: 'Crimson Leech',
      shortName: 'Leech',
      roleTag: '💚 Lifesteal',
      description: 'Heals +1 HP for every 4 pegs struck during its drop.',
    },
    th: {
      name: 'ปลิงโลหิต',
      shortName: 'ปลิงโลหิต',
      roleTag: '💚 ดูดเลือดฟื้นฟู',
      description: 'ดูดเลือดฟื้นฟู +1 HP ทันทีทุกๆ การชนหมุดครบ 4 ครั้ง',
    },
  },
  echo_slime: {
    en: {
      name: 'Rubber Slime',
      shortName: 'Slime',
      roleTag: '🏀 High Combo',
      description: 'Hyper-elastic ooze that bounces high for massive hit chains.',
    },
    th: {
      name: 'สไลม์ยางยืด',
      shortName: 'สไลม์ยาง',
      roleTag: '🏀 เด้งทำคอมโบ',
      description: 'เมือกยืดหยุ่นสูง เด้งแรงอยู่บนกระดานนาน ปั๊มคอมโบหมุดรัวๆ',
    },
  },
  mirror_twin: {
    en: {
      name: 'Mirror Twin',
      shortName: 'Twin',
      roleTag: '🪞 Multi-Ball',
      description: 'Splits into 2 mini-orbs on its first Crit Peg impact.',
    },
    th: {
      name: 'แฝดกระจกเงา',
      shortName: 'แฝดกระจก',
      roleTag: '🪞 แยก 2 ลูก',
      description: 'แยกร่างเป็น 2 ลูกช่วยกันเด้งทันทีเมื่อชนหมุดทองคริติคอลครั้งแรก',
    },
  },
  storm_coil: {
    en: {
      name: 'Storm Coil',
      shortName: 'Storm',
      roleTag: '⚡ Chain Zap',
      description: 'Arcs chain lightning to 2 extra pegs every 4th bounce.',
    },
    th: {
      name: 'ขดลวดพายุ',
      shortName: 'ขดลวดพายุ',
      roleTag: '⚡ สายฟ้าชิ่ง',
      description: 'ช็อตสายฟ้าชิ่งใส่หมุดข้างเคียงฟรี 2 จุด ทุกๆ การเด้งครั้งที่ 4',
    },
  },
  fortune_coin: {
    en: {
      name: 'Gilded Coin',
      shortName: 'Gilded',
      roleTag: '🪙 Vat Boost',
      description: 'Heavy gold disc. Bucket multipliers count +0.75x higher.',
    },
    th: {
      name: 'เหรียญทองคำ',
      shortName: 'เหรียญทอง',
      roleTag: '🪙 เร่งช่องคูณ',
      description: 'เหรียญทองเนื้อหนัก เพิ่มตัวคูณช่องหม้อต้มด้านล่างทุกช่องอีก +0.75x',
    },
  },
  void_nova: {
    en: {
      name: 'Void Singularity',
      shortName: 'Void Nova',
      roleTag: '🌌 Nuke & Crit',
      description: 'Huge 8 base charge and +0.25x bonus multiplier on every Crit Peg.',
    },
    th: {
      name: 'โนวาสูญญากาศ',
      shortName: 'โนวา',
      roleTag: '🌌 ดาเมจถล่มบอส',
      description: 'พลังพื้นฐานสูงถึง 8/หมุด และได้ตัวคูณเพิ่มอีก +0.25x ทุกครั้งที่ชนหมุดทอง',
    },
  },
};

const RELIC_META: Record<string, { en: LocalizedItemMeta; th: LocalizedItemMeta }> = {
  brass_knuckle_pin: {
    en: {
      name: 'Alchemist Thimble',
      shortName: 'Thimble',
      roleTag: '💥 Combo Charge',
      description: '+6 bonus charge every 3rd peg hit.',
    },
    th: {
      name: 'ปลอกนิ้วนักเล่นแร่',
      shortName: 'ปลอกนิ้ว',
      roleTag: '💥 แถมดาเมจหมุด',
      description: 'รับพลังโจมตีโบนัสฟรี +6 ทุกๆ การชนหมุดครั้งที่ 3',
    },
  },
  lucky_clover_lens: {
    en: {
      name: 'Clover Prism',
      shortName: 'Prism',
      roleTag: '⭐ Crit Boost',
      description: 'Crit Pegs grant an extra +0.35x multiplier.',
    },
    th: {
      name: 'ปริซึมใบโคลเวอร์',
      shortName: 'ปริซึม',
      roleTag: '⭐ เร่งคริติคอล',
      description: 'ชนหมุดทองคริติคอลได้ตัวคูณแรงขึ้นอีก +0.35x ต่อหมุด',
    },
  },
  ruby_chalice: {
    en: {
      name: 'Ruby Siphon',
      shortName: 'Ruby Cup',
      roleTag: '❤️ Vat Heal',
      description: 'Landing in any 2x+ bucket heals 3 HP.',
    },
    th: {
      name: 'ถ้วยทับทิมสูบพลัง',
      shortName: 'ถ้วยทับทิม',
      roleTag: '❤️ ลงช่องคูณฮีล',
      description: 'เมื่อลูกแก้วตกลงช่อง 2x หรือ 3x จะฟื้นฟูเลือดทันที +3 HP',
    },
  },
  copper_pendulum: {
    en: {
      name: 'Pendulum Weight',
      shortName: 'Pendulum',
      roleTag: '🎯 3x Jackpot',
      description: '+15 flat charge whenever an orb lands in the center 3x cauldron.',
    },
    th: {
      name: 'ลูกตุ้มทองแดง',
      shortName: 'ลูกตุ้ม',
      roleTag: '🎯 โบนัสช่อง 3x',
      description: 'บวกพลังตั้งต้น +15 ทันทีเมื่อลูกแก้วตกลงช่องกลาง 3x',
    },
  },
  obsidian_fang: {
    en: {
      name: 'Obsidian Fang',
      shortName: 'Fang',
      roleTag: '🗡️ Heavy Burst',
      description: '+12 bonus charge every 5th peg bounce in a single drop.',
    },
    th: {
      name: 'เขี้ยวออบซิเดียน',
      shortName: 'เขี้ยวดำ',
      roleTag: '🗡️ ระเบิดพลังคอมโบ',
      description: 'รับพลังโจมตีโบนัสก้อนโต +12 ทุกๆ การเด้งชนหมุดครบ 5 ครั้ง',
    },
  },
  mercury_hourglass: {
    en: {
      name: 'Mercury Hourglass',
      shortName: 'Hourglass',
      roleTag: '⚡ Rapid Charge',
      description: '+4 bonus charge every 2nd peg hit.',
    },
    th: {
      name: 'นาฬิกาทรายปรอท',
      shortName: 'นาฬิกาปรอท',
      roleTag: '⚡ เด้งปุ๊บแรงปั๊บ',
      description: 'ออกผลไวมาก! รับพลังโบนัส +4 ทุกๆ การชนหมุดครั้งที่ 2',
    },
  },
  emerald_beetle: {
    en: {
      name: 'Emerald Scarab',
      shortName: 'Scarab',
      roleTag: '💚 Big Heal',
      description: 'Landing in any 2x+ bucket heals +6 HP.',
    },
    th: {
      name: 'ด้วงมรกต',
      shortName: 'ด้วงมรกต',
      roleTag: '💚 ฮีลก้อนใหญ่',
      description: 'เมื่อลูกแก้วตกลงช่อง 2x หรือ 3x ฟื้นฟูเลือดก้อนใหญ่ +6 HP',
    },
  },
  witch_bellows: {
    en: {
      name: 'Furnace Bellows',
      shortName: 'Bellows',
      roleTag: '🔥 3x Mega Burst',
      description: '+28 bonus charge when landing in the center 3x cauldron.',
    },
    th: {
      name: 'ที่สูบลมเตาหลอม',
      shortName: 'ที่สูบลม',
      roleTag: '🔥 ถล่มช่อง 3x',
      description: 'บวกพลังตั้งต้นมหาศาล +28 เมื่อตกลงช่องหม้อต้ม 3x ตรงกลาง',
    },
  },
  astral_astrolabe: {
    en: {
      name: 'Astral Astrolabe',
      shortName: 'Astrolabe',
      roleTag: '🌟 Star Nova',
      description: '+20 bonus charge every 7th peg hit in a single drop.',
    },
    th: {
      name: 'จานดาราเวท',
      shortName: 'จานดารา',
      roleTag: '🌟 พลังดวงดาว',
      description: 'รับพลังโจมตีโบนัสมหาศาล +20 ทุกๆ การชนหมุดครบ 7 ครั้ง',
    },
  },
  sunburst_crown: {
    en: {
      name: 'Sunburst Crown',
      shortName: 'Sun Crown',
      roleTag: '👑 Godly Crit',
      description: 'Crit Pegs add +0.50x multiplier AND +8 flat charge.',
    },
    th: {
      name: 'มงกุฎสุริยัน',
      shortName: 'มงกุฎทอง',
      roleTag: '👑 คริติคอลขั้นเทพ',
      description: 'ชนหมุดทองได้ทั้งตัวคูณเพิ่ม +0.50x และพลังตั้งต้นฟรี +8 ทันที',
    },
  },
};

const ENEMY_TH: Record<string, string> = {
  bog_slime: 'สไลม์บึงต้องสาป',
  wax_imp: 'อิมป์ไส้เทียน',
  bone_alchemist: 'นักเล่นแร่กระดูก',
  gargoyle_warden: 'การ์กอยล์หอระฆัง',
  hex_mirror: 'กระจกมนตร์มายา',
  iron_homunculus: 'โฮมุนครูสเตาหลอม',
  arch_witch_malvora: 'บอส: มัลโวรา ราชินีหม้อต้ม',
};

export function localizeOrb(
  id: string,
  fallbackName: string,
  fallbackDesc: string
): LocalizedItemMeta {
  const entry = ORB_META[id];
  if (entry) {
    return currentLang === 'th' ? entry.th : entry.en;
  }
  return {
    name: fallbackName,
    shortName: fallbackName,
    roleTag: '🔮 Orb',
    description: fallbackDesc,
  };
}

export function localizeRelic(
  id: string,
  fallbackName: string,
  fallbackDesc: string
): LocalizedItemMeta {
  const entry = RELIC_META[id];
  if (entry) {
    return currentLang === 'th' ? entry.th : entry.en;
  }
  return {
    name: fallbackName,
    shortName: fallbackName,
    roleTag: '🏺 Relic',
    description: fallbackDesc,
  };
}

export function localizeEnemyName(enemyId: string, fallbackName: string): string {
  if (currentLang === 'th' && ENEMY_TH[enemyId]) {
    return ENEMY_TH[enemyId];
  }
  return fallbackName;
}

export function localizeDraftSlotPill(
  kind: 'orb' | 'relic',
  rarity: 'common' | 'rare' | 'legendary',
  deckSize: number
): string {
  const isTh = currentLang === 'th';
  const rar =
    rarity === 'legendary'
      ? isTh
        ? 'ตำนาน'
        : 'LEGENDARY'
      : rarity === 'rare'
        ? isTh
          ? 'หายาก'
          : 'RARE'
        : isTh
          ? 'ทั่วไป'
          : 'COMMON';

  if (kind === 'orb') {
    return isTh
      ? `🔮 ลูกแก้วใหม่ (${rar}) • คลัง ${deckSize}➔${deckSize + 1}`
      : `🔮 NEW ORB (${rar}) • Deck ${deckSize}➔${deckSize + 1}`;
  }
  return isTh
    ? `🏺 รีลิกถาวร (${rar}) • เสริมทุกลูก!`
    : `🏺 PASSIVE RELIC (${rar}) • Buffs ALL Orbs!`;
}

/**
 * Builds an explicit, crystal-clear Before -> After / concrete numbers preview
 * so players immediately understand WHY they want an item and HOW it changes play.
 */
export function describeDraftImpact(
  kind: 'orb' | 'relic',
  id: string,
  baseDmgPerPeg: number,
  bounciness: number,
  currentCritBonus: number
): string {
  const isTh = currentLang === 'th';
  const bouncePct = Math.round(bounciness * 100);

  if (kind === 'orb') {
    switch (id) {
      case 'arcane_spark':
        return isTh
          ? `⚡ ผลลัพธ์: พลัง ${baseDmgPerPeg}/หมุด • เด้ง ${bouncePct}% (ชน 15 หมุด = 60 ดาเมจตั้งต้น)`
          : `⚡ Impact: ${baseDmgPerPeg} DMG/peg • ${bouncePct}% bounce (15 hits = 60 base DMG)`;
      case 'ember_bomb':
        return isTh
          ? `⚡ ผลลัพธ์: พลัง ${baseDmgPerPeg}/หมุด + ระเบิดกวาดหมุดรอบข้างฟรีทุกๆ 5 หมุด!`
          : `⚡ Impact: ${baseDmgPerPeg} DMG/peg + free AoE explosion every 5th peg hit!`;
      case 'blood_leech':
        return isTh
          ? `⚡ ผลลัพธ์: พลัง ${baseDmgPerPeg}/หมุด + ฮีลชีวิตจริงระหว่างลูกเด้ง (ชน 12 หมุด = +3 HP)`
          : `⚡ Impact: ${baseDmgPerPeg} DMG/peg + mid-drop healing (12 hits = +3 HP)!`;
      case 'echo_slime':
        return isTh
          ? `⚡ ผลลัพธ์: เด้งแรง ${bouncePct}%! ลอยเก็บคอมโบหมุดนานขึ้น คู่กับรีลิกสายชนหมุดโหดมาก`
          : `⚡ Impact: ${bouncePct}% super-bounce! Huge hit chains for on-hit Relics`;
      case 'mirror_twin':
        return isTh
          ? `⚡ ผลลัพธ์: ชนหมุดทองปุ๊บแยกเป็น 2 ลูกบนกระดาน เร่งคอมโบและฮีลไว 2 เท่า!`
          : `⚡ Impact: Splits into 2 orbs on Crit hit — doubles combo & relic triggers!`;
      case 'storm_coil':
        return isTh
          ? `⚡ ผลลัพธ์: พลัง ${baseDmgPerPeg}/หมุด + ผ่าสายฟ้าชิ่งฟรี 2 หมุดทุก 4 เด้ง เคลียร์ไว!`
          : `⚡ Impact: ${baseDmgPerPeg} DMG/peg + zaps 2 extra pegs free every 4th hit!`;
      case 'fortune_coin':
        return isTh
          ? `⚡ ผลลัพธ์: พลังแรง ${baseDmgPerPeg}/หมุด + อัปเกรดช่องคูณ (2x➔2.75x, 3x➔3.75x)!`
          : `⚡ Impact: ${baseDmgPerPeg} DMG/peg + upgrades vats (2x➔2.75x, 3x➔3.75x)!`;
      case 'void_nova':
        return isTh
          ? `⚡ ผลลัพธ์: แรงสุด ${baseDmgPerPeg}/หมุด (2 เท่าลูกปกติ!) + ชนหมุดทองคูณเพิ่มอีก +0.25x`
          : `⚡ Impact: Massive ${baseDmgPerPeg} DMG/peg (2x normal!) + extra +0.25x per Crit`;
      default:
        return isTh
          ? `⚡ ผลลัพธ์: พลัง ${baseDmgPerPeg}/หมุด • ความเด้ง ${bouncePct}%`
          : `⚡ Impact: ${baseDmgPerPeg} DMG/peg • ${bouncePct}% bounce`;
    }
  }

  // Relics — show concrete math & Before -> After stat shifts!
  switch (id) {
    case 'brass_knuckle_pin':
      return isTh
        ? '⚡ ผลลัพธ์: ติดตัวถาวร! ชน 15 หมุด แถมพลังฟรี +30 ก่อนเอาไปคูณช่องหม้อต้ม'
        : '⚡ Impact: Always active! 15 peg hits grants +30 free charge before multipliers';
    case 'mercury_hourglass':
      return isTh
        ? '⚡ ผลลัพธ์: ออกผลถี่ทุก 2 หมุด! ชน 16 หมุด แถมพลังฟรี +32 ให้ลูกแก้วทุกลูก'
        : '⚡ Impact: Triggers every 2 hits! 16 hits = +32 free charge on every drop';
    case 'obsidian_fang':
      return isTh
        ? '⚡ ผลลัพธ์: ทุก 5 หมุดเด้งป้ายโบนัส +12! ยิ่งคอมโบยาว ดาเมจรวมยิ่งพุ่งทวีคูณ'
        : '⚡ Impact: +12 burst every 5 hits (15-hit chain = +36 base charge before vats!)';
    case 'astral_astrolabe':
      return isTh
        ? '⚡ ผลลัพธ์: ระดับตำนาน! ทุก 7 หมุดอัดพลัง +20 (คอมโบ 14 หมุด = แถมฟรี +40!)'
        : '⚡ Impact: Legendary burst! 14-hit chain adds +40 base charge before multipliers';
    case 'lucky_clover_lens': {
      const next = (currentCritBonus + 0.35).toFixed(2);
      return isTh
        ? `⚡ ผลลัพธ์: อัปเกรดหมุดทองถาวร! ตัวคูณต่อหมุด +${currentCritBonus.toFixed(2)}x ➔ +${next}x`
        : `⚡ Impact: Permanent Crit upgrade! +${currentCritBonus.toFixed(2)}x ➔ +${next}x per Crit peg`;
    }
    case 'sunburst_crown': {
      const next = (currentCritBonus + 0.5).toFixed(2);
      return isTh
        ? `⚡ ผลลัพธ์: หมุดทองแรงทะลุโลก! +${currentCritBonus.toFixed(2)}x ➔ +${next}x แถมพลัง +8 ทุกหมุดทอง`
        : `⚡ Impact: God-tier Crits! +${currentCritBonus.toFixed(2)}x ➔ +${next}x AND +8 charge per Crit`;
    }
    case 'ruby_chalice':
      return isTh
        ? '⚡ ผลลัพธ์: ลงช่องริม 2x หรือช่องกลาง 3x ฟื้นเลือด +3 HP ทันที สู้ศัตรูตีเรียลไทม์สบาย!'
        : '⚡ Impact: Land in 2x or 3x vats to heal +3 HP — counters real-time enemy attacks!';
    case 'emerald_beetle':
      return isTh
        ? '⚡ ผลลัพธ์: ฮีลหนักมาก! ลงช่อง 2x หรือ 3x เด้งเลือดคืนทันที +6 HP ต่อลูก!'
        : '⚡ Impact: Huge sustain! Any 2x or 3x vat landing heals +6 HP immediately';
    case 'copper_pendulum':
      return isTh
        ? '⚡ ผลลัพธ์: ลงช่องกลาง 3x บวกพลัง +15 ก่อนคูณ = การันตีดาเมจเพิ่มอย่างน้อย +45!'
        : '⚡ Impact: Center 3x vat adds +15 pre-mult charge = at least +45 extra DMG!';
    case 'witch_bellows':
      return isTh
        ? '⚡ ผลลัพธ์: ลงช่องกลาง 3x บวกพลัง +28 ก่อนคูณ = ระเบิดดาเมจเพิ่มขั้นต่ำ +84 ทันที!'
        : '⚡ Impact: Center 3x vat adds +28 pre-mult charge = at least +84 extra DMG!';
    default:
      return isTh
        ? '⚡ ผลลัพธ์: ติดตัวถาวร เสริมพลังให้ลูกแก้วทุกลูกตลอดการเล่น!'
        : '⚡ Impact: Permanent passive bonus applied to every orb you launch!';
  }
}

export const uiText = {
  seedSwitch(isDaily: boolean, seedLabel: string): string {
    return `${isDaily ? '📅' : '🎲'} ${seedLabel}`;
  },
  sfxLabel(muted: boolean): string {
    if (currentLang === 'th') {
      return muted ? '🔇 ปิด' : '🔊 เสียง';
    }
    return muted ? '🔇 OFF' : '🔊 SFX';
  },
  autoPlayLabel(mode: 'off' | '1x' | '4x'): string {
    if (mode === 'off') {
      return currentLang === 'th' ? '🤖 บอท' : '🤖 AUTO';
    }
    if (mode === '1x') {
      return '🤖 1x';
    }
    return '🤖 4x⚡';
  },
  autoPlayBanner(mode: '1x' | '4x'): string {
    if (currentLang === 'th') {
      return mode === '4x'
        ? '🤖 บอททดสอบสมดุล (ความเร็ว 4x⚡) กำลังเล่นอัตโนมัติ — กด A หรือปุ่ม 🤖 เพื่อหยุด'
        : '🤖 บอททดสอบสมดุล (1x) กำลังเล็งและเลือกไอเทมอัตโนมัติ — กดปุ่ม 🤖 เพื่อสลับ 4x⚡/ปิด';
    }
    return mode === '4x'
      ? '🤖 Auto-Play Tester (4x⚡ Turbo) active — Press A or tap 🤖 to stop'
      : '🤖 Auto-Play Tester (1x) aiming & drafting — Tap 🤖 for 4x⚡ Turbo or Off';
  },
  yourHpBadge(): string {
    return currentLang === 'th' ? '🛡️ เลือดของคุณ (YOU)' : '🛡️ YOUR HP (YOU)';
  },
  enemyHpBadge(waveNum: number, totalWaves: number, isBoss: boolean): string {
    if (currentLang === 'th') {
      return isBoss
        ? `👑 เลือดบอส • เวฟ ${waveNum}/${totalWaves}`
        : `👹 เลือดศัตรู • เวฟ ${waveNum}/${totalWaves}`;
    }
    return isBoss
      ? `👑 BOSS HP • W${waveNum}/${totalWaves}`
      : `👹 ENEMY HP • W${waveNum}/${totalWaves}`;
  },
  waveHeader(waveNum: number, totalWaves: number, enemyName: string): string {
    return currentLang === 'th'
      ? `เวฟ ${waveNum}/${totalWaves} • ${enemyName}`
      : `Wave ${waveNum}/${totalWaves} • ${enemyName}`;
  },
  realtimeEnemyTimer(dmg: number, secLeft: number): string {
    const s = Math.max(0, secLeft).toFixed(1);
    if (secLeft <= 1.4) {
      return currentLang === 'th'
        ? `⚠️ โจมตีคุณ -${dmg} HP ใน ${s} วิ!`
        : `⚠️ HITS YOU: -${dmg} HP in ${s}s!`;
    }
    return currentLang === 'th'
      ? `⬅️ โจมตีคุณ -${dmg} HP ใน ${s} วิ`
      : `⬅️ Hits YOU: -${dmg} HP in ${s}s`;
  },
  playerHurtCallout(dmg: number): string {
    return currentLang === 'th' ? `💥 เลือดคุณ -${dmg} HP!` : `💥 YOUR HP -${dmg}!`;
  },
  enemyHitCallout(dmg: number): string {
    return currentLang === 'th' ? `⚔️ ศัตรู -${dmg} HP!` : `⚔️ ENEMY -${dmg} HP!`;
  },
  enemyPreviewTag(dmg: number): string {
    return currentLang === 'th' ? `⚡ รอยิง -${dmg}` : `⚡ -${dmg} DMG`;
  },
  pegChargePopup(dmg: number): string {
    return `+${dmg}⚔️`;
  },
  vatFireBanner(): string {
    return currentLang === 'th'
      ? '🚀 หม้อคูณดาเมจ: ตกลงช่องเพื่อคูณพลัง & ยิงถล่ม 👹 เลือดศัตรู! ⬆️'
      : '🚀 ATTACK VATS: LAND HERE TO MULTIPLY & BLAST 👹 ENEMY HP! ⬆️';
  },
  vatFireCallout(mult: number, dmg: number): string {
    return currentLang === 'th'
      ? `🔥 คูณ ${mult}x! ยิง ${dmg} ดาเมจ! ⬆️`
      : `🔥 ${mult}x VAT! FIRE ${dmg} DMG! ⬆️`;
  },
  tapBoardCoach(): string {
    return currentLang === 'th'
      ? '👆 เลื่อนเมาส์/นิ้วเพื่อเล็ง • แตะกระดานเพื่อยิงโจมตี!'
      : '👆 MOVE TO AIM • TAP PEGBOARD TO SHOOT & ATTACK!';
  },
  orbQueue(curName: string, nextName: string, deckCount: number): string {
    return currentLang === 'th'
      ? `🔮 ลูกแก้วคุณ: ${curName} ▸ ${nextName} (${deckCount})`
      : `🔮 Your Orb: ${curName} ▸ ${nextName} (${deckCount})`;
  },
  relicsNone(): string {
    return currentLang === 'th'
      ? '🏺 ยังไม่มีรีลิก — ชนะเวฟเพื่อเก็บไอเทมเร่งดาเมจ & ฮีลสู้ศัตรู!'
      : '🏺 No Relics yet — clear waves to draft permanent DPS & Heal buffs!';
  },
  relicsHeader(count: number): string {
    return currentLang === 'th'
      ? `🏺 รีลิกติดตัว (${count}) — แตะไอคอนเพื่อดูผล • กระพริบเมื่อทำงานจริง!`
      : `🏺 Active Relics (${count}) — Tap icon to inspect • Flashes on trigger!`;
  },
  relicInspectBanner(name: string, desc: string): string {
    return `🏺 ${name}: ${desc}`;
  },
  itemTriggerPopup(
    shortName: string,
    statKind: 'charge' | 'mult' | 'heal' | 'bucket_mult',
    amount: number
  ): string {
    if (statKind === 'charge') {
      return `✨ ${shortName} +${amount}!`;
    }
    if (statKind === 'mult') {
      return `✨ ${shortName} +${amount.toFixed(2)}x!`;
    }
    if (statKind === 'bucket_mult') {
      return currentLang === 'th'
        ? `🪙 ${shortName} ช่องคูณ +${amount.toFixed(2)}x!`
        : `🪙 ${shortName} Vat +${amount.toFixed(2)}x!`;
    }
    return `💚 ${shortName} +${amount} HP!`;
  },
  specialOrbPopup(kind: 'blast' | 'lightning' | 'split', shortName: string): string {
    if (kind === 'blast') {
      return currentLang === 'th' ? `🔥 ${shortName} ระเบิดหมู่!` : `🔥 ${shortName} Blast!`;
    }
    if (kind === 'lightning') {
      return currentLang === 'th' ? `⚡ ${shortName} สายฟ้าชิ่ง!` : `⚡ ${shortName} Chain!`;
    }
    return currentLang === 'th' ? `🪞 ${shortName} แยก 2 ลูก!` : `🪞 ${shortName} x2 Split!`;
  },
  firstDropGoalPrompt(): string {
    return currentLang === 'th'
      ? '⚔️ วิธีโจมตี: ① ยิงชนหมุด (+ดาเมจ) ➔ ② ลงหม้อ 2x/3x ➔ ③ ยิงลดหลอดแดง 👹 เลือดศัตรู!'
      : '⚔️ HOW TO ATTACK: ① Hit Pegs (+DMG) ➔ ② Land in 2x/3x Vat ➔ ③ Blast 👹 ENEMY HP!';
  },
  aimPrompt(): string {
    return currentLang === 'th'
      ? '🎯 แตะกระดานเพื่อยิง: ชนหมุดสะสมพลัง ➔ ลงหม้อคูณด้านล่างเพื่อยิงใส่ 👹 เลือดศัตรู!'
      : '🎯 TAP BOARD TO SHOOT: Hit Pegs (+⚔️) ➔ Land in Bottom Vat to BLAST 👹 ENEMY HP!';
  },
  startedSeed(seed: string): string {
    return currentLang === 'th'
      ? `เริ่มรอบ ${seed} — ปกป้อง 🛡️ เลือดคุณ (ซ้าย) & ยิงถล่ม 👹 เลือดศัตรู (ขวา)!`
      : `Started ${seed} — Defend 🛡️ YOUR HP (Left) & Blast 👹 ENEMY HP (Right)!`;
  },
  newRunPrompt(): string {
    return currentLang === 'th'
      ? 'เริ่มรอบใหม่ — ชนหมุดสะสมพลัง ▸ ลงหม้อคูณเพื่อยิงถล่ม 👹 ศัตรู!'
      : 'New Run — Hit pegs to charge spell ▸ Land in vats to blast 👹 ENEMY HP!';
  },
  waveAimPrompt(waveNum: number): string {
    return currentLang === 'th'
      ? `เวฟ ${waveNum}/7 — ชนหมุดชาร์จพลังแล้วยิงอัดหลอดแดง 👹 ศัตรูเลย!`
      : `Wave ${waveNum}/7 — Charge pegs & land in 2x/3x vats to crush 👹 ENEMY HP!`;
  },
  orbLaunched(orbName: string, roleTag: string): string {
    return currentLang === 'th'
      ? `ยิง ${orbName} (${roleTag}) — ชนหมุดเพื่อชาร์จดาเมจใส่ 👹 ศัตรู!`
      : `Launched ${orbName} (${roleTag}) — Hit pegs to charge your attack!`;
  },
  liveCombo(
    rawCharge: number,
    totalMultStr: string,
    previewDmg: number,
    upgradeBonusCharge: number,
    upgradeBonusMult: number
  ): string {
    const hasItemBonus = upgradeBonusCharge > 0 || upgradeBonusMult > 0.001;
    if (currentLang === 'th') {
      const bonusTag = hasItemBonus
        ? ` (✨+${upgradeBonusCharge > 0 ? `${upgradeBonusCharge}` : ''}${
            upgradeBonusCharge > 0 && upgradeBonusMult > 0.001 ? '/' : ''
          }${upgradeBonusMult > 0.001 ? `${upgradeBonusMult.toFixed(1)}x` : ''})`
        : '';
      return `⚔️ ชาร์จโจมตี: ${rawCharge} × ${totalMultStr}x = ${previewDmg} ดาเมจ${bonusTag} ➔ ลงหม้อเพื่อยิง 👹 ศัตรู!`;
    }
    const bonusTagEn = hasItemBonus
      ? ` (✨+${upgradeBonusCharge > 0 ? `${upgradeBonusCharge}` : ''}${
          upgradeBonusCharge > 0 && upgradeBonusMult > 0.001 ? '/' : ''
        }${upgradeBonusMult > 0.001 ? `${upgradeBonusMult.toFixed(1)}x` : ''})`
      : '';
    return `⚔️ SPELL CHARGE: ${rawCharge} × ${totalMultStr}x = ${previewDmg} DMG${bonusTagEn} ➔ Land in Vat to FIRE!`;
  },
  critPopup(): string {
    return currentLang === 'th' ? 'คริติคอล!' : 'CRIT!';
  },
  refreshPopup(): string {
    return currentLang === 'th' ? 'รีเฟรช!' : 'REFRESH!';
  },
  boomPopup(): string {
    return currentLang === 'th' ? 'ตูม!' : 'BOOM!';
  },
  draftHeading(waveNum: number): string {
    return currentLang === 'th'
      ? `✨ เคลียร์เวฟ ${waveNum} สำเร็จ! เลือกไอเทมเสริมพลัง 1 ชิ้น`
      : `✨ WAVE ${waveNum} CLEARED! CHOOSE 1 POWER UPGRADE`;
  },
  draftSub(): string {
    return currentLang === 'th'
      ? 'ฟื้นฟู +5 HP ฟรี • เวฟถัดไปศัตรูอึดและตีไวขึ้น เลือกไอเทมเพื่อเร่งดาเมจหรือฮีลสู้!'
      : '+5 HP healed • Next enemy hits faster! Pick an upgrade to boost DPS or healing';
  },
  endTitle(isWin: boolean): string {
    if (currentLang === 'th') {
      return isWin ? '🏆 พิชิตหม้อต้มต้องสาปสำเร็จ!' : '💀 พ่ายแพ้ — HP ของคุณหมดลง';
    }
    return isWin ? '🏆 CAULDRON CONQUERED!' : '💀 DEFEATED — OUT OF HP';
  },
  copyShareBtn(): string {
    return currentLang === 'th'
      ? '📋 คัดลอกผลลัพธ์อีโมจิเพื่อแชร์'
      : '📋 Copy Emoji Result to Share';
  },
  copiedSuccess(): string {
    return currentLang === 'th' ? '✅ คัดลอกลงคลิปบอร์ดแล้ว!' : '✅ Copied to Clipboard!';
  },
  readyScreenshot(): string {
    return currentLang === 'th' ? '✅ พร้อมแคปหน้าจอแชร์!' : '✅ Ready to Screenshot!';
  },
  playAgainBtn(): string {
    return currentLang === 'th' ? '🔄 เล่นใหม่ด้วยซีดสุ่ม' : '🔄 Play New Random Seed';
  },
  introTitle(): string {
    return currentLang === 'th'
      ? '🎯 เป้าหมาย & วิธีเล่น HEXDROP'
      : '🎯 GOAL: CONQUER 7 CURSED WAVES!';
  },
  introSub(): string {
    return currentLang === 'th'
      ? 'ศัตรูโจมตีแบบเรียลไทม์! รีบยิงลูกแก้วทำดาเมจและเก็บไอเทมอัปเกรดพิชิตบอสทั้ง 7 เวฟ!'
      : 'Enemies attack in REAL TIME! Launch orbs fast & draft upgrades to conquer 7 Waves!';
  },
  introStep1Title(): string {
    return currentLang === 'th'
      ? '1. วิธีโจมตี: ชนหมุด (+⚔️) ▸ ลงหม้อ 2x/3x ▸ ยิงถล่มศัตรู!'
      : '1. HOW TO ATTACK: Hit Pegs (+⚔️) ▸ Vat (2x/3x) ▸ Blast Enemy!';
  },
  introStep1Desc(): string {
    return currentLang === 'th'
      ? 'ทุกหมุดที่ชนจะชาร์จพลัง (ดูตัวอย่างดาเมจสีทองบนหลอดศัตรู) เมื่อตกหม้อด้านล่างจะยิงเวทลด 👹 เลือดศัตรู (ฝั่งขวา)!'
      : 'Every peg charges your spell (previewed in gold on 👹 ENEMY HP). Landing in a bottom vat fires it at the monster!';
  },
  introStep2Title(): string {
    return currentLang === 'th'
      ? '2. แยกชัดเจน: 🛡️ เลือดคุณ (ซ้าย) vs 👹 เลือดศัตรู (ขวา)'
      : '2. 🛡️ YOUR HP (Green, Left) vs 👹 ENEMY HP (Red, Right)';
  },
  introStep2Desc(): string {
    return currentLang === 'th'
      ? 'มอนสเตอร์ฝั่งขวาจะยิงคำสาปใส่หลอดสีเขียว 🛡️ เลือดของคุณตลอดเวลา รีบยิงกำจัดศัตรูก่อนเลือดคุณหมด!'
      : 'The monster on the right fires curses at your green 🛡️ YOUR HP bar in real time — defeat it before your HP hits 0!';
  },
  introStep3Title(): string {
    return currentLang === 'th'
      ? '3. เก็บลูกแก้ว & รีลิกเพื่อสร้างคอมโบสุดโกง'
      : '3. Draft Orbs & Relics for Massive Synergies';
  },
  introStep3Desc(): string {
    return currentLang === 'th'
      ? 'ชนะแต่ละเวฟจะได้เลือก 🔮 ลูกแก้วพิเศษ หรือ 🏺 รีลิกติดตัวถาวร เพื่อเร่งดาเมจและดูดเลือด!'
      : 'Clear waves to draft special 🔮 Orbs or permanent 🏺 Relics that multiply DPS & heal!';
  },
  introLegendCrit(): string {
    return currentLang === 'th' ? 'คริติคอล +0.5x' : 'Crit +0.5x';
  },
  introLegendRefresh(): string {
    return currentLang === 'th' ? 'รีเฟรชหมุด' : 'Refresh Pegs';
  },
  introLegendBomb(): string {
    return currentLang === 'th' ? 'ระเบิดหมู่' : 'Area Blast';
  },
  introStartBtn(): string {
    return currentLang === 'th'
      ? '⚔️ เข้าใจแล้ว — เริ่มลุยหม้อต้ม!'
      : '⚔️ GOT IT — ENTER THE CAULDRON!';
  },
};
