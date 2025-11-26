/**
 * @file `LLMdexClassicBootstrapper.ts`
 * @description Bootstrapper for LLMdex tab in Classic (Backbone) Showdown client.
 * @since 1.3.0
 */

import * as ReactDOM from 'react-dom/client';
import { nonEmptyObject } from '@showdex/utils/core';
import { logger, wtf } from '@showdex/utils/debug';
import { detectClassicHost } from '@showdex/utils/host';
import { BootdexClassicBootstrappable } from '../Bootdex/BootdexClassicBootstrappable';
import { LLMdexDomRenderer } from './LLMdexRenderer';

const l = logger('@showdex/pages/LLMdex/LLMdexClassicBootstrapper');

export class LLMdexClassicBootstrapper extends BootdexClassicBootstrappable {
  public static override readonly scope = l.scope;

  /**
   * Returns the LLMdex's Showdown room ID.
   *
   * @since 1.3.0
   */
  public static getLLMdexRoomId() {
    return 'view-llmdex' as const;
  }

  /**
   * Creates a `Showdown.ClientHtmlRoom` for LLMdex.
   *
   * @since 1.3.0
   */
  public static createLLMdexRoom(
    focus?: boolean,
  ): Showdown.ClientHtmlRoom {
    if (!detectClassicHost(window)) {
      return null;
    }

    const shouldFocus = focus ?? false;

    const llmdexRoom = this.createHtmlRoom(this.getLLMdexRoomId(), 'LLMdex', {
      side: true,
      icon: 'microchip',
      focus: shouldFocus,
    });

    if (!llmdexRoom?.el) {
      return llmdexRoom;
    }

    llmdexRoom.reactRoot = ReactDOM.createRoot(llmdexRoom.el);

    // Override requestLeave() to unmount the reactRoot
    llmdexRoom.requestLeave = () => {
      llmdexRoom.reactRoot?.unmount?.();
      return true;
    };

    return llmdexRoom;
  }

  protected override startTimer(): void {
    super.startTimer(LLMdexClassicBootstrapper.scope);
  }

  protected renderLLMdex(dom: ReactDOM.Root): void { // eslint-disable-line class-methods-use-this
    if (!detectClassicHost(window) || !dom) {
      return;
    }

    const { Adapter } = LLMdexClassicBootstrapper as unknown as typeof BootdexClassicBootstrappable;

    LLMdexDomRenderer(dom, {
      store: Adapter.store,
    });
  }

  /**
   * Opens the existing LLMdex tab or creates a new one.
   *
   * @since 1.3.0
   */
  public open(): void {
    if (!detectClassicHost(window)) {
      return;
    }

    const llmdexRoomId = LLMdexClassicBootstrapper.getLLMdexRoomId();

    if (llmdexRoomId in window.app.rooms) {
      return void window.app.focusRoomRight(llmdexRoomId);
    }

    const llmdexRoom = LLMdexClassicBootstrapper.createLLMdexRoom();

    if (!llmdexRoom?.reactRoot) {
      l.error(
        'ReactDOM root hasn\'t been properly initialized by createLLMdexRoom();',
        'something is horribly wrong here!',
        '\n', 'llmdexRoom', '(id)', llmdexRoomId, '(typeof)', wtf(llmdexRoom), '(now)', llmdexRoom,
        '\n', 'reactRoot', '(typeof)', wtf(llmdexRoom?.reactRoot), '(now)', llmdexRoom?.reactRoot,
      );

      return;
    }

    this.renderLLMdex(llmdexRoom.reactRoot);
  }

  public close(): void { // eslint-disable-line class-methods-use-this
    if (!detectClassicHost(window) || !nonEmptyObject(window.app?.rooms)) {
      return;
    }

    const llmdexRoomId = LLMdexClassicBootstrapper.getLLMdexRoomId();

    if (!(llmdexRoomId in window.app.rooms)) {
      return;
    }

    window.app.leaveRoom(llmdexRoomId);
  }

  public destroy(): void { // eslint-disable-line class-methods-use-this
    l.debug('LLMdex destroy called');
  }

  public run(): void {
    if (!detectClassicHost(window)) {
      return;
    }

    this.startTimer();

    l.silly(
      'LLMdex classic bootstrapper was invoked;',
      'determining if there\'s anything to do...',
    );

    // Auto-open the LLMdex tab
    this.open();
    this.endTimer('(bootstrap complete)');
  }
}
