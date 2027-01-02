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
  private readonly zone = inject(NgZone);

  private renderer?: THREE.WebGLRenderer;
  private scene?: THREE.Scene;
  private camera?: THREE.PerspectiveCamera;
  private resizeObserver?: ResizeObserver;
  private renderRequestId: number | null = null;

  private ambientLight?: THREE.AmbientLight;
  private hemisphereLight?: THREE.HemisphereLight;
  private bulbLight?: THREE.PointLight;
  private bulbSpotLight?: THREE.SpotLight;
  private eventLight?: THREE.SpotLight;
  private eventLightTarget?: THREE.Object3D;
  private bulbGlassMaterial?: THREE.MeshPhysicalMaterial;
  private filamentMaterial?: THREE.MeshStandardMaterial;
  private chairGroup?: THREE.Group;
  private boundManGroup?: THREE.Group;

  constructor() {
    effect(() => {
      const lightOn = this.game.lightOn();
      const incidentActive = this.game.incidentActive();
      const contaminationStage = this.game.roomContaminationStage();
      const currentVisual = this.game.currentEvent()?.visual ?? null;

      this.syncLighting(lightOn, incidentActive, currentVisual);
      this.syncParanormalState(lightOn, contaminationStage, currentVisual);
      this.queueRender();
    });
  }

  ngAfterViewInit(): void {
    this.createScene();
    this.syncLighting(
      this.game.lightOn(),
      this.game.incidentActive(),
      this.game.currentEvent()?.visual ?? null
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

    // 2x/3x DPR multiplica muy rápido el coste del canvas y de las sombras.
    // 1.5 conserva una imagen nítida y reduce bastante GPU/memoria.
    this.renderer.setPixelRatio(Math.min(dpr, 1.5));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.32;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#070809');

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

    // Luz de adaptación. Incluso a oscuras necesitamos leer suelo y paredes
    // muy débilmente para que la oscuridad tenga profundidad y no sea un negro plano.
    this.ambientLight = new THREE.AmbientLight('#d7d2c5', 0.62);
    this.scene.add(this.ambientLight);

    this.hemisphereLight = new THREE.HemisphereLight('#c9d2d7', '#171914', 0.46);
    this.scene.add(this.hemisphereLight);

    // La PointLight aporta rebote general, pero NO genera sombras. Las sombras
    // cúbicas de una PointLight requieren seis renderizados extra por frame.
    this.bulbLight = new THREE.PointLight('#ffd98a', 66, 13, 1.72);
    this.bulbLight.position.set(0, 4.35, -0.75);
    this.bulbLight.castShadow = false;
    this.scene.add(this.bulbLight);

    // Única luz principal con sombras. Es mucho más barata y controlable.
    this.bulbSpotLight = new THREE.SpotLight('#ffd58a', 96, 15, Math.PI * 0.31, 0.7, 1.42);
    this.bulbSpotLight.position.set(0, 4.34, -0.75);
    this.bulbSpotLight.target.position.set(0, 0.02, -1.65);
    this.bulbSpotLight.castShadow = true;
    this.bulbSpotLight.shadow.mapSize.set(512, 512);
    this.bulbSpotLight.shadow.camera.near = 0.25;
    this.bulbSpotLight.shadow.camera.far = 15;
    this.bulbSpotLight.shadow.bias = -0.00015;
    this.bulbSpotLight.shadow.normalBias = 0.025;
    this.scene.add(this.bulbSpotLight);
    this.scene.add(this.bulbSpotLight.target);

    // Luz narrativa independiente: a oscuras no ilumina toda la habitación,
    // solo revela lo suficiente del evento para que el jugador pueda verlo.
    this.eventLightTarget = new THREE.Object3D();
    this.eventLightTarget.position.set(-2.05, 1.45, -3.2);
    this.scene.add(this.eventLightTarget);

    this.eventLight = new THREE.SpotLight('#93a9b8', 0, 8.5, Math.PI * 0.32, 0.82, 1.35);
    this.eventLight.position.set(-0.75, 3.2, 0.2);
    this.eventLight.target = this.eventLightTarget;
    this.eventLight.castShadow = false;
    this.scene.add(this.eventLight);
  }

  private createRoom(): void {
    if (!this.scene) return;

    const room = new THREE.Group();

    // Los materiales eran tan oscuros que incluso la luz ambiental apenas
    // tenía señal sobre la que trabajar. Siguen siendo apagados, pero ahora
    // conservan detalle tanto encendidos como durante la adaptación nocturna.
    const floorMaterial = new THREE.MeshStandardMaterial({
      color: '#514d44',
      roughness: 0.94,
      metalness: 0
    });
    const wallMaterial = new THREE.MeshStandardMaterial({
      color: '#41423d',
      roughness: 0.97,
      metalness: 0
    });
    const sideWallMaterial = new THREE.MeshStandardMaterial({
      color: '#393b36',
      roughness: 0.98,
      metalness: 0
    });
    const ceilingMaterial = new THREE.MeshStandardMaterial({
      color: '#32332f',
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
    ceiling.receiveShadow = false;
    room.add(ceiling);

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
    // La propia luminaria no debe bloquear una luz que nace dentro de ella.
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
    // Esto elimina el gran óvalo negro que aparecía en el suelo.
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

    const wood = new THREE.MeshStandardMaterial({ color: '#4a3b2e', roughness: 0.9 });
    const darkWood = new THREE.MeshStandardMaterial({ color: '#382f27', roughness: 0.93 });
    const legMaterial = new THREE.MeshStandardMaterial({ color: '#302821', roughness: 0.92 });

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
    const clothes = new THREE.MeshStandardMaterial({ color: '#25282b', roughness: 0.98 });
    const darkerClothes = new THREE.MeshStandardMaterial({ color: '#1d2022', roughness: 1 });
    const armMaterial = new THREE.MeshStandardMaterial({ color: '#25272a', roughness: 1 });
    const rope = new THREE.MeshStandardMaterial({ color: '#806b49', roughness: 1 });
    const neckMaterial = new THREE.MeshStandardMaterial({ color: '#484944', roughness: 1 });
    const sackMaterial = new THREE.MeshStandardMaterial({ color: '#75634a', roughness: 1 });
    const sackEdge = new THREE.MeshStandardMaterial({ color: '#44382b', roughness: 1 });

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

  private syncLighting(lightOn: boolean, incidentActive: boolean, currentVisual: string | null): void {
    if (!this.ambientLight || !this.hemisphereLight || !this.bulbLight || !this.bulbSpotLight) return;

    const paranormalReveal = !lightOn && currentVisual === 'bound-man';

    // Encendida: habitación legible y cálida. Apagada: adaptación ocular tenue,
    // suficiente para reconocer suelo/paredes sin perder sensación de oscuridad.
    this.ambientLight.intensity = lightOn ? 0.62 : paranormalReveal ? 0.24 : 0.17;
    this.hemisphereLight.intensity = lightOn ? 0.46 : paranormalReveal ? 0.18 : 0.12;
    this.bulbLight.intensity = lightOn ? (incidentActive ? 38 : 66) : 0;
    this.bulbSpotLight.intensity = lightOn ? (incidentActive ? 52 : 96) : 0;
    this.bulbSpotLight.castShadow = lightOn;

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
  }

  private syncParanormalState(
    lightOn: boolean,
    contaminationStage: number,
    currentVisual: string | null
  ): void {
    if (!this.chairGroup || !this.boundManGroup || !this.eventLight || !this.eventLightTarget) return;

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

    if (boundFigureVisible) {
      const chairPosition = this.chairGroup.position;

      // Colocamos la luz respecto al evento, no respecto a la cámara. Así el
      // hombre sigue siendo visible aunque cambiemos su posición en la historia.
      this.eventLight.position.set(
        chairPosition.x + 1.25,
        3.35,
        chairPosition.z + 2.2
      );
      this.eventLightTarget.position.set(
        chairPosition.x,
        1.48,
        chairPosition.z
      );
      this.eventLight.visible = true;
      this.eventLight.intensity = 22;
    } else {
      this.eventLight.intensity = 0;
      this.eventLight.visible = false;
    }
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
      this.queueRender();
    };

    this.resizeObserver = new ResizeObserver(resize);
    this.resizeObserver.observe(host);
    resize();
  }

  /**
   * La escena 3D actual es esencialmente estática: economía, cuerda y HUD viven
   * fuera del canvas. Renderizar a 60 FPS permanentemente desperdiciaba GPU/CPU.
   * Ahora renderizamos solo cuando cambia una señal del juego o el tamaño.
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
