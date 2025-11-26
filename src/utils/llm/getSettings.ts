/**
 * @file getSettings.ts
 * @description Shared utility for getting ShowdexSettings from Redux store.
 * Used by damage calc and trade ratio calculations.
 */

import { type ShowdexSettings } from '@showdex/interfaces/app';
import { BootdexAdapter } from '@showdex/pages/Bootdex';

/**
 * Gets settings from Redux store (same as useShowdexSettings hook but without React).
 */
export const getSettings = (): ShowdexSettings | undefined => {
  try {
    return BootdexAdapter.rootState?.showdex?.settings;
  } catch {
    return undefined;
  }
};
