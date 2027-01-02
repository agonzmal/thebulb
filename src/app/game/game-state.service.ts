import { Injectable, computed, isDevMode, signal } from '@angular/core';
import {
  ELECTRIC_UPGRADES,
  FIRST_CONTACT_EVENT,
  HORROR_STORY,
  INCIDENT_REQUIREMENTS
} from './game-data';
import {
  GameNotification,
  HorrorEventDefinition,
  IncidentPhase,
  SavedGame,
  UpgradeDefinition,
  UpgradeId
} from './game.models';

const SAVE_KEY = 'angular-bombilla-horror-mvp2';
const DEFAULT_UPGRADES: Record<UpgradeId, number> = {
  coil: 0,
  capacitor: 0,
  wallSwitch: 0,
  automation: 0
};

@Injectable({ providedIn: 'root' })
export class GameStateService {
  readonly developerToolsEnabled = isDevMode();
  readonly lightOn = signal(true);

  readonly electricity = signal(0);
  readonly totalElectricityEarned = signal(0);
  readonly ignitionCount = signal(0);

  readonly fear = signal(0);
  readonly totalFearEarned = signal(0);
  readonly darkSeconds = signal(0);
  readonly totalDarkSeconds = signal(0);
  readonly fearUnlocked = signal(false);

  readonly incidentPhase = signal<IncidentPhase>('idle');
  readonly storyStage = signal(0);
  readonly discoveredEvents = signal<string[]>([]);
  readonly currentEvent = signal<HorrorEventDefinition | null>(null);

  readonly upgrades = signal<Record<UpgradeId, number>>({ ...DEFAULT_UPGRADES });
  readonly shopOpen = signal(false);
  readonly archiveOpen = signal(false);
  readonly automationEnabled = signal(false);
  readonly notification = signal<GameNotification | null>(null);

  readonly electricityPerIgnition = computed(() => 1 + this.upgradeLevel('coil'));
  readonly passiveElectricityPerSecond = computed(() =>
    this.lightOn() ? this.upgradeLevel('capacitor') * 0.08 : 0
  );

  readonly darknessMultiplier = computed(() => {
    const seconds = this.darkSeconds();
    if (seconds >= 45) return 4.5;
    if (seconds >= 30) return 3.2;
    if (seconds >= 18) return 2.2;
    if (seconds >= 8) return 1.5;
    return 1;
  });

  readonly fearPerSecond = computed(() => {
    if (!this.fearUnlocked() || this.lightOn() || this.incidentActive()) {
      return 0;
    }
    return 0.2 * this.darknessMultiplier();
  });

  readonly incidentActive = computed(() => {
    const phase = this.incidentPhase();
    return phase !== 'idle' && phase !== 'complete';
  });

  readonly controlsLocked = computed(() => this.incidentActive());
  readonly wallSwitchUnlocked = computed(() => this.upgradeLevel('wallSwitch') > 0);
  readonly automationUnlocked = computed(() => this.upgradeLevel('automation') > 0);
  readonly storyProgress = computed(() => `${this.storyStage()}/${HORROR_STORY.length}`);
  readonly nextStoryEvent = computed(() => HORROR_STORY[this.storyStage()] ?? null);

  // La habitación empieza completamente vacía. Las anomalías persistentes solo
  // aparecen después de que la historia paranormal haya avanzado.
  readonly roomContaminationStage = computed(() => {
    if (!this.fearUnlocked()) return 0;
    const stage = this.storyStage();
    if (stage >= 5) return 3;
    if (stage >= 4) return 2;
    if (stage >= 3) return 1;
    return 0;
  });

  readonly incidentStatus = computed(() => {
    switch (this.incidentPhase()) {
      case 'flicker': return 'TENSIÓN INESTABLE';
      case 'blackout': return 'SIN SEÑAL';
      case 'reveal': return 'ERROR DE RED';
      default: return '';
    }
  });

  readonly upgradeDefinitions = ELECTRIC_UPGRADES;
  readonly storyDefinitions = HORROR_STORY;
  readonly incidentRequirements = INCIDENT_REQUIREMENTS;

  private lastTick = performance.now();
  private readonly tickIntervalMs = 100;
  private sessionAdvancedStory = false;
  private nextEventCheckAt = 0;
  private saveAccumulator = 0;
  private notificationTimer: number | null = null;
  private eventTimer: number | null = null;
  private incidentTimers: number[] = [];
  private incidentQueued = false;
  private incidentPreviewOnly = false;
  private automationAccumulator = 0;

  constructor() {
    this.load();
    this.scheduleNextEvent();
    this.scheduleTick();
  }

  toggleLight(): void {
    this.setLight(!this.lightOn());
  }

  setLight(on: boolean): void {
    if (this.controlsLocked() || this.lightOn() === on) {
      return;
    }

    this.applyLight(on, true);
  }

  toggleShop(): void {
    if (this.incidentActive()) return;
    this.shopOpen.update((open) => !open);
    if (this.shopOpen()) this.archiveOpen.set(false);
  }

  toggleArchive(): void {
    if (!this.fearUnlocked() || this.incidentActive()) return;
    this.archiveOpen.update((open) => !open);
    if (this.archiveOpen()) this.shopOpen.set(false);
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
    return Math.round(upgrade.baseCost * Math.pow(1.78, level));
  }

  isUpgradeUnlocked(upgrade: UpgradeDefinition): boolean {
    const enoughProgress = this.totalElectricityEarned() >= upgrade.unlockAtElectricity;
    const requirementMet = !upgrade.requires || this.upgradeLevel(upgrade.requires) > 0;
    return enoughProgress && requirementMet;
  }

  canBuy(upgrade: UpgradeDefinition): boolean {
    return this.isUpgradeUnlocked(upgrade)
      && this.upgradeLevel(upgrade.id) < upgrade.maxLevel
      && this.electricity() >= this.upgradeCost(upgrade);
  }

  buyUpgrade(upgrade: UpgradeDefinition): void {
    if (!this.canBuy(upgrade)) return;

    const level = this.upgradeLevel(upgrade.id);
    const cost = this.upgradeCost(upgrade);

    this.electricity.update((value) => Math.max(0, value - cost));
    this.upgrades.update((levels) => ({
      ...levels,
      [upgrade.id]: level + 1
    }));

    this.showNotification({
      eyebrow: 'MEJORA INSTALADA',
      title: upgrade.name,
      detail: upgrade.effectLabel(level + 1),
      tone: 'electric'
    });

    this.save();
  }

  setAutomation(enabled: boolean): void {
    if (!this.automationUnlocked() || this.incidentActive()) return;
    this.automationEnabled.set(enabled);
    this.automationAccumulator = 0;
    this.save();
  }

  resetGame(): void {
    this.cancelCurrentEvent();
    this.clearIncidentTimers();
    this.clearNotificationTimer();

    this.lightOn.set(true);
    this.electricity.set(0);
    this.totalElectricityEarned.set(0);
    this.ignitionCount.set(0);
    this.fear.set(0);
    this.totalFearEarned.set(0);
    this.darkSeconds.set(0);
    this.totalDarkSeconds.set(0);
    this.fearUnlocked.set(false);
    this.incidentPhase.set('idle');
    this.storyStage.set(0);
    this.discoveredEvents.set([]);
    this.upgrades.set({ ...DEFAULT_UPGRADES });
    this.automationEnabled.set(false);
    this.notification.set(null);
    this.shopOpen.set(false);
    this.archiveOpen.set(false);

    this.sessionAdvancedStory = false;
    this.incidentQueued = false;
    this.incidentPreviewOnly = false;
    this.automationAccumulator = 0;
    this.scheduleNextEvent();
    localStorage.removeItem(SAVE_KEY);
  }

  devAddElectricity(amount: number): void {
    if (!this.developerToolsEnabled || !Number.isFinite(amount) || amount <= 0) return;
    this.addElectricity(amount);
    this.showNotification({
      eyebrow: 'DEV',
      title: `+${Math.round(amount)} electricidad`,
      detail: 'Recurso añadido para pruebas.',
      tone: 'neutral'
    }, 1400);
    this.save();
  }

  devAddFear(amount: number): void {
    if (!this.developerToolsEnabled || !Number.isFinite(amount) || amount <= 0) return;
    this.devUnlockFear(false);
    this.addFear(amount);
    this.showNotification({
      eyebrow: 'DEV',
      title: `+${Math.round(amount)} miedo`,
      detail: 'Recurso añadido para pruebas.',
      tone: 'neutral'
    }, 1400);
    this.save();
  }

  devMaxElectricUpgrades(): void {
    if (!this.developerToolsEnabled) return;

    const levels = { ...this.upgrades() };
    for (const upgrade of ELECTRIC_UPGRADES) {
      levels[upgrade.id] = upgrade.maxLevel;
    }

    this.upgrades.set(levels);
    this.totalElectricityEarned.set(Math.max(this.totalElectricityEarned(), 500));
    this.electricity.set(Math.max(this.electricity(), 500));
    this.ignitionCount.set(Math.max(this.ignitionCount(), INCIDENT_REQUIREMENTS.ignitions));
    this.automationEnabled.set(false);
    this.showNotification({
      eyebrow: 'DEV',
      title: 'Sistema eléctrico preparado',
      detail: 'Todas las mejoras eléctricas están al máximo.',
      tone: 'neutral'
    }, 1800);
    this.save();
  }

  devPrepareIncident(): void {
    if (!this.developerToolsEnabled) return;

    this.totalElectricityEarned.set(Math.max(
      this.totalElectricityEarned(),
      INCIDENT_REQUIREMENTS.totalElectricity
    ));
    this.electricity.set(Math.max(this.electricity(), 150));
    this.ignitionCount.set(Math.max(this.ignitionCount(), INCIDENT_REQUIREMENTS.ignitions));
    this.upgrades.update((levels) => ({
      ...levels,
      [INCIDENT_REQUIREMENTS.requiredUpgrade]: Math.max(
        levels[INCIDENT_REQUIREMENTS.requiredUpgrade] ?? 0,
        1
      )
    }));
    this.showNotification({
      eyebrow: 'DEV',
      title: 'Incidente preparado',
      detail: 'La siguiente secuencia puede reproducirse directamente.',
      tone: 'neutral'
    }, 1800);
    this.save();
  }

  devTriggerIncident(): void {
    if (!this.developerToolsEnabled || this.incidentActive()) return;

    this.cancelCurrentEvent();
    this.clearIncidentTimers();
    this.closePanels();
    this.incidentQueued = false;
    this.incidentPhase.set('idle');
    this.incidentPreviewOnly = this.fearUnlocked();
    this.startIncident(true);
  }

  devUnlockFear(showNotice = true): void {
    if (!this.developerToolsEnabled) return;

    this.clearIncidentTimers();
    this.incidentQueued = false;
    this.incidentPreviewOnly = false;
    this.incidentPhase.set('complete');
    this.fearUnlocked.set(true);
    this.storyStage.set(Math.max(this.storyStage(), 1));
    this.discoveredEvents.update((events) =>
      events.includes(FIRST_CONTACT_EVENT.id) ? events : [FIRST_CONTACT_EVENT.id, ...events]
    );
    this.forceLight(true);
    this.darkSeconds.set(0);
    this.scheduleNextEvent();

    if (showNotice) {
      this.showNotification({
        eyebrow: 'DEV',
        title: 'Miedo desbloqueado',
        detail: 'Los eventos paranormales ya están disponibles.',
        tone: 'neutral'
      }, 1600);
    }
    this.save();
  }

  devTriggerStoryEvent(index: number): void {
    if (!this.developerToolsEnabled) return;

    const safeIndex = Math.max(0, Math.min(HORROR_STORY.length - 1, Math.floor(index)));
    const event = HORROR_STORY[safeIndex];
    if (!event) return;

    this.devUnlockFear(false);
    this.cancelCurrentEvent();
    this.clearIncidentTimers();
    this.closePanels();
    this.automationEnabled.set(false);
    this.automationAccumulator = 0;
    this.incidentPhase.set('complete');

    // Dejamos los capítulos anteriores marcados como descubiertos para que el
    // estado visual de la habitación sea coherente con el evento que probamos.
    const previousIds = HORROR_STORY.slice(0, safeIndex).map((item) => item.id);
    this.discoveredEvents.set(previousIds);
    this.storyStage.set(safeIndex);
    this.sessionAdvancedStory = false;
    this.forceLight(false);
    this.darkSeconds.set(event.minDarkSeconds);
    this.startEvent(event);
    this.save();
  }

  devForceLight(on: boolean): void {
    if (!this.developerToolsEnabled) return;
    this.applyLight(on, false);
  }

  private applyLight(on: boolean, rewardIgnition: boolean): void {
    const wasOn = this.lightOn();
    if (wasOn === on) return;

    // Algunos eventos solo terminan cuando el jugador decide encender la luz.
    // La figura de la silla desaparece en ese mismo gesto y la silla queda como residuo persistente.
    const activeEvent = this.currentEvent();
    if (on && activeEvent?.completion === 'light-on') {
      this.completeStoryEvent(activeEvent);
    }

    this.lightOn.set(on);
    this.automationAccumulator = 0;

    if (on) {
      this.darkSeconds.set(0);
      this.sessionAdvancedStory = false;

      // Los eventos normales se pierden si el jugador interrumpe la oscuridad antes de completarlos.
      if (this.currentEvent()) {
        this.cancelCurrentEvent();
      }

      if (rewardIgnition) {
        this.ignitionCount.update((value) => value + 1);
        this.addElectricity(this.electricityPerIgnition());
        this.queueIncidentIfReady();
      }
    } else {
      this.darkSeconds.set(0);
      this.sessionAdvancedStory = false;
      if (this.fearUnlocked()) this.scheduleNextEvent();
    }

    this.save();
  }

  private tick(time: number): void {
    const dt = Math.min(Math.max((time - this.lastTick) / 1000, 0), 0.25);
    this.lastTick = time;

    const passiveElectricity = this.passiveElectricityPerSecond() * dt;
    if (passiveElectricity > 0 && !this.incidentActive()) {
      this.addElectricity(passiveElectricity);
    }

    if (!this.lightOn() && !this.incidentActive()) {
      this.darkSeconds.update((value) => value + dt);
      this.totalDarkSeconds.update((value) => value + dt);

      const fearGain = this.fearPerSecond() * dt;
      if (fearGain > 0) this.addFear(fearGain);
      if (this.fearUnlocked()) this.tryStartStoryEvent(time);
    }

    if (this.automationEnabled() && this.automationUnlocked() && !this.incidentActive()) {
      this.automationAccumulator += dt;
      const target = this.lightOn() ? 5.5 : 6.5;
      if (this.automationAccumulator >= target) {
        this.automationAccumulator = 0;
        this.applyLight(!this.lightOn(), true);
      }
    }

    this.saveAccumulator += dt;
    if (this.saveAccumulator >= 4) {
      this.saveAccumulator = 0;
      this.save();
    }

    this.scheduleTick();
  }

  private scheduleTick(): void {
    window.setTimeout(() => this.tick(performance.now()), this.tickIntervalMs);
  }

  private queueIncidentIfReady(): void {
    if (this.fearUnlocked() || this.incidentQueued || this.incidentActive()) return;

    const ready = this.totalElectricityEarned() >= INCIDENT_REQUIREMENTS.totalElectricity
      && this.ignitionCount() >= INCIDENT_REQUIREMENTS.ignitions
      && this.upgradeLevel(INCIDENT_REQUIREMENTS.requiredUpgrade) > 0;

    if (!ready) return;

    this.incidentQueued = true;
    const timer = window.setTimeout(() => this.startIncident(), 1250);
    this.incidentTimers.push(timer);
  }

  private startIncident(force = false): void {
    if ((!force && this.fearUnlocked()) || this.incidentActive()) return;
    if (!force) this.incidentPreviewOnly = false;

    this.incidentQueued = false;
    this.closePanels();
    this.forceLight(true);
    this.automationEnabled.set(false);
    this.automationAccumulator = 0;
    this.cancelCurrentEvent();
    this.clearIncidentTimers();
    this.incidentPhase.set('flicker');

    const step = (delay: number, action: () => void): void => {
      const timer = window.setTimeout(action, delay);
      this.incidentTimers.push(timer);
    };

    step(280, () => this.forceLight(false));
    step(460, () => this.forceLight(true));
    step(760, () => this.forceLight(false));
    step(900, () => this.forceLight(true));
    step(1280, () => this.forceLight(false));
    step(1480, () => this.forceLight(true));
    step(2050, () => {
      this.forceLight(false);
      this.incidentPhase.set('blackout');
    });
    step(3900, () => this.incidentPhase.set('reveal'));
    step(5650, () => this.completeIncident());
  }

  private completeIncident(): void {
    this.forceLight(true);
    this.incidentPhase.set('complete');
    this.darkSeconds.set(0);
    this.sessionAdvancedStory = false;

    if (this.incidentPreviewOnly) {
      this.incidentPreviewOnly = false;
      this.showNotification({
        eyebrow: 'DEV · PREVISUALIZACIÓN',
        title: 'Incidente completado',
        detail: 'El progreso paranormal existente se ha conservado.',
        tone: 'neutral'
      }, 2200);
      this.scheduleNextEvent();
      this.save();
      return;
    }

    this.fearUnlocked.set(true);
    this.storyStage.set(1);
    this.discoveredEvents.set([FIRST_CONTACT_EVENT.id]);
    this.addFear(FIRST_CONTACT_EVENT.reward);
    this.scheduleNextEvent();

    this.showNotification({
      eyebrow: 'NUEVO RECURSO DESCUBIERTO',
      title: 'Miedo',
      detail: 'La oscuridad produce algo que la electricidad no puede explicar.',
      tone: 'fear'
    }, 5600);

    this.save();
  }

  private forceLight(on: boolean): void {
    this.lightOn.set(on);
    if (on) this.darkSeconds.set(0);
  }

  private tryStartStoryEvent(time: number): void {
    if (this.currentEvent() || this.sessionAdvancedStory || time < this.nextEventCheckAt) return;

    const event = HORROR_STORY[this.storyStage()];
    if (!event) {
      this.scheduleNextEvent();
      return;
    }

    if (this.darkSeconds() < event.minDarkSeconds) {
      this.nextEventCheckAt = time + 700;
      return;
    }

    this.startEvent(event);
  }

  private startEvent(event: HorrorEventDefinition): void {
    this.currentEvent.set(event);
    this.sessionAdvancedStory = true;

    if (this.eventTimer !== null) {
      window.clearTimeout(this.eventTimer);
      this.eventTimer = null;
    }

    // La escena de la silla no desaparece por tiempo: permanece inmóvil en la oscuridad
    // hasta que el jugador enciende la luz. Ese gesto es parte del propio evento.
    if (event.completion === 'light-on') {
      return;
    }

    this.eventTimer = window.setTimeout(() => {
      if (this.lightOn()) {
        this.currentEvent.set(null);
        return;
      }

      this.completeStoryEvent(event);
    }, event.durationMs);
  }

  private completeStoryEvent(event: HorrorEventDefinition): void {
    if (this.eventTimer !== null) {
      window.clearTimeout(this.eventTimer);
      this.eventTimer = null;
    }

    this.addFear(event.reward);
    this.storyStage.set(Math.max(this.storyStage(), event.storyStage));
    this.discoveredEvents.update((events) => events.includes(event.id) ? events : [...events, event.id]);
    this.currentEvent.set(null);

    const roomChanged = event.storyStage >= 3;
    this.showNotification({
      eyebrow: roomChanged ? 'LA HABITACIÓN HA CAMBIADO' : 'EVENTO DESCUBIERTO',
      title: event.title,
      detail: roomChanged
        ? `+${event.reward} miedo · algo ha quedado atrás`
        : `+${event.reward} miedo`,
      tone: 'fear'
    }, roomChanged ? 4700 : 3600);

    this.scheduleNextEvent();
    this.save();
  }

  private cancelCurrentEvent(): void {
    if (this.eventTimer !== null) {
      window.clearTimeout(this.eventTimer);
      this.eventTimer = null;
    }
    this.currentEvent.set(null);
  }

  private scheduleNextEvent(): void {
    this.nextEventCheckAt = performance.now() + 1800 + Math.random() * 1800;
  }

  private addElectricity(amount: number): void {
    if (!Number.isFinite(amount) || amount <= 0) return;
    this.electricity.update((value) => value + amount);
    this.totalElectricityEarned.update((value) => value + amount);
  }

  private addFear(amount: number): void {
    if (!Number.isFinite(amount) || amount <= 0) return;
    this.fear.update((value) => value + amount);
    this.totalFearEarned.update((value) => value + amount);
  }

  private showNotification(notification: GameNotification, duration = 3600): void {
    this.notification.set(notification);
    this.clearNotificationTimer();
    this.notificationTimer = window.setTimeout(() => this.notification.set(null), duration);
  }

  private clearNotificationTimer(): void {
    if (this.notificationTimer !== null) {
      window.clearTimeout(this.notificationTimer);
      this.notificationTimer = null;
    }
  }

  private clearIncidentTimers(): void {
    for (const timer of this.incidentTimers) window.clearTimeout(timer);
    this.incidentTimers = [];
  }

  private save(): void {
    const payload: SavedGame = {
      electricity: this.electricity(),
      totalElectricityEarned: this.totalElectricityEarned(),
      ignitionCount: this.ignitionCount(),
      fear: this.fear(),
      totalFearEarned: this.totalFearEarned(),
      totalDarkSeconds: this.totalDarkSeconds(),
      fearUnlocked: this.fearUnlocked(),
      incidentComplete: this.incidentPhase() === 'complete',
      storyStage: this.storyStage(),
      discoveredEvents: this.discoveredEvents(),
      upgrades: this.upgrades(),
      automationEnabled: this.automationEnabled()
    };

    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
    } catch {
      // El juego puede seguir funcionando sin almacenamiento local.
    }
  }

  private load(): void {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return;

      const saved = JSON.parse(raw) as Partial<SavedGame>;
      this.electricity.set(this.safeNumber(saved.electricity));
      this.totalElectricityEarned.set(this.safeNumber(saved.totalElectricityEarned));
      this.ignitionCount.set(Math.floor(this.safeNumber(saved.ignitionCount)));
      this.fear.set(this.safeNumber(saved.fear));
      this.totalFearEarned.set(this.safeNumber(saved.totalFearEarned));
      this.totalDarkSeconds.set(this.safeNumber(saved.totalDarkSeconds));
      this.upgrades.set({ ...DEFAULT_UPGRADES, ...(saved.upgrades ?? {}) });

      const incidentComplete = Boolean(saved.incidentComplete || saved.fearUnlocked);
      this.fearUnlocked.set(incidentComplete);
      this.incidentPhase.set(incidentComplete ? 'complete' : 'idle');
      this.storyStage.set(incidentComplete
        ? Math.min(HORROR_STORY.length, Math.max(1, Math.floor(this.safeNumber(saved.storyStage) || 1)))
        : 0
      );
      this.discoveredEvents.set(incidentComplete
        ? this.cleanEventIds(saved.discoveredEvents, FIRST_CONTACT_EVENT.id)
        : []
      );

      this.automationEnabled.set(
        Boolean(saved.automationEnabled) && this.upgradeLevel('automation') > 0
      );
    } catch {
      localStorage.removeItem(SAVE_KEY);
    }
  }

  private cleanEventIds(value: unknown, requiredId: string): string[] {
    const ids = Array.isArray(value)
      ? value.filter((id): id is string => typeof id === 'string')
      : [];
    return ids.includes(requiredId) ? ids : [requiredId, ...ids];
  }

  private safeNumber(value: unknown): number {
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0;
  }
}
