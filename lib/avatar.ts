function hashString(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

const SKIN_TONES = ["#f7c948", "#e8b06a", "#cf9065", "#a97350", "#f2d06b"];
const SHIRT_TONES = [
  "#5b8cff",
  "#8b5cf6",
  "#22c55e",
  "#f97316",
  "#06b6d4",
  "#ec4899",
];
const HAIR_TONES = ["#2f2a3b", "#4b3621", "#1f2937", "#7c3f00", "#3a2e5c"];

/**
 * Gera um avatar "blocky" determinístico (SVG) para contas sem miniatura
 * ou para o modo demonstração. Assim nunca aparece um quadrado vazio.
 */
export function pixelAvatar(seed: string | number, size = 160): string {
  const key = String(seed);
  const hash = hashString(key);
  const hue = hash % 360;
  const hueB = (hue + 42 + (hash % 90)) % 360;

  const skin = SKIN_TONES[hash % SKIN_TONES.length];
  const shirt = SHIRT_TONES[(hash >>> 3) % SHIRT_TONES.length];
  const hair = HAIR_TONES[(hash >>> 5) % HAIR_TONES.length];
  const hasCap = (hash >>> 7) % 3 === 0;
  const smile = (hash >>> 9) % 2 === 0;

  const background = `
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="hsl(${hue} 78% 62%)" />
        <stop offset="1" stop-color="hsl(${hueB} 74% 46%)" />
      </linearGradient>
      <radialGradient id="glow" cx="0.28" cy="0.18" r="0.9">
        <stop offset="0" stop-color="#ffffff" stop-opacity="0.38" />
        <stop offset="1" stop-color="#ffffff" stop-opacity="0" />
      </radialGradient>
    </defs>
    <rect width="160" height="160" fill="url(#bg)" />
    <rect width="160" height="160" fill="url(#glow)" />
    <g fill="#0b0d15" opacity="0.1">
      <circle cx="18" cy="26" r="3" />
      <circle cx="140" cy="34" r="4" />
      <circle cx="126" cy="132" r="3" />
      <circle cx="30" cy="128" r="4" />
      <path d="M0 118 160 42v14L0 132Z" />
    </g>
  `;

  const character = `
    <g stroke="#0b0d15" stroke-opacity="0.18" stroke-width="2.4">
      <rect x="36" y="96" width="88" height="52" rx="15" fill="${shirt}" />
      <rect x="50" y="34" width="60" height="62" rx="18" fill="${skin}" />
      <rect x="46" y="16" width="68" height="26" rx="12" fill="${hasCap ? shirt : hair}" />
      ${
        hasCap
          ? '<rect x="40" y="32" width="60" height="7" rx="3.5" fill="#0b0d15" opacity="0.28" stroke="none" />'
          : ""
      }
      <rect x="63" y="60" width="9" height="12" rx="3" fill="#141726" stroke="none" />
      <rect x="88" y="60" width="9" height="12" rx="3" fill="#141726" stroke="none" />
      ${
        smile
          ? '<path d="M70 81c6 5 14 5 20 0" fill="none" stroke="#141726" stroke-width="4" stroke-linecap="round" stroke-opacity="0.8" />'
          : '<rect x="74" y="80" width="12" height="4" rx="2" fill="#141726" stroke="none" opacity="0.8" />'
      }
    </g>
    <rect x="36" y="122" width="88" height="10" fill="#0b0d15" opacity="0.12" />
  `;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" width="${size}" height="${size}">${background}${character}</svg>`;

  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
