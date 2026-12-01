import React from 'react';
import { BodyProportions, Gender } from '../types/fitness';

interface BodySilhouetteProps {
  proportions: BodyProportions;
  gender?: Gender;
  accent?: 'blue' | 'orange' | 'slate';
  className?: string;
}

const SHOULDER_HALF: Record<BodyProportions['shoulders'], number> = {
  narrow: 34,
  balanced: 42,
  broad: 50,
  very_broad: 56,
};

const CHEST_HALF: Record<BodyProportions['chestBust'], number> = {
  slim: 28,
  average: 34,
  full: 40,
  broad: 44,
};

const WAIST_HALF: Record<BodyProportions['waist'], number> = {
  narrow: 22,
  athletic: 26,
  average: 31,
  wide: 37,
};

const HIP_HALF: Record<BodyProportions['hips'], number> = {
  narrow: 28,
  balanced: 35,
  wide: 43,
};

const THIGH_HALF: Record<BodyProportions['thighs'], number> = {
  lean: 13,
  athletic: 16,
  muscular: 19,
  full: 22,
};

export const BodySilhouette: React.FC<BodySilhouetteProps> = ({
  proportions,
  gender = 'other',
  accent = 'blue',
  className = '',
}) => {
  const cx = 100;
  const sh = (SHOULDER_HALF[proportions.shoulders] ?? 42) + (gender === 'male' ? 2 : gender === 'female' ? -2 : 0);
  const ch = CHEST_HALF[proportions.chestBust] ?? 34;
  const wa = WAIST_HALF[proportions.waist] ?? 31;
  const hi = (HIP_HALF[proportions.hips] ?? 35) + (gender === 'female' ? 2 : 0);
  const th = THIGH_HALF[proportions.thighs] ?? 16;

  const strokeColor = accent === 'orange' ? '#FF6B00' : '#00D4FF';
  const fillColor = accent === 'orange' ? 'rgba(255, 107, 0, 0.16)' : 'rgba(0, 212, 255, 0.14)';
  const guideColor = accent === 'orange' ? 'rgba(255, 107, 0, 0.45)' : 'rgba(56, 189, 248, 0.45)';

  // Torso path from left shoulder -> waist -> hip -> crotch -> right hip -> waist -> right shoulder
  const torsoPath = `
    M ${cx - 10} 46
    L ${cx - sh} 56
    C ${cx - sh - 3} 74, ${cx - ch - 2} 84, ${cx - ch} 94
    C ${cx - ch + 2} 108, ${cx - wa} 118, ${cx - wa} 130
    C ${cx - wa} 142, ${cx - hi} 152, ${cx - hi} 166
    L ${cx - hi + 3} 178
    L ${cx - 4} 178
    L ${cx} 172
    L ${cx + 4} 178
    L ${cx + hi - 3} 178
    L ${cx + hi} 166
    C ${cx + hi} 152, ${cx + wa} 142, ${cx + wa} 130
    C ${cx + wa} 118, ${cx + ch - 2} 108, ${cx + ch} 94
    C ${cx + ch + 2} 84, ${cx + sh + 3} 74, ${cx + sh} 56
    L ${cx + 10} 46
    Z
  `;

  // Left & right arms
  const leftArmPath = `
    M ${cx - sh} 56
    C ${cx - sh - 10} 72, ${cx - sh - 12} 102, ${cx - sh - 9} 138
    L ${cx - sh - 1} 140
    C ${cx - sh} 108, ${cx - sh + 2} 84, ${cx - sh + 4} 68
    Z
  `;
  const rightArmPath = `
    M ${cx + sh} 56
    C ${cx + sh + 10} 72, ${cx + sh + 12} 102, ${cx + sh + 9} 138
    L ${cx + sh + 1} 140
    C ${cx + sh} 108, ${cx + sh - 2} 84, ${cx + sh - 4} 68
    Z
  `;

  // Left & right legs
  const leftLegOuterX = cx - hi + 3;
  const leftLegInnerX = cx - 4;
  const leftLegCenterX = (leftLegOuterX + leftLegInnerX) / 2;
  const leftLegPath = `
    M ${leftLegOuterX} 174
    C ${leftLegCenterX - th} 195, ${leftLegCenterX - th + 2} 220, ${leftLegCenterX - 9} 248
    L ${leftLegCenterX - 7} 288
    L ${leftLegCenterX + 6} 288
    L ${leftLegCenterX + 8} 248
    C ${leftLegCenterX + th - 2} 220, ${leftLegInnerX} 195, ${leftLegInnerX} 174
    Z
  `;

  const rightLegOuterX = cx + hi - 3;
  const rightLegInnerX = cx + 4;
  const rightLegCenterX = (rightLegOuterX + rightLegInnerX) / 2;
  const rightLegPath = `
    M ${rightLegOuterX} 174
    C ${rightLegCenterX + th} 195, ${rightLegCenterX + th - 2} 220, ${rightLegCenterX + 9} 248
    L ${rightLegCenterX + 7} 288
    L ${rightLegCenterX - 6} 288
    L ${rightLegCenterX - 8} 248
    C ${rightLegCenterX - th + 2} 220, ${rightLegInnerX} 195, ${rightLegInnerX} 174
    Z
  `;

  return (
    <svg
      viewBox="0 0 200 310"
      className={`select-none ${className}`}
      role="img"
      aria-label="Body proportion silhouette diagram"
    >
      {/* Subtle measurement lines */}
      <line x1={cx - sh - 6} y1={58} x2={cx + sh + 6} y2={58} stroke={guideColor} strokeDasharray="3 3" strokeWidth="1" />
      <line x1={cx - ch - 4} y1={94} x2={cx + ch + 4} y2={94} stroke={guideColor} strokeDasharray="3 3" strokeWidth="1" />
      <line x1={cx - wa - 4} y1={130} x2={cx + wa + 4} y2={130} stroke={guideColor} strokeDasharray="3 3" strokeWidth="1" />
      <line x1={cx - hi - 4} y1={166} x2={cx + hi + 4} y2={166} stroke={guideColor} strokeDasharray="3 3" strokeWidth="1" />

      {/* Head & neck */}
      <circle cx={cx} cy={26} r={14} fill={fillColor} stroke={strokeColor} strokeWidth="1.75" />
      <rect x={cx - 6} y={39} width={12} height={9} fill={fillColor} />

      {/* Body paths */}
      <path d={leftArmPath} fill={fillColor} stroke={strokeColor} strokeWidth="1.5" strokeLinejoin="round" />
      <path d={rightArmPath} fill={fillColor} stroke={strokeColor} strokeWidth="1.5" strokeLinejoin="round" />
      <path d={leftLegPath} fill={fillColor} stroke={strokeColor} strokeWidth="1.6" strokeLinejoin="round" />
      <path d={rightLegPath} fill={fillColor} stroke={strokeColor} strokeWidth="1.6" strokeLinejoin="round" />
      <path d={torsoPath} fill={fillColor} stroke={strokeColor} strokeWidth="1.75" strokeLinejoin="round" />
    </svg>
  );
};
