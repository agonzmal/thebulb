import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  ViewChild,
  inject,
  signal
} from '@angular/core';
import { GameStateService } from './game/game-state.service';
import { GameSceneComponent } from './scene/game-scene.component';
import { UserSettingsService } from './settings/user-settings.service';

interface RopePoint {
  x: number;
  y: number;
  oldX: number;
  oldY: number;
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [GameSceneComponent],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AppComponent implements OnDestroy {
  protected readonly game = inject(GameStateService);
  protected readonly settings = inject(UserSettingsService);
  @ViewChild('pullSwitch', { read: ElementRef })
  private pullSwitch?: ElementRef<HTMLElement>;

  readonly isOn = this.game.lightOn;
  readonly developerPanelOpen = signal(false);
  readonly settingsOpen = signal(false);
  readonly ropePath = signal('');
  readonly handleX = signal(0);
  readonly handleY = signal(344);

  protected isDragging = false;

  private readonly restLength = 344;
  private readonly maxStretch = 72;
  private readonly toggleThreshold = 48;
  private readonly pointCount = 19;
  private readonly svgHalfWidth = 300;
  private readonly svgHeight = 500;

  // Valores conservadores: buscamos una cuerda estable antes que una cuerda elástica.
  private readonly gravity = 0.36;
  private readonly airDrag = 0.986;
  private readonly maxPointSpeed = 12;
  private readonly maxReleaseSpeed = 7.5;
  private readonly constraintIterations = 18;
  private readonly lengthRecovery = 0.105;
  private readonly fixedStepMs = 1000 / 60;
  private readonly maxSubsteps = 4;

  private points: RopePoint[] = [];
  private ropeLength = this.restLength;
  private dragTarget = { x: 0, y: this.restLength };
  private animationFrame: number | null = null;
  private lastFrameTime = 0;
  private accumulatorMs = 0;

  private pointerVelocityX = 0;
  private pointerVelocityY = 0;
  private lastPointerTime = 0;
  private maxStretchDuringDrag = 0;

  constructor() {
    this.resetRope();
    this.renderRope();
  }

  ngOnDestroy(): void {
    this.stopPhysics();
  }

  protected onPointerDown(event: PointerEvent): void {
    event.preventDefault();

    this.isDragging = true;
    this.maxStretchDuringDrag = Math.max(0, this.ropeLength - this.restLength);
    this.pointerVelocityX = 0;
    this.pointerVelocityY = 0;
    this.lastPointerTime = performance.now();

    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
    this.updateDragTarget(event.clientX, event.clientY);
    this.startPhysics();
  }

  protected onPointerMove(event: PointerEvent): void {
    if (!this.isDragging) {
      return;
    }

    const now = performance.now();
    const dt = Math.max((now - this.lastPointerTime) / 1000, 0.001);
    const previousTargetX = this.dragTarget.x;
    const previousTargetY = this.dragTarget.y;

    this.updateDragTarget(event.clientX, event.clientY);

    // La velocidad procede del extremo REAL de la cuerda, no del cursor.
    // Así no acumulamos energía si el ratón sigue más allá del alcance máximo.
    const vx = (this.dragTarget.x - previousTargetX) / dt;
    const vy = (this.dragTarget.y - previousTargetY) / dt;

    this.pointerVelocityX = this.pointerVelocityX * 0.72 + vx * 0.28;
    this.pointerVelocityY = this.pointerVelocityY * 0.72 + vy * 0.28;
    this.lastPointerTime = now;
  }

  protected onPointerUp(event: PointerEvent): void {
    if (!this.isDragging) {
      return;
    }

    this.isDragging = false;

    const target = event.currentTarget as HTMLElement;
    if (target.hasPointerCapture?.(event.pointerId)) {
      target.releasePointerCapture(event.pointerId);
    }

    // Transfiere una cantidad limitada del gesto a los últimos eslabones.
    // Cuanto más se haya estirado la cuerda, más amortiguamos el latigazo.
    const stretchRatio = this.clamp(this.maxStretchDuringDrag / this.maxStretch, 0, 1);
    const releaseDamping = 1 - stretchRatio * 0.72;
    const frameVx = this.clamp(
      (this.pointerVelocityX / 60) * releaseDamping,
      -this.maxReleaseSpeed,
      this.maxReleaseSpeed
    );
    const frameVy = this.clamp(
      (this.pointerVelocityY / 60) * releaseDamping,
      -this.maxReleaseSpeed,
      this.maxReleaseSpeed
    );

    const affectedPoints = 5;
    for (let i = 0; i < affectedPoints; i++) {
      const index = this.points.length - 1 - i;
      if (index <= 0) {
        break;
      }

      const weight = 1 - i / affectedPoints;
      const point = this.points[index];
      point.oldX = point.x - frameVx * weight;
      point.oldY = point.y - frameVy * weight;
    }

    // Importante: ya no existe un "muelle" de longitud con velocidad propia.
    // La longitud extra se recupera progresivamente y nunca puede rebotar por encima.
    this.ropeLength = this.clamp(this.ropeLength, this.restLength, this.restLength + this.maxStretch);

    if (this.maxStretchDuringDrag >= this.toggleThreshold) {
      this.toggleLight();
    }

    this.startPhysics();
  }

  protected onKeyboardToggle(event: KeyboardEvent): void {
    if (event.key !== 'Enter' && event.key !== ' ') {
      return;
    }

    event.preventDefault();
    this.toggleLight();

    this.ropeLength = this.restLength + 28;
    const end = this.points[this.points.length - 1];
    end.x += 7;
    end.y += 22;
    end.oldX = end.x - 3;
    end.oldY = end.y - 2;
    this.startPhysics();
  }

  protected toggleShop(): void {
    this.settingsOpen.set(false);
    this.developerPanelOpen.set(false);
    this.game.toggleShop();
  }

  protected toggleArchive(): void {
    this.settingsOpen.set(false);
    this.developerPanelOpen.set(false);
    this.game.toggleArchive();
  }

  protected toggleSettings(): void {
    const next = !this.settingsOpen();
    this.game.closePanels();
    this.developerPanelOpen.set(false);
    this.settingsOpen.set(next);
  }

  protected closeSettings(): void {
    this.settingsOpen.set(false);
  }

  protected onBrightnessInput(event: Event): void {
    const target = event.target as HTMLInputElement | null;
    if (!target) return;
    this.settings.setBrightness(Number(target.value));
  }

  protected toggleDeveloperPanel(): void {
    if (!this.game.developerToolsEnabled) return;
    this.developerPanelOpen.update((open) => !open);
    if (this.developerPanelOpen()) {
      this.settingsOpen.set(false);
      this.game.closePanels();
    }
  }

  private resetRope(): void {
    const segment = this.restLength / (this.pointCount - 1);
    this.points = Array.from({ length: this.pointCount }, (_, index) => {
      const y = index * segment;
      return { x: 0, y, oldX: 0, oldY: y };
    });
    this.ropeLength = this.restLength;
    this.dragTarget = { x: 0, y: this.restLength };
  }

  private updateDragTarget(clientX: number, clientY: number): void {
    const anchor = this.getAnchorPoint();
    let x = clientX - anchor.x;
    let y = Math.max(8, clientY - anchor.y);
    const radius = Math.max(Math.hypot(x, y), 0.0001);

    const stretch = this.clamp(radius - this.restLength, 0, this.maxStretch);
    this.ropeLength = this.restLength + stretch;
    this.maxStretchDuringDrag = Math.max(this.maxStretchDuringDrag, stretch);

    // El extremo no puede atravesar el límite físico de la cuerda.
    const maxRadius = this.ropeLength;
    if (radius > maxRadius) {
      const scale = maxRadius / radius;
      x *= scale;
      y *= scale;
    }

    this.dragTarget = {
      x: this.clamp(x, -this.svgHalfWidth + 18, this.svgHalfWidth - 18),
      y: this.clamp(y, 8, this.svgHeight - 22)
    };
  }

  private getAnchorPoint(): { x: number; y: number } {
    const element = this.pullSwitch?.nativeElement;
    if (!element) {
      return { x: window.innerWidth / 2 + 112, y: 0 };
    }

    const rect = element.getBoundingClientRect();
    return {
      x: rect.left + rect.width / 2,
      y: rect.top
    };
  }

  private startPhysics(): void {
    if (this.animationFrame !== null) {
      return;
    }

    this.lastFrameTime = performance.now();
    this.accumulatorMs = 0;

    const tick = (time: number): void => {
      const frameMs = Math.min(Math.max(time - this.lastFrameTime, 0), 80);
      this.lastFrameTime = time;
      this.accumulatorMs += frameMs;

      let substeps = 0;
      while (this.accumulatorMs >= this.fixedStepMs && substeps < this.maxSubsteps) {
        this.stepPhysics();
        this.accumulatorMs -= this.fixedStepMs;
        substeps++;
      }

      // En monitores de refresco alto puede no haber substep en un frame.
      // Renderizamos el último estado válido igualmente.
      this.renderRope();

      if (!this.isDragging && this.isAtRest()) {
        this.settleRope();
        this.renderRope();
        this.animationFrame = null;
        return;
      }

      this.animationFrame = requestAnimationFrame(tick);
    };

    this.animationFrame = requestAnimationFrame(tick);
  }

  private stepPhysics(): void {
    if (!this.validateState()) {
      this.settleRope();
      return;
    }

    this.recoverLength();
    this.integrate();
    this.solveConstraints();
    this.limitPointVelocities();

    if (!this.validateState()) {
      this.settleRope();
    }
  }

  private recoverLength(): void {
    if (this.isDragging) {
      return;
    }

    const stretch = this.ropeLength - this.restLength;
    if (stretch <= 0.03) {
      this.ropeLength = this.restLength;
      return;
    }

    // Aproximación monotónica: siempre se acerca a restLength, nunca la atraviesa.
    this.ropeLength -= stretch * this.lengthRecovery;
    this.ropeLength = this.clamp(this.ropeLength, this.restLength, this.restLength + this.maxStretch);
  }

  private integrate(): void {
    const lastIndex = this.points.length - 1;

    for (let i = 1; i < this.points.length; i++) {
      const point = this.points[i];

      if (this.isDragging && i === lastIndex) {
        point.oldX = point.x;
        point.oldY = point.y;
        point.x = this.dragTarget.x;
        point.y = this.dragTarget.y;
        continue;
      }

      let vx = (point.x - point.oldX) * this.airDrag;
      let vy = (point.y - point.oldY) * this.airDrag;
      const speed = Math.hypot(vx, vy);

      if (speed > this.maxPointSpeed) {
        const scale = this.maxPointSpeed / speed;
        vx *= scale;
        vy *= scale;
      }

      point.oldX = point.x;
      point.oldY = point.y;
      point.x += vx;
      point.y += vy + this.gravity;
    }
  }

  private solveConstraints(): void {
    const segmentLength = this.clamp(
      this.ropeLength / (this.points.length - 1),
      this.restLength / (this.points.length - 1),
      (this.restLength + this.maxStretch) / (this.points.length - 1)
    );
    const lastIndex = this.points.length - 1;

    for (let iteration = 0; iteration < this.constraintIterations; iteration++) {
      const anchor = this.points[0];
      anchor.x = 0;
      anchor.y = 0;

      if (this.isDragging) {
        const end = this.points[lastIndex];
        end.x = this.dragTarget.x;
        end.y = this.dragTarget.y;
      }

      for (let i = 0; i < lastIndex; i++) {
        const a = this.points[i];
        const b = this.points[i + 1];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distance = Math.hypot(dx, dy);

        if (!Number.isFinite(distance) || distance < 0.0001) {
          continue;
        }

        // Limitamos la corrección por iteración para evitar teletransportes de puntos.
        const rawError = (distance - segmentLength) / distance;
        const error = this.clamp(rawError, -0.45, 0.45);
        const aPinned = i === 0;
        const bPinned = this.isDragging && i + 1 === lastIndex;

        if (aPinned && bPinned) {
          continue;
        }

        if (aPinned) {
          b.x -= dx * error;
          b.y -= dy * error;
        } else if (bPinned) {
          a.x += dx * error;
          a.y += dy * error;
        } else {
          const correctionX = dx * error * 0.5;
          const correctionY = dy * error * 0.5;
          a.x += correctionX;
          a.y += correctionY;
          b.x -= correctionX;
          b.y -= correctionY;
        }
      }

      this.keepPointsInBounds();
    }

    this.points[0].x = 0;
    this.points[0].y = 0;
  }

  private limitPointVelocities(): void {
    for (let i = 1; i < this.points.length; i++) {
      const point = this.points[i];
      let vx = point.x - point.oldX;
      let vy = point.y - point.oldY;
      const speed = Math.hypot(vx, vy);

      if (speed <= this.maxPointSpeed || speed === 0) {
        continue;
      }

      const scale = this.maxPointSpeed / speed;
      vx *= scale;
      vy *= scale;
      point.oldX = point.x - vx;
      point.oldY = point.y - vy;
    }
  }

  private keepPointsInBounds(): void {
    const maxX = this.svgHalfWidth - 8;
    const maxY = this.svgHeight - 8;

    for (let i = 1; i < this.points.length; i++) {
      const point = this.points[i];
      point.x = this.clamp(point.x, -maxX, maxX);
      point.y = this.clamp(point.y, -18, maxY);
    }
  }

  private validateState(): boolean {
    if (!Number.isFinite(this.ropeLength)) {
      return false;
    }

    if (this.ropeLength < this.restLength - 0.1 || this.ropeLength > this.restLength + this.maxStretch + 0.1) {
      return false;
    }

    for (const point of this.points) {
      if (
        !Number.isFinite(point.x) ||
        !Number.isFinite(point.y) ||
        !Number.isFinite(point.oldX) ||
        !Number.isFinite(point.oldY)
      ) {
        return false;
      }

      // Un punto muy fuera del lienzo indica que la simulación ha divergido.
      if (Math.abs(point.x) > this.svgHalfWidth * 2 || point.y < -this.svgHeight || point.y > this.svgHeight * 2) {
        return false;
      }
    }

    return true;
  }

  private renderRope(): void {
    if (this.points.length < 2 || !this.validateState()) {
      this.settleRope();
    }

    const offsetX = this.svgHalfWidth;
    const first = this.points[0];
    let path = `M ${this.round(first.x + offsetX)} ${this.round(first.y)}`;

    for (let i = 1; i < this.points.length - 1; i++) {
      const point = this.points[i];
      const next = this.points[i + 1];
      const midX = (point.x + next.x) * 0.5 + offsetX;
      const midY = (point.y + next.y) * 0.5;
      path += ` Q ${this.round(point.x + offsetX)} ${this.round(point.y)} ${this.round(midX)} ${this.round(midY)}`;
    }

    const end = this.points[this.points.length - 1];
    path += ` L ${this.round(end.x + offsetX)} ${this.round(end.y)}`;

    this.ropePath.set(path);
    this.handleX.set(this.clamp(end.x, -this.svgHalfWidth + 8, this.svgHalfWidth - 8));
    this.handleY.set(this.clamp(end.y, -8, this.svgHeight - 8));
  }

  private isAtRest(): boolean {
    if (Math.abs(this.ropeLength - this.restLength) > 0.12) {
      return false;
    }

    let motion = 0;
    for (let i = 1; i < this.points.length; i++) {
      const point = this.points[i];
      motion += Math.abs(point.x - point.oldX) + Math.abs(point.y - point.oldY);
    }

    const end = this.points[this.points.length - 1];
    return motion < 0.34 && Math.abs(end.x) < 0.55 && Math.abs(end.y - this.restLength) < 0.75;
  }

  private settleRope(): void {
    this.ropeLength = this.restLength;
    const segment = this.restLength / (this.points.length - 1);

    for (let i = 0; i < this.points.length; i++) {
      const y = i * segment;
      this.points[i].x = 0;
      this.points[i].oldX = 0;
      this.points[i].y = y;
      this.points[i].oldY = y;
    }
  }

  private stopPhysics(): void {
    if (this.animationFrame !== null) {
      cancelAnimationFrame(this.animationFrame);
      this.animationFrame = null;
    }
  }

  private toggleLight(): void {
    this.game.toggleLight();
  }

  protected formatNumber(value: number): string {
    if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
    if (value >= 1_000) return `${(value / 1_000).toFixed(2)}k`;
    if (value >= 100) return value.toFixed(0);
    return value.toFixed(1);
  }

  private round(value: number): number {
    return Math.round(value * 10) / 10;
  }

  private clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
  }
}
