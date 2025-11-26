/**
 * @file `LLMdexRenderer.tsx`
 * @description Renders the LLMdex interface with Redux provider.
 * @since 1.3.0
 */

import * as React from 'react';
import type * as ReactDOM from 'react-dom/client';
import { Provider as ReduxProvider } from 'react-redux';
import { SandwichProvider } from '@showdex/components/layout';
import { type RootStore } from '@showdex/redux/store';
import { LLMdex } from './LLMdex';

export interface LLMdexRendererProps {
  store: RootStore;
}

export const LLMdexRenderer = ({
  store,
}: LLMdexRendererProps): JSX.Element => (
  <ReduxProvider store={store}>
    <SandwichProvider>
      <LLMdex />
    </SandwichProvider>
  </ReduxProvider>
);

/**
 * Renders the React-based LLMdex interface.
 *
 * @since 1.3.0
 */
export const LLMdexDomRenderer = (
  dom: ReactDOM.Root,
  props: LLMdexRendererProps,
): void => void dom.render(<LLMdexRenderer {...props} />);
