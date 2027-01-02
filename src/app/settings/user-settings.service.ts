import { Injectable, computed, signal } from '@angular/core';

const SETTINGS_KEY = 'angular-bombilla-horror-settings';
const DEFAULT_BRIGHTNESS = 90;

interface SavedSettings {
  brightness: number;
}

@Injectable({ providedIn: 'root' })
export class UserSettingsService {
  readonly brightness = signal(DEFAULT_BRIGHTNESS);
  readonly brightnessMultiplier = computed(() => this.brightness() / 100);

  constructor() {
    this.load();
  }

  setBrightness(value: number): void {
    if (!Number.isFinite(value)) return;
    this.brightness.set(Math.round(this.clamp(value, 60, 140)));
    this.save();
  }

  reset(): void {
    this.brightness.set(DEFAULT_BRIGHTNESS);
    this.save();
  }

  private load(): void {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (!raw) return;

      const parsed = JSON.parse(raw) as Partial<SavedSettings>;
      if (typeof parsed.brightness === 'number' && Number.isFinite(parsed.brightness)) {
        this.brightness.set(Math.round(this.clamp(parsed.brightness, 60, 140)));
      }
    } catch {
      // Una configuración corrupta no debe impedir arrancar el juego.
    }
  }

  private save(): void {
    const settings: SavedSettings = {
      brightness: this.brightness()
    };

    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // El juego debe seguir funcionando aunque el navegador bloquee storage.
    }
  }

  private clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
  }
}
