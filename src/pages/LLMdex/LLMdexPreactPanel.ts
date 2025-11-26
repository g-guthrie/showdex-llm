/**
 * @file `LLMdexPreactPanel.ts`
 * @description Preact panel component for LLMdex tab.
 * @since 1.3.0
 */

/* eslint-disable max-classes-per-file */

import * as ReactDOM from 'react-dom/client';
import cx from 'classnames';
import { logger } from '@showdex/utils/debug';
import { detectPreactHost } from '@showdex/utils/host';
import {
  BootdexPreactBootstrappable as Bootstrappable,
  preact,
  PSPanelWrapper,
  PSRoom,
  PSRoomPanel,
} from '../Bootdex/BootdexPreactBootstrappable';
import { LLMdexDomRenderer } from './LLMdexRenderer';

const l = logger('@showdex/pages/LLMdex/LLMdexPreactPanel');

export class LLMdexPreactRoom extends PSRoom {
  public static readonly scope = l.scope;

  public override title = 'LLMdex';
  public override type = 'llmdex';
  public override readonly classType = 'llmdex';
  public override location = 'right' as const;
  public override noURL = true;
  public override width = 420;

  public rewriteHistory(): void { // eslint-disable-line class-methods-use-this
    Bootstrappable.rewriteHistory('/llmdex', '/');
  }
}

export class LLMdexPreactPanel extends PSRoomPanel<LLMdexPreactRoom> {
  public static readonly scope = l.scope;
  public static readonly id = 'llmdex';
  public static readonly routes = ['llmdex'];
  public static readonly Model = LLMdexPreactRoom;
  public static readonly location = 'right';
  public static readonly icon = preact?.h('i', {
    class: cx('fa', 'fa-robot'),
    'aria-hidden': true,
  });
  public static readonly title = 'LLMdex';
  public static readonly noURL = true;

  /** Note: React virtual nodes don't render properly in Preact, so we'll just do it the 'ol fashioned way (via `ReactDOM`). */
  private readonly __llmdexRef = preact?.createRef<HTMLDivElement>();
  private __reactRoot?: ReactDOM.Root = null;

  public override componentDidMount() {
    super.componentDidMount();

    if (!this.__llmdexRef?.current || this.__reactRoot) {
      return;
    }

    const { Adapter } = Bootstrappable;

    this.__reactRoot = ReactDOM.createRoot(this.__llmdexRef.current);

    LLMdexDomRenderer(this.__reactRoot, {
      store: Adapter.store,
    });
  }

  public override componentWillUnmount() {
    super.componentWillUnmount();

    if (!this.__reactRoot) {
      return;
    }

    this.__reactRoot.unmount();
    this.__reactRoot = null;
  }

  protected get llmdexPanelRoom() {
    return this.props.room;
  }

  public override focus(): void {
    super.focus();
    this.llmdexPanelRoom?.rewriteHistory();
  }

  public override render(): Showdown.Preact.VNode {
    const { room } = this.props;

    if (!detectPreactHost(window)) {
      return null;
    }

    // note: PSPanelWrapper's width & fullSize props are only used for 'mini-window' & popups (not regular panels lol)
    return preact.h(PSPanelWrapper, { room }, preact.h('div', {
      ref: this.__llmdexRef,
      'data-showdex': 'llmdex',
    }));
  }
}
