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
  private frameId: number | null = null;

  private ambientLight?: THREE.AmbientLight;
  private hemisphereLight?: THREE.HemisphereLight;
  private bulbLight?: THREE.PointLight;
  private bulbSpotLight?: THREE.SpotLight;
  private eventLight?: THREE.PointLight;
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

      this.syncLighting(lightOn, incidentActive);
      this.syncParanormalState(lightOn, contaminationStage, currentVisual);
    });
  }

  ngAfterViewInit(): void {
    this.createScene();
    this.syncLighting(this.game.lightOn(), this.game.incidentActive());
    this.syncParanormalState(
      this.game.lightOn(),
      this.game.roomContaminationStage(),
      this.game.currentEvent()?.visual ?? null
    );
    this.observeSize();
    this.startRenderLoop();
  }

  ngOnDestroy(): void {
    if (this.frameId !== null) {
      cancelAnimationFrame(this.frameId);
      this.frameId = null;
    }

    this.resizeObserver?.disconnect();
    this.disposeScene();
  }

  private createScene(): void {
    const canvas = this.canvasRef.nativeElement;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.22;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#070806');

    this.camera = new THREE.PerspectiveCamera(48, 1, 0.1, 50);
    this.camera.position.set(0, 3.05, 8.6);
    this.camera.lookAt(0, 1.95, -1.9);

    this.createLights();
    this.createRoom();
    this.createBulb();
    this.createChairAndFigure();
  }

  private createLights(): void {
    if (!this.scene) return;

    this.ambientLight = new THREE.AmbientLight('#d8cfb3', 0.34);
    this.scene.add(this.ambientLight);

    this.hemisphereLight = new THREE.HemisphereLight('#e4d7b1', '#10100d', 0.42);
    this.scene.add(this.hemisphereLight);

    this.bulbLight = new THREE.PointLight('#ffd98a', 72, 13, 1.72);
    this.bulbLight.position.set(0, 4.25, -0.75);
    this.bulbLight.castShadow = true;
    this.bulbLight.shadow.mapSize.set(1024, 1024);
    this.bulbLight.shadow.camera.near = 0.1;
    this.bulbLight.shadow.camera.far = 14;
    this.bulbLight.shadow.bias = -0.001;
    this.scene.add(this.bulbLight);

    // La bombilla no solo debe brillar: necesitamos que el suelo y el fondo
    // sean legibles. Este foco cálido refuerza el haz descendente sin eliminar
    // las sombras que hacen que la habitación siga teniendo atmósfera.
    this.bulbSpotLight = new THREE.SpotLight('#ffd58a', 105, 15, Math.PI * 0.29, 0.72, 1.45);
    this.bulbSpotLight.position.set(0, 4.3, -0.75);
    this.bulbSpotLight.target.position.set(0, 0.05, -1.55);
    this.bulbSpotLight.castShadow = true;
    this.bulbSpotLight.shadow.mapSize.set(1024, 1024);
    this.bulbSpotLight.shadow.camera.near = 0.2;
    this.bulbSpotLight.shadow.camera.far = 16;
    this.bulbSpotLight.shadow.bias = -0.0007;
    this.scene.add(this.bulbSpotLight);
    this.scene.add(this.bulbSpotLight.target);

    this.eventLight = new THREE.PointLight('#8e9ba3', 0, 7, 2);
    this.eventLight.position.set(-0.2, 2.45, 2.25);
    this.scene.add(this.eventLight);
  }

  private createRoom(): void {
    if (!this.scene) return;

    const room = new THREE.Group();

    const floorMaterial = new THREE.MeshStandardMaterial({
      color: '#302e28',
      roughness: 0.92
    });
    const wallMaterial = new THREE.MeshStandardMaterial({
      color: '#292924',
      roughness: 0.96
    });
    const sideWallMaterial = new THREE.MeshStandardMaterial({
      color: '#252621',
      roughness: 0.96
    });
    const ceilingMaterial = new THREE.MeshStandardMaterial({
      color: '#20211e',
      roughness: 0.94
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
    ceiling.receiveShadow = true;
    room.add(ceiling);

    this.scene.add(room);
  }

  private createBulb(): void {
    if (!this.scene) return;

    const group = new THREE.Group();
    group.position.set(0, 0, -0.75);

    const cableMaterial = new THREE.MeshStandardMaterial({ color: '#222222', roughness: 0.8 });
    const cable = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.022, 0.95, 10),
      cableMaterial
    );
    cable.position.set(0, 5.52, 0);
    cable.castShadow = true;
    group.add(cable);

    const socketMaterial = new THREE.MeshStandardMaterial({
      color: '#555659',
      metalness: 0.58,
      roughness: 0.38
    });
    const socket = new THREE.Mesh(
      new THREE.CylinderGeometry(0.23, 0.21, 0.34, 20),
      socketMaterial
    );
    socket.position.set(0, 4.93, 0);
    socket.castShadow = true;
    group.add(socket);

    this.bulbGlassMaterial = new THREE.MeshPhysicalMaterial({
      color: '#fff1b1',
      emissive: '#ffc84f',
      emissiveIntensity: 1.45,
      roughness: 0.18,
      metalness: 0,
      transmission: 0.28,
      transparent: true,
      opacity: 0.92
    });
    const glass = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 28, 20),
      this.bulbGlassMaterial
    );
    glass.position.set(0, 4.53, 0);
    glass.scale.set(0.86, 1.13, 0.86);
    glass.castShadow = true;
    group.add(glass);

    this.filamentMaterial = new THREE.MeshStandardMaterial({
      color: '#ffd65e',
      emissive: '#ffb52e',
      emissiveIntensity: 2
    });
    const filament = new THREE.Mesh(
      new THREE.TorusGeometry(0.13, 0.018, 8, 24, Math.PI),
      this.filamentMaterial
    );
    filament.position.set(0, 4.5, 0.02);
    filament.rotation.set(Math.PI / 2, 0, 0);
    group.add(filament);

    this.scene.add(group);
  }

  private createChairAndFigure(): void {
    if (!this.scene) return;

    const chair = new THREE.Group();
    chair.visible = false;

    const wood = new THREE.MeshStandardMaterial({ color: '#302821', roughness: 0.9 });
    const darkWood = new THREE.MeshStandardMaterial({ color: '#29231e', roughness: 0.93 });
    const legMaterial = new THREE.MeshStandardMaterial({ color: '#241f1a', roughness: 0.92 });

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
    const clothes = new THREE.MeshStandardMaterial({ color: '#161719', roughness: 0.98 });
    const darkerClothes = new THREE.MeshStandardMaterial({ color: '#111214', roughness: 1 });
    const armMaterial = new THREE.MeshStandardMaterial({ color: '#171719', roughness: 1 });
    const rope = new THREE.MeshStandardMaterial({ color: '#6e5c40', roughness: 1 });
    const neckMaterial = new THREE.MeshStandardMaterial({ color: '#30302d', roughness: 1 });
    const sackMaterial = new THREE.MeshStandardMaterial({ color: '#554a39', roughness: 1 });
    const sackEdge = new THREE.MeshStandardMaterial({ color: '#30291f', roughness: 1 });

    const torso = this.boxMesh([0.7, 1.16, 0.42], clothes, [0, 1.78, 0], true);
    torso.rotation.set(-0.08, 0, 0);
    figure.add(torso);

    const leftLeg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.105, 0.13, 1.18, 10),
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
      new THREE.CylinderGeometry(0.075, 0.095, 0.92, 9),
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
      new THREE.CylinderGeometry(0.09, 0.1, 0.34, 9),
      neckMaterial
    );
    neck.position.set(0, -0.22, 0);
    neck.castShadow = true;
    headGroup.add(neck);

    const sack = new THREE.Mesh(new THREE.SphereGeometry(0.33, 18, 14), sackMaterial);
    sack.position.set(0.03, 0.12, 0);
    sack.scale.set(0.9, 1.12, 0.88);
    sack.castShadow = true;
    headGroup.add(sack);

    const sackOpening = new THREE.Mesh(
      new THREE.TorusGeometry(0.23, 0.025, 7, 18),
      sackEdge
    );
    sackOpening.position.set(0.03, -0.11, 0.01);
    sackOpening.rotation.set(Math.PI / 2, 0, 0);
    sackOpening.castShadow = true;
    headGroup.add(sackOpening);

    figure.add(headGroup);
    return figure;
  }

  private syncLighting(lightOn: boolean, incidentActive: boolean): void {
    if (!this.ambientLight || !this.hemisphereLight || !this.bulbLight || !this.bulbSpotLight) return;

    // Encendida: la habitación sigue siendo tenue, pero paredes y suelo deben
    // poder leerse a simple vista. Apagada: dejamos una cantidad mínima de
    // luz de adaptación para no convertir el canvas en un rectángulo negro.
    this.ambientLight.intensity = lightOn ? 0.34 : 0.026;
    this.hemisphereLight.intensity = lightOn ? 0.42 : 0.022;
    this.bulbLight.intensity = lightOn ? (incidentActive ? 42 : 72) : 0;
    this.bulbSpotLight.intensity = lightOn ? (incidentActive ? 54 : 105) : 0;

    if (this.bulbGlassMaterial) {
      this.bulbGlassMaterial.color.set(lightOn ? '#fff1b1' : '#73777a');
      this.bulbGlassMaterial.emissive.set(lightOn ? '#ffc84f' : '#000000');
      this.bulbGlassMaterial.emissiveIntensity = lightOn ? 1.45 : 0;
      this.bulbGlassMaterial.transmission = lightOn ? 0.28 : 0.08;
      this.bulbGlassMaterial.needsUpdate = true;
    }

    if (this.filamentMaterial) {
      this.filamentMaterial.color.set(lightOn ? '#ffd65e' : '#403d35');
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
    if (!this.chairGroup || !this.boundManGroup || !this.eventLight) return;

    const boundFigureVisible = !lightOn && currentVisual === 'bound-man';
    const chairVisible = contaminationStage > 0 || boundFigureVisible;

    this.chairGroup.visible = chairVisible;
    this.boundManGroup.visible = boundFigureVisible;
    this.eventLight.intensity = boundFigureVisible ? 1.15 : 0;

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
    };

    this.resizeObserver = new ResizeObserver(resize);
    this.resizeObserver.observe(host);
    resize();
  }

  private startRenderLoop(): void {
    this.zone.runOutsideAngular(() => {
      const render = (): void => {
        if (this.renderer && this.scene && this.camera) {
          this.renderer.render(this.scene, this.camera);
        }
        this.frameId = requestAnimationFrame(render);
      };

      render();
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
      this.scene.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        object.geometry.dispose();

        const materials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of materials) {
          material.dispose();
        }
      });
    }

    this.renderer?.dispose();
    this.renderer = undefined;
    this.scene = undefined;
    this.camera = undefined;
  }
}
