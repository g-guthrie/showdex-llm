/**
 * @file `buildBattleSnapshotForLLM.ts`
 * @description Builds a comprehensive battle snapshot object for LLM consumption.
 *
 * This creates a COMPLETE representation of the current battle state including:
 * - All Pokemon with their current stats, HP, status, boosts, PP, locks, timers
 * - Field conditions with turn counters (weather, terrain, rooms)
 * - Side conditions with turn counters (screens, hazards, tailwind)
 * - Volatile status effects with remaining turns
 * - Dynamax/Gigantamax state
 * - **Legal action set** - all moves and switches available this turn
 * - **Knowledge provenance** - known vs inferred vs unknown markers
 * - **Action context** - what decisions are currently required
 *
 * @since 1.3.0
 */

import {
  type CalcdexBattleState,
  type CalcdexPokemon,
  type CalcdexPlayerKey,
  type CalcdexPlayerSide,
} from '@showdex/interfaces/calc';
import { calcPokemonFinalStats } from '@showdex/utils/calc';
import { getDexForFormat } from '@showdex/utils/dex';
import { detectOpponentKey } from './detectOpponentKey';

// ============================================================================
// TYPES
// ============================================================================

/**
 * Value that may be speculated (guessed from Smogon sets) or confirmed (revealed in battle).
 * Speculated values are automatically reclassified as confirmed when revealed.
 */
export interface MaybeSpeculated<T> {
  value: T | null;
  speculated: boolean; // true = best guess, false = confirmed/revealed
}

/**
 * A single legal move option.
 */
export interface LLMLegalMove {
  name: string;
  id: string;
  disabled: boolean;
  disabledReason?: string; // e.g., "Taunted", "Choice locked", "Encore"
  target: string;
  type?: string;
}

/**
 * A single legal switch option.
 */
export interface LLMLegalSwitch {
  pokemonIndex: number;
  species: string;
  hp: number;
  canSwitch: boolean;
  reason?: string; // e.g., "fainted", "trapped"
}

/**
 * The current action context - what decisions the player needs to make.
 */
export interface LLMActionContext {
  /** Type of request: 'move', 'switch', 'team', 'wait', or null if not your turn */
  requestType: 'move' | 'switch' | 'team' | 'wait' | null;

  /** Whether this is a forced switch (after faint) */
  isForceSwitch: boolean;

  /** Number of Pokemon that need commands (1 for singles, 1-2 for doubles) */
  activeSlots: number;

  /** For each active slot, what options are available */
  slots: Array<{
    slotIndex: number;
    pokemon: string;

    /** Can this Pokemon Terastallize? */
    canTerastallize: boolean;
    teraType?: string;

    /** Can this Pokemon Dynamax/Gigantamax? */
    canDynamax: boolean;
    canGigantamax: boolean;

    /** Can this Pokemon Mega Evolve? */
    canMegaEvo: boolean;

    /** Is this Pokemon trapped? */
    trapped: boolean;
    maybeTrapped: boolean;

    /** Legal moves for this slot */
    moves: LLMLegalMove[];

    /** Legal switches from this slot */
    switches: LLMLegalSwitch[];

    /** Is Struggle the only option? */
    mustStruggle: boolean;
  }>;

  /** Global: can cancel the current selection? */
  canCancel: boolean;
}

/**
 * Represents a Pokemon's stats for the snapshot.
 */
export interface LLMPokemonStats {
  hp: number;
  atk: number;
  def: number;
  spa: number;
  spd: number;
  spe: number;
}

/**
 * Represents stat boosts/drops for the snapshot.
 * Values range from -6 to +6.
 */
export interface LLMPokemonBoosts {
  atk: number;
  def: number;
  spa: number;
  spd: number;
  spe: number;
  /**
   * Accuracy boost. Currently not tracked by CalcdexPokemon.
   * TODO: Extract from battle log when accuracy-boosting moves/abilities are detected.
   */
  accuracy: number;
  /**
   * Evasion boost. Currently not tracked by CalcdexPokemon.
   * TODO: Extract from battle log when evasion-boosting moves/abilities are detected.
   */
  evasion: number;
}

/**
 * Represents a single move.
 */
export interface LLMMoveInfo {
  name: string;
  disabled: boolean;
  used: boolean;
  speculated: boolean; // true = guessed from Smogon sets, false = confirmed/revealed
}

/**
 * Represents volatile status effects with timers.
 */
export interface LLMVolatileStatus {
  name: string;
  turnsRemaining: number | null;
  source?: string;
  /** Extra data for specific volatiles */
  data?: string | number | null;
}

/**
 * Enhanced volatile details for important effects.
 */
export interface LLMEnhancedVolatiles {
  /** Substitute HP (if applicable) */
  substituteHp: number | null;
  /** Encore locked move */
  encoreMove: string | null;
  encoreTurns: number | null;
  /** Taunt turns remaining */
  tauntTurns: number | null;
  /** Disable info */
  disabledMove: string | null;
  disableTurns: number | null;
  /** Perish Song counter (3, 2, 1, then faint) */
  perishCount: number | null;
  /** Partial trap info (Fire Spin, Whirlpool, etc.) */
  partialTrap: string | null;
  partialTrapTurns: number | null;
  /** Leech Seed active */
  leechSeed: boolean;
  /** Aqua Ring active */
  aquaRing: boolean;
  /** Ingrain active */
  ingrain: boolean;
  /** Magnet Rise turns */
  magnetRiseTurns: number | null;
  /** Yawn - will sleep next turn */
  yawnTurn: boolean;
  /** Confusion turns */
  confusionTurns: number | null;
  /** Curse (ghost) active */
  cursed: boolean;
  /** Focus Energy active */
  focusEnergy: boolean;
  /** Destiny Bond active this turn */
  destinyBond: boolean;
  /** Protect consecutive uses */
  protectCount: number;
  /** Stockpile count (0-3) */
  stockpileCount: number;
}

/**
 * Represents a single Pokemon in the snapshot.
 */
export interface LLMPokemonSnapshot {
  species: string;
  nickname: string | null;
  level: number;
  gender: string | null;

  ability: MaybeSpeculated<string>;
  item: MaybeSpeculated<string>;

  teraType: string | null;
  terastallized: boolean;
  canTerastallize: boolean;

  types: string[];
  moves: LLMMoveInfo[];

  choiceLocked: boolean;
  choiceLockedMove: string | null;

  hp: {
    current: number;
    max: number;
    percentage: number;
    isExact: boolean;
  };

  status: string | null;
  statusTurns: number | null;
  sleepTurns: number | null;
  toxicCounter: number | null;

  boosts: LLMPokemonBoosts;
  stats: LLMPokemonStats;

  /** Effective speed after all modifiers (boosts, items, abilities, paralysis, Tailwind, etc.) */
  speed: number;

  isActive: boolean;
  isFainted: boolean;
  isRevealed: boolean;

  /** Raw volatile list */
  volatiles: LLMVolatileStatus[];
  /** Enhanced volatile details */
  enhancedVolatiles: LLMEnhancedVolatiles;

  dynamaxed: boolean;
  dynamaxTurnsRemaining: number | null;
  canGigantamax: boolean;
  canDynamax: boolean;
  /** Currently Gigantamaxed (has -Gmax forme) */
  gigantamaxed: boolean;

  transformed: boolean;
  transformedInto: string | null;

  lastMove: string | null;
  protectCount: number;
  /** Times this Pokemon was hit (for Rage Fist) */
  hitCounter: number;
  /** Fainted allies count (for Supreme Overlord/Last Respects) */
  faintedAllies: number;
}

/**
 * Represents side conditions with turn counters.
 * These map directly to the CalcdexPlayerSide fields shown in the UI.
 */
export interface LLMSideConditions {
  // Hazards
  stealthRock: boolean;
  spikes: number;
  toxicSpikes: number;
  stickyWeb: boolean;
  steelsurge: boolean;
  // Screens (from UI toggles)
  reflect: { active: boolean; turnsRemaining: number | null };
  lightScreen: { active: boolean; turnsRemaining: number | null };
  auroraVeil: { active: boolean; turnsRemaining: number | null };
  // Speed control
  tailwind: { active: boolean; turnsRemaining: number | null };
  // Protection
  safeguard: { active: boolean; turnsRemaining: number | null };
  mist: { active: boolean; turnsRemaining: number | null };
  luckyChant: { active: boolean; turnsRemaining: number | null };
  // Doubles support (from UI toggles - same source as Field section)
  helpingHand: boolean;
  friendGuard: boolean;
  battery: boolean;
  powerSpot: boolean;
  // G-Max moves
  gmaxVineLash: { active: boolean; turnsRemaining: number | null };
  gmaxWildfire: { active: boolean; turnsRemaining: number | null };
  gmaxCannonade: { active: boolean; turnsRemaining: number | null };
  gmaxVolcalith: { active: boolean; turnsRemaining: number | null };
}

/**
 * Represents a player in the snapshot.
 */
export interface LLMPlayerSnapshot {
  name: string;
  isUser: boolean;
  pokemon: LLMPokemonSnapshot[];
  activePokemonIndices: number[];
  sideConditions: LLMSideConditions;
  pokemonRemaining: number;
  pokemonRevealed: number;
  teamSize: number;
}

/**
 * Represents field conditions with turn counters.
 */
export interface LLMFieldConditions {
  weather: string | null;
  weatherTurnsRemaining: number | null;
  weatherSource: string | null;
  terrain: string | null;
  terrainTurnsRemaining: number | null;
  terrainSource: string | null;
  trickRoom: { active: boolean; turnsRemaining: number | null };
  magicRoom: { active: boolean; turnsRemaining: number | null };
  wonderRoom: { active: boolean; turnsRemaining: number | null };
  gravity: { active: boolean; turnsRemaining: number | null };
}

/**
 * Battle metadata including format and ladder info.
 */
export interface LLMBattleMetadata {
  format: string;
  generation: number;
  gameType: string;
  turn: number;
  isActive: boolean;
  isRated: boolean;
  timer?: {
    timerOn: boolean;
    totalTime?: number;
    turnTime?: number;
  };
}

/**
 * The complete battle snapshot structure.
 */
export interface LLMBattleSnapshot {
  battleId: string;
  metadata: LLMBattleMetadata;
  timestamp: string;
  actionContext: LLMActionContext;
  player: LLMPlayerSnapshot;
  opponent: LLMPlayerSnapshot;
  field: LLMFieldConditions;
  /** True if any opponent data is speculated (not yet revealed) */
  hasSpeculatedData: boolean;
  debug: {
    renderTime: string;
    stateVersion: number;
  };
}

// ============================================================================
// CONSTANTS
// ============================================================================

/**
 * Known volatile effects and their typical durations.
 */
const VolatileDurations: Record<string, number | null> = {
  confusion: 4,
  taunt: 3,
  encore: 3,
  disable: 4,
  healblock: 5,
  embargo: 5,
  torment: null,
  attract: null,
  curse: null,
  nightmare: null,
  leechseed: null,
  perishsong: 3,
  yawn: 1,
  substitute: null,
  aquaring: null,
  ingrain: null,
  magnetrise: null,
  telekinesis: null,
  lockedmove: null,
  mustrecharge: 1,
  bide: 2,
  protect: 1,
  endure: 1,
  banefulbunker: 1,
  kingsshield: 1,
  obstruct: 1,
  silktrap: 1,
  spikyshield: 1,
  flinch: 1,
  focusenergy: null,
  stockpile: null,
  partiallytrapped: null,
  trapped: null,
};

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Gets the battle request from Showdown's window object.
 * Checks both Classic (window.app.rooms) and Preact (window.PS.rooms) hosts.
 */
const getBattleRequest = (battleId: string): Showdown.BattleRequest | null => {
  try {
    // Try Classic host first
    const classicRoom = (window as unknown as {
      app?: { rooms?: Record<string, { request?: Showdown.BattleRequest }> };
    })?.app?.rooms?.[battleId];

    if (classicRoom?.request) {
      return classicRoom.request;
    }

    // Try Preact host (window.PS.rooms is an object, not a Map)
    const preactRoom = (window as unknown as {
      PS?: { rooms?: Record<string, { request?: Showdown.BattleRequest }> };
    })?.PS?.rooms?.[battleId];

    return preactRoom?.request || null;
  } catch {
    return null;
  }
};

/**
 * Gets battle metadata from Showdown's window object.
 * Checks both Classic (window.app.rooms) and Preact (window.PS.rooms) hosts.
 */
const getBattleMetadata = (battleId: string): { isRated: boolean; timer?: { timerOn: boolean } } => {
  try {
    // Try Classic host first
    const classicRoom = (window as unknown as {
      app?: { rooms?: Record<string, { battle?: { rated?: boolean }; timerOn?: boolean }> };
    })?.app?.rooms?.[battleId];

    if (classicRoom) {
      return {
        isRated: classicRoom?.battle?.rated ?? false,
        timer: classicRoom?.timerOn !== undefined ? { timerOn: classicRoom.timerOn } : undefined,
      };
    }

    // Try Preact host
    const preactRoom = (window as unknown as {
      PS?: { rooms?: Record<string, { battle?: { rated?: boolean }; timerOn?: boolean }> };
    })?.PS?.rooms?.[battleId];

    return {
      isRated: preactRoom?.battle?.rated ?? false,
      timer: preactRoom?.timerOn !== undefined ? { timerOn: preactRoom.timerOn } : undefined,
    };
  } catch {
    return { isRated: false };
  }
};

/**
 * Extracts side conditions from CalcdexPlayerSide.
 */
const extractSideConditions = (
  side: CalcdexPlayerSide | undefined,
): LLMSideConditions => {
  const conditions = side?.conditions;

  const getConditionInfo = (name: string): { active: boolean; turnsRemaining: number | null } => {
    const conditionData = conditions?.[name] as Showdown.EffectState | undefined;
    if (!conditionData) return { active: false, turnsRemaining: null };

    const turnStr = conditionData.length > 1 ? conditionData[1] : undefined;
    const turns = turnStr ? parseInt(turnStr, 10) : null;
    return { active: true, turnsRemaining: Number.isNaN(turns) ? null : turns };
  };

  const getHazardCount = (name: string, max: number): number => {
    const conditionData = conditions?.[name] as Showdown.EffectState | undefined;
    if (!conditionData) return 0;
    const layerStr = conditionData.length > 1 ? conditionData[1] : undefined;
    const layers = layerStr ? parseInt(layerStr, 10) : 1;
    return Number.isNaN(layers) ? 1 : Math.min(layers, max);
  };

  return {
    // Hazards
    stealthRock: side?.isSR ?? false,
    spikes: side?.spikes ?? 0,
    toxicSpikes: getHazardCount('toxicspikes', 2),
    stickyWeb: conditions?.stickyweb != null,
    steelsurge: side?.steelsurge ?? false,
    // Screens - reading from same source as UI toggles
    reflect: { active: side?.isReflect ?? false, turnsRemaining: getConditionInfo('reflect').turnsRemaining },
    lightScreen: { active: side?.isLightScreen ?? false, turnsRemaining: getConditionInfo('lightscreen').turnsRemaining },
    auroraVeil: { active: side?.isAuroraVeil ?? false, turnsRemaining: getConditionInfo('auroraveil').turnsRemaining },
    // Speed control
    tailwind: { active: side?.isTailwind ?? false, turnsRemaining: getConditionInfo('tailwind').turnsRemaining },
    // Protection
    safeguard: getConditionInfo('safeguard'),
    mist: getConditionInfo('mist'),
    luckyChant: getConditionInfo('luckychant'),
    // Doubles support - same source as UI Field section toggles
    helpingHand: side?.isHelpingHand ?? false,
    friendGuard: side?.isFriendGuard ?? false,
    battery: side?.isBattery ?? false,
    powerSpot: side?.isPowerSpot ?? false,
    // G-Max moves
    gmaxVineLash: { active: side?.vinelash ?? false, turnsRemaining: getConditionInfo('gmaxvinelash').turnsRemaining },
    gmaxWildfire: { active: side?.wildfire ?? false, turnsRemaining: getConditionInfo('gmaxwildfire').turnsRemaining },
    gmaxCannonade: { active: side?.cannonade ?? false, turnsRemaining: getConditionInfo('gmaxcannonade').turnsRemaining },
    gmaxVolcalith: { active: side?.volcalith ?? false, turnsRemaining: getConditionInfo('gmaxvolcalith').turnsRemaining },
  };
};

/**
 * Converts volatile statuses to LLMVolatileStatus array with timers.
 */
const extractVolatiles = (pokemon: CalcdexPokemon): LLMVolatileStatus[] => {
  const { volatiles } = pokemon;
  if (!volatiles) return [];

  const result: LLMVolatileStatus[] = [];

  for (const [name, effectState] of Object.entries(volatiles)) {
    if (!effectState) continue;

    const turnsRemaining = VolatileDurations[name] ?? null;
    // effectState is [id, ...data] - data can include source, move locked to, etc.
    const sourceStr = effectState.length > 2 ? String(effectState[2]) : undefined;
    const extraData = effectState.length > 1 ? effectState[1] : null;

    result.push({
      name,
      turnsRemaining,
      source: sourceStr,
      data: extraData != null ? String(extraData) : null,
    });
  }

  return result;
};

/**
 * Extracts enhanced volatile details for important battle effects.
 */
const extractEnhancedVolatiles = (pokemon: CalcdexPokemon): LLMEnhancedVolatiles => {
  const { volatiles } = pokemon;
  const v = volatiles || {};

  // Helper to check if a volatile exists
  const has = (name: string) => !!v[name];

  // Helper to get volatile data at index
  const getData = (name: string, idx: number): string | null => {
    const effect = v[name];
    if (!effect || effect.length <= idx) return null;
    return effect[idx] != null ? String(effect[idx]) : null;
  };

  // Substitute HP - stored in volatile data
  // Showdown stores substitute as [id, sourceEffect] but HP is tracked elsewhere
  // We'll use 25% of max HP as estimate if sub is active
  const substituteActive = has('substitute');

  // Encore - volatile stores the move being encored
  const encoreMove = getData('encore', 1);

  // Disable - volatile stores the disabled move
  const disabledMove = getData('disable', 1);

  // Perish Song - counter stored in volatile
  // The counter starts at 3 and decrements each turn
  const perishData = getData('perishsong', 1);
  const perishCount = perishData ? parseInt(perishData, 10) : null;

  // Partial trapping moves (Fire Spin, Wrap, Bind, etc.)
  const partialTrapVolatiles = ['partiallytrapped', 'trapped'];
  let partialTrap: string | null = null;
  for (const trapName of partialTrapVolatiles) {
    if (has(trapName)) {
      partialTrap = getData(trapName, 1) || trapName;
      break;
    }
  }

  // Confusion turns
  const confusionData = getData('confusion', 1);
  const confusionTurns = confusionData ? parseInt(confusionData, 10) : (has('confusion') ? 4 : null);

  // Stockpile count
  const stockpileData = getData('stockpile', 1);
  const stockpileCount = stockpileData ? parseInt(stockpileData, 10) : 0;

  return {
    substituteHp: substituteActive ? 25 : null, // 25% of max HP estimate
    encoreMove,
    encoreTurns: has('encore') ? (VolatileDurations.encore ?? 3) : null,
    tauntTurns: has('taunt') ? (VolatileDurations.taunt ?? 3) : null,
    disabledMove,
    disableTurns: has('disable') ? (VolatileDurations.disable ?? 4) : null,
    perishCount,
    partialTrap,
    partialTrapTurns: partialTrap ? 4 : null, // Usually 4-5 turns
    leechSeed: has('leechseed'),
    aquaRing: has('aquaring'),
    ingrain: has('ingrain'),
    magnetRiseTurns: has('magnetrise') ? 5 : null,
    yawnTurn: has('yawn'),
    confusionTurns,
    cursed: has('curse'),
    focusEnergy: has('focusenergy'),
    destinyBond: has('destinybond'),
    protectCount: pokemon.volatiles?.protect ? 1 : 0,
    stockpileCount,
  };
};

/**
 * Extracts move info with speculation tracking.
 * A move is speculated if it hasn't been revealed in battle (not in revealedMoves or serverMoves).
 */
const extractMoves = (pokemon: CalcdexPokemon): LLMMoveInfo[] => {
  const moves = pokemon.moves || [];
  const moveTrack = pokemon.moveTrack || [];
  const revealedMoves = pokemon.revealedMoves || [];
  const serverMoves = pokemon.serverMoves || [];

  return moves.filter(Boolean).map((moveName) => {
    const trackEntry = moveTrack.find((m) => m?.[0] === moveName);
    const used = !!trackEntry;

    // Move is confirmed if it's from server (your Pokemon) or revealed in battle
    const isConfirmed = serverMoves.includes(moveName) || revealedMoves.includes(moveName);

    return {
      name: moveName,
      disabled: false,
      used,
      speculated: !isConfirmed,
    };
  });
};

/**
 * Converts a CalcdexPokemon to LLMPokemonSnapshot.
 */
const convertPokemon = (
  pokemon: CalcdexPokemon,
  activeIndices: number[],
  index: number,
  format?: string,
  isUserPokemon: boolean = false,
): LLMPokemonSnapshot | null => {
  if (!pokemon?.speciesForme) return null;

  const hp = pokemon.dirtyHp ?? pokemon.hp ?? 0;
  const maxHp = pokemon.maxhp || pokemon.spreadStats?.hp || 100;
  const hpPercentage = Math.max(0, Math.min(100, Math.round((hp / maxHp) * 100)));
  const isExactHp = isUserPokemon;

  const status = pokemon.dirtyStatus === 'ok' ? null : (pokemon.dirtyStatus ?? pokemon.status ?? null);

  let statusTurns: number | null = null;
  let sleepTurns: number | null = null;
  let toxicCounter: number | null = null;

  if (status === 'slp') {
    sleepTurns = pokemon.sleepCounter ?? null;
    statusTurns = sleepTurns;
  } else if (status === 'tox') {
    toxicCounter = pokemon.toxicCounter ?? 1;
    statusTurns = toxicCounter;
  }

  const boosts: LLMPokemonBoosts = {
    atk: pokemon.dirtyBoosts?.atk ?? pokemon.boosts?.atk ?? 0,
    def: pokemon.dirtyBoosts?.def ?? pokemon.boosts?.def ?? 0,
    spa: pokemon.dirtyBoosts?.spa ?? pokemon.boosts?.spa ?? 0,
    spd: pokemon.dirtyBoosts?.spd ?? pokemon.boosts?.spd ?? 0,
    spe: pokemon.dirtyBoosts?.spe ?? pokemon.boosts?.spe ?? 0,
    accuracy: 0,
    evasion: 0,
  };

  const stats: LLMPokemonStats = {
    hp: pokemon.spreadStats?.hp ?? maxHp,
    atk: pokemon.spreadStats?.atk ?? 0,
    def: pokemon.spreadStats?.def ?? 0,
    spa: pokemon.spreadStats?.spa ?? 0,
    spd: pokemon.spreadStats?.spd ?? 0,
    spe: pokemon.spreadStats?.spe ?? 0,
  };

  // effectiveSpeed fallback - caller will overwrite with calcPokemonFinalStats result
  const effectiveSpeed = pokemon.spreadStats?.spe ?? 0;

  // Get types - try pokemon data first, then fallback to dex species
  let types: string[] = [];
  if (pokemon.terastallized && pokemon.teraType) {
    types = [pokemon.teraType];
  } else {
    types = pokemon.dirtyTypes?.filter(Boolean) || pokemon.types?.filter(Boolean) || [];
    // If no types found, try to get from dex
    if (types.length === 0 && pokemon.speciesForme) {
      const dex = getDexForFormat(format);
      const species = dex?.species?.get(pokemon.speciesForme);
      if (species?.types?.length) {
        types = [...species.types];
      }
    }
  }

  const volatiles = extractVolatiles(pokemon);

  // Get ability/item values - dirtyX is user override or Smogon guess, actual is confirmed
  const abilityValue = pokemon.dirtyAbility || pokemon.ability || null;
  const itemValue = pokemon.dirtyItem ?? pokemon.item ?? null;

  // Determine if speculated (only for opponent Pokemon, never for your own)
  // Your Pokemon (source === 'server') are always confirmed
  // Opponent ability is confirmed when pokemon.ability is set (dirtyAbility gets cleared)
  // Opponent item is confirmed when pokemon.item is set or prevItem exists (revealed/consumed)
  const isYourPokemon = pokemon.source === 'server';
  const abilitySpeculated = !isYourPokemon && !pokemon.ability && !!pokemon.dirtyAbility;
  const itemSpeculated = !isYourPokemon && !pokemon.item && !pokemon.prevItem && !!pokemon.dirtyItem;

  const ability: MaybeSpeculated<string> = { value: abilityValue, speculated: abilitySpeculated };
  const item: MaybeSpeculated<string> = { value: itemValue, speculated: itemSpeculated };

  // Choice lock detection
  let choiceLocked = false;
  let choiceLockedMove: string | null = null;

  const currentItem = pokemon.dirtyItem ?? pokemon.item;
  if (currentItem) {
    const itemLower = currentItem.toLowerCase().replace(/\s/g, '');
    if (['choiceband', 'choicescarf', 'choicespecs'].includes(itemLower)) {
      const usedMove = pokemon.lastMove || pokemon.moveTrack?.[0]?.[0];
      if (usedMove) {
        choiceLocked = true;
        choiceLockedMove = usedMove;
      }
    }
  }

  const dynamaxed = pokemon.useMax ?? false;
  const canGigantamax = pokemon.gmaxable ?? false;
  const canDynamax = pokemon.dmaxable ?? false;

  const transformed = volatiles.some((v) => v.name === 'transform');
  const transformedInto = transformed ? pokemon.transformedForme : null;

  const protectMoves = ['protect', 'endure', 'kingsshield', 'banefulbunker', 'obstruct', 'spikyshield', 'silktrap'];
  const protectVolatile = volatiles.find((v) => protectMoves.includes(v.name));
  const protectCount = protectVolatile?.turnsRemaining ?? 0;

  // Is this Pokemon revealed (has appeared in battle)?
  const isRevealed = (pokemon.revealedMoves?.length ?? 0) > 0 ||
                     pokemon.abilityToggled ||
                     pokemon.active ||
                     activeIndices.includes(index);

  // Check if Gigantamaxed (has -Gmax suffix)
  const gigantamaxed = dynamaxed && pokemon.speciesForme?.includes('-Gmax');

  return {
    species: pokemon.speciesForme,
    nickname: pokemon.name !== pokemon.speciesForme ? pokemon.name : null,
    level: pokemon.level || 100,
    gender: pokemon.gender || null,
    ability,
    item,
    teraType: pokemon.dirtyTeraType || pokemon.teraType || null,
    terastallized: pokemon.terastallized ?? false,
    canTerastallize: !pokemon.terastallized && !!pokemon.teraType,
    types,
    moves: extractMoves(pokemon),
    choiceLocked,
    choiceLockedMove,
    hp: {
      current: hp,
      max: maxHp,
      percentage: hpPercentage,
      isExact: isExactHp,
    },
    status,
    statusTurns,
    sleepTurns,
    toxicCounter,
    boosts,
    stats,
    speed: effectiveSpeed,
    isActive: activeIndices.includes(index),
    isFainted: Boolean(pokemon.fainted || hp <= 0),
    isRevealed,
    volatiles,
    enhancedVolatiles: extractEnhancedVolatiles(pokemon),
    dynamaxed,
    dynamaxTurnsRemaining: dynamaxed ? 3 : null,
    canGigantamax,
    canDynamax,
    gigantamaxed,
    transformed,
    transformedInto,
    lastMove: pokemon.lastMove || pokemon.moveTrack?.[0]?.[0] || null,
    protectCount,
    hitCounter: pokemon.hitCounter ?? 0,
    faintedAllies: pokemon.faintCounter ?? 0,
  };
};

/**
 * Converts a player's Pokemon array to snapshots.
 * Uses calcPokemonFinalStats (same as UI) to get effective speed.
 */
const convertPlayerPokemon = (
  state: CalcdexBattleState,
  playerKey: CalcdexPlayerKey,
): LLMPokemonSnapshot[] => {
  const player = state[playerKey];
  if (!player?.pokemon?.length) return [];

  const activeIndices = player.activeIndices || [player.selectionIndex ?? 0];
  const { format, field } = state;
  const isUser = playerKey === state.playerKey;

  // Get opponent for final stats calculation
  const opponentKey = detectOpponentKey(state, playerKey);
  const opponent = state[opponentKey];
  const opponentActivePokemon = opponent?.pokemon?.[opponent?.selectionIndex ?? 0];

  const snapshots = player.pokemon
    .map((p, i) => {
      const snapshot = convertPokemon(p, activeIndices, i, format, isUser);
      if (!snapshot) return null;

      // Calculate final stats using same function as UI
      // This includes all modifiers: boosts, paralysis, Tailwind, abilities, items, etc.
      if (p?.speciesForme && opponentActivePokemon?.speciesForme) {
        const finalStatsRecord = calcPokemonFinalStats(
          format,
          p,
          opponentActivePokemon,
          player,
          opponent,
          field,
        );
        // Update speed with the fully calculated value
        snapshot.speed = finalStatsRecord?.stats?.spe ?? snapshot.speed;
      }

      return snapshot;
    })
    .filter((p): p is LLMPokemonSnapshot => p !== null);

  // Sort: Active first, then bench (alive), then fainted
  // This matches what the player sees in the battle request
  return snapshots.sort((a, b) => {
    // Active Pokemon come first
    if (a.isActive && !b.isActive) return -1;
    if (!a.isActive && b.isActive) return 1;
    // Fainted Pokemon come last
    if (a.isFainted && !b.isFainted) return 1;
    if (!a.isFainted && b.isFainted) return -1;
    // Otherwise preserve original order
    return 0;
  });
};

/**
 * Weather-setting abilities mapped to their weather type.
 */
const WEATHER_ABILITIES: Record<string, string> = {
  drizzle: 'Rain',
  'primordial sea': 'Rain',
  drought: 'Sun',
  'desolate land': 'Sun',
  'sand stream': 'Sand',
  'sand spit': 'Sand',
  'snow warning': 'Snow',
  orichalcumpulse: 'Sun',
};

/**
 * Terrain-setting abilities mapped to their terrain type.
 */
const TERRAIN_ABILITIES: Record<string, string> = {
  'electric surge': 'Electric',
  'grassy surge': 'Grassy',
  'misty surge': 'Misty',
  'psychic surge': 'Psychic',
  hadronengine: 'Electric',
};

/**
 * Checks if any Pokemon on the field has an ability that sets the given weather/terrain.
 */
const hasActiveAbilityForCondition = (
  state: CalcdexBattleState,
  abilityMap: Record<string, string>,
  conditionValue: string | null,
): boolean => {
  if (!conditionValue) return false;

  const normalizedCondition = conditionValue.toLowerCase().replace(/[^a-z]/g, '');

  // Check all players for active Pokemon with matching abilities
  for (const playerKey of ['p1', 'p2', 'p3', 'p4'] as const) {
    const player = state[playerKey];
    if (!player?.pokemon?.length) continue;

    const activeIndices = player.activeIndices || [player.selectionIndex ?? 0];
    for (const idx of activeIndices) {
      const pokemon = player.pokemon[idx];
      if (!pokemon) continue;

      const ability = (pokemon.dirtyAbility || pokemon.ability || '').toLowerCase();
      const abilityWeather = abilityMap[ability];
      if (abilityWeather && abilityWeather.toLowerCase().replace(/[^a-z]/g, '') === normalizedCondition) {
        return true;
      }
    }
  }

  return false;
};

/**
 * Extracts field conditions directly from the CalcdexBattleState.
 *
 * Uses autoWeather/autoTerrain to determine if the source is an ability.
 * Falls back to checking active Pokemon abilities if autoWeather/autoTerrain not set.
 */
const extractFieldConditions = (state: CalcdexBattleState): LLMFieldConditions => {
  const { field } = state;

  // Read weather/terrain the same way the UI does
  const weather = field?.dirtyWeather ?? field?.weather ?? field?.autoWeather ?? null;
  const terrain = field?.dirtyTerrain ?? field?.terrain ?? field?.autoTerrain ?? null;

  // Determine source: first check autoWeather/autoTerrain, then check active Pokemon abilities
  let weatherSource: string | null = null;
  if (weather) {
    if (field?.autoWeather) {
      weatherSource = 'Ability';
    } else if (hasActiveAbilityForCondition(state, WEATHER_ABILITIES, weather)) {
      weatherSource = 'Ability';
    } else {
      weatherSource = 'Move';
    }
  }

  let terrainSource: string | null = null;
  if (terrain) {
    if (field?.autoTerrain) {
      terrainSource = 'Ability';
    } else if (hasActiveAbilityForCondition(state, TERRAIN_ABILITIES, terrain)) {
      terrainSource = 'Ability';
    } else {
      terrainSource = 'Move';
    }
  }

  // Field conditions - read directly from CalcdexBattleField (synced from battle.pseudoWeather)
  // isTrickRoom is now populated by sanitizeField.ts
  const isTrickRoom = (field as { isTrickRoom?: boolean })?.isTrickRoom ?? false;

  return {
    weather,
    weatherTurnsRemaining: null,
    weatherSource,
    terrain,
    terrainTurnsRemaining: null,
    terrainSource,
    trickRoom: { active: isTrickRoom, turnsRemaining: null },
    magicRoom: { active: field?.isMagicRoom ?? false, turnsRemaining: null },
    wonderRoom: { active: field?.isWonderRoom ?? false, turnsRemaining: null },
    gravity: { active: field?.isGravity ?? false, turnsRemaining: null },
  };
};

/**
 * Builds the action context from the battle request.
 */
const buildActionContext = (
  state: CalcdexBattleState,
  request: Showdown.BattleRequest | null,
): LLMActionContext => {
  const defaultContext: LLMActionContext = {
    requestType: null,
    isForceSwitch: false,
    activeSlots: 0,
    slots: [],
    canCancel: false,
  };

  if (!request) return defaultContext;

  const { playerKey } = state;
  const player = state[playerKey];

  // Determine request type
  const requestType = request.requestType as 'move' | 'switch' | 'team' | 'wait' | null;

  if (requestType === 'wait') {
    return { ...defaultContext, requestType: 'wait' };
  }

  if (requestType === 'team') {
    return {
      ...defaultContext,
      requestType: 'team',
      canCancel: !request.noCancel,
    };
  }

  const isForceSwitch = requestType === 'switch';
  const canCancel = !request.noCancel;

  // Build slot info
  const slots: LLMActionContext['slots'] = [];

  if (requestType === 'move') {
    const moveRequest = request as Showdown.BattleMoveRequest;
    const activeData = moveRequest.active || [];

    for (let i = 0; i < activeData.length; i++) {
      const slotData = activeData[i];
      if (!slotData) continue;

      const pokemon = player?.pokemon?.[player.activeIndices?.[i] ?? i];
      const pokemonName = pokemon?.speciesForme || `Slot ${i + 1}`;

      // Build legal moves
      // Note: Showdown uses 'move' property for name in some contexts, 'name' in others
      const moves: LLMLegalMove[] = (slotData.moves || []).map((m: Record<string, unknown>) => ({
        name: (m.name || m.move || m.id || 'Unknown') as string,
        id: (m.id || '') as string,
        disabled: (m.disabled ?? false) as boolean,
        disabledReason: m.disabled ? 'Disabled' : undefined,
        target: (m.target || 'normal') as string,
      }));

      // Check for Struggle
      const mustStruggle = moves.length === 0 || moves.every((m) => m.disabled);

      // Build legal switches
      const switches: LLMLegalSwitch[] = [];
      const sidePokemon = request.side?.pokemon || [];

      for (let j = 0; j < sidePokemon.length; j++) {
        const p = sidePokemon[j];
        if (!p) continue;

        const isActive = j < activeData.length;
        const isFainted = p.condition === '0 fnt';
        const canSwitch = !isActive && !isFainted && !slotData.trapped;

        // Calculate HP percentage from condition string like "267/267" or "50/100 psn"
        let hpPercent = 100;
        if (!isFainted && p.condition) {
          const parts = p.condition.split('/');
          const current = parseInt(parts[0] || '100', 10);
          const maxPart = parts[1]?.split(' ')[0]; // Remove status like " psn"
          const max = parseInt(maxPart || '100', 10);
          hpPercent = max > 0 ? Math.round((current / max) * 100) : 0;
        }

        switches.push({
          pokemonIndex: j,
          species: p.details?.split(',')[0] || `Pokemon ${j + 1}`,
          hp: isFainted ? 0 : hpPercent,
          canSwitch,
          reason: isFainted ? 'fainted' : isActive ? 'active' : slotData.trapped ? 'trapped' : undefined,
        });
      }

      slots.push({
        slotIndex: i,
        pokemon: pokemonName,
        canTerastallize: !!slotData.canTerastallize && slotData.canTerastallize !== '???',
        teraType: slotData.canTerastallize !== '???' ? slotData.canTerastallize : undefined,
        canDynamax: slotData.canDynamax ?? false,
        canGigantamax: slotData.canGigantamax ?? false,
        canMegaEvo: slotData.canMegaEvo ?? false,
        trapped: slotData.trapped ?? false,
        maybeTrapped: slotData.maybeTrapped ?? false,
        moves,
        switches,
        mustStruggle,
      });
    }
  }

  if (requestType === 'switch') {
    const switchRequest = request as Showdown.BattleSwitchRequest;
    const forceSwitch = switchRequest.forceSwitch || [];

    for (let i = 0; i < forceSwitch.length; i++) {
      if (!forceSwitch[i]) continue;

      const pokemon = player?.pokemon?.[i];
      const pokemonName = pokemon?.speciesForme || `Slot ${i + 1}`;

      // Build legal switches
      const switches: LLMLegalSwitch[] = [];
      const sidePokemon = request.side?.pokemon || [];

      for (let j = 0; j < sidePokemon.length; j++) {
        const p = sidePokemon[j];
        if (!p) continue;

        const isActive = j < forceSwitch.length && !forceSwitch[j];
        const isFainted = p.condition === '0 fnt';
        const canSwitch = !isActive && !isFainted;

        // Calculate HP percentage from condition string
        let switchHpPercent = 100;
        if (!isFainted && p.condition) {
          const parts = p.condition.split('/');
          const current = parseInt(parts[0] || '100', 10);
          const maxPart = parts[1]?.split(' ')[0];
          const max = parseInt(maxPart || '100', 10);
          switchHpPercent = max > 0 ? Math.round((current / max) * 100) : 0;
        }

        switches.push({
          pokemonIndex: j,
          species: p.details?.split(',')[0] || `Pokemon ${j + 1}`,
          hp: isFainted ? 0 : switchHpPercent,
          canSwitch,
          reason: isFainted ? 'fainted' : isActive ? 'active' : undefined,
        });
      }

      slots.push({
        slotIndex: i,
        pokemon: pokemonName,
        canTerastallize: false,
        canDynamax: false,
        canGigantamax: false,
        canMegaEvo: false,
        trapped: false,
        maybeTrapped: false,
        moves: [],
        switches,
        mustStruggle: false,
      });
    }
  }

  return {
    requestType,
    isForceSwitch,
    activeSlots: slots.length,
    slots,
    canCancel,
  };
};

/**
 * Builds a complete battle snapshot for LLM consumption.
 */
export const buildBattleSnapshotForLLM = (
  state: CalcdexBattleState,
): LLMBattleSnapshot | null => {
  if (!state?.battleId) return null;

  const startTime = performance.now();

  const {
    playerKey,
    opponentKey,
    authPlayerKey,
    battleId,
  } = state;
  const player = state[playerKey];
  const opponent = state[opponentKey];

  if (!player || !opponent) return null;

  // Get battle request for action context
  const request = getBattleRequest(battleId);
  const actionContext = buildActionContext(state, request);

  // Get additional metadata
  const battleMeta = getBattleMetadata(battleId);

  // Build player snapshots - just mirror what the UI shows
  const playerPokemon = convertPlayerPokemon(state, playerKey);
  const opponentPokemon = convertPlayerPokemon(state, opponentKey);

  const playerRemaining = playerPokemon.filter((p) => !p.isFainted).length;
  const opponentRemaining = opponentPokemon.filter((p) => !p.isFainted).length;
  const playerRevealed = playerPokemon.length;
  const opponentRevealed = opponentPokemon.length;
  const playerTeamSize = player.maxPokemon || 6;
  const opponentTeamSize = opponent.maxPokemon || 6;

  // Check if any opponent data is speculated (for the legend)
  const hasSpeculatedData = opponentPokemon.some((p) => (
    p.ability.speculated || p.item.speculated || p.moves.some((m) => m.speculated)
  ));

  const endTime = performance.now();

  return {
    battleId,
    metadata: {
      format: state.format || 'Unknown Format',
      generation: state.gen || 9,
      gameType: state.gameType || 'Singles',
      turn: state.turn || 0,
      isActive: state.active ?? false,
      isRated: battleMeta.isRated,
      timer: battleMeta.timer,
    },
    timestamp: new Date().toISOString(),
    actionContext,
    player: {
      name: player.name || 'Player',
      isUser: playerKey === authPlayerKey,
      pokemon: playerPokemon,
      activePokemonIndices: player.activeIndices || [player.selectionIndex ?? 0],
      sideConditions: extractSideConditions(player.side),
      pokemonRemaining: playerRemaining,
      pokemonRevealed: playerRevealed,
      teamSize: playerTeamSize,
    },
    opponent: {
      name: opponent.name || 'Opponent',
      isUser: opponentKey === authPlayerKey,
      pokemon: opponentPokemon,
      activePokemonIndices: opponent.activeIndices || [opponent.selectionIndex ?? 0],
      sideConditions: extractSideConditions(opponent.side),
      pokemonRemaining: opponentRemaining,
      pokemonRevealed: opponentRevealed,
      teamSize: opponentTeamSize,
    },
    field: extractFieldConditions(state),
    hasSpeculatedData,
    debug: {
      renderTime: `${(endTime - startTime).toFixed(2)}ms`,
      stateVersion: Date.now(),
    },
  };
};
