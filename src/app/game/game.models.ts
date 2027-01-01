export type HorrorVisual = 'eyes-far' | 'eyes-near' | 'bound-man' | 'girl' | 'hand';

export type HorrorEventCompletion = 'timer' | 'light-on';

export type IncidentPhase = 'idle' | 'flicker' | 'blackout' | 'reveal' | 'complete';

export interface HorrorEventDefinition {
  id: string;
  title: string;
  description: string;
  visual: HorrorVisual;
  minDarkSeconds: number;
  reward: number;
  storyStage: number;
  durationMs: number;
  completion?: HorrorEventCompletion;
}

export type UpgradeId = 'coil' | 'capacitor' | 'wallSwitch' | 'automation';

export interface UpgradeDefinition {
  id: UpgradeId;
  name: string;
  description: string;
  baseCost: number;
  maxLevel: number;
  unlockAtElectricity: number;
  requires?: UpgradeId;
  effectLabel: (level: number) => string;
}

export interface GameNotification {
  eyebrow: string;
  title: string;
  detail: string;
  tone: 'electric' | 'fear' | 'neutral';
}

export interface SavedGame {
  electricity: number;
  totalElectricityEarned: number;
  ignitionCount: number;
  fear: number;
  totalFearEarned: number;
  totalDarkSeconds: number;
  fearUnlocked: boolean;
  incidentComplete: boolean;
  storyStage: number;
  discoveredEvents: string[];
  upgrades: Record<UpgradeId, number>;
  automationEnabled: boolean;
}
