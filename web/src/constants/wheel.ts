import type { WheelSegment } from "@/types/music";

// Deezer radio IDs (GET /radio/{id}/tracks), genres and moods alternating around the wheel.
// Checked by hand: some radios Deezer still lists (e.g. "Hits", "Roadtrip") return no tracks.
export const WHEEL_SEGMENTS: WheelSegment[] = [
  { label: "Pop", radioId: 42062 },
  { label: "Chill", radioId: 39031 },
  { label: "Rap FR", radioId: 39021 },
  { label: "Feel good", radioId: 39041 },
  { label: "Rock", radioId: 42182 },
  { label: "Années 80", radioId: 38305 },
  { label: "Électro", radioId: 42102 },
  { label: "Sad songs", radioId: 39051 },
  { label: "R&B", radioId: 42382 },
  { label: "Indie", radioId: 42242 },
  { label: "Jazz", radioId: 42482 },
  { label: "Funk", radioId: 42402 },
];
