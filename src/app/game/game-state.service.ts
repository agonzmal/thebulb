import { Injectable, computed, signal } from '@angular/core';
import { HORROR_STORY, UPGRADES } from './game-data';
import { HorrorEventDefinition, SavedGame, UpgradeDefinition, UpgradeId } from './game.models';

const SAVE_KEY = 'angular-bombilla-mvp1';
const DEFAULT_UPGRADES: Record<UpgradeId, number> = {
  filament: 0,
  curtains: 0,
  mirror: 0,
  automation: 0
};

@Injectable({ providedIn: 'root' })
export class GameStateService {
  readonly lightOn = signal(true);
  readonly fear = signal(0);
  readonly totalFearEarned = signal(0);
  readonly darkSeconds = signal(0);
  readonly totalDarkSeconds = signal(0);
  readonly storyStage = signal(0);
  readonly discoveredEvents = signal<string[]>([]);
  readonly upgrades = signal<Record<UpgradeId, number>>({ ...DEFAULT_UPGRADES });
  readonly currentEvent = signal<HorrorEventDefinition | null>(null);
  readonly discoveryMessage = signal<{ title: string; reward: number } | null>(null);
  readonly shopOpen = signal(false);
  readonly archiveOpen = signal(false);
  readonly automationEnabled = signal(false);

  readonly baseFearPerSecond = computed(() => 0.22 + this.upgradeLevel('filament') * 0.12);
  readonly darknessMultiplier = computed(() => {
    const seconds = this.darkSeconds();
    let timeMultiplier = 1;

    if (seconds >= 45) timeMultiplier = 4.5;
    else if (seconds >= 30) timeMultiplier = 3.2;
    else if (seconds >= 18) timeMultiplier = 2.2;
    else if (seconds >= 8) timeMultiplier = 1.5;

    const curtainBonus = 1 + this.upgradeLevel('curtains') * 0.15;
    return timeMultiplier * curtainBonus;
  });
  readonly fearPerSecond = computed(() => this.lightOn() ? 0 : this.baseFearPerSecond() * this.darknessMultiplier());
  readonly storyProgress = computed(() => `${this.storyStage()}/${HORROR_STORY.length}`);
  readonly nextStoryEvent = computed(() => HORROR_STORY[this.storyStage()] ?? null);
  readonly automationUnlocked = computed(() => this.upgradeLevel('automation') > 0);

  private lastTick = performance.now();
  private sessionAdvancedStory = false;
  private nextEventCheckAt = 0;
  private saveAccumulator = 0;
  private discoveryTimer: number | null = null;
  private eventTimer: number | null = null;
  private automationAccumulator = 0;

  constructor() {
    this.load();
    this.scheduleNextEvent();
    requestAnimationFrame((time) => this.tick(time));
  }

  toggleLight(): void {
    this.setLight(!this.lightOn());
  }

  setLight(on: boolean): void {
    if (this.lightOn() === on) {
      return;
    }

    this.lightOn.set(on);
    this.automationAccumulator = 0;

    if (on) {
      this.darkSeconds.set(0);
      this.sessionAdvancedStory = false;
      this.cancelCurrentEvent();
    } else {
      this.darkSeconds.set(0);
      this.sessionAdvancedStory = false;
      this.addFear(0.7 + this.upgradeLevel('filament') * 0.25);
      this.scheduleNextEvent();
    }

    this.save();
  }

  toggleShop(): void {
    this.shopOpen.update((open) => !open);
    if (this.shopOpen()) {
      this.archiveOpen.set(false);
    }
  }

  toggleArchive(): void {
    this.archiveOpen.update((open) => !open);
    if (this.archiveOpen()) {
      this.shopOpen.set(false);
    }
  }

  closePanels(): void {
    this.shopOpen.set(false);
    this.archiveOpen.set(false);
  }

  upgradeLevel(id: UpgradeId): number {
    return this.upgrades()[id] ?? 0;
  }

  upgradeCost(upgrade: UpgradeDefinition): number {
    const level = this.upgradeLevel(upgrade.id);
    return Math.round(upgrade.baseCost * Math.pow(1.82, level));
  }

  canBuy(upgrade: UpgradeDefinition): boolean {
    return this.upgradeLevel(upgrade.id) < upgrade.maxLevel && this.fear() >= this.upgradeCost(upgrade);
  }

  buyUpgrade(upgrade: UpgradeDefinition): void {
    const currentLevel = this.upgradeLevel(upgrade.id);
    if (currentLevel >= upgrade.maxLevel) {
      return;
    }

    const cost = this.upgradeCost(upgrade);
    if (this.fear() < cost) {
      return;
    }

    this.fear.update((value) => value - cost);
    this.upgrades.update((levels) => ({
      ...levels,
      [upgrade.id]: currentLevel + 1
    }));

    if (upgrade.id === 'automation' && currentLevel === 0) {
      this.automationEnabled.set(false);
    }

    this.save();
  }

  setAutomation(enabled: boolean): void {
    if (!this.automationUnlocked()) {
      return;
    }

    this.automationEnabled.set(enabled);
    this.automationAccumulator = 0;
    this.save();
  }

  resetGame(): void {
    this.cancelCurrentEvent();
    if (this.discoveryTimer !== null) {
      window.clearTimeout(this.discoveryTimer);
      this.discoveryTimer = null;
    }

    this.lightOn.set(true);
    this.fear.set(0);
    this.totalFearEarned.set(0);
    this.darkSeconds.set(0);
    this.totalDarkSeconds.set(0);
    this.storyStage.set(0);
    this.discoveredEvents.set([]);
    this.upgrades.set({ ...DEFAULT_UPGRADES });
    this.discoveryMessage.set(null);
    this.automationEnabled.set(false);
    this.sessionAdvancedStory = false;
    this.automationAccumulator = 0;
    this.scheduleNextEvent();
    localStorage.removeItem(SAVE_KEY);
  }

  readonly upgradeDefinitions = UPGRADES;
  readonly storyDefinitions = HORROR_STORY;

  private tick(time: number): void {
    const dt = Math.min(Math.max((time - this.lastTick) / 1000, 0), 0.1);
    this.lastTick = time;

    if (!this.lightOn()) {
      this.darkSeconds.update((value) => value + dt);
      this.totalDarkSeconds.update((value) => value + dt);
      this.addFear(this.fearPerSecond() * dt);
      this.tryStartStoryEvent(time);
    }

    if (this.automationEnabled() && this.automationUnlocked()) {
      this.automationAccumulator += dt;
      const target = this.lightOn() ? 4.5 : 13;
      if (this.automationAccumulator >= target) {
        this.automationAccumulator = 0;
        this.setLight(!this.lightOn());
      }
    }

    this.saveAccumulator += dt;
    if (this.saveAccumulator >= 4) {
      this.saveAccumulator = 0;
      this.save();
    }

    requestAnimationFrame((nextTime) => this.tick(nextTime));
  }

  private tryStartStoryEvent(time: number): void {
    if (this.currentEvent() || this.sessionAdvancedStory || time < this.nextEventCheckAt) {
      return;
    }

    const event = HORROR_STORY[this.storyStage()];
    if (!event) {
      this.scheduleNextEvent();
      return;
    }

    if (this.darkSeconds() < event.minDarkSeconds) {
      this.nextEventCheckAt = time + 900;
      return;
    }

    this.startEvent(event);
  }

  private startEvent(event: HorrorEventDefinition): void {
    this.currentEvent.set(event);
    this.sessionAdvancedStory = true;

    if (this.eventTimer !== null) {
      window.clearTimeout(this.eventTimer);
    }

    this.eventTimer = window.setTimeout(() => {
      if (this.lightOn()) {
        this.currentEvent.set(null);
        return;
      }

      const rewardMultiplier = 1 + this.upgradeLevel('mirror') * 0.2;
      const reward = Math.round(event.reward * rewardMultiplier);
      this.addFear(reward);
      this.storyStage.set(Math.max(this.storyStage(), event.storyStage));
      this.discoveredEvents.update((events) => events.includes(event.id) ? events : [...events, event.id]);
      this.currentEvent.set(null);
      this.showDiscovery(event.title, reward);
      this.scheduleNextEvent();
      this.save();
    }, event.durationMs);
  }

  private cancelCurrentEvent(): void {
    if (this.eventTimer !== null) {
      window.clearTimeout(this.eventTimer);
      this.eventTimer = null;
    }
    this.currentEvent.set(null);
  }

  private showDiscovery(title: string, reward: number): void {
    this.discoveryMessage.set({ title, reward });
    if (this.discoveryTimer !== null) {
      window.clearTimeout(this.discoveryTimer);
    }
    this.discoveryTimer = window.setTimeout(() => this.discoveryMessage.set(null), 4200);
  }

  private scheduleNextEvent(): void {
    this.nextEventCheckAt = performance.now() + 2600 + Math.random() * 1800;
  }

  private addFear(amount: number): void {
    if (!Number.isFinite(amount) || amount <= 0) {
      return;
    }
    this.fear.update((value) => value + amount);
    this.totalFearEarned.update((value) => value + amount);
  }

  private save(): void {
    const payload: SavedGame = {
      fear: this.fear(),
      totalFearEarned: this.totalFearEarned(),
      totalDarkSeconds: this.totalDarkSeconds(),
      storyStage: this.storyStage(),
      discoveredEvents: this.discoveredEvents(),
      upgrades: this.upgrades(),
      automationEnabled: this.automationEnabled()
    };

    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
    } catch {
      // El juego sigue funcionando aunque el navegador bloquee almacenamiento local.
    }
  }

  private load(): void {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return;

      const saved = JSON.parse(raw) as Partial<SavedGame>;
      this.fear.set(this.safeNumber(saved.fear));
      this.totalFearEarned.set(this.safeNumber(saved.totalFearEarned));
      this.totalDarkSeconds.set(this.safeNumber(saved.totalDarkSeconds));
      this.storyStage.set(Math.min(HORROR_STORY.length, Math.max(0, Math.floor(this.safeNumber(saved.storyStage)))));
      this.discoveredEvents.set(Array.isArray(saved.discoveredEvents) ? saved.discoveredEvents.filter((id): id is string => typeof id === 'string') : []);
      this.upgrades.set({ ...DEFAULT_UPGRADES, ...(saved.upgrades ?? {}) });
      this.automationEnabled.set(Boolean(saved.automationEnabled) && (saved.upgrades?.automation ?? 0) > 0);
    } catch {
      localStorage.removeItem(SAVE_KEY);
    }
  }

  private safeNumber(value: unknown): number {
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0;
  }
}
