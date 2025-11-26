/**
 * @file `generateCompleteLLMExport.ts`
 * @description Single source of truth for generating the complete LLM export.
 *
 * Consolidates snapshot and calcs into one clean output.
 * Optimized for LLM consumption - no wasteful decorations.
 *
 * @since 1.3.0
 */

import { type CalcdexBattleState, type CalcdexPlayerKey } from '@showdex/interfaces/calc';
import { logger } from '@showdex/utils/debug';
import { buildBattleSnapshotForLLM } from './buildBattleSnapshotForLLM';
import { serializeAllDamageCalcs } from './serializeAllDamageCalcs';
import { serializeBattleSnapshotForLLM } from './serializeBattleSnapshotForLLM';
import { serializeTradeRatios } from './serializeTradeRatios';

const l = logger('@showdex/utils/llm/generateCompleteLLMExport');

/**
 * Result from generating LLM export content.
 */
export interface LLMExportContent {
  /** Serialized battle state snapshot */
  snapshot: string;
  /** Damage calculations for all matchups */
  calcs: string;
  /** Trade ratio analysis for switch decisions */
  tradeRatios: string;
  /** Combined output with all sections */
  combined: string;
}

/**
 * Formats the combined output - minimal, token-efficient.
 * Trade ratios are intentionally excluded - they have their own box for optional deep analysis.
 */
const formatCombinedOutput = (
  snapshot: string,
  calcs: string,
): string => {
  const lines: string[] = [];

  // Section 1: Snapshot (already has format/turn in header)
  lines.push(snapshot);
  lines.push('');

  // Section 2: Damage Calcs
  lines.push(calcs);

  return lines.join('\n');
};

/**
 * Generates all LLM export content from a battle state.
 *
 * @param state The CalcdexBattleState to export
 * @returns LLMExportContent with all sections, or null if state is invalid
 */
export const generateCompleteLLMExport = (
  state: CalcdexBattleState | null | undefined,
): LLMExportContent | null => {
  if (!state?.battleId) {
    return null;
  }

  const resolvedPlayerKey = (
    state.playerKey
    || state.authPlayerKey
    || 'p1'
  ) as CalcdexPlayerKey;

  let snapshot = '';
  let calcs = '';
  let tradeRatios = '';

  try {
    const snapshotData = buildBattleSnapshotForLLM(state);
    snapshot = snapshotData
      ? serializeBattleSnapshotForLLM(snapshotData)
      : '(Failed to build snapshot)';
  } catch (err) {
    l.error('Error building snapshot:', err);
    snapshot = `(Error: ${err instanceof Error ? err.message : 'Unknown'})`;
  }

  try {
    calcs = serializeAllDamageCalcs(state) || '(No calculations available)';
  } catch (err) {
    l.error('Error generating calcs:', err);
    calcs = `(Error: ${err instanceof Error ? err.message : 'Unknown'})`;
  }

  try {
    tradeRatios = serializeTradeRatios(state, resolvedPlayerKey);
  } catch (err) {
    l.error('Error generating trade ratios:', err);
    tradeRatios = `(Error: ${err instanceof Error ? err.message : 'Unknown'})`;
  }

  const combined = formatCombinedOutput(snapshot, calcs);

  return { snapshot, calcs, tradeRatios, combined };
};

/**
 * Generates just the combined LLM export string.
 */
export const generateCombinedLLMExport = (
  state: CalcdexBattleState | null | undefined,
): string => {
  const result = generateCompleteLLMExport(state);
  return result?.combined ?? '';
};
