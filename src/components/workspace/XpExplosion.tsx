import React from 'react';
import XpCrystalSmash, { XpCrystalSmashProps } from './XpCrystalSmash';

export interface XpExplosionProps {
  earnedXp: number;
  previousTotalXp: number;
  newTotalXp: number;
  onComplete?: () => void;
  anchorElement?: HTMLElement | null;
  attemptId?: string;
  sourceTitle?: string;
  targetElementSelector?: string;
}

/**
 * XpExplosion is now powered by the production-ready XP Crystal Smash 💎 system.
 * It provides backwards-compatible props and renders the faceted 3D violet crystal,
 * fracture mechanics, shard dispersion, curved flight into the XP counter, and
 * idempotent award ledger coordination.
 */
export default function XpExplosion(props: XpExplosionProps) {
  return (
    <XpCrystalSmash
      earnedXp={props.earnedXp}
      previousTotalXp={props.previousTotalXp}
      newTotalXp={props.newTotalXp}
      attemptId={props.attemptId}
      sourceTitle={props.sourceTitle}
      onComplete={props.onComplete}
      targetElementSelector={props.targetElementSelector}
    />
  );
}
