/**
 * @file `LLMExportPanel.tsx`
 * @description Panel for LLM export - displays live battle data formatted for AI consumption.
 *
 * Uses the same state that powers the Calcdex UI (the ground truth).
 *
 * @since 1.3.0
 */

import * as React from 'react';
import cx from 'classnames';
import { type CalcdexBattleState } from '@showdex/interfaces/calc';
import { useColorScheme } from '@showdex/redux/store';
import { generateCompleteLLMExport } from '@showdex/utils/llm';
import { LLMExportBox } from '../LLMExportBox';
import styles from './LLMExportPanel.module.scss';

export interface LLMExportPanelProps {
  state: CalcdexBattleState;
  defaultCollapsed?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

export const LLMExportPanel = ({
  state,
  defaultCollapsed = false,
  className,
  style,
}: LLMExportPanelProps): JSX.Element => {
  const colorScheme = useColorScheme();
  const [collapsed, setCollapsed] = React.useState(defaultCollapsed);

  // Generate export content when state changes
  const exportContent = React.useMemo(() => {
    if (!state?.battleId) {
      return {
        snapshot: '(No battle state)',
        calcs: '(No battle state)',
        tradeRatios: '(No battle state)',
        combined: '(No battle state)',
      };
    }

    const result = generateCompleteLLMExport(state);
    return result || {
      snapshot: '(Export failed)',
      calcs: '(Export failed)',
      tradeRatios: '(Export failed)',
      combined: '(Export failed)',
    };
  }, [state]);

  const hasBattle = !!state?.battleId;
  const turnDisplay = state?.turn ? `Turn ${state.turn}` : 'Turn 0';
  const formatDisplay = state?.format || 'Unknown';

  return (
    <div
      className={cx(
        styles.container,
        colorScheme === 'light' && styles.light,
        collapsed && styles.collapsed,
        className,
      )}
      style={style}
    >
      <div
        className={styles.header}
        onClick={() => setCollapsed((prev) => !prev)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') setCollapsed((prev) => !prev);
        }}
      >
        <div className={styles.headerLeft}>
          <i className={cx('fa fa-chevron-down', styles.collapseIcon)} />
          <span className={styles.title}>
            <i className="fa fa-robot" style={{ marginRight: 6 }} />
            LLM Export
          </span>
          <span className={styles.subtitle}>
            {hasBattle ? `${formatDisplay} • ${turnDisplay}` : 'No Battle'}
          </span>
        </div>

        <div className={styles.headerRight}>
          <span className={cx(styles.liveIndicator, state?.active && styles.live)}>
            {state?.active ? '● LIVE' : '○ ENDED'}
          </span>
        </div>
      </div>

      <div className={styles.content}>
        {/* Combined box first - most useful for copying */}
        <LLMExportBox
          title="Combined"
          subtitle="Snapshot + Calcs"
          content={exportContent.combined}
          maxHeight={300}
          className={styles.combinedBox}
        />

        <div className={styles.boxesGrid}>
          <LLMExportBox
            title="Snapshot"
            subtitle="Current state"
            content={exportContent.snapshot}
            maxHeight={200}
          />

          <LLMExportBox
            title="Trade Ratios"
            subtitle="Switch analysis"
            content={exportContent.tradeRatios}
            maxHeight={200}
          />

          <LLMExportBox
            title="Damage Calcs"
            subtitle="Matchup data"
            content={exportContent.calcs}
            maxHeight={200}
          />
        </div>
      </div>
    </div>
  );
};
