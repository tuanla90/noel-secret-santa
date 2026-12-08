export function ChibiHeroScene() {
  return (
    <svg
      viewBox="0 0 560 320"
      className="w-full h-auto block"
      role="img"
      aria-label="Minh họa chibi Giáng Sinh với cây thông, người tuyết và Ông già Noel"
    >
      {/* Soft snow mound */}
      <ellipse cx="280" cy="292" rx="235" ry="26" fill="#FDEEEF" />
      <ellipse cx="280" cy="288" rx="195" ry="18" fill="#F4FAFC" />

      {/* Background pine trees */}
      <g fill="#1B7D63">
        <path d="M128 110 L176 268 L80 268 Z" />
        <path d="M128 84 L164 200 L92 200 Z" />
        <path d="M432 110 L480 268 L384 268 Z" />
        <path d="M432 84 L468 200 L396 200 Z" />
      </g>

      {/* Center decorated Christmas tree */}
      <rect x="266" y="246" width="28" height="36" rx="5" fill="#7D4927" />
      <path d="M280 120 L368 256 Q280 272 192 256 Z" fill="#146B53" />
      <path d="M280 86 L348 200 Q280 214 212 200 Z" fill="#1A8064" />
      <path d="M280 48 L328 142 Q280 154 232 142 Z" fill="#209475" />

      {/* Star on top */}
      <polygon
        points="280,22 285,37 301,37 288,46 293,61 280,52 267,61 272,46 259,37 275,37"
        fill="#F2B705"
        stroke="#D49600"
        strokeWidth="1.5"
      />

      {/* Ornaments & garland */}
      <path d="M244 128 Q280 144 316 124" fill="none" stroke="#F2B705" strokeWidth="3" strokeLinecap="round" />
      <path d="M224 182 Q280 202 336 178" fill="none" stroke="#F2B705" strokeWidth="3" strokeLinecap="round" />
      <path d="M204 236 Q280 258 356 232" fill="none" stroke="#F2B705" strokeWidth="3" strokeLinecap="round" />
      <circle cx="258" cy="115" r="6" fill="#C61C24" />
      <circle cx="300" cy="122" r="6" fill="#FFFFFF" />
      <circle cx="242" cy="172" r="7" fill="#F2B705" />
      <circle cx="284" cy="180" r="7" fill="#C61C24" />
      <circle cx="320" cy="168" r="6.5" fill="#FFFFFF" />
      <circle cx="228" cy="230" r="7.5" fill="#C61C24" />
      <circle cx="272" cy="240" r="7.5" fill="#F2B705" />
      <circle cx="332" cy="226" r="7.5" fill="#C61C24" />

      {/* Left Chibi Snowman */}
      <g transform="translate(152,188)">
        {/* Stick arms */}
        <line x1="-22" y1="26" x2="-44" y2="12" stroke="#7D4927" strokeWidth="4" strokeLinecap="round" />
        <line x1="22" y1="26" x2="42" y2="14" stroke="#7D4927" strokeWidth="4" strokeLinecap="round" />
        {/* Body & head */}
        <circle cx="0" cy="52" r="32" fill="#FFFFFF" stroke="#DCEAF0" strokeWidth="2.5" />
        <circle cx="0" cy="8" r="24" fill="#FFFFFF" stroke="#DCEAF0" strokeWidth="2.5" />
        {/* Scarf */}
        <path d="M-20 25 Q0 34 20 25 L22 33 Q0 42 -22 33 Z" fill="#C61C24" />
        <rect x="6" y="28" width="11" height="24" rx="4" fill="#A30D14" />
        {/* Santa hat */}
        <path d="M-19 -6 Q0 -34 22 -8 Z" fill="#C61C24" />
        <rect x="-21" y="-10" width="42" height="9" rx="4.5" fill="#FFFFFF" stroke="#DCEAF0" strokeWidth="1.5" />
        <circle cx="18" cy="-22" r="6" fill="#FFFFFF" stroke="#DCEAF0" strokeWidth="1.5" />
        {/* Cute chibi face */}
        <circle cx="-8" cy="6" r="2.8" fill="#2B1D1D" />
        <circle cx="8" cy="6" r="2.8" fill="#2B1D1D" />
        <circle cx="-13" cy="11" r="4" fill="#FF9AA2" opacity="0.65" />
        <circle cx="13" cy="11" r="4" fill="#FF9AA2" opacity="0.65" />
        <polygon points="0,8 14,12 0,15" fill="#F28B20" />
        <circle cx="0" cy="48" r="2.6" fill="#2B1D1D" />
        <circle cx="0" cy="60" r="2.6" fill="#2B1D1D" />
      </g>

      {/* Right Chibi Santa */}
      <g transform="translate(395,182)">
        {/* Sack of gifts */}
        <ellipse cx="44" cy="66" rx="22" ry="26" fill="#A30D14" />
        <path d="M36 42 Q44 34 52 42" fill="none" stroke="#F2B705" strokeWidth="3" />
        {/* Legs & boots */}
        <rect x="-18" y="72" width="14" height="16" rx="4" fill="#2B1D1D" />
        <rect x="4" y="72" width="14" height="16" rx="4" fill="#2B1D1D" />
        {/* Coat */}
        <rect x="-26" y="24" width="52" height="52" rx="18" fill="#C61C24" />
        <rect x="-26" y="50" width="52" height="9" fill="#2B1D1D" />
        <rect x="-6" y="48" width="12" height="13" rx="3" fill="#F2B705" />
        <rect x="-26" y="68" width="52" height="10" rx="5" fill="#FFFFFF" />
        {/* Waving arms */}
        <path d="M-24 34 Q-42 22 -36 10" fill="none" stroke="#C61C24" strokeWidth="11" strokeLinecap="round" />
        <circle cx="-36" cy="10" r="6.5" fill="#FFFFFF" />
        <path d="M24 34 Q42 42 36 56" fill="none" stroke="#C61C24" strokeWidth="11" strokeLinecap="round" />
        <circle cx="36" cy="56" r="6.5" fill="#FFFFFF" />
        {/* Chibi head & beard */}
        <circle cx="0" cy="4" r="24" fill="#FFD9C2" />
        <path d="M-22 8 Q0 42 22 8 Q20 26 0 28 Q-20 26 -22 8 Z" fill="#FFFFFF" />
        {/* Eyes & cheeks */}
        <circle cx="-8" cy="2" r="2.7" fill="#2B1D1D" />
        <circle cx="8" cy="2" r="2.7" fill="#2B1D1D" />
        <circle cx="0" cy="7" r="3.4" fill="#F27E7E" />
        <circle cx="-14" cy="7" r="4" fill="#FF9AA2" opacity="0.6" />
        <circle cx="14" cy="7" r="4" fill="#FF9AA2" opacity="0.6" />
        {/* Hat */}
        <path d="M-22 -8 Q-4 -42 26 -16 Q10 -4 22 -8 Z" fill="#C61C24" />
        <rect x="-24" y="-12" width="48" height="10" rx="5" fill="#FFFFFF" />
        <circle cx="28" cy="-14" r="6" fill="#FFFFFF" />
      </g>

      {/* Gift boxes under the tree */}
      <g transform="translate(226,252)">
        <rect x="0" y="6" width="38" height="28" rx="4" fill="#C61C24" />
        <rect x="16" y="6" width="6" height="28" fill="#F2B705" />
        <rect x="-2" y="2" width="42" height="7" rx="2" fill="#A30D14" />
        <path d="M19 2 C11 -6 6 2 19 3 C32 2 27 -6 19 2 Z" fill="#F2B705" />
      </g>
      <g transform="translate(292,256)">
        <rect x="0" y="6" width="34" height="24" rx="4" fill="#146B53" />
        <rect x="14" y="6" width="6" height="24" fill="#FFFFFF" />
        <rect x="-2" y="2" width="38" height="6" rx="2" fill="#0E5340" />
      </g>
    </svg>
  );
}

export function SnowflakeWaveDivider() {
  return (
    <div className="snow-wave-divider" aria-hidden="true">
      <svg viewBox="0 0 1200 72" preserveAspectRatio="none">
        <path
          d="M0,38 Q120,6 240,34 T480,32 T720,38 T960,30 T1200,36 L1200,72 L0,72 Z"
          fill="#A30D14"
        />
        {/* Decorative tiny pine silhouettes along the wave */}
        <g fill="#A30D14">
          <polygon points="70,40 84,8 98,40" />
          <polygon points="108,42 119,16 130,42" />
          <polygon points="1070,42 1082,14 1094,42" />
          <polygon points="1104,40 1118,8 1132,40" />
        </g>
        {/* Crisp white snowflake dots along ridge */}
        <g fill="#FFFFFF" opacity="0.85">
          <circle cx="195" cy="48" r="3" />
          <circle cx="345" cy="42" r="2.5" />
          <circle cx="515" cy="48" r="3" />
          <circle cx="675" cy="44" r="2.5" />
          <circle cx="845" cy="48" r="3" />
          <circle cx="995" cy="42" r="2.5" />
        </g>
      </svg>
    </div>
  );
}

export function ChibiMilestoneArt({
  kind,
}: {
  kind: 'register' | 'surprise' | 'dropoff' | 'party';
}) {
  if (kind === 'register') {
    // Chibi Reindeer holding a wishlist pencil
    return (
      <svg viewBox="0 0 96 96" className="w-full h-full" aria-hidden="true">
        <path d="M30 24 L22 10 M26 16 L32 13 M66 24 L74 10 M70 16 L64 13" stroke="#7D4927" strokeWidth="3.5" strokeLinecap="round" />
        <ellipse cx="26" cy="29" rx="7" ry="4" transform="rotate(-25 26 29)" fill="#C68958" />
        <ellipse cx="70" cy="29" rx="7" ry="4" transform="rotate(25 70 29)" fill="#C68958" />
        <circle cx="48" cy="46" r="22" fill="#D49A6A" />
        <ellipse cx="48" cy="54" rx="14" ry="10" fill="#F7E2CC" />
        <circle cx="40" cy="42" r="2.8" fill="#2B1D1D" />
        <circle cx="56" cy="42" r="2.8" fill="#2B1D1D" />
        <circle cx="48" cy="49" r="4.5" fill="#C61C24" />
        <circle cx="35" cy="49" r="3.5" fill="#FF9AA2" opacity="0.6" />
        <circle cx="61" cy="49" r="3.5" fill="#FF9AA2" opacity="0.6" />
        <rect x="33" y="68" width="30" height="18" rx="4" fill="#FFF4CC" stroke="#D99B00" strokeWidth="1.5" />
        <line x1="39" y1="74" x2="57" y2="74" stroke="#A30D14" strokeWidth="2" strokeLinecap="round" />
        <line x1="39" y1="80" x2="52" y2="80" stroke="#146B53" strokeWidth="2" strokeLinecap="round" />
      </svg>
    );
  }

  if (kind === 'surprise') {
    // Chibi Santa winking with finger to lip + sparkles
    return (
      <svg viewBox="0 0 96 96" className="w-full h-full" aria-hidden="true">
        <path d="M24 38 Q48 8 74 34 Z" fill="#C61C24" />
        <circle cx="75" cy="34" r="5.5" fill="#FFFFFF" stroke="#E6D5D5" strokeWidth="1.5" />
        <circle cx="48" cy="50" r="21" fill="#FFD9C2" />
        <rect x="25" y="32" width="46" height="9" rx="4.5" fill="#FFFFFF" stroke="#E6D5D5" strokeWidth="1.5" />
        <path d="M27 54 Q48 82 69 54 Q66 72 48 74 Q30 72 27 54 Z" fill="#FFFFFF" stroke="#E6D5D5" strokeWidth="1.5" />
        <circle cx="40" cy="47" r="2.6" fill="#2B1D1D" />
        <path d="M52 47 Q56 44 60 47" fill="none" stroke="#2B1D1D" strokeWidth="2.5" strokeLinecap="round" />
        <circle cx="48" cy="53" r="3.2" fill="#F27E7E" />
        <circle cx="34" cy="52" r="3.5" fill="#FF9AA2" opacity="0.6" />
        <circle cx="62" cy="52" r="3.5" fill="#FF9AA2" opacity="0.6" />
        <polygon points="18,22 20,27 25,29 20,31 18,36 16,31 11,29 16,27" fill="#F2B705" />
        <polygon points="79,54 80.5,58 84,59.5 80.5,61 79,65 77.5,61 74,59.5 77.5,58" fill="#F2B705" />
      </svg>
    );
  }

  if (kind === 'dropoff') {
    // Chibi Gift Box with ID tag attached
    return (
      <svg viewBox="0 0 96 96" className="w-full h-full" aria-hidden="true">
        <rect x="18" y="34" width="52" height="44" rx="8" fill="#C61C24" />
        <rect x="14" y="28" width="60" height="12" rx="5" fill="#A30D14" />
        <rect x="40" y="28" width="8" height="50" fill="#F2B705" />
        <path d="M44 28 C32 14 24 26 43 29 C62 26 56 14 44 28 Z" fill="#F2B705" />
        {/* ID tag dangling */}
        <g transform="translate(64,40) rotate(12)">
          <rect x="0" y="0" width="20" height="28" rx="4" fill="#FFFDF5" stroke="#146B53" strokeWidth="2" />
          <circle cx="10" cy="5" r="2" fill="#146B53" />
          <line x1="5" y1="13" x2="15" y2="13" stroke="#A30D14" strokeWidth="2.5" strokeLinecap="round" />
          <line x1="5" y1="19" x2="15" y2="19" stroke="#2B1D1D" strokeWidth="2" strokeLinecap="round" />
        </g>
        {/* Cute eyes on box */}
        <circle cx="32" cy="58" r="2.6" fill="#FFFFFF" />
        <circle cx="56" cy="58" r="2.6" fill="#FFFFFF" />
        <path d="M41 62 Q44 65 47 62" fill="none" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
      </svg>
    );
  }

  // Party: Chibi Festive Tree & Snowman Celebration
  return (
    <svg viewBox="0 0 96 96" className="w-full h-full" aria-hidden="true">
      <rect x="42" y="72" width="12" height="12" rx="2" fill="#7D4927" />
      <path d="M48 34 L76 74 L20 74 Z" fill="#146B53" />
      <path d="M48 22 L68 52 L28 52 Z" fill="#1C8568" />
      <polygon points="48,9 51,17 60,17 53,22 55,30 48,25 41,30 43,22 36,17 45,17" fill="#F2B705" />
      <circle cx="40" cy="46" r="3.5" fill="#C61C24" />
      <circle cx="56" cy="44" r="3.5" fill="#F2B705" />
      <circle cx="35" cy="64" r="4" fill="#FFFFFF" />
      <circle cx="49" cy="66" r="4" fill="#C61C24" />
      <circle cx="61" cy="62" r="4" fill="#F2B705" />
    </svg>
  );
}

export function ChibiSantaSleigh() {
  return (
    <svg
      viewBox="0 0 216 92"
      className="santa-sleigh-svg"
      role="img"
      aria-label="Ông già Noel chibi cưỡi xe tuần lộc chạy trên trục đường Giáng Sinh"
    >
      <defs>
        <radialGradient id="rudolfGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#FFF4CC" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#FFF4CC" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Magic stardust trail */}
      <g className="sleigh-sparkles">
        <polygon
          points="14,34 16,39 21,41 16,43 14,48 12,43 7,41 12,39"
          fill="#F2B705"
        />
        <polygon
          points="26,18 27.5,21.5 31,23 27.5,24.5 26,28 24.5,24.5 21,23 24.5,21.5"
          fill="#FFF4CC"
        />
        <polygon
          points="8,58 9.2,60.8 12,62 9.2,63.2 8,66 6.8,63.2 4,62 6.8,60.8"
          fill="#FFF4CC"
        />
        <circle cx="24" cy="54" r="2.2" fill="#F2B705" />
        <circle cx="31" cy="39" r="1.8" fill="#FFFFFF" />
      </g>

      {/* Overflowing mini gift boxes stacked behind Santa */}
      <g transform="translate(41,30)">
        <rect x="0" y="5" width="18" height="16" rx="3" fill="#FFFDF5" stroke="#DFB5B9" strokeWidth="1" />
        <rect x="7" y="5" width="4" height="16" fill="#C61C24" />
        <rect x="0" y="10" width="18" height="3.5" fill="#C61C24" />
        <rect x="-1" y="2" width="20" height="4.5" rx="2" fill="#FFFDF5" stroke="#DFB5B9" strokeWidth="1" />
        <path d="M9 2 C5 -3 2 2 9 3 C16 2 13 -3 9 2 Z" fill="#C61C24" />
      </g>
      <g transform="translate(54,23) rotate(10)">
        <rect x="0" y="4" width="15" height="14" rx="2.5" fill="#F2B705" />
        <rect x="6" y="4" width="3" height="14" fill="#146B53" />
        <rect x="-1" y="2" width="17" height="3.5" rx="1.5" fill="#D49600" />
      </g>

      {/* Chibi Santa seated inside sleigh */}
      <g transform="translate(76,36)">
        {/* Santa coat & arm holding reins */}
        <rect x="-13" y="4" width="26" height="24" rx="9" fill="#E0242C" />
        <rect x="-13" y="16" width="26" height="4.5" fill="#2B1D1D" />
        <rect x="-3" y="15" width="6" height="6.5" rx="1.5" fill="#F2B705" />
        <path d="M10 11 Q21 13 24 8" fill="none" stroke="#E0242C" strokeWidth="6.5" strokeLinecap="round" />
        <circle cx="24.5" cy="7.5" r="3.8" fill="#FFFFFF" />
        {/* Chibi head & rosy cheeks */}
        <circle cx="0" cy="-6" r="12.5" fill="#FFD9C2" />
        {/* Fluffy white beard */}
        <path d="M-12 -4 Q0 16 12 -4 Q11 7 0 9 Q-11 7 -12 -4 Z" fill="#FFFFFF" />
        {/* Cute eyes & nose */}
        <circle cx="-4.2" cy="-7" r="1.6" fill="#2B1D1D" />
        <circle cx="5" cy="-7" r="1.6" fill="#2B1D1D" />
        <circle cx="1.2" cy="-4" r="2.2" fill="#F27E7E" />
        <circle cx="-7" cy="-3.5" r="2.3" fill="#FF9AA2" opacity="0.7" />
        <circle cx="7.5" cy="-3.5" r="2.3" fill="#FF9AA2" opacity="0.7" />
        {/* Santa hat */}
        <path d="M-12 -12 Q-2 -31 15 -18 Q5 -11 12 -12 Z" fill="#E0242C" />
        <rect x="-13.5" y="-14" width="27" height="6" rx="3" fill="#FFFFFF" />
        <circle cx="16" cy="-17" r="3.6" fill="#FFFFFF" />
      </g>

      {/* Emerald Pine Green & Star Gold Sleigh */}
      <g>
        {/* Curled Star Gold runners & struts */}
        <line x1="48" y1="73" x2="48" y2="83" stroke="#D49600" strokeWidth="3.2" strokeLinecap="round" />
        <line x1="94" y1="73" x2="94" y2="83" stroke="#D49600" strokeWidth="3.2" strokeLinecap="round" />
        <path
          d="M32 76 Q36 84 46 84 L106 84 Q118 84 119 73 Q119 67 113 68"
          fill="none"
          stroke="#F2B705"
          strokeWidth="4.2"
          strokeLinecap="round"
        />
        <path
          d="M34 76 Q38 82 47 82 L106 82 Q116 82 117 73"
          fill="none"
          stroke="#FFF4CC"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        {/* Main sleigh body */}
        <path
          d="M36 44 Q43 44 47 54 Q66 56 88 53 Q102 47 113 55 Q116 74 96 76 L47 76 Q35 76 36 44 Z"
          fill="#146B53"
          stroke="#0E5340"
          strokeWidth="1.5"
        />
        <path
          d="M45 69 L98 69 Q106 69 109 62 Q105 74 94 74 L47 74 Z"
          fill="#0E5340"
        />
        {/* Golden rim & festive snow trim */}
        <path
          d="M36 44 Q44 44 48 54 Q67 56 88 53 Q102 47 113 55"
          fill="none"
          stroke="#F2B705"
          strokeWidth="3.8"
          strokeLinecap="round"
        />
        <path
          d="M48 61 Q73 66 101 59"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="2"
          strokeLinecap="round"
          opacity="0.85"
        />
        <circle cx="74" cy="64" r="3" fill="#F2B705" />
      </g>

      {/* Golden reins from Santa's hand to reindeer collar */}
      <path
        d="M100 44 Q124 52 152 47"
        fill="none"
        stroke="#F2B705"
        strokeWidth="2.2"
        strokeLinecap="round"
      />

      {/* Trotting Chibi Rudolf Reindeer */}
      <g className="sleigh-reindeer">
        {/* Cute fluffy tail */}
        <ellipse cx="140" cy="54" rx="4.5" ry="3.5" transform="rotate(-25 140 54)" fill="#FFF0DB" />
        {/* Back trotting legs */}
        <path d="M148 64 L141 79" stroke="#C58858" strokeWidth="5.5" strokeLinecap="round" />
        <path d="M168 64 L162 80" stroke="#C58858" strokeWidth="5.5" strokeLinecap="round" />
        {/* Body & cream belly */}
        <ellipse cx="160" cy="57" rx="18" ry="12" fill="#E0A878" />
        <ellipse cx="162" cy="62" rx="11" ry="6" fill="#FFF0DB" />
        {/* Front trotting legs & hooves */}
        <path d="M153 65 L149 82" stroke="#E0A878" strokeWidth="5.8" strokeLinecap="round" />
        <path d="M172 64 L181 79" stroke="#E0A878" strokeWidth="5.8" strokeLinecap="round" />
        <circle cx="149" cy="82" r="2.7" fill="#5C341A" />
        <circle cx="181" cy="79" r="2.7" fill="#5C341A" />
        <circle cx="141" cy="79" r="2.5" fill="#5C341A" />
        <circle cx="162" cy="80" r="2.5" fill="#5C341A" />
        {/* Antlers */}
        <path
          d="M173 25 L167 11 M170 17 L176 14 M186 24 L193 10 M189 16 L183 13"
          stroke="#5C341A"
          strokeWidth="3"
          strokeLinecap="round"
        />
        {/* Reindeer ears */}
        <ellipse cx="170" cy="30" rx="5.5" ry="3" transform="rotate(-25 170 30)" fill="#D49A6A" />
        <ellipse cx="190" cy="30" rx="5.5" ry="3" transform="rotate(20 190 30)" fill="#D49A6A" />
        {/* Fluttering festive scarf & golden bell collar */}
        <path d="M162 47 Q148 42 142 47 Q149 52 162 50 Z" fill="#FFFFFF" />
        <path d="M167 45 Q176 52 183 45" fill="none" stroke="#146B53" strokeWidth="5" strokeLinecap="round" />
        <circle cx="177" cy="51" r="3.4" fill="#F2B705" stroke="#D49600" strokeWidth="1" />
        {/* Chibi Head & Snout */}
        <circle cx="180" cy="35" r="14" fill="#E0A878" />
        <ellipse cx="189" cy="38" rx="9" ry="7" fill="#FFF0DB" />
        {/* Cute eye & rosy cheek */}
        <circle cx="181" cy="31" r="2.1" fill="#2B1D1D" />
        <circle cx="181.6" cy="30.4" r="0.7" fill="#FFFFFF" />
        <circle cx="177" cy="37" r="2.6" fill="#FF9AA2" opacity="0.65" />
        {/* Bright glowing Rudolf red nose */}
        <circle cx="198" cy="36" r="7.5" fill="url(#rudolfGlow)" />
        <circle cx="198" cy="36" r="4.2" fill="#FF2E38" />
        <circle cx="199" cy="34.8" r="1.2" fill="#FFFFFF" />
      </g>
    </svg>
  );
}

export function ChibiRoadLandmark({
  kind,
}: {
  kind: 'register' | 'surprise' | 'dropoff' | 'party';
}) {
  if (kind === 'register') {
    // Cây cột gửi thư (North Pole Mailbox Post)
    return (
      <svg viewBox="0 0 84 84" className="road-landmark-svg" aria-hidden="true">
        <ellipse cx="42" cy="76" rx="26" ry="6.5" fill="#EBF5F8" stroke="#FFFFFF" strokeWidth="1.5" />
        <rect x="37" y="42" width="10" height="33" rx="3" fill="#7D4927" stroke="#5A3319" strokeWidth="1.2" />
        <rect x="32" y="42" width="20" height="5" rx="2.5" fill="#9A5D36" />
        <path
          d="M19 29 Q19 13 38 13 L56 13 Q65 13 65 29 L65 44 L19 44 Z"
          fill="#E0242C"
          stroke="#FFF8F7"
          strokeWidth="2"
        />
        <path
          d="M19 29 Q19 14 35 14 Q30 29 35 44 L19 44 Z"
          fill="#85090F"
        />
        <path
          d="M16 25 Q24 10 42 10 Q59 10 66 23 Q61 28 55 24 Q48 29 41 24 Q33 28 26 24 Z"
          fill="#FFFFFF"
        />
        <line x1="53" y1="32" x2="53" y2="9" stroke="#F2B705" strokeWidth="3.2" strokeLinecap="round" />
        <polygon points="53,9 67,13.5 53,18" fill="#F2B705" stroke="#D49600" strokeWidth="1" />
        <circle cx="53" cy="32" r="3" fill="#FFF4CC" />
        <g transform="translate(8,24) rotate(-14)">
          <rect x="0" y="0" width="23" height="16" rx="2.5" fill="#FFFDF5" stroke="#DFB5B9" strokeWidth="1.5" />
          <path d="M1.5 1.5 L11.5 9.5 L21.5 1.5" fill="none" stroke="#C61C24" strokeWidth="1.6" />
          <circle cx="11.5" cy="9.5" r="2.4" fill="#C61C24" />
        </g>
      </svg>
    );
  }

  if (kind === 'surprise') {
    // Cây thông (Lush Decorated Christmas Tree)
    return (
      <svg viewBox="0 0 84 84" className="road-landmark-svg" aria-hidden="true">
        <ellipse cx="42" cy="76" rx="28" ry="6.5" fill="#EBF5F8" stroke="#FFFFFF" strokeWidth="1.5" />
        <rect x="36" y="61" width="12" height="14" rx="2.5" fill="#7D4927" />
        <path d="M42 36 L70 64 L14 64 Z" fill="#146B53" stroke="#FFF8F7" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M42 23 L63 48 L21 48 Z" fill="#1E8A6B" stroke="#FFF8F7" strokeWidth="1.4" strokeLinejoin="round" />
        <path d="M42 12 L56 33 L28 33 Z" fill="#28A883" stroke="#FFF8F7" strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M31 30 Q42 36 53 29" fill="none" stroke="#F2B705" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M24 45 Q42 52 60 44" fill="none" stroke="#F2B705" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M19 60 Q42 68 65 59" fill="none" stroke="#F2B705" strokeWidth="2.6" strokeLinecap="round" />
        <polygon
          points="42,2 44.8,9.5 52.8,9.5 46.4,14.2 48.8,22 42,17.2 35.2,22 37.6,14.2 31.2,9.5 39.2,9.5"
          fill="#F2B705"
          stroke="#FFF4CC"
          strokeWidth="1"
        />
        <circle cx="36" cy="27" r="2.8" fill="#E0242C" />
        <circle cx="48" cy="26" r="2.6" fill="#FFFFFF" />
        <circle cx="31" cy="41" r="3.2" fill="#F2B705" />
        <circle cx="43" cy="43" r="3.2" fill="#E0242C" />
        <circle cx="53" cy="40" r="3" fill="#FFFFFF" />
        <circle cx="26" cy="56" r="3.4" fill="#E0242C" />
        <circle cx="41" cy="57" r="3.4" fill="#F2B705" />
        <circle cx="57" cy="55" r="3.4" fill="#E0242C" />
        <rect x="20" y="66" width="11" height="9" rx="1.5" fill="#E0242C" stroke="#FFF4CC" strokeWidth="1" />
        <rect x="24.5" y="66" width="2" height="9" fill="#F2B705" />
        <rect x="52" y="67" width="10" height="8" rx="1.5" fill="#F2B705" stroke="#146B53" strokeWidth="1" />
        <rect x="56" y="67" width="2" height="8" fill="#E0242C" />
      </svg>
    );
  }

  if (kind === 'dropoff') {
    // Cửa hàng quà (Cozy Christmas Gift Shop)
    return (
      <svg viewBox="0 0 84 84" className="road-landmark-svg" aria-hidden="true">
        <ellipse cx="42" cy="76" rx="31" ry="6" fill="#EBF5F8" stroke="#FFFFFF" strokeWidth="1.5" />
        <rect x="14" y="34" width="56" height="40" rx="4" fill="#FFF8EE" stroke="#DFB5B9" strokeWidth="1.5" />
        <path d="M9 32 L20 15 L64 15 L75 32 Z" fill="#146B53" stroke="#FFF8F7" strokeWidth="1.4" />
        <path d="M8 31 Q15 24 22 29 Q32 22 42 29 Q52 22 62 29 Q69 24 76 31 L64 14 L20 14 Z" fill="#FFFFFF" opacity="0.25" />
        <circle cx="42" cy="14" r="5" fill="#F2B705" stroke="#FFF4CC" strokeWidth="1.2" />
        <path d="M42 13 C35 6 31 12 42 15 C53 12 49 6 42 13 Z" fill="#E0242C" />
        <path d="M10 31 L74 31 L74 37 Q66 42 58 37 Q50 42 42 37 Q34 42 26 37 Q18 42 10 37 Z" fill="#E0242C" />
        <rect x="20" y="31" width="7" height="7.5" fill="#FFFFFF" />
        <rect x="38" y="31" width="8" height="7.5" fill="#FFFFFF" />
        <rect x="57" y="31" width="7" height="7.5" fill="#FFFFFF" />
        <rect x="20" y="45" width="16" height="29" rx="2.5" fill="#85090F" />
        <circle cx="33" cy="60" r="1.8" fill="#F2B705" />
        <circle cx="28" cy="53" r="4.5" fill="none" stroke="#146B53" strokeWidth="2.8" />
        <circle cx="28" cy="57.5" r="1.5" fill="#E0242C" />
        <rect x="41" y="42" width="23" height="21" rx="3" fill="#FFE899" stroke="#D49600" strokeWidth="1.8" />
        <rect x="47" y="48" width="11" height="11" rx="1.5" fill="#E0242C" />
        <rect x="51.2" y="48" width="2.6" height="11" fill="#F2B705" />
        <rect x="47" y="52.2" width="11" height="2.4" fill="#F2B705" />
        <path d="M52.5 48 C48 43 45 47.5 52.5 48.5 C60 47.5 57 43 52.5 48 Z" fill="#F2B705" />
      </svg>
    );
  }

  // Nhà tiệc Noel (Concrete Cozy Illuminated Christmas Party Venue / Lodge)
  return (
    <svg viewBox="0 0 84 84" className="road-landmark-svg" aria-hidden="true">
      <ellipse cx="42" cy="76" rx="34" ry="6" fill="#EBF5F8" stroke="#FFFFFF" strokeWidth="1.5" />
      <rect x="56" y="13" width="9" height="17" rx="1.5" fill="#B5121B" stroke="#FFF8F7" strokeWidth="1" />
      <rect x="54.5" y="12" width="12" height="3.5" rx="1.5" fill="#FFFFFF" />
      <circle cx="63" cy="7" r="2.6" fill="#FFFFFF" opacity="0.85" />
      <circle cx="67" cy="4" r="2" fill="#FFFFFF" opacity="0.65" />
      <rect x="12" y="34" width="60" height="40" rx="4" fill="#FFF7EC" stroke="#D9A773" strokeWidth="1.5" />
      <rect x="12" y="34" width="4" height="40" fill="#B97942" />
      <rect x="68" y="34" width="4" height="40" fill="#B97942" />
      <polygon points="42,9 77,36 7,36" fill="#146B53" stroke="#FFF8F7" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M6 35 L42 8 L78 35 Q70 39 63 34 L42 17 L21 34 Q14 39 6 35 Z" fill="#FFFFFF" />
      <polygon
        points="42,16 44,21.5 50,21.5 45.2,25 47,30.5 42,27 37,30.5 38.8,25 34,21.5 40,21.5"
        fill="#F2B705"
        stroke="#D49600"
        strokeWidth="0.9"
      />
      <path d="M13 36 Q27 42 42 36 Q57 42 71 36" fill="none" stroke="#146B53" strokeWidth="1.6" />
      <circle cx="19" cy="39" r="2.2" fill="#F2B705" />
      <circle cx="28" cy="40" r="2.2" fill="#E0242C" />
      <circle cx="42" cy="37" r="2.3" fill="#FFF4CC" />
      <circle cx="56" cy="40" r="2.2" fill="#E0242C" />
      <circle cx="65" cy="39" r="2.2" fill="#F2B705" />
      <path d="M18 57 L18 47 Q23 41 28 47 L28 57 Z" fill="#FFE899" stroke="#B97942" strokeWidth="1.4" />
      <line x1="23" y1="44" x2="23" y2="57" stroke="#B97942" strokeWidth="1.2" />
      <path d="M56 57 L56 47 Q61 41 66 47 L66 57 Z" fill="#FFE899" stroke="#B97942" strokeWidth="1.4" />
      <line x1="61" y1="44" x2="61" y2="57" stroke="#B97942" strokeWidth="1.2" />
      <path d="M33 74 L33 52 Q42 43 51 52 L51 74 Z" fill="#E0242C" stroke="#7D4927" strokeWidth="1.5" />
      <rect x="35" y="54" width="6" height="9" rx="1" fill="#FFF4CC" />
      <rect x="43" y="54" width="6" height="9" rx="1" fill="#FFF4CC" />
      <line x1="42" y1="47" x2="42" y2="74" stroke="#7D4927" strokeWidth="1.4" />
      <circle cx="42" cy="50" r="3.4" fill="none" stroke="#146B53" strokeWidth="2.2" />
      <polygon points="33,74 51,74 55,78 29,78" fill="#C61C24" />
    </svg>
  );
}

