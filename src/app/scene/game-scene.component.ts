import {
  ChangeDetectionStrategy,
  Component,
  CUSTOM_ELEMENTS_SCHEMA,
  computed,
  inject
} from '@angular/core';
import { NgtArgs, extend } from 'angular-three';
import * as THREE from 'three';
import { GameStateService } from '../game/game-state.service';

extend(THREE);

@Component({
  selector: 'app-game-scene',
  standalone: true,
  imports: [NgtArgs],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <!-- Luz ambiental mínima: incluso a oscuras distinguimos volúmenes, pero no detalles. -->
    <ngt-ambient-light [intensity]="game.lightOn() ? 0.11 : 0.018" />
    <ngt-hemisphere-light
      [intensity]="game.lightOn() ? 0.12 : 0.014"
      color="#c7c1ad"
      groundColor="#08090a"
    />

    <!-- La bombilla es ahora la fuente real de iluminación de la habitación. -->
    <ngt-point-light
      [position]="[0, 4.25, -0.75]"
      color="#ffd98a"
      [intensity]="bulbIntensity()"
      [distance]="12"
      [decay]="2"
      castShadow
    />

    <!-- Durante el evento de la silla hay una luz fría apenas perceptible. -->
    @if (boundFigureVisible()) {
      <ngt-point-light
        [position]="[-0.2, 2.45, 2.25]"
        color="#8e9ba3"
        [intensity]="1.15"
        [distance]="7"
        [decay]="2"
      />
    }

    <!-- Habitación vacía. La geometría será reutilizable cuando añadamos más habitaciones. -->
    <ngt-group>
      <ngt-mesh [position]="[0, -0.08, -0.25]" receiveShadow>
        <ngt-box-geometry *args="[11, 0.16, 10]" />
        <ngt-mesh-standard-material color="#151617" [roughness]="0.92" />
      </ngt-mesh>

      <ngt-mesh [position]="[0, 3, -5]" receiveShadow>
        <ngt-box-geometry *args="[11, 6, 0.16]" />
        <ngt-mesh-standard-material color="#1a1b1c" [roughness]="0.96" />
      </ngt-mesh>

      <ngt-mesh [position]="[-5.5, 3, -0.25]" receiveShadow>
        <ngt-box-geometry *args="[0.16, 6, 10]" />
        <ngt-mesh-standard-material color="#171819" [roughness]="0.96" />
      </ngt-mesh>

      <ngt-mesh [position]="[5.5, 3, -0.25]" receiveShadow>
        <ngt-box-geometry *args="[0.16, 6, 10]" />
        <ngt-mesh-standard-material color="#171819" [roughness]="0.96" />
      </ngt-mesh>

      <ngt-mesh [position]="[0, 6, -0.25]" receiveShadow>
        <ngt-box-geometry *args="[11, 0.16, 10]" />
        <ngt-mesh-standard-material color="#121314" [roughness]="0.94" />
      </ngt-mesh>
    </ngt-group>

    <!-- Bombilla 3D sencilla, sin asset externo. -->
    <ngt-group [position]="[0, 0, -0.75]">
      <ngt-mesh [position]="[0, 5.52, 0]" castShadow>
        <ngt-cylinder-geometry *args="[0.022, 0.022, 0.95, 10]" />
        <ngt-mesh-standard-material color="#222222" [roughness]="0.8" />
      </ngt-mesh>

      <ngt-mesh [position]="[0, 4.93, 0]" castShadow>
        <ngt-cylinder-geometry *args="[0.23, 0.21, 0.34, 20]" />
        <ngt-mesh-standard-material color="#555659" [metalness]="0.58" [roughness]="0.38" />
      </ngt-mesh>

      <ngt-mesh [position]="[0, 4.53, 0]" [scale]="[0.86, 1.13, 0.86]" castShadow>
        <ngt-sphere-geometry *args="[0.42, 28, 20]" />
        <ngt-mesh-physical-material
          [color]="game.lightOn() ? '#fff1b1' : '#73777a'"
          [emissive]="game.lightOn() ? '#ffc84f' : '#000000'"
          [emissiveIntensity]="game.lightOn() ? 1.45 : 0"
          [roughness]="0.18"
          [metalness]="0"
          [transmission]="game.lightOn() ? 0.28 : 0.08"
          [transparent]="true"
          [opacity]="0.92"
        />
      </ngt-mesh>

      <ngt-mesh [position]="[0, 4.5, 0.02]" [rotation]="[Math.PI / 2, 0, 0]">
        <ngt-torus-geometry *args="[0.13, 0.018, 8, 24, Math.PI]" />
        <ngt-mesh-standard-material
          [color]="game.lightOn() ? '#ffd65e' : '#403d35'"
          [emissive]="game.lightOn() ? '#ffb52e' : '#000000'"
          [emissiveIntensity]="game.lightOn() ? 2 : 0"
        />
      </ngt-mesh>
    </ngt-group>

    <!-- Primer residuo paranormal permanente: la silla. -->
    @if (chairVisible()) {
      <ngt-group [position]="chairPosition()" [rotation]="chairRotation()">
        <!-- asiento -->
        <ngt-mesh [position]="[0, 0.82, 0]" castShadow receiveShadow>
          <ngt-box-geometry *args="[1.08, 0.16, 1.02]" />
          <ngt-mesh-standard-material color="#302821" [roughness]="0.9" />
        </ngt-mesh>

        <!-- respaldo -->
        <ngt-mesh [position]="[0, 1.54, -0.43]" castShadow receiveShadow>
          <ngt-box-geometry *args="[1.02, 1.28, 0.14]" />
          <ngt-mesh-standard-material color="#29231e" [roughness]="0.93" />
        </ngt-mesh>

        <!-- patas -->
        @for (leg of chairLegs; track $index) {
          <ngt-mesh [position]="leg" castShadow>
            <ngt-box-geometry *args="[0.12, 0.84, 0.12]" />
            <ngt-mesh-standard-material color="#241f1a" [roughness]="0.92" />
          </ngt-mesh>
        }

        <!-- La figura solo existe en la oscuridad. Al encender, desaparece y queda la silla. -->
        @if (boundFigureVisible()) {
          <ngt-group [position]="[0, 0, 0.06]">
            <!-- torso -->
            <ngt-mesh [position]="[0, 1.78, 0]" [rotation]="[-0.08, 0, 0]" castShadow>
              <ngt-box-geometry *args="[0.7, 1.16, 0.42]" />
              <ngt-mesh-standard-material color="#161719" [roughness]="0.98" />
            </ngt-mesh>

            <!-- piernas -->
            <ngt-mesh [position]="[-0.22, 0.62, 0.2]" [rotation]="[0.14, 0, -0.04]" castShadow>
              <ngt-cylinder-geometry *args="[0.105, 0.13, 1.18, 10]" />
              <ngt-mesh-standard-material color="#111214" [roughness]="1" />
            </ngt-mesh>
            <ngt-mesh [position]="[0.22, 0.62, 0.2]" [rotation]="[0.1, 0, 0.05]" castShadow>
              <ngt-cylinder-geometry *args="[0.105, 0.13, 1.18, 10]" />
              <ngt-mesh-standard-material color="#111214" [roughness]="1" />
            </ngt-mesh>

            <!-- brazos caídos y sujetos -->
            <ngt-mesh [position]="[-0.48, 1.72, 0.05]" [rotation]="[0, 0, -0.34]" castShadow>
              <ngt-cylinder-geometry *args="[0.075, 0.095, 0.92, 9]" />
              <ngt-mesh-standard-material color="#171719" [roughness]="1" />
            </ngt-mesh>
            <ngt-mesh [position]="[0.48, 1.72, 0.05]" [rotation]="[0, 0, 0.34]" castShadow>
              <ngt-cylinder-geometry *args="[0.075, 0.095, 0.92, 9]" />
              <ngt-mesh-standard-material color="#171719" [roughness]="1" />
            </ngt-mesh>

            <!-- cuerdas sobre torso y muñecas -->
            <ngt-mesh [position]="[0, 1.68, 0.235]" [rotation]="[0, 0, 0.02]" castShadow>
              <ngt-box-geometry *args="[0.82, 0.055, 0.045]" />
              <ngt-mesh-standard-material color="#6e5c40" [roughness]="1" />
            </ngt-mesh>
            <ngt-mesh [position]="[0, 1.5, 0.238]" [rotation]="[0, 0, -0.03]" castShadow>
              <ngt-box-geometry *args="[0.8, 0.05, 0.045]" />
              <ngt-mesh-standard-material color="#6e5c40" [roughness]="1" />
            </ngt-mesh>

            <!-- cuello y cabeza vencida hacia un lado. Sin gore: la postura cuenta la historia. -->
            <ngt-group [position]="[0.14, 2.55, 0]" [rotation]="[0.16, 0.08, -0.82]">
              <ngt-mesh [position]="[0, -0.22, 0]" castShadow>
                <ngt-cylinder-geometry *args="[0.09, 0.1, 0.34, 9]" />
                <ngt-mesh-standard-material color="#30302d" [roughness]="1" />
              </ngt-mesh>
              <ngt-mesh [position]="[0.03, 0.12, 0]" [scale]="[0.9, 1.12, 0.88]" castShadow>
                <ngt-sphere-geometry *args="[0.33, 18, 14]" />
                <ngt-mesh-standard-material color="#554a39" [roughness]="1" />
              </ngt-mesh>
              <ngt-mesh [position]="[0.03, -0.11, 0.01]" [rotation]="[Math.PI / 2, 0, 0]" castShadow>
                <ngt-torus-geometry *args="[0.23, 0.025, 7, 18]" />
                <ngt-mesh-standard-material color="#30291f" [roughness]="1" />
              </ngt-mesh>
            </ngt-group>
          </ngt-group>
        }
      </ngt-group>
    }
  `
})
export class GameSceneComponent {
  protected readonly game = inject(GameStateService);
  protected readonly Math = Math;

  protected readonly chairLegs: readonly [number, number, number][] = [
    [-0.42, 0.4, -0.36],
    [0.42, 0.4, -0.36],
    [-0.42, 0.4, 0.36],
    [0.42, 0.4, 0.36]
  ];

  protected readonly boundFigureVisible = computed(
    () => !this.game.lightOn() && this.game.currentEvent()?.visual === 'bound-man'
  );

  protected readonly chairVisible = computed(
    () => this.game.roomContaminationStage() > 0 || this.boundFigureVisible()
  );

  protected readonly bulbIntensity = computed(() => {
    if (!this.game.lightOn()) return 0;
    return this.game.incidentActive() ? 18 : 34;
  });

  protected readonly chairPosition = computed<[number, number, number]>(() => {
    const stage = this.game.roomContaminationStage();
    if (stage >= 3) return [2.15, 0.02, -2.95];
    if (stage >= 2) return [-0.3, 0.02, -2.7];
    return [-2.05, 0.02, -3.2];
  });

  protected readonly chairRotation = computed<[number, number, number]>(() => {
    const stage = this.game.roomContaminationStage();
    if (stage >= 3) return [0.06, 0.3, 1.38];
    if (stage >= 2) return [0, -0.18, -0.035];
    return [0, 0.22, 0];
  });
}
