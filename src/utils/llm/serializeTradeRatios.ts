/**
 * @file serializeTradeRatios.ts
 * @description Computes trade efficiency ratios for switch decisions in doubles.
 *
 * The core question: "If I switch this Pokemon in, how does the trade look?"
 *
 * KEY INSIGHT: Speed determines who hits first in EACH matchup independently.
 * If I'm slower than Opponent A, they hit me before I can retaliate against A.
 * This is calculated per-matchup, not globally.
 *
 * EXCLUSION LOGIC: If ANY matchup is terrible (ratio < 1.0), the switch is risky
 * even if another matchup is great. One OHKO threat invalidates a good average.
 *
 * @since 2.0.0
 */

import {
  type CalcdexBattleState,
  type CalcdexPokemon,
  type CalcdexPlayerKey,
} from '@showdex/interfaces/calc';
import { calcPokemonFinalStats, calcSmogonMatchup } from '@showdex/utils/calc';
import { getDexForFormat } from '@showdex/utils/dex';
import { detectOpponentKey } from './detectOpponentKey';
import { getSettings } from './getSettings';

// ============================================================================
// TYPES
// ============================================================================

interface MatchupResult {
  move: string;
  damageRange: string;
  ttko: number;
}

/**
 * A single 1v1 matchup within the doubles context.
 */
interface PerOpponentMatchup {
  opponent: string;
  opponentHp: number;

  // My offense against this opponent
  myBestMove: string;
  myTTKO: number;
  myDamage: string;

  // Their offense against me
  theirBestMove: string;
  theirTTKO: number;
  theirDamage: string;

  // Speed comparison for THIS matchup
  imFaster: boolean;
  mySpeed: number;
  theirSpeed: number;

  // Effective survival: if I'm slower, they hit first = -1 effective survival
  // If I'm faster, I get to hit them before they hit me
  effectiveSurvival: number;

  // Ratio for THIS specific matchup
  matchupRatio: number;

  // Is this matchup dangerous?
  isDangerous: boolean; // ratio < 1.0
}

interface SwitchAnalysis {
  pokemon: string;
  hpPercent: number;
  effectiveSpeed: number;

  // Individual matchups against each active opponent
  matchups: PerOpponentMatchup[];

  // Gating metrics
  worstRatio: number;
  bestRatio: number;
  averageRatio: number;

  // Context
  isFreeSwitch: boolean;

  // Verdict based on WORST matchup (conservative)
  verdict: 'EXCELLENT' | 'GOOD' | 'RISKY' | 'DANGEROUS';
  isDangerous: boolean;
}

// ============================================================================
// CONSTANTS
// ============================================================================

// Thresholds based on WORST matchup
const RATIO_EXCELLENT = 2.0;
const RATIO_GOOD = 1.5;
// Below 1.0 = DANGEROUS (they KO me before I KO them)

const SWITCH_PENALTY = 1.0;

// ============================================================================
// HELPERS
// ============================================================================

const parseTTKO = (result: ReturnType<typeof calcSmogonMatchup>): number => {
  if (!result?.koChance) return 99;

  const koText = result.koChance.toLowerCase();

  if (koText.includes('ohko') || koText.includes('1hko')) return 1;
  if (koText.includes('2hko')) return 2;
  if (koText.includes('3hko')) return 3;
  if (koText.includes('4hko')) return 4;
  if (koText.includes('5hko')) return 5;
  if (koText.includes('6hko')) return 6;

  const match = koText.match(/(\d+)hko/);
  if (match) return parseInt(match[1], 10);

  return 99;
};

const parseDamageRange = (result: ReturnType<typeof calcSmogonMatchup>): { min: number; max: number; range: string } => {
  if (!result?.damageRange) {
    return { min: 0, max: 0, range: '0%' };
  }

  const rangeText = result.damageRange;
  const match = rangeText.match(/([\d.]+)\s*-?\s*([\d.]+)?%?/);

  if (match) {
    const min = parseFloat(match[1]) || 0;
    const max = parseFloat(match[2] || match[1]) || min;
    return { min, max, range: rangeText };
  }

  return { min: 0, max: 0, range: rangeText };
};

const calcBestOffense = (
  state: CalcdexBattleState,
  attackerKey: CalcdexPlayerKey,
  attackerIndex: number,
  defenderKey: CalcdexPlayerKey,
  defenderIndex: number,
): MatchupResult | null => {
  const settings = getSettings();
  const attacker = state[attackerKey]?.pokemon?.[attackerIndex];
  const defender = state[defenderKey]?.pokemon?.[defenderIndex];

  if (!settings || !attacker?.speciesForme || !defender?.speciesForme) return null;

  const moves = attacker.moves || [];
  let bestResult: MatchupResult | null = null;
  let bestTTKO = 99;

  for (const moveName of moves) {
    if (!moveName) continue;

    const result = calcSmogonMatchup(state, moveName, {
      playerKey: attackerKey,
      playerSelectionIndex: attackerIndex,
      opponentKey: defenderKey,
      opponentSelectionIndex: defenderIndex,
      settings,
    });

    if (!result) continue;

    const ttko = parseTTKO(result);
    const { max, range } = parseDamageRange(result);

    if (max === 0) continue;

    if (ttko < bestTTKO) {
      bestTTKO = ttko;
      bestResult = { move: moveName, damageRange: range, ttko };
    }
  }

  return bestResult;
};

/**
 * Gets effective speed using the SAME calculation as the UI.
 * This includes: boosts, items (Choice Scarf, Iron Ball), abilities (Swift Swim, etc.),
 * paralysis, Tailwind, Trick Room consideration, etc.
 */
const getEffectiveSpeed = (
  pokemon: CalcdexPokemon,
  state: CalcdexBattleState,
  playerKey: CalcdexPlayerKey,
): number => {
  // Guard against missing data
  if (!pokemon || !state) {
    return 100;
  }

  try {
    const dex = getDexForFormat(state.format);
    const playerSide = state[playerKey];

    // calcPokemonFinalStats can return undefined or partial stats
    const finalStats = calcPokemonFinalStats(
      dex,
      state.format,
      pokemon,
      playerKey,
      playerSide,
      state.field,
      state.gameType,
    );

    // Multiple fallback layers
    if (finalStats && typeof finalStats.spe === 'number') {
      return finalStats.spe;
    }

    if (pokemon.spreadStats && typeof pokemon.spreadStats.spe === 'number') {
      return pokemon.spreadStats.spe;
    }

    // Ultimate fallback
    return 100;
  } catch {
    // If anything fails, return safe default
    return pokemon?.spreadStats?.spe ?? 100;
  }
};

// ============================================================================
// MAIN FUNCTION
// ============================================================================

/**
 * Gets the battle request from Showdown.
 */
const getBattleRequest = (battleId: string): { requestType?: string } | null => {
  try {
    const classicRoom = (window as unknown as {
      app?: { rooms?: Record<string, { request?: { requestType?: string } }> };
    })?.app?.rooms?.[battleId];
    if (classicRoom?.request) return classicRoom.request;

    const preactRoom = (window as unknown as {
      PS?: { rooms?: Record<string, { request?: { requestType?: string } }> };
    })?.PS?.rooms?.[battleId];
    return preactRoom?.request || null;
  } catch {
    return null;
  }
};

export const analyzeTradeRatios = (
  state: CalcdexBattleState,
  playerKey: CalcdexPlayerKey,
): SwitchAnalysis[] => {
  const player = state[playerKey];
  const opponentKey = detectOpponentKey(state, playerKey);
  const opponent = state[opponentKey];

  if (!player?.pokemon?.length || !opponent?.pokemon?.length) {
    return [];
  }

  // Get active opponent indices (filter out fainted)
  const opponentActiveIndices = (opponent.activeIndices || [opponent.selectionIndex ?? 0])
    .filter((idx) => {
      const p = opponent.pokemon[idx];
      return p?.speciesForme && !p.fainted;
    });

  if (opponentActiveIndices.length === 0) {
    return [];
  }

  // Determine if this is a free switch (forced after KO)
  // Method 1: Check battle request type
  const request = getBattleRequest(state.battleId);
  const isForceSwitch = request?.requestType === 'switch';

  // Method 2: Check if any active slot has a fainted Pokemon
  const playerActiveIndices = player.activeIndices || [player.selectionIndex ?? 0];
  const hasFaintedActive = playerActiveIndices.some((idx) => {
    const p = player.pokemon[idx];
    if (!p) return true;
    if (p.fainted) return true;
    const hp = p.dirtyHp ?? p.hp ?? 100;
    return hp === 0;
  });

  // Free switch if EITHER condition is true
  const isFreeSwitch = isForceSwitch || hasFaintedActive;

  const analyses: SwitchAnalysis[] = [];

  for (let myIdx = 0; myIdx < player.pokemon.length; myIdx++) {
    if (playerActiveIndices.includes(myIdx)) continue;

    const pokemon = player.pokemon[myIdx];
    if (!pokemon?.speciesForme || pokemon.fainted) continue;

    // Calculate HP percentage using numeric hp field
    const myHp = pokemon.dirtyHp ?? pokemon.hp ?? pokemon.spreadStats?.hp ?? 100;
    const myMaxHp = pokemon.maxhp || pokemon.spreadStats?.hp || 100;
    const hpPercent = Math.round((myHp / myMaxHp) * 100);
    const mySpeed = getEffectiveSpeed(pokemon, state, playerKey);

    // Calculate matchup against EACH opponent separately
    const matchups: PerOpponentMatchup[] = [];

    for (const oppIdx of opponentActiveIndices) {
      const opp = opponent.pokemon[oppIdx];
      if (!opp?.speciesForme) continue;

      // Calculate opponent HP percentage
      const oppHpVal = opp.dirtyHp ?? opp.hp ?? opp.spreadStats?.hp ?? 100;
      const oppMaxHp = opp.maxhp || opp.spreadStats?.hp || 100;
      const oppHp = Math.round((oppHpVal / oppMaxHp) * 100);
      const oppSpeed = getEffectiveSpeed(opp, state, opponentKey);

      // My offense against this opponent (using indices now)
      const myOffense = calcBestOffense(state, playerKey, myIdx, opponentKey, oppIdx);
      // Their offense against me
      const theirOffense = calcBestOffense(state, opponentKey, oppIdx, playerKey, myIdx);

      if (!myOffense || !theirOffense) continue;

      const imFaster = mySpeed > oppSpeed;

      // Calculate effective survival for THIS matchup
      // Base: how many hits from this opponent before I die
      // Scale by my current HP%
      let effectiveSurvival = theirOffense.ttko * (hpPercent / 100);

      // Speed adjustment: if I'm slower, they hit me first
      // This means I effectively survive one fewer "exchange"
      if (!imFaster) {
        effectiveSurvival -= 1;
      }

      // Mid-turn switch penalty: they get a free hit while I switch
      if (!isFreeSwitch) {
        effectiveSurvival -= SWITCH_PENALTY;
      }

      // Floor at 0.1 to avoid division issues
      effectiveSurvival = Math.max(0.1, effectiveSurvival);

      // Ratio for this specific 1v1
      // "How many times can I hit them before they KO me?"
      const matchupRatio = effectiveSurvival / myOffense.ttko;

      const isDangerous = matchupRatio < 1.0;

      matchups.push({
        opponent: opp.speciesForme,
        opponentHp: oppHp,
        myBestMove: myOffense.move,
        myTTKO: myOffense.ttko,
        myDamage: myOffense.damageRange,
        theirBestMove: theirOffense.move,
        theirTTKO: theirOffense.ttko,
        theirDamage: theirOffense.damageRange,
        imFaster,
        mySpeed,
        theirSpeed: oppSpeed,
        effectiveSurvival: Math.round(effectiveSurvival * 10) / 10,
        matchupRatio: Math.round(matchupRatio * 10) / 10,
        isDangerous,
      });
    }

    if (matchups.length === 0) continue;

    // Compute aggregate metrics
    const ratios = matchups.map((m) => m.matchupRatio);
    const worstRatio = Math.min(...ratios);
    const bestRatio = Math.max(...ratios);
    const averageRatio = ratios.reduce((a, b) => a + b, 0) / ratios.length;

    const isDangerous = matchups.some((m) => m.isDangerous);

    // Verdict based on WORST ratio (conservative approach)
    let verdict: 'EXCELLENT' | 'GOOD' | 'RISKY' | 'DANGEROUS';
    if (isDangerous) {
      verdict = 'DANGEROUS';
    } else if (worstRatio >= RATIO_EXCELLENT) {
      verdict = 'EXCELLENT';
    } else if (worstRatio >= RATIO_GOOD) {
      verdict = 'GOOD';
    } else {
      verdict = 'RISKY';
    }

    analyses.push({
      pokemon: pokemon.speciesForme,
      hpPercent,
      effectiveSpeed: mySpeed,
      matchups,
      worstRatio: Math.round(worstRatio * 10) / 10,
      bestRatio: Math.round(bestRatio * 10) / 10,
      averageRatio: Math.round(averageRatio * 10) / 10,
      isFreeSwitch,
      verdict,
      isDangerous,
    });
  }

  // Sort by worst ratio (best options first)
  // Only return SAFE switches (ratio >= 1.0 for ALL matchups)
  const safe = analyses.filter((a) => !a.isDangerous);
  safe.sort((a, b) => b.worstRatio - a.worstRatio);

  return safe;
};

// ============================================================================
// SERIALIZATION
// ============================================================================

export const serializeTradeRatios = (
  state: CalcdexBattleState,
  playerKey: CalcdexPlayerKey,
): string => {
  const analyses = analyzeTradeRatios(state, playerKey);

  if (analyses.length === 0) {
    return '[TRADE RATIOS]\nNo favorable switches (all have ratio < 1.0 vs at least one opponent).';
  }

  const lines: string[] = ['[TRADE RATIOS]'];

  const switchType = analyses[0]?.isFreeSwitch ? 'FREE (post-KO)' : 'MID-TURN (−1 survival)';
  lines.push(`Switch: ${switchType}`);
  lines.push('');

  for (const a of analyses) {
    const stars = a.verdict === 'EXCELLENT' ? '★★★' : a.verdict === 'GOOD' ? '★★' : '★';
    lines.push(`${a.pokemon} ${stars} (worst: ${a.worstRatio})`);
    lines.push(`  Speed: ${a.effectiveSpeed} | HP: ${a.hpPercent}%`);

    for (const m of a.matchups) {
      const speedNote = m.imFaster ? 'faster' : 'slower';
      lines.push(`  vs ${m.opponent}: I ${m.myTTKO}HKO, they ${m.theirTTKO}HKO (${speedNote})`);
    }
    lines.push('');
  }

  lines.push('★★★ ≥2.0 | ★★ ≥1.5 | ★ ≥1.0 (ratio = survival ÷ my TTKO)');

  return lines.join('\n');
};
