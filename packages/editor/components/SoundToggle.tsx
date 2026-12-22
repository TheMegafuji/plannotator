/** The speaker in the corner of plan review: turns the page's sounds (planSounds.ts) on or off. */
import React, { useEffect, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { onPlanSoundsChange, planSoundsOn, setPlanSoundsOn } from '../planSounds';

export const SoundToggle: React.FC = () => {
  const [on, setOn] = useState(planSoundsOn);
  useEffect(() => onPlanSoundsChange(setOn), []);
  const label = on ? 'Sounds on: turn off' : 'Sounds off: turn on';
  return (
    <button
      type="button"
      data-plan-sounds={on ? 'on' : 'off'}
      aria-pressed={on}
      aria-label={label}
      title={label}
      onClick={() => setPlanSoundsOn(!on)}
      className="fixed bottom-3 left-3 z-40 flex h-8 w-8 items-center justify-center rounded-full border border-border bg-card/90 text-muted-foreground shadow-sm transition-colors hover:text-foreground"
    >
      {on ? <Volume2 className="h-4 w-4" aria-hidden="true" /> : <VolumeX className="h-4 w-4" aria-hidden="true" />}
    </button>
  );
};
