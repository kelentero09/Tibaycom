/**
 * Decorative hero drawing: the front elevation of a two-storey Filipino house (wide eaves, capiz-style sliding
 * windows over a ventanilla band), drafted like a blueprint with dimension lines. Purely ornamental.
 */
export function BlueprintHouse({ className }: { className?: string }) {
  const line = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinejoin: 'round', strokeLinecap: 'round' } as const;
  const thin = { ...line, strokeWidth: 0.8, opacity: 0.55 } as const;
  const dim = { fill: 'none', stroke: 'var(--color-brand)', strokeWidth: 1, strokeLinecap: 'round' } as const;
  const label = { fill: 'var(--color-brand)', fontFamily: 'var(--font-display)', fontSize: 12, fontWeight: 600, letterSpacing: '0.12em' } as const;
  const upperWindows = [128, 225, 322];
  return (
    <svg viewBox="0 0 520 410" className={className} aria-hidden focusable="false">
      {/* ground */}
      <path d="M16 330H504" {...line} />
      <path d="M30 330l-10 12M60 330l-10 12M90 330l-10 12M430 330l-10 12M460 330l-10 12M490 330l-10 12" {...thin} />

      {/* coconut palm */}
      <path d="M58 330C56 290 60 250 70 214" {...line} />
      <path d="M70 214C52 200 34 200 20 210M70 214C56 194 44 184 28 182M70 214C68 192 74 178 86 166M70 214C84 198 100 194 114 200M70 214C88 208 102 214 110 226" {...line} />

      {/* roof with wide eaves */}
      <path d="M92 142L260 62L428 142Z" {...line} />
      <path d="M118 142L260 76L402 142" {...thin} />
      <path d="M260 62V48" {...line} />

      {/* upper floor */}
      <path d="M110 142H410V232H110Z" {...line} />
      {upperWindows.map((x) => (
        <g key={x}>
          <rect x={x} y={160} width={70} height={48} {...line} />
          <path d={`M${x + 17.5} 160v48M${x + 35} 160v48M${x + 52.5} 160v48M${x} 176h70M${x} 192h70`} {...thin} />
          {/* ventanilla balusters */}
          <rect x={x} y={212} width={70} height={12} {...thin} />
          <path d={`M${x + 10} 212v12M${x + 20} 212v12M${x + 30} 212v12M${x + 40} 212v12M${x + 50} 212v12M${x + 60} 212v12`} {...thin} />
        </g>
      ))}

      {/* ground floor */}
      <path d="M124 232V330M396 232V330" {...line} />
      <rect x={238} y={258} width={44} height={72} {...line} />
      <path d="M260 258v72" {...thin} />
      <circle cx={254} cy={296} r={1.6} fill="currentColor" />
      {[150, 312].map((x) => (
        <g key={x}>
          <rect x={x} y={256} width={58} height={44} {...line} />
          <path d={`M${x + 29} 256v44M${x} 278h58`} {...thin} />
        </g>
      ))}
      <path d="M226 330h68M232 336h56" {...thin} />

      {/* dimension lines */}
      <path d="M110 362H410M110 354v16M410 354v16M106 366l8-8M406 366l8-8" {...dim} />
      <text x={260} y={384} textAnchor="middle" {...label}>
        10.00 M
      </text>
      <path d="M452 142V330M444 142h16M444 330h16M448 146l8-8M448 334l8-8" {...dim} />
      <text x={470} y={240} textAnchor="middle" transform="rotate(90 470 240)" {...label}>
        6.40 M
      </text>
      <path d="M452 62V142M444 62h16M448 66l8-8" {...dim} />

      {/* level marker */}
      <path d="M400 330l7-10h-14z" fill="var(--color-brand)" />
      <text x={350} y={322} {...label} fontSize={10}>
        FFL ±0.00
      </text>
    </svg>
  );
}
