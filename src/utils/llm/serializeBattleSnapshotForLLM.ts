/**
 * @file `serializeBattleSnapshotForLLM.ts`
 * @description Serializes the battle snapshot into human-readable text format.
 *
 * This converts the structured LLMBattleSnapshot into a text format that is
 * easy for LLMs to parse and understand. We mirror exactly what the Calcdex
 * UI shows - the UI handles updating inferred data when confirmed.
 *
 * @since 1.3.0
 */

import {
  type LLMBattleSnapshot,
  type LLMPokemonSnapshot,
  type LLMPlayerSnapshot,
  type LLMSideConditions,
  type LLMFieldConditions,
  type LLMVolatileStatus,
  type LLMMoveInfo,
  type LLMActionContext,
  type MaybeSpeculated,
} from './buildBattleSnapshotForLLM';

/**
 * Formats a MaybeSpeculated value with [SPECULATED] marker if not confirmed.
 */
const formatMaybeSpeculated = (ms: MaybeSpeculated<string>): string => {
  if (ms.value === null) return 'Unknown';
  return ms.speculated ? `${ms.value} [SPECULATED]` : ms.value;
};

/**
 * Formats boosts into a readable string with +/- notation.
 */
const formatBoosts = (boosts: LLMPokemonSnapshot['boosts']): string => {
  const changes: string[] = [];
  const statNames: Record<string, string> = {
    atk: 'Atk', def: 'Def', spa: 'SpA', spd: 'SpD', spe: 'Spe', accuracy: 'Acc', evasion: 'Eva',
  };

  for (const [stat, value] of Object.entries(boosts)) {
    if (value !== 0) {
      const sign = value > 0 ? '+' : '';
      changes.push(`${statNames[stat]}:${sign}${value}`);
    }
  }

  return changes.length > 0 ? changes.join(' ') : 'None';
};

/**
 * Formats volatiles with turn counters.
 */
const formatVolatiles = (volatiles: LLMVolatileStatus[]): string => {
  if (volatiles.length === 0) return 'None';

  return volatiles.map((v) => {
    let str = v.name;
    if (v.turnsRemaining !== null) str += ` (${v.turnsRemaining} turns)`;
    if (v.source) str += ` [from ${v.source}]`;
    return str;
  }).join(', ');
};

/**
 * Formats moves with PP and knowledge info.
 * Filters out undefined/empty move entries.
 */
const formatMoves = (moves: LLMMoveInfo[], choiceLocked: boolean, choiceLockedMove: string | null): string => {
  // Filter out undefined/empty moves
  const validMoves = moves.filter((m) => m.name && m.name !== 'undefined');
  if (validMoves.length === 0) return '(No moves known)';

  return validMoves.map((m) => {
    let str = m.name;
    if (m.speculated) str += ' [SPECULATED]';
    if (m.disabled) str += ' [DISABLED]';
    if (choiceLocked && m.name === choiceLockedMove) str += ' [LOCKED]';
    return str;
  }).join(', ');
};

/**
 * Formats the action context section.
 */
const formatActionContext = (ctx: LLMActionContext): string => {
  const lines: string[] = [];

  lines.push('[ACTIONS]');

  if (!ctx.requestType) {
    lines.push('Status: Waiting (not your turn or battle inactive)');
    return lines.join('\n');
  }

  if (ctx.requestType === 'wait') {
    lines.push('Status: Waiting for opponent');
    return lines.join('\n');
  }

  if (ctx.requestType === 'team') {
    lines.push('Status: Team Preview - select team order');
    return lines.join('\n');
  }

  lines.push(`Request: ${ctx.requestType.toUpperCase()}${ctx.isForceSwitch ? ' (FORCED)' : ''}`);
  lines.push('');

  for (const slot of ctx.slots) {
    lines.push(`--- Slot ${slot.slotIndex + 1}: ${slot.pokemon} ---`);

    // Special mechanics available - only show if actually available
    const specials: string[] = [];
    if (slot.canTerastallize) specials.push(`Tera (${slot.teraType})`);
    if (slot.canDynamax) specials.push('Dynamax');
    if (slot.canGigantamax) specials.push('Gigantamax');
    if (slot.canMegaEvo) specials.push('Mega Evolution');

    if (specials.length > 0) {
      lines.push(`  Available: ${specials.join(', ')}`);
    }

    // Trapped status
    if (slot.trapped) {
      lines.push('  ⚠ TRAPPED - Cannot switch!');
    } else if (slot.maybeTrapped) {
      lines.push('  ⚠ Possibly trapped');
    }

    // Must Struggle
    if (slot.mustStruggle) {
      lines.push('  ⚠ MUST USE STRUGGLE');
    }

    // Legal moves - only show valid ones with actual data
    const validMoves = slot.moves.filter((m) => m.name && m.name !== 'undefined' && !m.disabled);
    const disabledMoves = slot.moves.filter((m) => m.name && m.name !== 'undefined' && m.disabled);

    if (validMoves.length > 0) {
      lines.push('  Moves:');
      for (const move of validMoves) {
        lines.push(`    • ${move.name}`);
      }
    }

    if (disabledMoves.length > 0) {
      lines.push(`  Disabled: ${disabledMoves.map((m) => m.name).join(', ')}`);
    }

    // Legal switches - only if available
    const availableSwitches = slot.switches.filter((s) => s.canSwitch);
    if (availableSwitches.length > 0 && !slot.trapped) {
      lines.push('  Switches:');
      for (const sw of availableSwitches) {
        lines.push(`    • ${sw.species} (${sw.hp}%)`);
      }
    }

    lines.push('');
  }

  return lines.join('\n');
};

/**
 * Formats a single Pokemon for display with all details.
 */
const formatPokemon = (pokemon: LLMPokemonSnapshot, index: number): string => {
  const lines: string[] = [];

  // Header line with markers
  const markers: string[] = [];
  if (pokemon.isActive) markers.push('★ ACTIVE');
  if (pokemon.isFainted) markers.push('☠ FAINTED');
  if (!pokemon.isRevealed) markers.push('? UNREVEALED');
  if (pokemon.dynamaxed) markers.push('🔴 DYNAMAXED');
  if (pokemon.transformed) markers.push(`🔄 Transformed → ${pokemon.transformedInto}`);

  const nickname = pokemon.nickname ? ` "${pokemon.nickname}"` : '';
  const gender = pokemon.gender ? ` (${pokemon.gender})` : '';
  const markerStr = markers.length > 0 ? ` ${markers.join(' ')}` : '';

  lines.push(`  [${index + 1}] ${pokemon.species}${nickname} Lv${pokemon.level}${gender}${markerStr}`);

  // Type line with tera info
  let teraStr = '';
  if (pokemon.terastallized) {
    teraStr = ` [TERA: ${pokemon.teraType}]`;
  } else if (pokemon.canTerastallize && pokemon.teraType) {
    teraStr = ` (can Tera: ${pokemon.teraType})`;
  }
  lines.push(`      Types: ${pokemon.types.join('/')}${teraStr}`);

  // HP line - simple percentage
  const hpExact = pokemon.hp.isExact ? '' : ' (estimated)';
  lines.push(`      HP: ${pokemon.hp.percentage}%${hpExact}`);

  // Speed - the effective speed with all modifiers (boosts, items, abilities, Tailwind, paralysis, etc.)
  lines.push(`      Speed: ${pokemon.speed} (effective)`);

  // Status with turn info
  if (pokemon.status) {
    let statusStr = pokemon.status.toUpperCase();
    if (pokemon.status === 'slp' && pokemon.sleepTurns !== null) {
      statusStr += ` (${pokemon.sleepTurns} turns)`;
    } else if (pokemon.status === 'tox' && pokemon.toxicCounter !== null) {
      statusStr += ` (counter: ${pokemon.toxicCounter})`;
    }
    lines.push(`      Status: ${statusStr}`);
  }

  // Ability and Item - mark as [SPECULATED] if not yet revealed
  lines.push(`      Ability: ${formatMaybeSpeculated(pokemon.ability)}`);
  lines.push(`      Item: ${pokemon.item.value ? formatMaybeSpeculated(pokemon.item) : 'None'}`);

  // Boosts if any
  const boostsStr = formatBoosts(pokemon.boosts);
  if (boostsStr !== 'None') {
    lines.push(`      Boosts: ${boostsStr}`);
  }

  // Moves with knowledge
  lines.push(`      Moves: ${formatMoves(pokemon.moves, pokemon.choiceLocked, pokemon.choiceLockedMove)}`);

  // Last move used
  if (pokemon.lastMove) {
    lines.push(`      Last Move: ${pokemon.lastMove}${pokemon.choiceLocked ? ' [CHOICE LOCKED]' : ''}`);
  }

  // Volatiles with timers
  if (pokemon.volatiles.length > 0) {
    lines.push(`      Volatiles: ${formatVolatiles(pokemon.volatiles)}`);
  }

  // Enhanced volatile details
  const ev = pokemon.enhancedVolatiles;
  if (ev) {
    const enhancedDetails: string[] = [];

    if (ev.substituteHp !== null) {
      enhancedDetails.push(`Substitute (~${ev.substituteHp}% HP remaining)`);
    }
    if (ev.encoreMove) {
      enhancedDetails.push(`Encore: locked into ${ev.encoreMove}${ev.encoreTurns ? ` (${ev.encoreTurns} turns)` : ''}`);
    }
    if (ev.tauntTurns !== null) {
      enhancedDetails.push(`Taunt (${ev.tauntTurns} turns remaining)`);
    }
    if (ev.disabledMove) {
      enhancedDetails.push(`Disable: ${ev.disabledMove}${ev.disableTurns ? ` (${ev.disableTurns} turns)` : ''} disabled`);
    }
    if (ev.perishCount !== null) {
      enhancedDetails.push(`⚠ PERISH SONG: ${ev.perishCount} turn(s) until faint!`);
    }
    if (ev.partialTrap) {
      enhancedDetails.push(`Trapped by ${ev.partialTrap}${ev.partialTrapTurns ? ` (~${ev.partialTrapTurns} turns)` : ''}`);
    }
    if (ev.leechSeed) enhancedDetails.push('Leech Seed (draining HP)');
    if (ev.aquaRing) enhancedDetails.push('Aqua Ring (healing)');
    if (ev.ingrain) enhancedDetails.push('Ingrain (healing, cannot switch)');
    if (ev.magnetRiseTurns !== null) {
      enhancedDetails.push(`Magnet Rise (${ev.magnetRiseTurns} turns - immune to Ground)`);
    }
    if (ev.yawnTurn) enhancedDetails.push('⚠ YAWN: will fall asleep next turn!');
    if (ev.confusionTurns !== null) {
      enhancedDetails.push(`Confused (${ev.confusionTurns} turns remaining)`);
    }
    if (ev.cursed) enhancedDetails.push('Cursed (losing HP each turn)');
    if (ev.focusEnergy) enhancedDetails.push('Focus Energy (+2 crit stages)');
    if (ev.destinyBond) enhancedDetails.push('⚠ Destiny Bond active!');
    if (ev.stockpileCount > 0) {
      enhancedDetails.push(`Stockpile ×${ev.stockpileCount}`);
    }

    if (enhancedDetails.length > 0) {
      lines.push(`      Effects: ${enhancedDetails.join(' | ')}`);
    }
  }

  // Dynamax info - only show if active or Gigantamax-capable (which is special)
  if (pokemon.dynamaxed && pokemon.dynamaxTurnsRemaining !== null) {
    const gmaxStr = pokemon.gigantamaxed ? ' (GIGANTAMAX)' : '';
    lines.push(`      Dynamax: ${pokemon.dynamaxTurnsRemaining} turns remaining${gmaxStr}`);
  } else if (pokemon.canGigantamax) {
    lines.push('      Can Gigantamax: Yes');
  }

  // Protect count if relevant
  if (pokemon.protectCount > 0) {
    lines.push(`      Protect Count: ${pokemon.protectCount} (${Math.round((1 / 3) ** pokemon.protectCount * 100)}% success)`);
  }

  // Hit counter - only show if Pokemon has Rage Fist
  const hasRageFist = pokemon.moves.some((m) => m.name.toLowerCase() === 'rage fist');
  if (pokemon.hitCounter > 0 && hasRageFist) {
    lines.push(`      Times Hit: ${pokemon.hitCounter} (Rage Fist power: ${Math.min(50 + pokemon.hitCounter * 50, 350)})`);
  }

  // Fainted allies - only show if Pokemon has Supreme Overlord or Last Respects
  const hasSupremeOverlord = pokemon.ability.value?.toLowerCase() === 'supreme overlord';
  const hasLastRespects = pokemon.moves.some((m) => m.name.toLowerCase() === 'last respects');
  if (pokemon.faintedAllies > 0 && (hasSupremeOverlord || hasLastRespects)) {
    lines.push(`      Fainted Allies: ${pokemon.faintedAllies} (${hasSupremeOverlord ? 'Supreme Overlord' : 'Last Respects'} boost)`);
  }

  return lines.join('\n');
};

/**
 * Formats a timed effect.
 */
const formatTimedEffect = (
  name: string,
  effect: { active: boolean; turnsRemaining: number | null },
): string | null => {
  if (!effect.active) return null;
  if (effect.turnsRemaining !== null) return `${name} (${effect.turnsRemaining} turns)`;
  return name;
};

/**
 * Formats side conditions into readable text.
 */
const formatSideConditions = (conditions: LLMSideConditions): string => {
  const active: string[] = [];

  if (conditions.stealthRock) active.push('Stealth Rock');
  if (conditions.spikes > 0) active.push(`Spikes (×${conditions.spikes})`);
  if (conditions.toxicSpikes > 0) active.push(`Toxic Spikes (×${conditions.toxicSpikes})`);
  if (conditions.stickyWeb) active.push('Sticky Web');
  if (conditions.steelsurge) active.push('G-Max Steelsurge');

  const reflect = formatTimedEffect('Reflect', conditions.reflect);
  if (reflect) active.push(reflect);
  const lightScreen = formatTimedEffect('Light Screen', conditions.lightScreen);
  if (lightScreen) active.push(lightScreen);
  const auroraVeil = formatTimedEffect('Aurora Veil', conditions.auroraVeil);
  if (auroraVeil) active.push(auroraVeil);
  const tailwind = formatTimedEffect('Tailwind', conditions.tailwind);
  if (tailwind) active.push(tailwind);
  const safeguard = formatTimedEffect('Safeguard', conditions.safeguard);
  if (safeguard) active.push(safeguard);
  const mist = formatTimedEffect('Mist', conditions.mist);
  if (mist) active.push(mist);
  const luckyChant = formatTimedEffect('Lucky Chant', conditions.luckyChant);
  if (luckyChant) active.push(luckyChant);

  // Doubles support - from same source as UI Field toggles
  if (conditions.helpingHand) active.push('Helping Hand (+50% damage)');
  if (conditions.friendGuard) active.push('Friend Guard (-25% damage taken)');
  if (conditions.battery) active.push('Battery (+30% SpA)');
  if (conditions.powerSpot) active.push('Power Spot (+30% damage)');

  // G-Max effects
  const vineLash = formatTimedEffect('G-Max Vine Lash', conditions.gmaxVineLash);
  if (vineLash) active.push(vineLash);
  const wildfire = formatTimedEffect('G-Max Wildfire', conditions.gmaxWildfire);
  if (wildfire) active.push(wildfire);
  const cannonade = formatTimedEffect('G-Max Cannonade', conditions.gmaxCannonade);
  if (cannonade) active.push(cannonade);
  const volcalith = formatTimedEffect('G-Max Volcalith', conditions.gmaxVolcalith);
  if (volcalith) active.push(volcalith);

  return active.length > 0 ? active.join('\n      ') : 'None';
};

/**
 * Formats a player's section.
 */
const formatPlayer = (player: LLMPlayerSnapshot, label: string): string => {
  const lines: string[] = [];

  lines.push(`[${label.toUpperCase()}: ${player.name}]`);
  lines.push(`Pokemon: ${player.pokemonRemaining}/${player.teamSize} remaining${player.teamSize - player.pokemonRevealed > 0 ? ` (${player.teamSize - player.pokemonRevealed} unrevealed)` : ''}`);

  const sideStr = formatSideConditions(player.sideConditions);
  if (sideStr !== 'None') {
    lines.push(`Side: ${sideStr}`);
  }
  lines.push('');

  for (let i = 0; i < player.pokemon.length; i++) {
    lines.push(formatPokemon(player.pokemon[i], i));
    if (i < player.pokemon.length - 1) lines.push('');
  }

  return lines.join('\n');
};

/**
 * Formats field conditions with turn counters.
 * Returns empty string if no field conditions active.
 */
const formatFieldConditions = (field: LLMFieldConditions): string | null => {
  const conditions: string[] = [];

  if (field.weather) {
    let weatherStr = `Weather: ${field.weather}`;
    if (field.weatherTurnsRemaining !== null) {
      weatherStr += ` (${field.weatherTurnsRemaining}t)`;
    } else if (field.weatherSource) {
      weatherStr += ` (${field.weatherSource})`;
    }
    conditions.push(weatherStr);
  }

  if (field.terrain) {
    let terrainStr = `Terrain: ${field.terrain}`;
    if (field.terrainTurnsRemaining !== null) {
      terrainStr += ` (${field.terrainTurnsRemaining}t)`;
    } else if (field.terrainSource) {
      terrainStr += ` (${field.terrainSource})`;
    }
    conditions.push(terrainStr);
  }

  const trickRoom = formatTimedEffect('Trick Room', field.trickRoom);
  if (trickRoom) conditions.push(trickRoom);
  const magicRoom = formatTimedEffect('Magic Room', field.magicRoom);
  if (magicRoom) conditions.push(magicRoom);
  const wonderRoom = formatTimedEffect('Wonder Room', field.wonderRoom);
  if (wonderRoom) conditions.push(wonderRoom);
  const gravity = formatTimedEffect('Gravity', field.gravity);
  if (gravity) conditions.push(gravity);

  if (conditions.length === 0) {
    return null;
  }

  return `[FIELD] ${conditions.join(' | ')}`;
};

/**
 * Serializes a battle snapshot into human-readable text.
 */
export const serializeBattleSnapshotForLLM = (snapshot: LLMBattleSnapshot): string => {
  const lines: string[] = [];

  // Compact header with essential metadata
  lines.push(`[SNAPSHOT] ${snapshot.metadata.format} | Turn ${snapshot.metadata.turn}${snapshot.metadata.isActive ? '' : ' (INACTIVE)'}`);
  lines.push('');

  // Field conditions - only if present
  const fieldStr = formatFieldConditions(snapshot.field);
  if (fieldStr) {
    lines.push(fieldStr);
    lines.push('');
  }

  // Action context - critical for LLM decision making
  lines.push(formatActionContext(snapshot.actionContext));
  lines.push('');

  // Player section (the user)
  const playerLabel = snapshot.player.isUser ? 'YOUR TEAM' : 'PLAYER';
  lines.push(formatPlayer(snapshot.player, playerLabel));
  lines.push('');

  // Opponent section
  const opponentLabel = snapshot.opponent.isUser ? 'YOUR TEAM' : 'OPPONENT';
  lines.push(formatPlayer(snapshot.opponent, opponentLabel));

  // Add legend if there's speculated data
  if (snapshot.hasSpeculatedData) {
    lines.push('');
    lines.push('[SPECULATED] = Best guess from common sets. Reclassified once revealed in battle.');
  }

  return lines.join('\n');
};
