/**
 * @file `LLMdex.tsx`
 * @description Standalone page for LLM export functionality.
 *
 * This provides a DUPLICATE display of the LLM export panel in its own tab,
 * serving as a fallback in case the panel in the Calcdex UI doesn't work.
 *
 * Features:
 * - Same live-updating content as the Calcdex panel
 * - Battle selector for multiple active battles
 * - Extensive debug information
 * - Independent mounting to avoid any parent component issues
 *
 * @since 1.3.0
 */

import * as React from 'react';
import cx from 'classnames';
import { type CalcdexBattleState } from '@showdex/interfaces/calc';
import { useSelector, useColorScheme } from '@showdex/redux/store';
import { LLMExportPanel } from '@showdex/components/calc';
import { PageContainer } from '@showdex/components/layout';
import { BuildInfo } from '@showdex/components/debug';
import { logger } from '@showdex/utils/debug';
import styles from './LLMdex.module.scss';

export interface LLMdexProps {
  /** Battle ID to show export for */
  battleId?: string;
  /** Callback to close the room */
  onLeaveRoom?: () => void;
}

const l = logger('@showdex/pages/LLMdex');

export const LLMdex = ({
  battleId,
  onLeaveRoom,
}: LLMdexProps): JSX.Element => {
  const colorScheme = useColorScheme();

  // Track renders for debugging
  const renderCountRef = React.useRef(0);
  renderCountRef.current += 1;

  const [mountTime] = React.useState(() => new Date().toISOString());
  const [lastRenderTime, setLastRenderTime] = React.useState(new Date().toISOString());

  // Update render time on each render
  React.useEffect(() => {
    setLastRenderTime(new Date().toISOString());
  });

  // Get all calcdex states to find the one matching our battleId
  const calcdexState = useSelector((s) => s?.calcdex);

  // Find the battle state
  const state: CalcdexBattleState | null = React.useMemo(() => {
    if (!battleId) {
      // If no specific battle ID, try to get the most recent active battle
      const entries = Object.entries(calcdexState || {});
      const activeBattle = entries.find(([, s]) => s?.active)?.[1];
      if (activeBattle) return activeBattle;
      // Otherwise return the first available
      return entries[0]?.[1] || null;
    }
    return calcdexState?.[battleId] || null;
  }, [battleId, calcdexState]);

  // Get list of available battles for dropdown
  const availableBattles = React.useMemo(() => {
    return Object.entries(calcdexState || {})
      .filter(([, s]) => s?.battleId)
      .map(([id, s]) => ({
        id,
        label: `${s.format || 'Unknown'} - Turn ${s.turn ?? 0}`,
        active: s.active,
        turn: s.turn ?? 0,
        format: s.format || 'Unknown',
      }));
  }, [calcdexState]);

  const [selectedBattleId, setSelectedBattleId] = React.useState(battleId || state?.battleId);

  // Update selected battle when battleId prop changes
  React.useEffect(() => {
    if (battleId) {
      setSelectedBattleId(battleId);
    }
  }, [battleId]);

  const selectedState = selectedBattleId ? calcdexState?.[selectedBattleId] : state;

  l.debug('LLMdex render', {
    render: renderCountRef.current,
    battleId,
    selectedBattleId,
    availableBattles: availableBattles.length,
    hasState: !!selectedState,
    turn: selectedState?.turn,
  });

  return (
    <PageContainer
      name="llmdex"
      className={cx(styles.container, colorScheme === 'light' && styles.light)}
      contentClassName={styles.content}
      prefix={<BuildInfo position="top-right" />}
      contentScrollable
    >
      <div className={styles.header}>
        <h1 className={styles.title}>
          <i className="fa fa-robot" />
          LLMdex - AI Export Panel
        </h1>

        {onLeaveRoom && (
          <button
            type="button"
            className={styles.closeButton}
            onClick={onLeaveRoom}
          >
            <i className="fa fa-times" /> Close Tab
          </button>
        )}
      </div>


      {/* Mount/Render Debug */}
      <div className={styles.mountDebug}>
        <span><strong>Tab mounted:</strong> {mountTime}</span>
        <span><strong>Last render:</strong> {lastRenderTime}</span>
        <span><strong>Render count:</strong> {renderCountRef.current}</span>
        <span><strong>Redux battles:</strong> {availableBattles.length}</span>
      </div>

      {availableBattles.length > 1 && (
        <div className={styles.battleSelector}>
          <label>
            <i className="fa fa-gamepad" />
            Select Battle:
          </label>
          <select
            value={selectedBattleId || ''}
            onChange={(e) => {
              l.debug('Battle selection changed:', e.target.value);
              setSelectedBattleId(e.target.value);
            }}
            className={styles.select}
          >
            {availableBattles.map(({ id, label, active, turn, format }) => (
              <option key={id} value={id}>
                {format} - Turn {turn} {active ? '(🔴 LIVE)' : '(ended)'}
              </option>
            ))}
          </select>
        </div>
      )}

      {selectedState ? (
        <>
          {/* Battle Status Banner */}
          <div className={cx(styles.statusBanner, selectedState.active && styles.live)}>
            <div className={styles.statusIndicator}>
              <span className={cx(styles.statusDot, selectedState.active && styles.live)} />
              {selectedState.active ? 'BATTLE IN PROGRESS' : 'BATTLE ENDED'}
            </div>
            <div className={styles.statusDetails}>
              <span>{selectedState.format || 'Unknown Format'}</span>
              <span>Turn {selectedState.turn ?? 0}</span>
              <span>{selectedState[selectedState.playerKey]?.name || 'Player'} vs {selectedState[selectedState.opponentKey]?.name || 'Opponent'}</span>
            </div>
          </div>

          <LLMExportPanel
            state={selectedState}
            defaultCollapsed={false}
            className={styles.exportPanel}
          />
        </>
      ) : (
        <div className={styles.noBattle}>
          <i className="fa fa-exclamation-triangle" />
          <p>No active battle found.</p>
          <p className={styles.hint}>
            Start or join a battle on Pokémon Showdown to see the LLM export panel.
          </p>
          <div className={styles.troubleshoot}>
            <strong>Troubleshooting:</strong>
            <ul>
              <li>Make sure you have an active battle open in Showdown</li>
              <li>Check if the Calcdex is visible for the battle</li>
              <li>Try refreshing the page</li>
              <li>Check the browser console for errors</li>
            </ul>
          </div>
        </div>
      )}

      <div className={styles.debugSection}>
        <h3>
          <i className="fa fa-bug" />
          Debug Information
        </h3>
        <div className={styles.debugGrid}>
          <div className={styles.debugCard}>
            <h4>Page State</h4>
            <div className={styles.debugInfo}>
              <div><strong>Battle ID (prop):</strong> {battleId || 'none'}</div>
              <div><strong>Selected ID:</strong> {selectedBattleId || 'none'}</div>
              <div><strong>Has State:</strong> {selectedState ? 'Yes' : 'No'}</div>
              <div><strong>Render Count:</strong> {renderCountRef.current}</div>
              <div><strong>Mount Time:</strong> {mountTime}</div>
            </div>
          </div>

          <div className={styles.debugCard}>
            <h4>Battle State</h4>
            <div className={styles.debugInfo}>
              <div><strong>Battle ID:</strong> {selectedState?.battleId || 'none'}</div>
              <div><strong>Format:</strong> {selectedState?.format || 'none'}</div>
              <div><strong>Turn:</strong> {selectedState?.turn ?? 'N/A'}</div>
              <div><strong>Active:</strong> {selectedState?.active ? 'Yes' : 'No'}</div>
              <div><strong>Game Type:</strong> {selectedState?.gameType || 'Unknown'}</div>
              <div><strong>Gen:</strong> {selectedState?.gen || 'Unknown'}</div>
            </div>
          </div>

          <div className={styles.debugCard}>
            <h4>Players</h4>
            <div className={styles.debugInfo}>
              <div><strong>Player Key:</strong> {selectedState?.playerKey || 'none'}</div>
              <div><strong>Player:</strong> {selectedState?.[selectedState?.playerKey]?.name || 'unknown'}</div>
              <div><strong>Opponent Key:</strong> {selectedState?.opponentKey || 'none'}</div>
              <div><strong>Opponent:</strong> {selectedState?.[selectedState?.opponentKey]?.name || 'unknown'}</div>
              <div><strong>Auth Player:</strong> {selectedState?.authPlayerKey || 'Spectating'}</div>
            </div>
          </div>

          <div className={styles.debugCard}>
            <h4>Redux State</h4>
            <div className={styles.debugInfo}>
              <div><strong>Total Battles:</strong> {availableBattles.length}</div>
              <div><strong>Active Battles:</strong> {availableBattles.filter((b) => b.active).length}</div>
              <div><strong>Calcdex Keys:</strong> {Object.keys(calcdexState || {}).join(', ') || 'none'}</div>
            </div>
          </div>
        </div>

        {/* Pokemon Summary */}
        {selectedState && (
          <div className={styles.pokemonSummary}>
            <h4>Pokemon Summary</h4>
            <div className={styles.pokemonGrid}>
              <div className={styles.teamColumn}>
                <h5>Your Team ({selectedState[selectedState.playerKey]?.pokemon?.filter((p) => p?.speciesForme && !p.fainted).length || 0} remaining)</h5>
                {selectedState[selectedState.playerKey]?.pokemon?.map((p, i) => {
                  if (!p?.speciesForme) return null;
                  const hp = p.dirtyHp ?? p.hp ?? 0;
                  const maxHp = p.maxhp || 100;
                  const hpPct = maxHp === 100 ? hp : Math.round((hp / maxHp) * 100);
                  const isActive = selectedState[selectedState.playerKey]?.activeIndices?.includes(i);
                  return (
                    <div key={i} className={cx(styles.pokemonEntry, p.fainted && styles.fainted, isActive && styles.active)}>
                      <span className={styles.pokemonName}>{p.speciesForme}</span>
                      <span className={styles.pokemonHp}>{hpPct}%</span>
                      {p.status && <span className={styles.pokemonStatus}>{p.status}</span>}
                      {isActive && <span className={styles.activeMarker}>★</span>}
                    </div>
                  );
                })}
              </div>
              <div className={styles.teamColumn}>
                <h5>Opponent ({selectedState[selectedState.opponentKey]?.pokemon?.filter((p) => p?.speciesForme && !p.fainted).length || 0} remaining)</h5>
                {selectedState[selectedState.opponentKey]?.pokemon?.map((p, i) => {
                  if (!p?.speciesForme) return null;
                  const hp = p.dirtyHp ?? p.hp ?? 0;
                  const maxHp = p.maxhp || 100;
                  const hpPct = maxHp === 100 ? hp : Math.round((hp / maxHp) * 100);
                  const isActive = selectedState[selectedState.opponentKey]?.activeIndices?.includes(i);
                  return (
                    <div key={i} className={cx(styles.pokemonEntry, p.fainted && styles.fainted, isActive && styles.active)}>
                      <span className={styles.pokemonName}>{p.speciesForme}</span>
                      <span className={styles.pokemonHp}>{hpPct}%</span>
                      {p.status && <span className={styles.pokemonStatus}>{p.status}</span>}
                      {isActive && <span className={styles.activeMarker}>★</span>}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </PageContainer>
  );
};
