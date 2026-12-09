import type { BlindBoxSlotItem } from '../types';

/**
 * Thuộc tính đầu vào cho Vòng Quay May Mắn SVG.
 */
export interface LuckyWheelGraphicProps {
  slices: BlindBoxSlotItem[];
  rotationDeg: number;
  isSpinning: boolean;
  highlightedSlotIndex?: number | null;
}

const SLICE_PALETTE = [
  { bg: '#B5121B', text: '#FFFFFF' },
  { bg: '#146B53', text: '#FFFFFF' },
  { bg: '#F4E3C1', text: '#5A2514' },
  { bg: '#8B1A24', text: '#FFFFFF' },
  { bg: '#1E5242', text: '#FFFFFF' },
  { bg: '#D99B00', text: '#2C1808' },
];

function polarToCartesian(cx: number, cy: number, r: number, angleDegFromTop: number) {
  const rad = ((angleDegFromTop - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function buildSlicePath(
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  endDeg: number
): string {
  const start = polarToCartesian(cx, cy, r, endDeg);
  const end = polarToCartesian(cx, cy, r, startDeg);
  const largeArcFlag = endDeg - startDeg <= 180 ? '0' : '1';
  return [
    'M',
    cx,
    cy,
    'L',
    start.x.toFixed(2),
    start.y.toFixed(2),
    'A',
    r,
    r,
    0,
    largeArcFlag,
    0,
    end.x.toFixed(2),
    end.y.toFixed(2),
    'Z',
  ].join(' ');
}

/**
 * Phát âm thanh chuông leng keng nhẹ bằng Web Audio API khi Vòng Quay dừng lại.
 */
export function playWheelWinChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const startAt = ctx.currentTime + idx * 0.09;
      gain.gain.setValueAtTime(0.001, startAt);
      gain.gain.exponentialRampToValueAtTime(0.11, startAt + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startAt);
      osc.stop(startAt + 0.38);
    });
  } catch {
    // ignore audio autoplay restrictions
  }
}

/**
 * Vòng Quay May Mắn vector SVG tự động chia múi theo số ứng viên đang còn trong bộ lọc.
 */
export function LuckyWheelGraphic({
  slices,
  rotationDeg,
  isSpinning,
  highlightedSlotIndex,
}: LuckyWheelGraphicProps) {
  const count = slices.length;
  const cx = 170;
  const cy = 170;
  const radius = 154;

  if (count === 0) {
    return (
      <div
        style={{
          width: '280px',
          height: '280px',
          borderRadius: '50%',
          border: '3px dashed rgba(181, 18, 27, 0.3)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
          padding: '24px',
          color: 'var(--ink-muted)',
          margin: '0 auto',
        }}
      >
        Không có hồ sơ nào khớp bộ lọc hiện tại. Hãy bỏ bớt 1 Tag lọc để Vòng Quay có người nhé!
      </div>
    );
  }

  const sliceAngle = 360 / count;

  return (
    <div
      style={{
        position: 'relative',
        width: '340px',
        height: '340px',
        maxWidth: '100%',
        margin: '0 auto',
      }}
    >
      {/* Kim chỉ định cố định ở đỉnh 12 giờ */}
      <svg
        width="38"
        height="42"
        viewBox="0 0 38 42"
        style={{
          position: 'absolute',
          top: '-10px',
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 4,
          filter: 'drop-shadow(0 3px 5px rgba(0,0,0,0.28))',
        }}
        aria-hidden="true"
      >
        <polygon
          points="19,40 4,8 34,8"
          fill="#F2B705"
          stroke="#7C1D24"
          strokeWidth="3"
        />
        <circle cx="19" cy="11" r="4" fill="#7C1D24" />
      </svg>

      {/* Bánh xe xoay mượt có gia tốc ma sát */}
      <svg
        viewBox="0 0 340 340"
        width="100%"
        height="100%"
        style={{
          transform: `rotate(${rotationDeg}deg)`,
          transition: isSpinning
            ? 'transform 3.3s cubic-bezier(0.14, 0.85, 0.18, 1)'
            : 'transform 0.35s ease-out',
          filter: 'drop-shadow(0 10px 24px rgba(90, 35, 20, 0.18))',
        }}
        aria-label={`Vòng quay may mắn gồm ${count} hồ sơ ứng viên`}
      >
        <circle
          cx={cx}
          cy={cy}
          r={radius + 8}
          fill="#7C1D24"
          stroke="#F2B705"
          strokeWidth="4"
        />

        {count === 1 ? (
          <>
            <circle cx={cx} cy={cy} r={radius} fill="#146B53" />
            <text
              x={cx}
              y={cy - 56}
              fill="#FFFFFF"
              fontWeight="800"
              fontSize="16"
              textAnchor="middle"
            >
              {slices[0].label}
            </text>
          </>
        ) : (
          slices.map((item, idx) => {
            const startDeg = idx * sliceAngle;
            const endDeg = (idx + 1) * sliceAngle;
            const midDeg = startDeg + sliceAngle / 2;
            const palette = SLICE_PALETTE[idx % SLICE_PALETTE.length];
            const isHighlighted =
              !isSpinning &&
              highlightedSlotIndex !== null &&
              highlightedSlotIndex === item.slotIndex;

            const labelRadius = count <= 14 ? radius * 0.64 : radius * 0.74;
            const labelPos = polarToCartesian(cx, cy, labelRadius, midDeg);
            const shortCode = `#${String(item.slotIndex).padStart(2, '0')}`;
            const extraTag =
              count <= 10 && item.hobbiesTags[0]
                ? ` · ${item.hobbiesTags[0].slice(0, 10)}`
                : '';

            return (
              <g key={item.slotIndex}>
                <path
                  d={buildSlicePath(cx, cy, radius, startDeg, endDeg)}
                  fill={isHighlighted ? '#F2B705' : palette.bg}
                  stroke="#FFF8EE"
                  strokeWidth={count > 25 ? '1.1' : '1.8'}
                />
                <text
                  x={labelPos.x}
                  y={labelPos.y}
                  fill={isHighlighted ? '#2C1808' : palette.text}
                  fontSize={count > 26 ? '9.5' : count > 14 ? '11.5' : '12.5'}
                  fontWeight="800"
                  textAnchor="middle"
                  dominantBaseline="central"
                  transform={`rotate(${midDeg - 90}, ${labelPos.x}, ${labelPos.y})`}
                >
                  {shortCode}
                  {extraTag}
                </text>
              </g>
            );
          })
        )}

        {/* Tâm vòng quay */}
        <circle
          cx={cx}
          cy={cy}
          r="28"
          fill="#FFFDF8"
          stroke="#F2B705"
          strokeWidth="4"
        />
        <text
          x={cx}
          y={cy}
          fill="#B5121B"
          fontSize="11"
          fontWeight="900"
          textAnchor="middle"
          dominantBaseline="central"
        >
          {count} HỒ SƠ
        </text>
      </svg>
    </div>
  );
}
