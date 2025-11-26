import {
  CalcdexPlayerKeys,
  type CalcdexBattleState,
  type CalcdexPlayerKey,
} from '@showdex/interfaces/calc';

/**
 * Determines the opposing player key for the current player.
 * Falls back to whichever populated player key isn't the current user.
 */
export const detectOpponentKey = (
  state: CalcdexBattleState,
  playerKey: CalcdexPlayerKey,
): CalcdexPlayerKey => {
  if (state.opponentKey && state.opponentKey !== playerKey) {
    return state.opponentKey;
  }

  const fallback = CalcdexPlayerKeys.find((key) => key !== playerKey && state[key]);
  if (fallback) {
    return fallback;
  }

  // Default mirror logic (handles standard 1v1 battles)
  switch (playerKey) {
    case 'p2':
      return 'p1';
    case 'p3':
      return 'p4';
    case 'p4':
      return 'p3';
    case 'p1':
    default:
      return 'p2';
  }
};
