/**
 * @file `useCopyLLMBattleState.ts`
 * @description Hook that provides one-click copy functionality for the complete LLM battle state.
 *
 * Uses the shared generateCompleteLLMExport utility to avoid code duplication.
 *
 * @since 1.3.0
 */

import * as React from 'react';
import { type CalcdexBattleState } from '@showdex/interfaces/calc';
import { writeClipboardText } from '@showdex/utils/core';
import { logger } from '@showdex/utils/debug';
import { generateCombinedLLMExport } from '@showdex/utils/llm';

export type CopyLLMResult = 'idle' | 'success' | 'error' | 'no-state';

export interface UseCopyLLMBattleStateResult {
  /** Function to trigger the copy */
  copyToClipboard: () => Promise<void>;
  /** Current result state */
  result: CopyLLMResult;
  /** Whether a copy operation is in progress */
  copying: boolean;
  /** The generated text (for debugging) */
  generatedText: string;
  /** Error message if failed */
  errorMessage: string | null;
}

const l = logger('@showdex/utils/hooks/useCopyLLMBattleState');

/**
 * Hook that provides copy-to-clipboard functionality for the complete LLM battle state.
 *
 * @param state The CalcdexBattleState to export
 * @returns Object with copy function and result state
 */
export const useCopyLLMBattleState = (
  state: CalcdexBattleState | null | undefined,
): UseCopyLLMBattleStateResult => {
  const [result, setResult] = React.useState<CopyLLMResult>('idle');
  const [copying, setCopying] = React.useState(false);
  const [generatedText, setGeneratedText] = React.useState('');
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  // Reset timeout ref
  const resetTimeoutRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const copyToClipboard = React.useCallback(async () => {
    // Clear any existing timeout
    if (resetTimeoutRef.current) {
      clearTimeout(resetTimeoutRef.current);
      resetTimeoutRef.current = null;
    }

    // Check if we have a valid state
    if (!state?.battleId) {
      l.debug('No battle state available');
      setResult('no-state');
      setErrorMessage('No active battle');

      resetTimeoutRef.current = setTimeout(() => {
        setResult('idle');
        setErrorMessage(null);
      }, 3000);

      return;
    }

    setCopying(true);
    setResult('idle');
    setErrorMessage(null);

    l.debug('Generating LLM battle state...', {
      battleId: state.battleId,
      turn: state.turn,
    });

    try {
      // Generate the complete state using shared utility
      const text = generateCombinedLLMExport(state);
      setGeneratedText(text);

      if (!text) {
        throw new Error('Generated text is empty');
      }

      // Copy to clipboard - writeClipboardText returns null if API unavailable
      const clipboardPromise = writeClipboardText(text);

      if (clipboardPromise === null) {
        // Clipboard API not available - treat as error, user needs manual copy
        throw new Error('Clipboard API unavailable. Please copy manually.');
      }

      await clipboardPromise;

      l.debug('Successfully copied LLM state to clipboard', {
        textLength: text.length,
        battleId: state.battleId,
      });

      setResult('success');

      // Reset after delay
      resetTimeoutRef.current = setTimeout(() => {
        setResult('idle');
      }, 3000);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      l.error('Failed to copy LLM state:', error);
      setResult('error');
      setErrorMessage(message);

      resetTimeoutRef.current = setTimeout(() => {
        setResult('idle');
        setErrorMessage(null);
      }, 4000);
    } finally {
      setCopying(false);
    }
  }, [state]);

  // Cleanup on unmount
  React.useEffect(() => () => {
    if (resetTimeoutRef.current) {
      clearTimeout(resetTimeoutRef.current);
    }
  }, []);

  return {
    copyToClipboard,
    result,
    copying,
    generatedText,
    errorMessage,
  };
};
