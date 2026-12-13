interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface Pt2 {
  x: number;
  y: number;
}

// True orthographic isometric projection: azimuth 40deg, elevation 30deg
const AZ = (40 * Math.PI) / 180;
const EL = (30 * Math.PI) / 180;
const COS_AZ = Math.cos(AZ);
const SIN_AZ = Math.sin(AZ);
const SIN_EL = Math.sin(EL);
const COS_EL = Math.cos(EL);

const ORIGIN_X = 240;
const ORIGIN_Y = 216;
const SCALE = 1.24;

function iso(x: number, y: number, z = 0): Pt2 {
  const rx = x * COS_AZ - y * SIN_AZ;
  const ry = x * SIN_AZ + y * COS_AZ;
  return {
    x: Number((ORIGIN_X + rx * SCALE).toFixed(2)),
    y: Number((ORIGIN_Y + (ry * SIN_EL - z * COS_EL) * SCALE).toFixed(2)),
  };
}

function pts(coords: Vec3[]): string {
  return coords
    .map((c) => {
      const p = iso(c.x, c.y, c.z);
      return `${p.x},${p.y}`;
    })
    .join(" ");
}

interface BoxColors {
  top: string;
  left: string; // +y face (viewer front-left)
  right: string; // +x face (viewer front-right)
  stroke?: string;
}

function IsoBox({
  x1,
  y1,
  z1,
  x2,
  y2,
  z2,
  colors,
  strokeWidth = 0.75,
}: {
  x1: number;
  y1: number;
  z1: number;
  x2: number;
  y2: number;
  z2: number;
  colors: BoxColors;
  strokeWidth?: number;
}) {
  const stroke = colors.stroke ?? "rgba(15, 28, 56, 0.22)";
  // Visible faces from (+x, +y, +z) camera: Top (z2), Front-Left (+y = y2), Front-Right (+x = x2)
  const topFace: Vec3[] = [
    { x: x1, y: y1, z: z2 },
    { x: x2, y: y1, z: z2 },
    { x: x2, y: y2, z: z2 },
    { x: x1, y: y2, z: z2 },
  ];
  const leftFace: Vec3[] = [
    { x: x1, y: y2, z: z1 },
    { x: x2, y: y2, z: z1 },
    { x: x2, y: y2, z: z2 },
    { x: x1, y: y2, z: z2 },
  ];
  const rightFace: Vec3[] = [
    { x: x2, y: y1, z: z1 },
    { x: x2, y: y2, z: z1 },
    { x: x2, y: y2, z: z2 },
    { x: x2, y: y1, z: z2 },
  ];

  return (
    <g strokeLinejoin="round">
      <polygon points={pts(leftFace)} fill={colors.left} stroke={stroke} strokeWidth={strokeWidth} />
      <polygon
        points={pts(rightFace)}
        fill={colors.right}
        stroke={stroke}
        strokeWidth={strokeWidth}
      />
      <polygon points={pts(topFace)} fill={colors.top} stroke={stroke} strokeWidth={strokeWidth} />
    </g>
  );
}

const SLAB_COLORS: BoxColors = {
  top: "var(--iso-slab-top, #F4EFE4)",
  left: "var(--iso-slab-left, #E5DAC4)",
  right: "var(--iso-slab-right, #D4C5A8)",
  stroke: "rgba(21, 40, 80, 0.16)",
};

const CURB_COLORS: BoxColors = {
  top: "#EFE8DA",
  left: "#DDD1BA",
  right: "#C8B899",
  stroke: "rgba(21, 40, 80, 0.18)",
};

const NAVY_STEEL: BoxColors = {
  top: "#26437D",
  left: "#1A3263",
  right: "#102145",
  stroke: "rgba(255, 255, 255, 0.14)",
};

const GOLD_METAL: BoxColors = {
  top: "#DFBE7F",
  left: "#C9A25F",
  right: "#A37E3F",
  stroke: "rgba(21, 40, 80, 0.24)",
};

const DARK_METAL: BoxColors = {
  top: "#33486B",
  left: "#1E2E4A",
  right: "#121D33",
  stroke: "rgba(255, 255, 255, 0.12)",
};

export function GateIsometricFigure() {
  // Coordinates for optical scan curtains from overhead cameras onto counting line (x=30)
  const cam1Lens = iso(22, -20, 96);
  const cam2Lens = iso(22, 22, 96);
  const lineBack = iso(30, -48, 0.6);
  const lineMid = iso(30, 0, 0.6);
  const lineFront = iso(30, 48, 0.6);

  // Entry dashed reference line (x=14)
  const entryBack = iso(14, -48, 0.5);
  const entryFront = iso(14, 48, 0.5);

  // Barrier arm points (hinged on back island at x=-72, y=-54, z=44, raised clear of gantry)
  const armBase = iso(-72, -54, 44);
  const armTip = iso(-72, 16, 92);
  const armMid1 = iso(-72, -36, 56);
  const armMid2 = iso(-72, -18, 68);
  const armMid3 = iso(-72, 0, 80);

  return (
    <svg
      viewBox="0 48 480 292"
      fill="none"
      role="img"
      aria-label="Isometric technical diagram of overhead AI camera gantry and vehicle counting line"
      className="h-auto w-full select-none"
    >
      <defs>
        <linearGradient id="scanCurtain" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#C9A25F" stopOpacity="0.34" />
          <stop offset="75%" stopColor="#C9A25F" stopOpacity="0.1" />
          <stop offset="100%" stopColor="#C9A25F" stopOpacity="0.02" />
        </linearGradient>
        <linearGradient id="glassTint" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#3B5B99" />
          <stop offset="100%" stopColor="#152850" />
        </linearGradient>
        <filter id="softShadow" x="-15%" y="-15%" width="130%" height="130%">
          <feGaussianBlur stdDeviation="8" />
        </filter>
      </defs>

      {/* 1. Ambient Ground Contact Shadow */}
      <polygon
        points={pts([
          { x: -130, y: -90, z: -22 },
          { x: 130, y: -90, z: -22 },
          { x: 130, y: 90, z: -22 },
          { x: -130, y: 90, z: -22 },
        ])}
        fill="#152850"
        fillOpacity="0.12"
        filter="url(#softShadow)"
      />

      {/* 2. Architectural Plinth Slab */}
      <IsoBox x1={-130} y1={-92} z1={-14} x2={130} y2={92} z2={0} colors={SLAB_COLORS} />

      {/* 3. Recessed Asphalt Roadway (strictly inside slab) */}
      <polygon
        points={pts([
          { x: -124, y: -50, z: 0.2 },
          { x: 124, y: -50, z: 0.2 },
          { x: 124, y: 50, z: 0.2 },
          { x: -124, y: 50, z: 0.2 },
        ])}
        fill="#1F2D46"
        stroke="rgba(21, 40, 80, 0.25)"
        strokeWidth="0.8"
      />

      {/* Crisp road shoulder hairlines */}
      <line
        x1={iso(-124, -46, 0.3).x}
        y1={iso(-124, -46, 0.3).y}
        x2={iso(124, -46, 0.3).x}
        y2={iso(124, -46, 0.3).y}
        stroke="#F4EFE4"
        strokeOpacity="0.32"
        strokeWidth="1.1"
      />
      <line
        x1={iso(-124, 46, 0.3).x}
        y1={iso(-124, 46, 0.3).y}
        x2={iso(124, 46, 0.3).x}
        y2={iso(124, 46, 0.3).y}
        stroke="#F4EFE4"
        strokeOpacity="0.32"
        strokeWidth="1.1"
      />

      {/* Center dashed divider along lane */}
      {[-106, -74, -42, 54, 86].map((segX) => {
        const a = iso(segX, 0, 0.35);
        const b = iso(segX + 18, 0, 0.35);
        return (
          <line
            key={segX}
            x1={a.x}
            y1={a.y}
            x2={b.x}
            y2={b.y}
            stroke="#F4EFE4"
            strokeOpacity="0.28"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        );
      })}

      {/* Directional lane chevron painted on road */}
      <polyline
        points={pts([
          { x: 74, y: -12, z: 0.4 },
          { x: 88, y: 0, z: 0.4 },
          { x: 74, y: 12, z: 0.4 },
        ])}
        stroke="#C9A25F"
        strokeOpacity="0.65"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <polyline
        points={pts([
          { x: 88, y: -12, z: 0.4 },
          { x: 102, y: 0, z: 0.4 },
          { x: 88, y: 12, z: 0.4 },
        ])}
        stroke="#C9A25F"
        strokeOpacity="0.4"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* 4. Virtual Counting Zone on Road Surface */}
      {/* Entry reference line (dashed subtle) */}
      <line
        x1={entryBack.x}
        y1={entryBack.y}
        x2={entryFront.x}
        y2={entryFront.y}
        stroke="#E2D5BC"
        strokeOpacity="0.42"
        strokeWidth="1.25"
        strokeDasharray="4 4"
      />
      {/* Active counting strip highlight */}
      <polygon
        points={pts([
          { x: 14, y: -48, z: 0.4 },
          { x: 30, y: -48, z: 0.4 },
          { x: 30, y: 48, z: 0.4 },
          { x: 14, y: 48, z: 0.4 },
        ])}
        fill="#C9A25F"
        fillOpacity="0.14"
      />
      {/* Solid primary gold counting line */}
      <line
        x1={lineBack.x}
        y1={lineBack.y}
        x2={lineFront.x}
        y2={lineFront.y}
        stroke="#C9A25F"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <circle cx={lineBack.x} cy={lineBack.y} r="3" fill="#C9A25F" />
      <circle cx={lineFront.x} cy={lineFront.y} r="3" fill="#C9A25F" />

      {/* 5. Back Concrete Control Island (y: -84..-54) */}
      <IsoBox x1={-94} y1={-84} z1={0} x2={48} y2={-54} z2={7} colors={CURB_COLORS} />

      {/* 6. Precision Barrier Gate Housing (on back island) */}
      <IsoBox x1={-84} y1={-76} z1={7} x2={-60} y2={-58} z2={52} colors={NAVY_STEEL} />
      {/* Gold crown collar */}
      <IsoBox x1={-85} y1={-77} z1={52} x2={-59} y2={-57} z2={56} colors={GOLD_METAL} />
      {/* Cabinet front service seam + emerald status LED */}
      <line
        x1={iso(-80, -58, 28).x}
        y1={iso(-80, -58, 28).y}
        x2={iso(-64, -58, 28).x}
        y2={iso(-64, -58, 28).y}
        stroke="#C9A25F"
        strokeOpacity="0.45"
        strokeWidth="1"
      />
      <circle cx={iso(-72, -57.5, 45).x} cy={iso(-72, -57.5, 45).y} r="2.2" fill="#10B981" />

      {/* 7. Rear Gantry Column (behind roadway) */}
      <IsoBox x1={18} y1={-78} z1={7} x2={34} y2={-62} z2={11} colors={DARK_METAL} />
      <IsoBox x1={22} y1={-74} z1={11} x2={30} y2={-66} z2={114} colors={NAVY_STEEL} />

      {/* 8. Raised Articulated Barrier Arm (angled cleanly above lane, behind gantry) */}
      <line
        x1={armBase.x}
        y1={armBase.y}
        x2={armTip.x}
        y2={armTip.y}
        stroke="#F4EFE4"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <line
        x1={armBase.x}
        y1={armBase.y}
        x2={armMid1.x}
        y2={armMid1.y}
        stroke="#C9A25F"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <line
        x1={armMid2.x}
        y1={armMid2.y}
        x2={armMid3.x}
        y2={armMid3.y}
        stroke="#C9A25F"
        strokeWidth="5"
        strokeLinecap="round"
      />
      {/* Machined gold pivot hub */}
      <circle cx={armBase.x} cy={armBase.y} r="4.5" fill="#152850" stroke="#C9A25F" strokeWidth="1.8" />

      {/* 9. Multi-Part Precision Isometric Vehicle (crossing into counting zone) */}
      <g>
        {/* Vehicle contact shadow */}
        <polygon
          points={pts([
            { x: -64, y: -23, z: 0.6 },
            { x: 16, y: -23, z: 0.6 },
            { x: 16, y: 23, z: 0.6 },
            { x: -64, y: 23, z: 0.6 },
          ])}
          fill="#0B1324"
          fillOpacity="0.42"
        />

        {/* Subtle detection bounding corners on road around vehicle */}
        <polyline
          points={pts([
            { x: 12, y: -26, z: 0.8 },
            { x: 20, y: -26, z: 0.8 },
            { x: 20, y: -18, z: 0.8 },
          ])}
          stroke="#10B981"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <polyline
          points={pts([
            { x: 12, y: 26, z: 0.8 },
            { x: 20, y: 26, z: 0.8 },
            { x: 20, y: 18, z: 0.8 },
          ])}
          stroke="#10B981"
          strokeWidth="1.6"
          strokeLinecap="round"
        />

        {/* Lower chassis / dark sill */}
        <IsoBox x1={-60} y1={-20} z1={4} x2={14} y2={20} z2={9} colors={DARK_METAL} strokeWidth={0.6} />

        {/* Visible front-left wheels (+y side) */}
        <ellipse cx={iso(-44, 20.5, 6).x} cy={iso(-44, 20.5, 6).y} rx="6.2" ry="7.4" fill="#0E172A" stroke="#33486B" strokeWidth="1.2" />
        <ellipse cx={iso(-44, 20.5, 6).x} cy={iso(-44, 20.5, 6).y} rx="2.4" ry="3" fill="#C9A25F" fillOpacity="0.7" />
        <ellipse cx={iso(-4, 20.5, 6).x} cy={iso(-4, 20.5, 6).y} rx="6.2" ry="7.4" fill="#0E172A" stroke="#33486B" strokeWidth="1.2" />
        <ellipse cx={iso(-4, 20.5, 6).x} cy={iso(-4, 20.5, 6).y} rx="2.4" ry="3" fill="#C9A25F" fillOpacity="0.7" />

        {/* Main sculpted vehicle body (Pearl Ivory / Warm Slate) */}
        <IsoBox
          x1={-62}
          y1={-20}
          z1={9}
          x2={15}
          y2={20}
          z2={20}
          colors={{
            top: "#FFFFFF",
            left: "#E9E3D5",
            right: "#D6CCB8",
            stroke: "rgba(21, 40, 80, 0.22)",
          }}
        />

        {/* Hood accent line */}
        <line
          x1={iso(-4, -17, 20.2).x}
          y1={iso(-4, -17, 20.2).y}
          x2={iso(12, -17, 20.2).x}
          y2={iso(12, -17, 20.2).y}
          stroke="#C9A25F"
          strokeOpacity="0.5"
          strokeWidth="1"
        />

        {/* Front grille & dual LED headlights (+x face) */}
        <polygon
          points={pts([
            { x: 15.2, y: -11, z: 11 },
            { x: 15.2, y: 11, z: 11 },
            { x: 15.2, y: 11, z: 16.5 },
            { x: 15.2, y: -11, z: 16.5 },
          ])}
          fill="#152850"
        />
        <polygon
          points={pts([
            { x: 15.3, y: -18, z: 14 },
            { x: 15.3, y: -12, z: 14 },
            { x: 15.3, y: -12, z: 17.5 },
            { x: 15.3, y: -18, z: 17.5 },
          ])}
          fill="#FDE68A"
        />
        <polygon
          points={pts([
            { x: 15.3, y: 12, z: 14 },
            { x: 15.3, y: 18, z: 14 },
            { x: 15.3, y: 18, z: 17.5 },
            { x: 15.3, y: 12, z: 17.5 },
          ])}
          fill="#FDE68A"
        />

        {/* Sculpted Greenhouse Cabin (sloped windshield + roof + side glass) */}
        {/* Side window (+y) */}
        <polygon
          points={pts([
            { x: -52, y: 18.5, z: 20 },
            { x: -5, y: 18.5, z: 20 },
            { x: -15, y: 16.5, z: 33 },
            { x: -46, y: 16.5, z: 33 },
          ])}
          fill="url(#glassTint)"
          stroke="#E9E3D5"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        {/* Side window pillar */}
        <line
          x1={iso(-29, 18.2, 20).x}
          y1={iso(-29, 18.2, 20).y}
          x2={iso(-30, 16.5, 33).x}
          y2={iso(-30, 16.5, 33).y}
          stroke="#152850"
          strokeWidth="2"
        />
        {/* Sloped Front Windshield (+x) */}
        <polygon
          points={pts([
            { x: -5, y: -18.5, z: 20 },
            { x: -5, y: 18.5, z: 20 },
            { x: -15, y: 16.5, z: 33 },
            { x: -15, y: -16.5, z: 33 },
          ])}
          fill="url(#glassTint)"
          stroke="#FFFFFF"
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
        {/* Subtle specular glint across windshield */}
        <line
          x1={iso(-7, -8, 22).x}
          y1={iso(-7, -8, 22).y}
          x2={iso(-13, 4, 31).x}
          y2={iso(-13, 4, 31).y}
          stroke="#FFFFFF"
          strokeOpacity="0.28"
          strokeWidth="2"
          strokeLinecap="round"
        />
        {/* Roof panel */}
        <polygon
          points={pts([
            { x: -46, y: -16.5, z: 33 },
            { x: -15, y: -16.5, z: 33 },
            { x: -15, y: 16.5, z: 33 },
            { x: -46, y: 16.5, z: 33 },
          ])}
          fill="#FFFFFF"
          stroke="rgba(21, 40, 80, 0.2)"
          strokeWidth="0.9"
          strokeLinejoin="round"
        />
      </g>

      {/* 10. Translucent Optical Scan Curtain (from cameras down to Gold Counting Line) */}
      <polygon
        points={`${cam1Lens.x},${cam1Lens.y} ${lineBack.x},${lineBack.y} ${lineMid.x},${lineMid.y}`}
        fill="url(#scanCurtain)"
      />
      <polygon
        points={`${cam2Lens.x},${cam2Lens.y} ${lineMid.x},${lineMid.y} ${lineFront.x},${lineFront.y}`}
        fill="url(#scanCurtain)"
      />

      {/* 11. Front Concrete Curb Pad & Front Gantry Column (in front of vehicle!) */}
      <IsoBox x1={12} y1={56} z1={0} x2={40} y2={84} z2={7} colors={CURB_COLORS} />
      <IsoBox x1={18} y1={62} z1={7} x2={34} y2={78} z2={11} colors={DARK_METAL} />
      <IsoBox x1={22} y1={66} z1={11} x2={30} y2={74} z2={114} colors={NAVY_STEEL} />

      {/* 12. Overhead Steel Vision Gantry Crossbeam */}
      <IsoBox x1={21} y1={-76} z1={110} x2={31} y2={76} z2={118} colors={NAVY_STEEL} />
      {/* Gold architectural top rail trim along full gantry */}
      <IsoBox x1={22} y1={-76} z1={118} x2={30} y2={76} z2={120.5} colors={GOLD_METAL} strokeWidth={0.5} />

      {/* 13. Dual Industrial AI Vision Cameras mounted under crossbeam */}
      {[-20, 22].map((cy) => (
        <g key={cy}>
          {/* Drop mount stem */}
          <IsoBox x1={24.5} y1={cy - 1.5} z1={103} x2={27.5} y2={cy + 1.5} z2={110} colors={DARK_METAL} />
          {/* Camera aluminum housing */}
          <IsoBox x1={17} y1={cy - 5} z1={93} x2={33} y2={cy + 5} z2={103} colors={NAVY_STEEL} />
          {/* Gold sensor collar band */}
          <IsoBox x1={17} y1={cy - 5.2} z1={93} x2={20} y2={cy + 5.2} z2={103} colors={GOLD_METAL} strokeWidth={0.5} />
          {/* Active status LED on camera side */}
          <circle cx={iso(25, cy + 5.3, 98).x} cy={iso(25, cy + 5.3, 98).y} r="1.8" fill="#10B981" />
        </g>
      ))}
    </svg>
  );
}
