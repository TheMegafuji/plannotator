/**
 * Plan review's sounds for the page's moments (`@plannotator/ui/utils/uiSounds`): a pop when a recording that was
 * being made turns into the player, a tick when an option is chosen, a short pencil when a diagram draws itself, a
 * click when the answers are sent. Recorded sounds made with earshot (no synthesized tone), shipped with the page
 * (`planSounds.data.ts`, nothing loads from another host), played quietly. On by default; the speaker button
 * (`SoundToggle`) turns them off, and the choice is kept in this browser.
 */
import { setUiSoundPlayer, type UiSound } from '@plannotator/ui/utils/uiSounds';
import { SOUND_DATA } from './planSounds.data';

const FILES: Record<UiSound, string> = SOUND_DATA;

/** Loudness under the page: the files sit near -20 LUFS; this keeps them in the background. */
export const SOUND_VOLUME = 0.3;
const STORAGE_KEY = 'plannotator-plan-sounds';
/** The pencil is the longest sound: two diagrams entering at once draw one pencil. */
const DRAW_GAP_MS = 900;

let lastDraw = 0;
const listeners = new Set<(on: boolean) => void>();

export function planSoundsOn(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setPlanSoundsOn(on: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, on ? 'on' : 'off');
  } catch {
    // Kept for this page only.
  }
  for (const listener of listeners) listener(on);
}

export function onPlanSoundsChange(listener: (on: boolean) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function playPlanSound(sound: UiSound): void {
  if (!planSoundsOn() || typeof Audio === 'undefined') return;
  if (sound === 'draw') {
    const now = Date.now();
    if (now - lastDraw < DRAW_GAP_MS) return;
    lastDraw = now;
  }
  // Said on the page too, so a check (or a person's devtools) can hear what played without speakers.
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('plannotator:sound', { detail: sound }));
  const audio = new Audio(FILES[sound]);
  audio.volume = SOUND_VOLUME;
  // A page the person has not touched yet may not play sound: that is fine, it stays quiet.
  void audio.play().catch(() => {});
}

export function installPlanSounds(): void {
  setUiSoundPlayer(playPlanSound);
}
