import type { ReactNode } from 'react';

/** Hand-drawn scenery for the strip above the chat (T120, 시안 talk-3 B안). One drawing per script topic; colours come from tokens.css. */
const C = {
  ink: 'var(--color-ink)',
  sky: 'var(--color-sky)',
  skyTint: 'var(--color-sky-tint)',
  blush: 'var(--color-blush)',
  coralTint: 'var(--color-blush-tint)',
  butter: 'var(--color-butter)',
  sunTint: 'var(--color-butter-tint)',
  bgSky: 'var(--color-bg-sky)',
  wood: 'var(--color-wood)',
  woodLight: 'var(--color-wood-light)',
  lav: 'var(--color-blush)',
  lavTint: 'var(--color-blush-tint)',
  road: 'var(--color-road)',
  white: 'var(--color-surface)',
} as const;

const STROKE = { stroke: C.ink, strokeWidth: 2.5, strokeLinejoin: 'round', strokeLinecap: 'round' } as const;

function Park() {
  return (
    <>
      <rect width="390" height="96" fill={C.bgSky} />
      <circle cx="286" cy="28" r="15" fill={C.butter} />
      <g fill="none" strokeWidth="9" strokeLinecap="round" transform="translate(50 0)">
        <path d="M34 80A70 70 0 0 1 174 80" stroke={C.blush} />
        <path d="M43 80A61 61 0 0 1 165 80" stroke={C.butter} />
        <path d="M52 80A52 52 0 0 1 156 80" stroke={C.sky} />
      </g>
      <path d="M0 74Q110 50 230 72T390 66V96H0Z" fill={C.skyTint} />
      <path d="M0 88Q140 66 280 86T390 80V96H0Z" fill={C.sky} />
      <rect x="246" y="48" width="8" height="30" rx="3" fill={C.wood} />
      <circle cx="250" cy="42" r="16" fill={C.sky} />
      <g fill={C.white}>
        <ellipse cx="176" cy="18" rx="20" ry="8" />
        <ellipse cx="190" cy="13" rx="12" ry="8" />
      </g>
    </>
  );
}

function Shop() {
  return (
    <>
      <rect width="390" height="96" fill={C.coralTint} />
      <rect width="390" height="28" fill={C.white} />
      <g fill={C.blush}>
        {[0, 97, 194, 291].map((x) => (
          <rect key={x} x={x} y="0" width="48" height="28" />
        ))}
      </g>
      <path d="M0 28q24 14 48.7 0q24 14 48.7 0q24 14 48.7 0q24 14 48.7 0q24 14 48.7 0q24 14 48.7 0q24 14 48.7 0q24 14 48.7 0Z" fill={C.white} />
      <rect y="70" width="390" height="26" fill={C.wood} />
      <rect y="66" width="390" height="6" fill={C.woodLight} />
      <g fill={C.blush} {...STROKE} strokeWidth="2" transform="translate(-50 0)">
        <circle cx="232" cy="56" r="10" />
        <circle cx="256" cy="58" r="10" />
        <circle cx="280" cy="56" r="10" />
      </g>
      <path d="M262 64q10-22 26-8q-4 15-26 8z" fill={C.butter} {...STROKE} strokeWidth="2" />
    </>
  );
}

function Weather() {
  return (
    <>
      <rect width="390" height="96" fill={C.bgSky} />
      <g transform="translate(50 0)"><circle cx="90" cy="38" r="18" fill={C.butter} />
      <g stroke={C.butter} strokeWidth="4" strokeLinecap="round">
        <path d="M90 8v8M90 60v8M60 38h8M112 38h8M69 17l6 6M105 53l6 6M111 17l-6 6M75 53l-6 6" />
      </g></g>
      <g fill={C.white} {...STROKE} strokeWidth="2">
        <ellipse cx="270" cy="38" rx="42" ry="18" />
        <ellipse cx="300" cy="30" rx="26" ry="16" />
      </g>
      <g stroke={C.sky} strokeWidth="4" strokeLinecap="round">
        <path d="M250 62v10M270 66v10M290 62v10" />
      </g>
      <path d="M0 84Q120 70 240 84T390 80V96H0Z" fill={C.skyTint} />
    </>
  );
}

function Road() {
  return (
    <>
      <rect width="390" height="96" fill={C.bgSky} />
      <g {...STROKE} strokeWidth="2">
        <rect x="82" y="22" width="40" height="52" rx="4" fill={C.coralTint} />
        <rect x="126" y="36" width="26" height="38" rx="4" fill={C.sunTint} />
        <rect x="262" y="26" width="44" height="48" rx="4" fill={C.skyTint} />
      </g>
      <rect y="70" width="390" height="26" fill={C.road} />
      <path d="M0 83H390" stroke={C.white} strokeWidth="3" strokeDasharray="14 12" />
      <rect x="190" y="30" width="5" height="42" rx="2" fill={C.ink} />
      <path d="M195 34h44l9 8-9 8h-44z" fill={C.sky} {...STROKE} strokeWidth="2" />
      <path d="M190 54h-36l-9 8 9 8h36z" fill={C.blush} {...STROKE} strokeWidth="2" />
    </>
  );
}

function Hobby() {
  return (
    <>
      <rect width="390" height="96" fill={C.sunTint} />
      <path d="M0 76Q130 58 260 76T390 70V96H0Z" fill={C.skyTint} />
      <circle cx="112" cy="58" r="20" fill={C.blush} {...STROKE} />
      <path d="M94 50q18 8 36 0M94 66q18-8 36 0" fill="none" {...STROKE} strokeWidth="2" />
      <g {...STROKE} strokeWidth="2">
        <rect x="170" y="38" width="46" height="34" rx="4" fill={C.white} />
        <path d="M193 38v34" />
      </g>
      <g {...STROKE} strokeWidth="2">
        <rect x="246" y="52" width="60" height="20" rx="10" fill={C.sky} />
        <circle cx="266" cy="40" r="10" fill={C.butter} />
      </g>
    </>
  );
}

function Hospital() {
  return (
    <>
      <rect width="390" height="96" fill={C.skyTint} />
      <rect y="76" width="390" height="20" fill={C.white} />
      <g {...STROKE} strokeWidth="2">
        <rect x="130" y="22" width="130" height="54" rx="6" fill={C.white} />
        <rect x="177" y="8" width="36" height="16" rx="4" fill={C.blush} />
        <rect x="176" y="46" width="38" height="30" rx="4" fill={C.sunTint} />
      </g>
      <path d="M195 21q-9-5-9-10a4.5 4.5 0 0 1 9-1a4.5 4.5 0 0 1 9 1q0 5-9 10z" fill={C.white} />
      <g fill={C.sky} {...STROKE} strokeWidth="2">
        <rect x="146" y="34" width="20" height="16" rx="3" />
        <rect x="224" y="34" width="20" height="16" rx="3" />
      </g>
    </>
  );
}

function Library() {
  return (
    <>
      <rect width="390" height="96" fill={C.sunTint} />
      <rect y="78" width="390" height="18" fill={C.wood} />
      <g {...STROKE} strokeWidth="2">
        <rect x="40" y="18" width="310" height="60" rx="4" fill={C.woodLight} />
        <path d="M40 48H350" />
      </g>
      <g {...STROKE} strokeWidth="2">
        {[
          [58, C.blush], [78, C.sky], [98, C.blush], [118, C.butter], [220, C.sky], [240, C.blush], [260, C.sky], [280, C.butter], [300, C.sky],
        ].map(([x, f]) => (
          <rect key={String(x)} x={Number(x)} y="22" width="16" height="26" rx="2" fill={String(f)} />
        ))}
        {[
          [70, C.butter], [90, C.blush], [110, C.sky], [150, C.butter], [250, C.blush], [270, C.sky], [310, C.blush],
        ].map(([x, f]) => (
          <rect key={String(x)} x={Number(x)} y="52" width="16" height="24" rx="2" fill={String(f)} />
        ))}
      </g>
    </>
  );
}

function Restaurant() {
  return (
    <>
      <rect width="390" height="96" fill={C.coralTint} />
      <g fill={C.white} {...STROKE} strokeWidth="2">
        <circle cx="60" cy="28" r="14" />
        <circle cx="330" cy="28" r="14" />
      </g>
      <rect y="68" width="390" height="28" fill={C.wood} />
      <rect y="64" width="390" height="6" fill={C.woodLight} />
      <g {...STROKE} strokeWidth="2">
        <ellipse cx="195" cy="62" rx="50" ry="10" fill={C.white} />
        <path d="M160 58q35-34 70 0z" fill={C.butter} />
        <circle cx="195" cy="26" r="4" fill={C.blush} />
      </g>
      <g fill="none" {...STROKE} strokeWidth="2">
        <path d="M110 44v22M104 44v8q0 4 6 4t6-4v-8" />
        <rect x="276" y="40" width="9" height="20" rx="2" fill={C.white} />
        <path d="M280 60v8" />
      </g>
    </>
  );
}

function Airport() {
  return (
    <>
      <rect width="390" height="96" fill={C.bgSky} />
      <g fill={C.white}>
        <ellipse cx="70" cy="24" rx="26" ry="9" />
        <ellipse cx="320" cy="34" rx="30" ry="9" />
      </g>
      <rect y="74" width="390" height="22" fill={C.road} />
      <path d="M0 85H390" stroke={C.white} strokeWidth="3" strokeDasharray="16 12" />
      <g transform="translate(110 28) rotate(-8 80 20)" {...STROKE} strokeWidth="2">
        <path d="M20 22L8 -4h16l14 26z" fill={C.blush} />
        <path d="M10 22q0-12 20-12h90q30 0 46 12q-10 10-46 10H30q-20 0-20-10z" fill={C.white} />
        <path d="M60 20L52 2h14l14 18zM60 26L52 46h14l14-20z" fill={C.sky} />
        <circle cx="110" cy="20" r="3" fill={C.ink} strokeWidth="0" />
        <circle cx="125" cy="20" r="3" fill={C.ink} strokeWidth="0" />
        <circle cx="140" cy="20" r="3" fill={C.ink} strokeWidth="0" />
      </g>
    </>
  );
}

function Space() {
  return (
    <>
      <rect width="390" height="96" fill={C.ink} />
      <g fill={C.white}>
        {[[30, 16], [90, 60], [150, 22], [230, 70], [300, 14], [360, 52], [60, 38], [270, 40]].map(([x, y]) => (
          <circle key={`${String(x)}-${String(y)}`} cx={Number(x)} cy={Number(y)} r="2" />
        ))}
      </g>
      <circle cx="316" cy="46" r="22" fill={C.blush} />
      <ellipse cx="316" cy="46" rx="36" ry="8" fill="none" stroke={C.butter} strokeWidth="4" />
      <g transform="translate(150 12) rotate(35 30 36)" {...STROKE} stroke={C.white} strokeWidth="2">
        <path d="M30 0q16 18 12 50H18Q14 18 30 0z" fill={C.lavTint} />
        <circle cx="30" cy="24" r="6" fill={C.sky} />
        <path d="M18 40l-10 14 10-2zM42 40l10 14-10-2z" fill={C.blush} />
        <path d="M24 52q6 18 12 0z" fill={C.butter} />
      </g>
    </>
  );
}

function Camping() {
  return (
    <>
      <rect width="390" height="96" fill={C.ink} />
      <g fill={C.white}>
        {[[40, 14], [110, 30], [200, 12], [270, 26], [350, 16], [320, 50]].map(([x, y]) => (
          <circle key={`${String(x)}-${String(y)}`} cx={Number(x)} cy={Number(y)} r="2" />
        ))}
      </g>
      <circle cx="330" cy="26" r="12" fill={C.sunTint} />
      <path d="M0 78Q130 62 260 78T390 74V96H0Z" fill={C.sky} />
      <path d="M96 78L146 30l50 48z" fill={C.blush} {...STROKE} stroke={C.sunTint} strokeWidth="2" />
      <path d="M146 78l-12-22h24z" fill={C.ink} />
      <g transform="translate(250 0)">
        <path d="M0 78q6-18 12 0z" fill={C.butter} />
        <path d="M-6 80h24M-4 84l20-6M16 84l-20-6" stroke={C.wood} strokeWidth="3" strokeLinecap="round" />
      </g>
    </>
  );
}

function Night() {
  return (
    <>
      <rect width="390" height="96" fill={C.lavTint} />
      <path d="M96 20a26 26 0 1 0 28 38a20 20 0 0 1-28-38z" fill={C.butter} {...STROKE} strokeWidth="2" />
      <g fill={C.butter}>
        <circle cx="180" cy="22" r="3" />
        <circle cx="230" cy="48" r="3" />
        <circle cx="300" cy="20" r="4" />
        <circle cx="340" cy="52" r="3" />
      </g>
      <g fill={C.white}>
        <ellipse cx="250" cy="30" rx="26" ry="10" />
        <ellipse cx="270" cy="24" rx="16" ry="9" />
      </g>
      <path d="M0 80Q130 64 260 80T390 76V96H0Z" fill={C.lav} />
    </>
  );
}

function Museum() {
  return (
    <>
      <rect width="390" height="96" fill={C.sunTint} />
      <rect y="80" width="390" height="16" fill={C.woodLight} />
      <g {...STROKE} strokeWidth="2">
        <path d="M110 30L195 8l85 22z" fill={C.blush} />
        <rect x="116" y="30" width="158" height="10" rx="2" fill={C.white} />
        {[130, 164, 198, 232].map((x) => (
          <rect key={x} x={x} y="40" width="14" height="40" rx="2" fill={C.white} />
        ))}
        <rect x="108" y="78" width="174" height="6" rx="2" fill={C.white} />
      </g>
    </>
  );
}

function Science() {
  return (
    <>
      <rect width="390" height="96" fill={C.skyTint} />
      <rect y="76" width="390" height="20" fill={C.white} />
      <g {...STROKE} strokeWidth="2">
        <path d="M150 20h28M156 20v18L136 72q-4 8 6 8h46q10 0 6-8L174 38V20" fill={C.white} />
        <path d="M144 62h40l4 10q4 8-6 8h-40q-10 0-6-8z" fill={C.sky} />
        <path d="M240 44h24v34h-24z" fill={C.butter} />
        <path d="M240 44q12-10 24 0" fill={C.white} />
      </g>
      <g fill={C.white} {...STROKE} strokeWidth="1.5">
        <circle cx="166" cy="52" r="3" />
        <circle cx="172" cy="42" r="2.5" />
        <circle cx="304" cy="30" r="5" />
      </g>
    </>
  );
}

function Sports() {
  return (
    <>
      <rect width="390" height="96" fill={C.bgSky} />
      <path d="M0 70Q130 56 260 70T390 66V96H0Z" fill={C.sky} />
      <path d="M0 86H390" stroke={C.white} strokeWidth="3" strokeDasharray="16 12" />
      <circle cx="80" cy="30" r="14" fill={C.butter} />
      <g {...STROKE} strokeWidth="2">
        <circle cx="200" cy="56" r="18" fill={C.white} />
        <path d="M200 46l8 6-3 10h-10l-3-10z" fill={C.ink} />
      </g>
      <g {...STROKE} strokeWidth="2" transform="translate(-6 0)">
        <rect x="310" y="22" width="4" height="52" rx="2" fill={C.ink} />
        <path d="M314 24h30l-8 10 8 10h-30z" fill={C.blush} />
      </g>
    </>
  );
}

function Hotel() {
  return (
    <>
      <rect width="390" height="96" fill={C.lavTint} />
      <rect y="78" width="390" height="18" fill={C.woodLight} />
      <g {...STROKE} strokeWidth="2">
        <rect x="60" y="20" width="100" height="60" rx="6" fill={C.white} />
        {[72, 98, 124].map((x) => (
          <rect key={`a${String(x)}`} x={x} y="28" width="18" height="14" rx="3" fill={C.sunTint} />
        ))}
        {[72, 124].map((x) => (
          <rect key={`b${String(x)}`} x={x} y="48" width="18" height="14" rx="3" fill={C.sunTint} />
        ))}
        <rect x="100" y="52" width="16" height="28" rx="4" fill={C.blush} />
        <rect x="210" y="46" width="120" height="14" rx="6" fill={C.blush} />
        <rect x="210" y="34" width="36" height="14" rx="6" fill={C.white} />
        <path d="M210 60v18M330 60v18" />
      </g>
      <g fill={C.butter} {...STROKE} strokeWidth="2">
        <circle cx="270" cy="22" r="6" />
        <path d="M268 28h4v8h-4z" />
      </g>
    </>
  );
}

function Kitchen() {
  return (
    <>
      <rect width="390" height="96" fill={C.sunTint} />
      <rect y="70" width="390" height="26" fill={C.wood} />
      <rect y="66" width="390" height="6" fill={C.woodLight} />
      <g {...STROKE} strokeWidth="2">
        <rect x="70" y="28" width="80" height="38" rx="6" fill={C.white} />
        <rect x="80" y="36" width="44" height="22" rx="4" fill={C.coralTint} />
        <circle cx="136" cy="42" r="4" fill={C.sky} />
        <circle cx="136" cy="54" r="4" fill={C.butter} />
        <path d="M230 66v-18h50v18z" fill={C.sky} />
        <path d="M226 48h58" />
        <path d="M242 48q-4-10 3-12M258 48q-4-10 3-12" fill="none" />
        <circle cx="330" cy="56" r="10" fill={C.blush} />
        <path d="M330 46q2-6 8-6" fill="none" />
      </g>
    </>
  );
}

function Winter() {
  return (
    <>
      <rect width="390" height="96" fill={C.bgSky} />
      <g fill={C.white}>
        <circle cx="60" cy="22" r="3" />
        <circle cx="130" cy="40" r="3" />
        <circle cx="210" cy="16" r="4" />
        <circle cx="330" cy="30" r="3" />
        <circle cx="290" cy="56" r="3" />
      </g>
      <path d="M0 76Q110 56 230 74T390 68V96H0Z" fill={C.white} />
      <g {...STROKE} strokeWidth="2">
        <circle cx="200" cy="66" r="14" fill={C.white} />
        <circle cx="200" cy="42" r="10" fill={C.white} />
        <path d="M190 34h20v-4h-20z" fill={C.blush} />
        <path d="M200 42l9 2" stroke={C.blush} fill="none" />
      </g>
      <g fill={C.ink}>
        <circle cx="196" cy="40" r="1.6" />
        <circle cx="205" cy="40" r="1.6" />
      </g>
      <path d="M286 78l14-30l14 30z" fill={C.sky} {...STROKE} strokeWidth="2" />
    </>
  );
}

function Street() {
  return (
    <>
      <rect width="390" height="96" fill={C.bgSky} />
      <rect y="78" width="390" height="18" fill={C.road} />
      <path d="M0 87H390" stroke={C.white} strokeWidth="3" strokeDasharray="14 12" />
      <g {...STROKE} strokeWidth="2">
        <rect x="40" y="30" width="70" height="48" rx="4" fill={C.coralTint} />
        <rect x="120" y="42" width="60" height="36" rx="4" fill={C.skyTint} />
        <rect x="290" y="26" width="64" height="52" rx="4" fill={C.sunTint} />
        <path d="M232 78V30" />
        <rect x="222" y="14" width="20" height="30" rx="6" fill={C.white} />
      </g>
      <g>
        <circle cx="232" cy="22" r="4" fill={C.blush} />
        <circle cx="232" cy="36" r="4" fill={C.sky} />
      </g>
    </>
  );
}

function Island() {
  return (
    <>
      <rect width="390" height="96" fill={C.bgSky} />
      <circle cx="310" cy="30" r="12" fill={C.butter} />
      <path d="M0 70Q50 62 100 70T200 70T300 70T390 70V96H0Z" fill={C.sky} />
      <path d="M0 82Q50 74 100 82T200 82T300 82T390 82V96H0Z" fill="var(--color-ink)" />
      <path d="M120 74Q195 40 270 74Z" fill={C.sunTint} {...STROKE} strokeWidth="2" />
      <g transform="translate(0 16)">
        <path d="M196 58Q192 40 198 28" fill="none" {...STROKE} stroke={C.wood} />
        <g fill={C.sky} {...STROKE} strokeWidth="2">
          <path d="M198 28q-16-10-26-2q12 0 26 2z" />
          <path d="M198 28q16-10 26-2q-12 0-26 2z" />
          <path d="M198 28q-2-14 6-18q0 10-6 18z" />
        </g>
      </g>
    </>
  );
}

const SCENES: Readonly<Record<string, () => ReactNode>> = {
  greeting: Park,
  greetings: Park,
  body: Park,
  shopping: Shop,
  weather: Weather,
  directions: Road,
  hobbies: Hobby,
  hospital: Hospital,
  library: Library,
  restaurant: Restaurant,
  airport: Airport,
  space: Space,
  camping: Camping,
  night: Night,
  museum: Museum,
  science: Science,
  sports: Sports,
  hotel: Hotel,
  kitchen: Kitchen,
  baking: Kitchen,
  winter: Winter,
  street: Street,
  island: Island,
  // No drawing of their own: a close existing one.
  pets: Park,
  garden: Park,
  art: Museum,
  actions: Park,
  bike: Road,
};

/** Decorative: the scene's meaning is already in the title and the lines. */
export function SceneStrip({ topic }: { topic: string }) {
  const Draw = SCENES[topic] ?? Park;
  return (
    <svg className="talk-scene" data-testid="talk-scene" data-topic={topic} viewBox="0 0 390 96" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
      <Draw />
    </svg>
  );
}
