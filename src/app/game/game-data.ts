import { HorrorEventDefinition, UpgradeDefinition } from './game.models';

export const FIRST_CONTACT_EVENT: HorrorEventDefinition = {
  id: 'first-contact',
  title: 'Primer contacto',
  description: 'Durante un fallo eléctrico, dos ojos permanecieron abiertos donde no había nada.',
  visual: 'eyes-far',
  minDarkSeconds: 0,
  reward: 1,
  storyStage: 1,
  durationMs: 1800
};

export const HORROR_STORY: readonly HorrorEventDefinition[] = [
  FIRST_CONTACT_EVENT,
  {
    id: 'watcher-eyes-near',
    title: 'Está más cerca',
    description: 'Los mismos ojos regresan. Esta vez están demasiado cerca de la bombilla.',
    visual: 'eyes-near',
    minDarkSeconds: 9,
    reward: 8,
    storyStage: 2,
    durationMs: 2800
  },
  {
    id: 'watcher-chair',
    title: 'La silla',
    description: 'En la oscuridad hay un hombre inmóvil, atado a una silla y con un saco sobre la cabeza. Su cuello cae en un ángulo imposible. Al encender la luz, él ya no está.',
    visual: 'bound-man',
    minDarkSeconds: 15,
    reward: 24,
    storyStage: 3,
    durationMs: 1800,
    completion: 'light-on'
  },
  {
    id: 'watcher-girl',
    title: 'La niña',
    description: 'Una niña cruza corriendo la habitación y se detiene justo bajo la luz apagada.',
    visual: 'girl',
    minDarkSeconds: 22,
    reward: 34,
    storyStage: 4,
    durationMs: 4200
  },
  {
    id: 'watcher-hand',
    title: 'La mano',
    description: 'Algo enorme desciende desde arriba. Cuando la luz vuelve, la niña ya no está.',
    visual: 'hand',
    minDarkSeconds: 30,
    reward: 72,
    storyStage: 5,
    durationMs: 5200
  }
] as const;

export const ELECTRIC_UPGRADES: readonly UpgradeDefinition[] = [
  {
    id: 'coil',
    name: 'Bobina de inducción',
    description: 'Aprovecha mejor cada encendido y recupera más carga al activar la bombilla.',
    baseCost: 6,
    maxLevel: 5,
    unlockAtElectricity: 0,
    effectLabel: (level) => `+${level} ⚡ por encendido`
  },
  {
    id: 'capacitor',
    name: 'Condensador',
    description: 'Mientras la bombilla está encendida, acumula lentamente una pequeña carga adicional.',
    baseCost: 18,
    maxLevel: 5,
    unlockAtElectricity: 8,
    effectLabel: (level) => `+${(level * 0.08).toFixed(2)} ⚡/s con la luz encendida`
  },
  {
    id: 'wallSwitch',
    name: 'Interruptor de pared',
    description: 'Instala un interruptor físico en la habitación para controlar la luz sin tirar de la cuerda.',
    baseCost: 42,
    maxLevel: 1,
    unlockAtElectricity: 28,
    effectLabel: (level) => level > 0 ? 'Interruptor instalado' : 'Añade un nuevo elemento a la habitación'
  },
  {
    id: 'automation',
    name: 'Temporizador eléctrico',
    description: 'Automatiza ciclos de encendido y apagado. Puede detenerse en cualquier momento.',
    baseCost: 125,
    maxLevel: 1,
    unlockAtElectricity: 90,
    requires: 'wallSwitch',
    effectLabel: (level) => level > 0 ? 'Ciclos automáticos desbloqueados' : 'Requiere interruptor de pared'
  }
] as const;

export const INCIDENT_REQUIREMENTS = {
  totalElectricity: 72,
  ignitions: 14,
  requiredUpgrade: 'wallSwitch' as const
};
