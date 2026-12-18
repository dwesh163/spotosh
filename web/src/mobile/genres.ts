/**
 * A colour per preset (same order as `GENRE_PRESETS`), for the mobile tiles. Two soft light
 * sources over a base, like the blurred artwork card of the reference.
 */
const TONES: Array<[string, string, string]> = [
  ["#0f2a2e", "#2f7d77", "#c9e6d8"], // Top 50 Monde
  ["#1b2447", "#3b5bdb", "#ff8a80"], // Top 50 France
  ["#3a0d12", "#d93a3a", "#ffd0c2"], // Top 50 Suisse
  ["#2a1a10", "#b8742c", "#ffd89a"], // Hip-Hop
  ["#3d0f2a", "#e0528f", "#ffd1e3"], // Pop
  ["#1d1238", "#6b4fd1", "#f0b5ff"], // R&B
  ["#141414", "#55575c", "#d9d4c7"], // Rock
  ["#062a33", "#1597b5", "#a7f3ff"], // Électro
  ["#2e1b06", "#a86a12", "#f6d28b"], // Jazz
  ["#06281f", "#1f9d74", "#d6ffb5"], // Reggaeton
];

export function toneOf(index: number): string {
  const [base, mid, light] = TONES[index % TONES.length] ?? TONES[0] ?? ["#222", "#555", "#ccc"];
  return [
    `radial-gradient(120% 90% at 85% 10%, ${light}cc 0%, transparent 55%)`,
    `radial-gradient(110% 120% at 10% 100%, ${mid} 0%, transparent 65%)`,
    base,
  ].join(", ");
}
