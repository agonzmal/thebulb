import { HorrorEventDefinition, UpgradeDefinition } from './game.models';

export const HORROR_STORY: readonly HorrorEventDefinition[] = [
  {
    id: 'watcher-eyes-far',
    title: 'Algo te observa',
    description: 'Dos puntos pálidos aparecen al fondo de la habitación.',
    visual: 'eyes-far',
    minDarkSeconds: 6,
    reward: 6,
    storyStage: 1,
    durationMs: 2600
  },
  {
    id: 'watcher-eyes-near',
    title: 'Está más cerca',
    description: 'Los mismos ojos regresan. Esta vez no están en el mismo sitio.',
    visual: 'eyes-near',
    minDarkSeconds: 11,
    reward: 14,
    storyStage: 2,
    durationMs: 2800
  },
  {
    id: 'watcher-shadow',
    title: 'No estaba solo',
    description: 'Una silueta atraviesa la pared como si la habitación no existiera.',
    visual: 'shadow',
    minDarkSeconds: 16,
    reward: 26,
    storyStage: 3,
    durationMs: 3200
  },
  {
    id: 'watcher-girl',
    title: 'La niña',
    description: 'Una niña cruza corriendo la habitación y se detiene bajo la luz apagada.',
    visual: 'girl',
    minDarkSeconds: 22,
    reward: 44,
    storyStage: 4,
    durationMs: 4200
  },
  {
    id: 'watcher-hand',
    title: 'La mano',
    description: 'Algo enorme desciende desde arriba. La niña desaparece con ello.',
    visual: 'hand',
    minDarkSeconds: 30,
    reward: 95,
    storyStage: 5,
    durationMs: 5200
  }
] as const;

export const UPGRADES: readonly UpgradeDefinition[] = [
  {
    id: 'filament',
    name: 'Filamento inestable',
    description: 'La bombilla deja una carga residual que alimenta el miedo al apagarla.',
    baseCost: 12,
    maxLevel: 5,
    effectLabel: (level) => `+${(level * 0.12).toFixed(2)} miedo/s base`
  },
  {
    id: 'curtains',
    name: 'Cortinas opacas',
    description: 'La habitación se vuelve más oscura y cada segundo sin luz vale más.',
    baseCost: 28,
    maxLevel: 5,
    effectLabel: (level) => `+${level * 15}% producción en oscuridad`
  },
  {
    id: 'mirror',
    name: 'Espejo agrietado',
    description: 'Los eventos dejan una impresión más intensa y pagan más miedo.',
    baseCost: 58,
    maxLevel: 3,
    effectLabel: (level) => `+${level * 20}% recompensa de eventos`
  },
  {
    id: 'automation',
    name: 'Temporizador eléctrico',
    description: 'Permite automatizar ciclos de luz. Puedes detenerlo cuando quieras.',
    baseCost: 130,
    maxLevel: 1,
    effectLabel: (level) => level > 0 ? 'Automatización desbloqueada' : 'Bloqueado'
  }
] as const;
