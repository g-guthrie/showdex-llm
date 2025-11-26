/**
 * @file `LLMExportBox.tsx`
 * @description Box for displaying and copying LLM export content.
 * Uses the same Button component as the rest of the codebase.
 * @since 1.3.0
 */

import * as React from 'react';
import cx from 'classnames';
import { useColorScheme } from '@showdex/redux/store';
import { Button } from '@showdex/components/ui';
import styles from './LLMExportBox.module.scss';

export interface LLMExportBoxProps {
  title: string;
  subtitle?: string;
  content: string;
  maxHeight?: number;
  className?: string;
  style?: React.CSSProperties;
}

export const LLMExportBox = ({
  title,
  subtitle,
  content,
  maxHeight = 200,
  className,
  style,
}: LLMExportBoxProps): JSX.Element => {
  const colorScheme = useColorScheme();
  const textRef = React.useRef<HTMLPreElement>(null);
  const timeoutRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const [status, setStatus] = React.useState<'idle' | 'copied' | 'selected'>('idle');

  const hasContent = !!content?.length;

  // Cleanup timeout on unmount
  React.useEffect(() => () => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }
  }, []);

  // Helper to set status with auto-reset
  const setStatusWithReset = React.useCallback((newStatus: 'copied' | 'selected', delayMs: number) => {
    // Clear any existing timeout
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }
    setStatus(newStatus);
    timeoutRef.current = setTimeout(() => setStatus('idle'), delayMs);
  }, []);

  // Select all text in the pre element
  const handleSelect = React.useCallback(() => {
    if (!textRef.current || !hasContent) return;

    try {
      const selection = window.getSelection();
      if (!selection) return;

      const range = document.createRange();
      range.selectNodeContents(textRef.current);
      selection.removeAllRanges();
      selection.addRange(range);

      setStatusWithReset('selected', 4000);
    } catch (err) {
      console.warn('[LLMExportBox] Selection failed:', err);
    }
  }, [hasContent, setStatusWithReset]);

  // Copy content to clipboard
  const handleCopy = React.useCallback(() => {
    if (!hasContent) return;

    // Try clipboard API first (with guards)
    if (typeof navigator !== 'undefined' && navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(content)
        .then(() => {
          setStatusWithReset('copied', 2000);
        })
        .catch(() => {
          // Fallback: select the text so user can Ctrl+C
          handleSelect();
        });
    } else {
      // No clipboard API: select the text
      handleSelect();
    }
  }, [content, hasContent, handleSelect, setStatusWithReset]);

  const copyLabel = status === 'copied' ? '✓ Copied'
    : status === 'selected' ? 'Now ⌘C'
      : 'Copy';

  return (
    <div
      className={cx(
        styles.box,
        colorScheme === 'light' && styles.light,
        status === 'copied' && styles.copied,
        status === 'selected' && styles.selected,
        className,
      )}
      style={style}
    >
      {/* Title row */}
      <div className={styles.topRow}>
        <span className={styles.title}>{title}</span>
        {subtitle && <span className={styles.sub}>{subtitle}</span>}
      </div>

      {/* Button row - using the project's Button component with onPress */}
      <div className={styles.btnRow}>
        <Button
          className={styles.actionBtn}
          label="Select All"
          disabled={!hasContent}
          onPress={handleSelect}
        />
        <Button
          className={cx(styles.actionBtn, styles.copyBtn)}
          label={copyLabel}
          disabled={!hasContent}
          onPress={handleCopy}
        />
      </div>

      {/* Scrollable content */}
      <div className={styles.body} style={{ maxHeight }}>
        <pre ref={textRef} className={styles.pre}>
          {hasContent ? content : `No ${title.toLowerCase()} available`}
        </pre>
      </div>

      {/* Footer with stats */}
      {hasContent && (
        <div className={styles.stats}>
          {content.length.toLocaleString()} chars · {content.split('\n').length} lines
        </div>
      )}
    </div>
  );
};
