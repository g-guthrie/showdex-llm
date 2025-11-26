/**
 * @file `LLMdexPreactBootstrapper.ts`
 * @description Bootstrapper for LLMdex tab in Preact-based Showdown client.
 * @since 1.3.0
 */

import { logger } from '@showdex/utils/debug';
import { detectPreactHost } from '@showdex/utils/host';
import { BootdexPreactAdapter } from '../Bootdex/BootdexPreactAdapter';
import { BootdexPreactBootstrappable } from '../Bootdex/BootdexPreactBootstrappable';
import { LLMdexPreactPanel } from './LLMdexPreactPanel';

const l = logger('@showdex/pages/LLMdex/LLMdexPreactBootstrapper');

export class LLMdexPreactBootstrapper extends BootdexPreactBootstrappable {
  public static override readonly scope = l.scope;
  public static override readonly Adapter = BootdexPreactAdapter;

  public readonly roomId = 'llmdex' as Showdown.RoomID;

  protected override startTimer(): void {
    super.startTimer(LLMdexPreactBootstrapper.scope);
  }

  public open(): void {
    if (!detectPreactHost(window) || !this.roomId) {
      return;
    }

    // Don't auto-focus the LLMdex tab - let user navigate to it
    const shouldFocus = false;

    // If room already exists, optionally focus it
    if (window.PS.rooms[this.roomId]) {
      if (window.PS.room?.id !== this.roomId && shouldFocus) {
        window.PS.focusRoom(this.roomId);
      }
      return;
    }

    // Join the room with same options as Hellodex
    window.PS.join(this.roomId, {
      noURL: true,
      autofocus: shouldFocus,
      autoclosePopups: false,
    });

    // If not auto-focusing, focus the rooms tab
    if (!shouldFocus) {
      window.PS.focusRoom('rooms' as Showdown.RoomID);
    }
  }

  public close(): void {
    if (!detectPreactHost(window) || !this.roomId) {
      return;
    }

    window.PS.leave(this.roomId);
  }

  public destroy(): void { // eslint-disable-line class-methods-use-this
    l.debug('LLMdex destroy called');
  }

  public run(): void {
    this.startTimer();

    if (!detectPreactHost(window)) {
      return void this.endTimer('(bad preact)', window.__SHOWDEX_HOST);
    }

    l.silly(
      'LLMdex Preact bootstrapper was invoked;',
      'determining if there\'s anything to do...',
    );

    l.debug('Adding the LLMdexPreactPanel to the PS.roomTypes...');
    window.PS.addRoomType(LLMdexPreactPanel);

    // Auto-open the LLMdex tab (like Hellodex does)
    l.debug('Attempting to open the LLMdex w/ roomId', this.roomId);
    this.open();

    this.endTimer('(llmdex enabled)');
  }
}
