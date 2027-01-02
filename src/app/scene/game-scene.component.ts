import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  NgZone,
  OnDestroy,
  ViewChild,
  effect,
  inject
} from '@angular/core';
import * as THREE from 'three';
import { GameStateService } from '../game/game-state.service';
import { UserSettingsService } from '../settings/user-settings.service';

interface LightingTarget {
  ambient: number;
  hemisphere: number;
  residual: number;
  bulb: number;
  spot: number;
  exposure: number;
  background: THREE.Color;
}

@Component({
  selector: 'app-game-scene',
  standalone: true,
  template: '<canvas #canvas class="scene-canvas" aria-hidden="true"></canvas>',
  styles: [`
    :host {
      display: block;
      width: 100%;
      height: 100%;
    }

    .scene-canvas {
      display: block;
      width: 100%;
      height: 100%;
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class GameSceneComponent implements AfterViewInit, OnDestroy {
  @ViewChild('canvas', { static: true })
  private canvasRef!: ElementRef<HTMLCanvasElement>;

  private readonly game = inject(GameStateService);
  private readonly settings = inject(UserSettingsService);
  private readonly zone = inject(NgZone);

  private renderer?: THREE.WebGLRenderer;
  private scene?: THREE.Scene;
  private camera?: THREE.PerspectiveCamera;
  private resizeObserver?: ResizeObserver;
  private renderRequestId: number | null = null;
  private lightingAnimationFrame: number | null = null;

  private ambientLight?: THREE.AmbientLight;
  private hemisphereLight?: THREE.HemisphereLight;
  private residualLight?: THREE.DirectionalLight;
  private residualLightTarget?: THREE.Object3D;
  private bulbLight?: THREE.PointLight;
  private bulbSpotLight?: THREE.SpotLight;
  private bulbGlassMaterial?: THREE.MeshPhysicalMaterial;
  private filamentMaterial?: THREE.MeshStandardMaterial;
  private chairGroup?: THREE.Group;
  private boundManGroup?: THREE.Group;

  private lastLightOn: boolean | null = null;
  private lastIncidentActive: boolean | null = null;
  private lastBrightness: number | null = null;

  constructor() {
    effect(() => {
      const lightOn = this.game.lightOn();
      const incidentActive = this.game.incidentActive();
      const contaminationStage = this.game.roomContaminationStage();
      const currentVisual = this.game.currentEvent()?.visual ?? null;
      const brightness = this.settings.brightness();

      this.syncLighting(lightOn, incidentActive, false, brightness);
      this.syncParanormalState(lightOn, contaminationStage, currentVisual);
      this.queueRender();
    });
  }

  ngAfterViewInit(): void {
    this.createScene();
    this.syncLighting(
      this.game.lightOn(),
      this.game.incidentActive(),
      true,
      this.settings.brightness()
    );
    this.syncParanormalState(
      this.game.lightOn(),
      this.game.roomContaminationStage(),
      this.game.currentEvent()?.visual ?? null
    );
    this.observeSize();
    this.queueRender();
  }

  ngOnDestroy(): void {
    if (this.renderRequestId !== null) {
      cancelAnimationFrame(this.renderRequestId);
      this.renderRequestId = null;
    }

    if (this.lightingAnimationFrame !== null) {
      cancelAnimationFrame(this.lightingAnimationFrame);
      this.lightingAnimationFrame = null;
    }

    this.resizeObserver?.disconnect();
    this.disposeScene();
  }

  private createScene(): void {
    const canvas = this.canvasRef.nativeElement;
    const dpr = window.devicePixelRatio || 1;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: dpr <= 1.75,
      alpha: false,
      powerPreference: 'high-performance',
      stencil: false
    });

    this.renderer.setPixelRatio(Math.min(dpr, 1.5));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    // La habitación es prácticamente estática. Evitamos regenerar el mapa de
    // sombras en cada render y solo lo invalidamos cuando algo relevante cambia.
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#080b0f');

    this.camera = new THREE.PerspectiveCamera(48, 1, 0.1, 50);
    this.camera.position.set(0, 3.05, 8.6);
    this.camera.lookAt(0, 1.82, -1.95);

    this.createLights();
    this.createRoom();
    this.createBulb();
    this.createChairAndFigure();
  }

  private createLights(): void {
    if (!this.scene) return;

    // Iluminación global. No pertenece a ningún evento: cuando la bombilla se
    // apaga simula la mínima luz residual con la que el ojo acaba distinguiendo
    // paredes, suelo y siluetas.
    this.ambientLight = new THREE.AmbientLight('#bac4cb', 0.26);
    this.scene.add(this.ambientLight);

    this.hemisphereLight = new THREE.HemisphereLight('#91a1ad', '#171b18', 0.24);
    this.scene.add(this.hemisphereLight);

    this.residualLightTarget = new THREE.Object3D();
    this.residualLightTarget.position.set(0, 0.9, -2.7);
    this.scene.add(this.residualLightTarget);

    this.residualLight = new THREE.DirectionalLight('#8198aa', 0.18);
    this.residualLight.position.set(-2.8, 4.2, 3.2);
    this.residualLight.target = this.residualLightTarget;
    this.residualLight.castShadow = false;
    this.scene.add(this.residualLight);

    // Rebote cálido de la bombilla. No genera sombras: una PointLight con
    // sombras necesita seis mapas de profundidad y es demasiado cara aquí.
    this.bulbLight = new THREE.PointLight('#ffd98a', 42, 10.5, 1.86);
    this.bulbLight.position.set(0, 4.35, -0.75);
    this.bulbLight.castShadow = false;
    this.scene.add(this.bulbLight);

    // Única luz con sombras de la escena.
    this.bulbSpotLight = new THREE.SpotLight('#ffd58a', 112, 13, Math.PI * 0.255, 0.68, 1.5);
    this.bulbSpotLight.position.set(0, 4.34, -0.75);
    this.bulbSpotLight.target.position.set(0, 0.02, -1.25);
    this.bulbSpotLight.castShadow = true;
    this.bulbSpotLight.shadow.mapSize.set(512, 512);
    this.bulbSpotLight.shadow.camera.near = 0.25;
    this.bulbSpotLight.shadow.camera.far = 15;
    this.bulbSpotLight.shadow.bias = -0.00015;
    this.bulbSpotLight.shadow.normalBias = 0.025;
    this.scene.add(this.bulbSpotLight);
    this.scene.add(this.bulbSpotLight.target);
  }

  private createRoom(): void {
    if (!this.scene) return;

    const room = new THREE.Group();

    const floorMaterial = new THREE.MeshStandardMaterial({
      color: '#504d46',
      roughness: 0.95,
      metalness: 0
    });
    const wallMaterial = new THREE.MeshStandardMaterial({
      color: '#363a38',
      roughness: 0.98,
      metalness: 0
    });
    const sideWallMaterial = new THREE.MeshStandardMaterial({
      color: '#2c302e',
      roughness: 0.99,
      metalness: 0
    });
    const ceilingMaterial = new THREE.MeshStandardMaterial({
      color: '#292c2a',
      roughness: 0.97,
      metalness: 0
    });
    const trimMaterial = new THREE.MeshStandardMaterial({
      color: '#252a27',
      roughness: 0.96,
      metalness: 0
    });

    const floor = this.boxMesh([11, 0.16, 10], floorMaterial, [0, -0.08, -0.25]);
    floor.receiveShadow = true;
    room.add(floor);

    const backWall = this.boxMesh([11, 6, 0.16], wallMaterial, [0, 3, -5]);
    backWall.receiveShadow = true;
    room.add(backWall);

    const leftWall = this.boxMesh([0.16, 6, 10], sideWallMaterial, [-5.5, 3, -0.25]);
    leftWall.receiveShadow = true;
    room.add(leftWall);

    const rightWall = this.boxMesh([0.16, 6, 10], sideWallMaterial, [5.5, 3, -0.25]);
    rightWall.receiveShadow = true;
    room.add(rightWall);

    const ceiling = this.boxMesh([11, 0.16, 10], ceilingMaterial, [0, 6, -0.25]);
    room.add(ceiling);

    // Detalle estructural muy barato: ayuda a leer la habitación a oscuras sin
    // llenarla de muebles ni restar impacto a las apariciones.
    room.add(this.boxMesh([10.82, 0.12, 0.08], trimMaterial, [0, 0.06, -4.87]));
    room.add(this.boxMesh([0.08, 0.12, 9.72], trimMaterial, [-5.37, 0.06, -0.25]));
    room.add(this.boxMesh([0.08, 0.12, 9.72], trimMaterial, [5.37, 0.06, -0.25]));

    // Tres juntas sutiles en el suelo para dar profundidad. No proyectan sombra
    // y por tanto apenas añaden coste al render.
    const seamMaterial = new THREE.MeshStandardMaterial({
      color: '#34332f',
      roughness: 1,
      metalness: 0
    });
    for (const z of [-3.35, -1.7, -0.05, 1.6]) {
      room.add(this.boxMesh([10.4, 0.008, 0.018], seamMaterial, [0, 0.006, z]));
    }

    this.scene.add(room);
  }

  private createBulb(): void {
    if (!this.scene) return;

    const group = new THREE.Group();
    group.position.set(0, 0, -0.75);

    const cableMaterial = new THREE.MeshStandardMaterial({ color: '#292a28', roughness: 0.85 });
    const cable = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.022, 0.95, 8),
      cableMaterial
    );
    cable.position.set(0, 5.52, 0);
    cable.castShadow = false;
    group.add(cable);

    const socketMaterial = new THREE.MeshStandardMaterial({
      color: '#5e6062',
      metalness: 0.52,
      roughness: 0.42
    });
    const socket = new THREE.Mesh(
      new THREE.CylinderGeometry(0.23, 0.21, 0.34, 16),
      socketMaterial
    );
    socket.position.set(0, 4.93, 0);
    socket.castShadow = false;
    group.add(socket);

    this.bulbGlassMaterial = new THREE.MeshPhysicalMaterial({
      color: '#fff1b1',
      emissive: '#ffc84f',
      emissiveIntensity: 1.45,
      roughness: 0.2,
      metalness: 0,
      transmission: 0.22,
      transparent: true,
      opacity: 0.93
    });
    const glass = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 20, 14),
      this.bulbGlassMaterial
    );
    glass.position.set(0, 4.53, 0);
    glass.scale.set(0.86, 1.13, 0.86);
    glass.castShadow = false;
    glass.receiveShadow = false;
    group.add(glass);

    this.filamentMaterial = new THREE.MeshStandardMaterial({
      color: '#ffd65e',
      emissive: '#ffb52e',
      emissiveIntensity: 2
    });
    const filament = new THREE.Mesh(
      new THREE.TorusGeometry(0.13, 0.018, 6, 18, Math.PI),
      this.filamentMaterial
    );
    filament.position.set(0, 4.5, 0.02);
    filament.rotation.set(Math.PI / 2, 0, 0);
    filament.castShadow = false;
    group.add(filament);

    this.scene.add(group);
  }

  private createChairAndFigure(): void {
    if (!this.scene) return;

    const chair = new THREE.Group();
    chair.visible = false;

    // Colores algo menos cercanos al negro. Siguen siendo oscuros, pero ahora
    // responden a la misma luz residual de la habitación y forman silueta.
    const wood = new THREE.MeshStandardMaterial({ color: '#5b4938', roughness: 0.9 });
    const darkWood = new THREE.MeshStandardMaterial({ color: '#463a30', roughness: 0.93 });
    const legMaterial = new THREE.MeshStandardMaterial({ color: '#39312b', roughness: 0.92 });

    chair.add(this.boxMesh([1.08, 0.16, 1.02], wood, [0, 0.82, 0], true, true));
    chair.add(this.boxMesh([1.02, 1.28, 0.14], darkWood, [0, 1.54, -0.43], true, true));

    const legPositions: Array<[number, number, number]> = [
      [-0.42, 0.4, -0.36],
      [0.42, 0.4, -0.36],
      [-0.42, 0.4, 0.36],
      [0.42, 0.4, 0.36]
    ];
    for (const position of legPositions) {
      chair.add(this.boxMesh([0.12, 0.84, 0.12], legMaterial, position, true));
    }

    this.boundManGroup = this.createBoundFigure();
    this.boundManGroup.position.set(0, 0, 0.06);
    this.boundManGroup.visible = false;
    chair.add(this.boundManGroup);

    this.chairGroup = chair;
    this.scene.add(chair);
  }

  private createBoundFigure(): THREE.Group {
    const figure = new THREE.Group();
    const clothes = new THREE.MeshStandardMaterial({ color: '#343a40', roughness: 0.98 });
    const darkerClothes = new THREE.MeshStandardMaterial({ color: '#2a2f34', roughness: 1 });
    const armMaterial = new THREE.MeshStandardMaterial({ color: '#32373c', roughness: 1 });
    const rope = new THREE.MeshStandardMaterial({ color: '#8b7651', roughness: 1 });
    const neckMaterial = new THREE.MeshStandardMaterial({ color: '#555750', roughness: 1 });
    const sackMaterial = new THREE.MeshStandardMaterial({ color: '#817058', roughness: 1 });
    const sackEdge = new THREE.MeshStandardMaterial({ color: '#514435', roughness: 1 });

    const torso = this.boxMesh([0.7, 1.16, 0.42], clothes, [0, 1.78, 0], true);
    torso.rotation.set(-0.08, 0, 0);
    figure.add(torso);

    const leftLeg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.105, 0.13, 1.18, 8),
      darkerClothes
    );
    leftLeg.position.set(-0.22, 0.62, 0.2);
    leftLeg.rotation.set(0.14, 0, -0.04);
    leftLeg.castShadow = true;
    figure.add(leftLeg);

    const rightLeg = leftLeg.clone();
    rightLeg.position.set(0.22, 0.62, 0.2);
    rightLeg.rotation.set(0.1, 0, 0.05);
    figure.add(rightLeg);

    const leftArm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.075, 0.095, 0.92, 8),
      armMaterial
    );
    leftArm.position.set(-0.48, 1.72, 0.05);
    leftArm.rotation.set(0, 0, -0.34);
    leftArm.castShadow = true;
    figure.add(leftArm);

    const rightArm = leftArm.clone();
    rightArm.position.set(0.48, 1.72, 0.05);
    rightArm.rotation.set(0, 0, 0.34);
    figure.add(rightArm);

    figure.add(this.boxMesh([0.82, 0.055, 0.045], rope, [0, 1.68, 0.235], true));
    const lowerRope = this.boxMesh([0.8, 0.05, 0.045], rope, [0, 1.5, 0.238], true);
    lowerRope.rotation.z = -0.03;
    figure.add(lowerRope);

    const headGroup = new THREE.Group();
    headGroup.position.set(0.14, 2.55, 0);
    headGroup.rotation.set(0.16, 0.08, -0.82);

    const neck = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.1, 0.34, 8),
      neckMaterial
    );
    neck.position.set(0, -0.22, 0);
    neck.castShadow = true;
    headGroup.add(neck);

    const sack = new THREE.Mesh(new THREE.SphereGeometry(0.33, 14, 10), sackMaterial);
    sack.position.set(0.03, 0.12, 0);
    sack.scale.set(0.9, 1.12, 0.88);
    sack.castShadow = true;
    headGroup.add(sack);

    const sackOpening = new THREE.Mesh(
      new THREE.TorusGeometry(0.23, 0.025, 6, 14),
      sackEdge
    );
    sackOpening.position.set(0.03, -0.11, 0.01);
    sackOpening.rotation.set(Math.PI / 2, 0, 0);
    sackOpening.castShadow = true;
    headGroup.add(sackOpening);

    figure.add(headGroup);
    return figure;
  }

  private syncLighting(
    lightOn: boolean,
    incidentActive: boolean,
    force = false,
    brightness = this.settings.brightness()
  ): void {
    if (
      !this.renderer ||
      !this.scene ||
      !this.ambientLight ||
      !this.hemisphereLight ||
      !this.residualLight ||
      !this.bulbLight ||
      !this.bulbSpotLight
    ) {
      return;
    }

    if (
      !force
      && this.lastLightOn === lightOn
      && this.lastIncidentActive === incidentActive
      && this.lastBrightness === brightness
    ) {
      return;
    }

    const brightnessMultiplier = THREE.MathUtils.clamp(brightness / 100, 0.6, 1.4);
    const brightnessChanged = this.lastBrightness !== null && this.lastBrightness !== brightness;

    this.lastLightOn = lightOn;
    this.lastIncidentActive = incidentActive;
    this.lastBrightness = brightness;

    const baseTarget: LightingTarget = lightOn
      ? {
          // Con la bombilla encendida evitamos abusar de la luz ambiente: el
          // suelo y el centro reciben el foco, mientras las paredes conservan
          // caída de luz y contraste.
          ambient: incidentActive ? 0.24 : 0.28,
          hemisphere: incidentActive ? 0.2 : 0.24,
          residual: 0.05,
          bulb: incidentActive ? 28 : 42,
          spot: incidentActive ? 64 : 112,
          exposure: incidentActive ? 1.04 : 1.12,
          background: new THREE.Color('#080b0f')
        }
      : {
          // Luz residual global, deliberadamente insuficiente para verlo todo.
          // Permite leer suelo y siluetas, pero mantiene oscuras las paredes y
          // las esquinas. Los eventos no tienen iluminación propia.
          ambient: 0.16,
          hemisphere: 0.22,
          residual: 0.28,
          bulb: 0,
          spot: 0,
          exposure: 1.18,
          background: new THREE.Color('#080d12')
        };

    const target: LightingTarget = {
      ...baseTarget,
      exposure: baseTarget.exposure * brightnessMultiplier
    };

    const duration = force ? 0 : brightnessChanged ? 120 : incidentActive ? 90 : lightOn ? 180 : 900;
    this.animateLightingTo(target, duration);

    if (this.bulbGlassMaterial) {
      this.bulbGlassMaterial.color.set(lightOn ? '#fff1b1' : '#697077');
      this.bulbGlassMaterial.emissive.set(lightOn ? '#ffc84f' : '#000000');
      this.bulbGlassMaterial.emissiveIntensity = lightOn ? 1.45 : 0;
      this.bulbGlassMaterial.transmission = lightOn ? 0.22 : 0.05;
      this.bulbGlassMaterial.needsUpdate = true;
    }

    if (this.filamentMaterial) {
      this.filamentMaterial.color.set(lightOn ? '#ffd65e' : '#3f4140');
      this.filamentMaterial.emissive.set(lightOn ? '#ffb52e' : '#000000');
      this.filamentMaterial.emissiveIntensity = lightOn ? 2 : 0;
      this.filamentMaterial.needsUpdate = true;
    }

    this.bulbSpotLight.castShadow = lightOn;
    this.invalidateShadows();
  }

  private animateLightingTo(target: LightingTarget, durationMs: number): void {
    if (
      !this.renderer ||
      !this.scene ||
      !this.ambientLight ||
      !this.hemisphereLight ||
      !this.residualLight ||
      !this.bulbLight ||
      !this.bulbSpotLight
    ) {
      return;
    }

    if (this.lightingAnimationFrame !== null) {
      cancelAnimationFrame(this.lightingAnimationFrame);
      this.lightingAnimationFrame = null;
    }

    const startAmbient = this.ambientLight.intensity;
    const startHemisphere = this.hemisphereLight.intensity;
    const startResidual = this.residualLight.intensity;
    const startBulb = this.bulbLight.intensity;
    const startSpot = this.bulbSpotLight.intensity;
    const startExposure = this.renderer.toneMappingExposure;
    const startBackground = (this.scene.background instanceof THREE.Color)
      ? this.scene.background.clone()
      : new THREE.Color('#0b0e12');

    const apply = (progress: number): void => {
      if (
        !this.renderer ||
        !this.scene ||
        !this.ambientLight ||
        !this.hemisphereLight ||
        !this.residualLight ||
        !this.bulbLight ||
        !this.bulbSpotLight
      ) {
        return;
      }

      // easeOutCubic: la adaptación empieza rápido y termina poco a poco.
      const t = 1 - Math.pow(1 - progress, 3);
      this.ambientLight.intensity = THREE.MathUtils.lerp(startAmbient, target.ambient, t);
      this.hemisphereLight.intensity = THREE.MathUtils.lerp(startHemisphere, target.hemisphere, t);
      this.residualLight.intensity = THREE.MathUtils.lerp(startResidual, target.residual, t);
      this.bulbLight.intensity = THREE.MathUtils.lerp(startBulb, target.bulb, t);
      this.bulbSpotLight.intensity = THREE.MathUtils.lerp(startSpot, target.spot, t);
      this.renderer.toneMappingExposure = THREE.MathUtils.lerp(startExposure, target.exposure, t);
      this.scene.background = startBackground.clone().lerp(target.background, t);
      this.renderer.render(this.scene, this.camera!);
    };

    if (durationMs <= 0) {
      apply(1);
      return;
    }

    const startedAt = performance.now();

    this.zone.runOutsideAngular(() => {
      const frame = (now: number): void => {
        const progress = Math.min(1, (now - startedAt) / durationMs);
        apply(progress);

        if (progress < 1) {
          this.lightingAnimationFrame = requestAnimationFrame(frame);
        } else {
          this.lightingAnimationFrame = null;
        }
      };

      this.lightingAnimationFrame = requestAnimationFrame(frame);
    });
  }

  private syncParanormalState(
    lightOn: boolean,
    contaminationStage: number,
    currentVisual: string | null
  ): void {
    if (!this.chairGroup || !this.boundManGroup) return;

    const boundFigureVisible = !lightOn && currentVisual === 'bound-man';
    const chairVisible = contaminationStage > 0 || boundFigureVisible;

    this.chairGroup.visible = chairVisible;
    this.boundManGroup.visible = boundFigureVisible;

    if (contaminationStage >= 3) {
      this.chairGroup.position.set(2.15, 0.02, -2.95);
      this.chairGroup.rotation.set(0.06, 0.3, 1.38);
    } else if (contaminationStage >= 2) {
      this.chairGroup.position.set(-0.3, 0.02, -2.7);
      this.chairGroup.rotation.set(0, -0.18, -0.035);
    } else {
      this.chairGroup.position.set(-2.05, 0.02, -3.2);
      this.chairGroup.rotation.set(0, 0.22, 0);
    }

    // Si cambia un objeto que proyecta sombra, el mapa se recalcula una sola vez.
    this.invalidateShadows();
  }

  private invalidateShadows(): void {
    if (!this.renderer?.shadowMap.enabled) return;
    this.renderer.shadowMap.needsUpdate = true;
  }

  private observeSize(): void {
    const canvas = this.canvasRef.nativeElement;
    const host = canvas.parentElement ?? canvas;

    const resize = (): void => {
      if (!this.renderer || !this.camera) return;

      const width = Math.max(host.clientWidth, 1);
      const height = Math.max(host.clientHeight, 1);

      this.renderer.setSize(width, height, false);
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
      this.invalidateShadows();
      this.queueRender();
    };

    this.resizeObserver = new ResizeObserver(resize);
    this.resizeObserver.observe(host);
    resize();
  }

  /**
   * La escena permanece en render bajo demanda. Solo la transición breve de
   * adaptación ocular usa varios frames; una vez termina, la GPU vuelve a reposo.
   */
  private queueRender(): void {
    if (!this.renderer || !this.scene || !this.camera || this.renderRequestId !== null) return;

    this.zone.runOutsideAngular(() => {
      this.renderRequestId = requestAnimationFrame(() => {
        this.renderRequestId = null;

        if (!this.renderer || !this.scene || !this.camera) return;
        this.renderer.render(this.scene, this.camera);
      });
    });
  }

  private boxMesh(
    size: [number, number, number],
    material: THREE.Material,
    position: [number, number, number],
    castShadow = false,
    receiveShadow = false
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
    mesh.position.set(...position);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    return mesh;
  }

  private disposeScene(): void {
    if (this.scene) {
      const geometries = new Set<THREE.BufferGeometry>();
      const materials = new Set<THREE.Material>();

      this.scene.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;

        geometries.add(object.geometry);
        const objectMaterials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of objectMaterials) {
          materials.add(material);
        }
      });

      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
    }

    this.renderer?.dispose();
    this.renderer?.forceContextLoss();
    this.renderer = undefined;
    this.scene = undefined;
    this.camera = undefined;
  }
}
