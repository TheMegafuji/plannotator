/**
 * Short sounds a host may give the page's actions (plan review does: `packages/editor/planSounds.ts`). The ui
 * package names the moments; the host owns the files, the volume and the switch to turn them off. Without a host,
 * `playUiSound` does nothing.
 *
 * - `ready`: a `Shows:` recording that was being generated is now the player.
 * - `pick`: an option was chosen in a question.
 * - `draw`: a diagram starts drawing itself.
 * - `send`: the answers or the decision were sent.
 */
export type UiSound = 'ready' | 'pick' | 'draw' | 'send';

let player: ((sound: UiSound) => void) | null = null;

/** Register (or, with null, remove) the host's player. */
export function setUiSoundPlayer(next: ((sound: UiSound) => void) | null): void {
  player = next;
}

/** Play a moment's sound, if the host has one and the person has not turned sounds off. Never throws. */
export function playUiSound(sound: UiSound): void {
  try {
    player?.(sound);
  } catch {
    // A sound never gets in the way.
  }
}
