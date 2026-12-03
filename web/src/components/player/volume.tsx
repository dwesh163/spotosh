"use client";

import { Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

type VolumeControlProps = {
  volume: number;
  muted: boolean;
  onVolumeChange: (value: number) => void;
  onToggleMute: () => void;
};

const SEND_EVERY_MS = 150;
const SETTLE_MS = 400;

export const VolumeControl = ({
  volume,
  muted,
  onVolumeChange,
  onToggleMute,
}: VolumeControlProps) => {
  const [local, setLocal] = useState(volume);
  const dragging = useRef(false);
  const lastSent = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Follow the server (another tab, a reconnect) unless the user's hand is on the slider.
  useEffect(() => {
    if (!dragging.current) setLocal(volume);
  }, [volume]);

  useEffect(() => () => clearTimeout(timer.current), []);

  const handleChange = (value: number) => {
    setLocal(value);
    dragging.current = true;
    clearTimeout(timer.current);
    // Actions run one at a time: sending on every pixel of a drag would queue up dozens.
    const wait = SEND_EVERY_MS - (Date.now() - lastSent.current);
    const send = () => {
      lastSent.current = Date.now();
      onVolumeChange(value);
      timer.current = setTimeout(() => {
        dragging.current = false;
      }, SETTLE_MS);
    };
    if (wait <= 0) send();
    else timer.current = setTimeout(send, wait);
  };

  const shown = muted ? 0 : local;

  return (
    <div className="flex items-center gap-2.5">
      <Button
        variant="icon"
        size="icon-sm"
        onClick={onToggleMute}
        className="shrink-0"
        aria-label={muted ? "Unmute" : "Mute"}
      >
        {shown === 0 ? <VolumeX size={14} /> : <Volume2 size={14} />}
      </Button>
      <input
        type="range"
        min={0}
        max={100}
        step={1}
        value={shown}
        aria-label="Volume"
        onChange={(e) => handleChange(Number(e.target.value))}
        className="range-input"
        style={{
          background: `linear-gradient(to right, var(--color-muted) ${shown}%, var(--color-muted-2) ${shown}%)`,
        }}
      />
    </div>
  );
};
