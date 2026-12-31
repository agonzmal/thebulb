export type HorrorVisual = 'eyes-far' | 'eyes-near' | 'shadow' | 'girl' | 'hand';

export interface HorrorEventDefinition {
  id: string;
  title: string;
  description: string;
  visual: HorrorVisual;
  minDarkSeconds: number;
  reward: number;
  storyStage: number;
  durationMs: number;
}

export type UpgradeId = 'filament' | 'curtains' | 'mirror' | 'automation';

export interface UpgradeDefinition {
  id: UpgradeId;
  name: string;
  description: string;
  baseCost: number;
  maxLevel: number;
  effectLabel: (level: number) => string;
}

export interface SavedGame {
  fear: number;
  totalFearEarned: number;
  totalDarkSeconds: number;
  storyStage: number;
  discoveredEvents: string[];
  upgrades: Record<UpgradeId, number>;
  automationEnabled: boolean;
}
