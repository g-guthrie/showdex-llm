/**
 * @file `serializeAllDamageCalcs.ts`
 * @description Serializes damage calculations using the SAME approach as the Calcdex UI.
 *
 * The UI shows perfect damage calcs instantly. This file replicates that by:
 * 1. Using the same calcSmogonMatchup function
 * 2. Passing settings from the Redux store (like useSmogonMatchup does)
 * 3. Reading from the same CalcdexBattleState that powers the UI
 *
 * @since 1.3.0
 */

import { type MoveName } from '@smogon/calc';
import { type CalcdexBattleState, type CalcdexPokemon, type CalcdexPlayerKey } from '@showdex/interfaces/calc';
import { calcSmogonMatchup, type CalcdexMatchupResult } from '@showdex/utils/calc';
import { getSettings } from './getSettings';

/**
 * Calculates matchup for a single move - mirrors exactly what the UI does.
 * This is the same as useSmogonMatchup but callable outside React.
 */
const calculateMatchup = (
  state: CalcdexBattleState,
  moveName: MoveName,
  playerKey: CalcdexPlayerKey,
  playerIndex: number,
  opponentKey: CalcdexPlayerKey,
  opponentIndex: number,
): CalcdexMatchupResult => {
  const settings = getSettings();

  return calcSmogonMatchup(state, moveName, {
    playerKey,
    playerSelectionIndex: playerIndex,
    opponentKey,
    opponentSelectionIndex: opponentIndex,
    settings, // THIS IS THE KEY - the UI passes settings, we must too
  });
};

/**
 * Formats HP for display.
 */
const formatHp = (pokemon: CalcdexPokemon): string => {
  const hp = pokemon.dirtyHp ?? pokemon.hp ?? 0;
  const maxHp = pokemon.maxhp || 100;

  if (maxHp === 100 || maxHp === 1) {
    return `${Math.round(hp)}%`;
  }

  return `${Math.round((hp / maxHp) * 100)}%`;
};

/**
 * Formats status for display.
 */
const formatStatus = (pokemon: CalcdexPokemon): string => {
  const status = pokemon?.dirtyStatus === 'ok' ? null : (pokemon?.dirtyStatus ?? pokemon?.status);
  if (!status) return '';

  const statusMap: Record<string, string> = {
    brn: 'BRN', par: 'PAR', slp: 'SLP', frz: 'FRZ', psn: 'PSN', tox: 'TOX',
  };

  return statusMap[status] || status.toUpperCase();
};

/**
 * Checks if a Pokemon has speculated (unconfirmed) data that affects calcs.
 * Returns a warning string if so.
 *
 * Uses same logic as UI - checks if ability/item are from server or just guessed.
 */
const getSpeculatedWarning = (pokemon: CalcdexPokemon): string | null => {
  const warnings: string[] = [];

  // Ability: speculated if no confirmed ability from server
  const hasConfirmedAbility = !!pokemon.ability;
  if (!hasConfirmedAbility && pokemon.dirtyAbility) {
    warnings.push('ability');
  }

  // Item: speculated if no confirmed item from server
  const hasConfirmedItem = !!pokemon.item || !!pokemon.prevItem;
  if (!hasConfirmedItem && pokemon.dirtyItem) {
    warnings.push('item');
  }

  // Moves: speculated if using preset moves, not revealed
  const hasRevealedMoves = (pokemon.revealedMoves?.filter(Boolean)?.length ?? 0) > 0;
  if (!hasRevealedMoves && (pokemon.moves?.length ?? 0) > 0) {
    warnings.push('moves');
  }

  if (warnings.length === 0) return null;

  return `[SPECULATED: ${warnings.join(', ')}]`;
};

const isPokemonFainted = (pokemon?: CalcdexPokemon): boolean => {
  if (!pokemon) return true;
  if (pokemon.fainted) return true;
  const hpValue = pokemon.dirtyHp ?? pokemon.hp ?? 0;
  return hpValue <= 0;
};

/**
 * Serializes damage calculations for a Pokemon against a target.
 * Outputs format matching what the UI shows.
 */
const serializePokemonCalcs = (
  state: CalcdexBattleState,
  attacker: CalcdexPokemon,
  attackerKey: CalcdexPlayerKey,
  attackerIndex: number,
  defender: CalcdexPokemon,
  defenderKey: CalcdexPlayerKey,
  defenderIndex: number,
  isActive: boolean,
): string[] => {
  const lines: string[] = [];

  // Get moves - same priority as UI (moves > revealedMoves > serverMoves)
  const moves = (attacker.moves?.filter(Boolean)?.length ? attacker.moves
    : attacker.revealedMoves?.filter(Boolean)?.length ? attacker.revealedMoves
      : attacker.serverMoves?.filter(Boolean)) || [];

  if (!moves.length) return [];

  const activeMarker = isActive ? ' ★' : '';
  const hp = formatHp(attacker);
  const status = formatStatus(attacker);
  const statusStr = status ? ` [${status}]` : '';

  lines.push(`${attacker.speciesForme}${activeMarker} (${hp}${statusStr})`);

  for (const moveName of moves) {
    if (!moveName) continue;

    const matchup = calculateMatchup(
      state,
      moveName as MoveName,
      attackerKey,
      attackerIndex,
      defenderKey,
      defenderIndex,
    );

    // Format: "Move: XX-YY% (NHKO)" or skip status moves
    const damageRange = matchup?.damageRange;
    const koChance = matchup?.koChance;

    // Skip moves that don't do damage (status moves)
    if (!damageRange || damageRange === 'N/A') {
      continue;
    }

    // Show IMMUNE for 0-0% ranges
    const displayRange = damageRange === '0 - 0%' ? 'IMMUNE' : damageRange;
    const koStr = koChance && koChance !== '--' ? ` (${koChance})` : '';

    lines.push(`  • ${moveName}: ${displayRange}${koStr}`);
  }

  return lines;
};

/**
 * Serializes ALL damage calculations for the current battle state.
 * Uses the exact same calculation path as the Calcdex UI.
 *
 * @param state The CalcdexBattleState (same state the UI uses)
 * @returns Formatted damage calculations string
 */
export const serializeAllDamageCalcs = (
  state: CalcdexBattleState,
): string => {
  if (!state?.battleId) {
    return '[CALCS]\n\n(No battle state)';
  }

  const { playerKey, opponentKey } = state;
  const player = state[playerKey];
  const opponent = state[opponentKey];

  if (!player?.pokemon?.length || !opponent?.pokemon?.length) {
    return '[CALCS]\n\n(No Pokemon data)';
  }

  const lines: string[] = ['[CALCS]', ''];

  // Get active indices
  const playerActiveIndices = player.activeIndices?.length
    ? player.activeIndices
    : [player.selectionIndex ?? 0];

  const opponentActiveIndices = opponent.activeIndices?.length
    ? opponent.activeIndices
    : [opponent.selectionIndex ?? 0];

  // Get the currently selected/active Pokemon (what the UI shows)
  const playerActivePokemon = player.pokemon.filter((_, i) => playerActiveIndices.includes(i) && !isPokemonFainted(player.pokemon[i]));
  const opponentActivePokemon = opponent.pokemon.filter((_, i) => opponentActiveIndices.includes(i) && !isPokemonFainted(opponent.pokemon[i]));

  // Section 1: Your Active vs Opponent Active (PRIMARY - same as UI)
  lines.push('=== YOUR ATTACKS ===');
  lines.push('');

  for (const attackerIndex of playerActiveIndices) {
    const attacker = player.pokemon[attackerIndex];
    if (!attacker?.speciesForme || attacker.fainted) continue;

    for (const defenderIndex of opponentActiveIndices) {
      const defender = opponent.pokemon[defenderIndex];
      if (!defender?.speciesForme || defender.fainted) continue;

      const calcLines = serializePokemonCalcs(
        state,
        attacker,
        playerKey,
        attackerIndex,
        defender,
        opponentKey,
        defenderIndex,
        true,
      );

      if (calcLines.length) {
        lines.push(`vs ${defender.speciesForme}:`);
        lines.push(...calcLines);
        lines.push('');
      }
    }
  }

  // Section 2: Opponent Active vs Your Active (THREATS)
  lines.push('=== OPPONENT ATTACKS ===');
  lines.push('');

  for (const attackerIndex of opponentActiveIndices) {
    const attacker = opponent.pokemon[attackerIndex];
    if (!attacker?.speciesForme || attacker.fainted) continue;

    // Add speculated warning for opponent Pokemon
    const speculatedWarning = getSpeculatedWarning(attacker);

    for (const defenderIndex of playerActiveIndices) {
      const defender = player.pokemon[defenderIndex];
      if (!defender?.speciesForme || defender.fainted) continue;

      const calcLines = serializePokemonCalcs(
        state,
        attacker,
        opponentKey,
        attackerIndex,
        defender,
        playerKey,
        defenderIndex,
        true,
      );

      if (calcLines.length) {
        const warningStr = speculatedWarning ? ` ${speculatedWarning}` : '';
        lines.push(`vs ${defender.speciesForme}:${warningStr}`);
        lines.push(...calcLines);
        lines.push('');
      }
    }
  }

  // Section 3: Your Bench vs Opponent Active (Switch-in options)
  const playerBench = player.pokemon
    .map((p, i) => ({ p, i }))
    .filter(({ p, i }) => !playerActiveIndices.includes(i) && p?.speciesForme && !isPokemonFainted(p));

  if (playerBench.length > 0 && opponentActivePokemon.length > 0) {
    lines.push('=== YOUR BENCH OPTIONS ===');
    lines.push('');

    for (const { p: attacker, i: attackerIndex } of playerBench) {
      for (const defenderIndex of opponentActiveIndices) {
        const defender = opponent.pokemon[defenderIndex];
        if (!defender?.speciesForme || defender.fainted) continue;

        const calcLines = serializePokemonCalcs(
          state,
          attacker,
          playerKey,
          attackerIndex,
          defender,
          opponentKey,
          defenderIndex,
          false,
        );

        if (calcLines.length) {
          lines.push(`vs ${defender.speciesForme}:`);
          lines.push(...calcLines);
          lines.push('');
        }
      }
    }
  }

  // Section 4: Opponent Bench vs Your Active (Incoming threats)
  // Filter out fainted Pokemon - check both fainted flag AND HP (since opponent HP might be estimated)
  const opponentBench = opponent.pokemon
    .map((p, i) => ({ p, i }))
    .filter(({ p, i }) => !opponentActiveIndices.includes(i) && p?.speciesForme && !isPokemonFainted(p));

  if (opponentBench.length > 0 && playerActivePokemon.length > 0) {
    lines.push('=== OPPONENT BENCH THREATS ===');
    lines.push('');

    for (const { p: attacker, i: attackerIndex } of opponentBench) {
      // Add speculated warning for opponent bench Pokemon
      const speculatedWarning = getSpeculatedWarning(attacker);

      for (const defenderIndex of playerActiveIndices) {
        const defender = player.pokemon[defenderIndex];
        if (!defender?.speciesForme || defender.fainted) continue;

        const calcLines = serializePokemonCalcs(
          state,
          attacker,
          opponentKey,
          attackerIndex,
          defender,
          playerKey,
          defenderIndex,
          false,
        );

        if (calcLines.length) {
          const warningStr = speculatedWarning ? ` ${speculatedWarning}` : '';
          lines.push(`vs ${defender.speciesForme}:${warningStr}`);
          lines.push(...calcLines);
          lines.push('');
        }
      }
    }
  }

  // Trim trailing empty lines
  while (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop();
  }

  // Add speculated legend if any opponent Pokemon have speculated data
  const allOpponentPokemon = opponent.pokemon.filter((p) => p?.speciesForme);
  const hasAnySpeculated = allOpponentPokemon.some((p) => getSpeculatedWarning(p) !== null);

  if (hasAnySpeculated) {
    lines.push('');
    lines.push('[SPECULATED] = Calcs based on guessed ability/item/moves. May be inaccurate.');
  }

  return lines.join('\n');
};
