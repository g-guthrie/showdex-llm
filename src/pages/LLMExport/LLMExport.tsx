/**
 * @file `LLMExport.tsx`
 * @description Standalone page for LLM export with battle selector.
 *
 * This page provides:
 * - Dropdown to select active battles
 * - Full LLM Export Panel with all 4 boxes
 * - Live updates as battle state changes
 * - Can be opened in a separate tab
 *
 * @since 1.3.0
 */

import * as React from 'react';
import cx from 'classnames';
import { BuildInfo } from '@showdex/components/debug';
import { PageContainer } from '@showdex/components/layout';
import { LLMExportPanel } from '@showdex/components/calc';
import { useCalcdexState, useColorScheme } from '@showdex/redux/store';
import { env } from '@showdex/utils/core';
import { logger } from '@showdex/utils/debug';
import styles from './LLMExport.module.scss';

export interface LLMExportProps {
  /**
   * Optional specific battle ID to display.
   * If not provided, shows a selector for all active battles.
   */
  battleId?: string;
}

const packageVersion = `v${env('package-version', 'X.X.X')}`;

const l = logger('@showdex/pages/LLMExport');

export const LLMExport = ({
  battleId: initialBattleId,
}: LLMExportProps): JSX.Element => {
  const colorScheme = useColorScheme();
  const calcdexState = useCalcdexState();

  // Get all active battle IDs
  const battleIds = React.useMemo(() => {
    if (!calcdexState) return [];
    return Object.keys(calcdexState).filter((id) => {
      const state = calcdexState[id];
      return state?.battleId && state.operatingMode === 'battle';
    });
  }, [calcdexState]);

  // Selected battle ID
  const [selectedBattleId, setSelectedBattleId] = React.useState<string | null>(
    initialBattleId || battleIds[0] || null,
  );

  // Update selected if initial changes or if selected is no longer valid
  React.useEffect(() => {
    if (initialBattleId) {
      setSelectedBattleId(initialBattleId);
    } else if (!selectedBattleId || !battleIds.includes(selectedBattleId)) {
      setSelectedBattleId(battleIds[0] || null);
    }
  }, [initialBattleId, battleIds, selectedBattleId]);

  // Get the selected battle state
  const battleState = selectedBattleId ? calcdexState?.[selectedBattleId] : null;

  // Format battle display name
  const formatBattleName = (id: string) => {
    const state = calcdexState?.[id];
    if (!state) return id;

    const playerName = state[state.playerKey]?.name || 'Player';
    const opponentName = state[state.opponentKey]?.name || 'Opponent';
    const turn = state.turn || 0;

    return `${playerName} vs ${opponentName} (Turn ${turn})`;
  };

  l.debug(
    'Rendering LLMExport page',
    '\n', 'battleIds', battleIds,
    '\n', 'selectedBattleId', selectedBattleId,
    '\n', 'battleState', battleState?.battleId,
  );

  return (
    <PageContainer
      name="llm-export"
      className={cx(
        styles.container,
        colorScheme === 'light' && styles.light,
      )}
      prefix={<BuildInfo position="top-right" />}
      contentScrollable
    >
      {/* Header with battle selector */}
      <div className={styles.header}>
        <div className={styles.headerLeft}>
          <span className={styles.title}>
            <i className="fa fa-robot" style={{ marginRight: 8 }} />
            LLM Export
          </span>

          {battleIds.length > 0 && (
            <div className={styles.battleSelector}>
              <span className={styles.battleSelectorLabel}>Battle:</span>
              <select
                className={styles.battleSelect}
                value={selectedBattleId || ''}
                onChange={(e) => setSelectedBattleId(e.target.value || null)}
                aria-label="Select battle"
              >
                {battleIds.map((id) => (
                  <option key={id} value={id}>
                    {formatBattleName(id)}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* Content */}
      <div className={styles.content}>
        {battleState ? (
          <LLMExportPanel
            state={battleState}
            defaultCollapsed={false}
          />
        ) : (
          <div className={styles.noBattle}>
            <i className={cx('fa fa-inbox', styles.noBattleIcon)} />
            <div className={styles.noBattleText}>
              No active battles found.
              <br /><br />
              Start or spectate a battle on Pokémon Showdown to see the LLM export panel here.
              <br /><br />
              The panel is also available at the top of every Calcdex.
            </div>
          </div>
        )}
      </div>

      {/* Status bar */}
      <div className={styles.statusBar}>
        <div className={styles.statusLeft}>
          <span className={cx(styles.statusItem, battleState?.active && styles.active)}>
            {battleState?.active ? '● Live' : '○ Inactive'}
          </span>
          <span className={styles.statusItem}>
            {battleIds.length} battle{battleIds.length !== 1 ? 's' : ''} tracked
          </span>
          {battleState && (
            <span className={styles.statusItem}>
              {battleState.format || 'Unknown format'}
            </span>
          )}
        </div>
        <div className={styles.statusRight}>
          <span className={styles.versionBadge}>
            Showdex {packageVersion}
          </span>
        </div>
      </div>
    </PageContainer>
  );
};
