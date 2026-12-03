/** Deterministic generated avatar: gradient background + initials. No remote images. */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function initials(name: string): string {
  const all = name.replace(/[^A-Za-z0-9 _]/g, " ").split(/[\s_]+/).filter(Boolean);
  const words = all.filter((w) => !/^\d+$/.test(w));
  const parts = words.length > 0 ? words : all;
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return (parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase();
}

export function Avatar({ seed, name, size = 40 }: { seed: string; name: string; size?: number }) {
  const h = hash(seed);
  const hue1 = h % 360;
  const hue2 = (hue1 + 40 + ((h >> 9) % 80)) % 360;
  const id = `g${h.toString(36)}`;
  const shape = (h >> 4) % 3;
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" className="shrink-0 rounded-full" role="img" aria-label={`${name} avatar`}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={`hsl(${hue1} 75% 55%)`} />
          <stop offset="1" stopColor={`hsl(${hue2} 70% 35%)`} />
        </linearGradient>
      </defs>
      <rect width="40" height="40" fill={`url(#${id})`} />
      {shape === 0 && <circle cx="34" cy="6" r="12" fill="white" opacity="0.12" />}
      {shape === 1 && <rect x="-6" y="26" width="52" height="20" transform="rotate(-12 20 36)" fill="black" opacity="0.15" />}
      {shape === 2 && <circle cx="4" cy="36" r="14" fill="white" opacity="0.1" />}
      <text x="20" y="25" textAnchor="middle" fontSize="14" fontWeight="700" fill="white" fontFamily="system-ui, sans-serif">
        {initials(name)}
      </text>
    </svg>
  );
}

export function TokenIcon({ symbol, color, size = 36 }: { symbol: string; color: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" className="shrink-0" role="img" aria-label={`${symbol} icon`}>
      <circle cx="20" cy="20" r="20" fill={color} opacity="0.18" />
      <circle cx="20" cy="20" r="15" fill="none" stroke={color} strokeWidth="2" />
      <text x="20" y="24.5" textAnchor="middle" fontSize={symbol.length > 2 ? 11 : 13} fontWeight="800" fill={color} fontFamily="system-ui, sans-serif">
        {symbol.slice(0, 3)}
      </text>
    </svg>
  );
}
