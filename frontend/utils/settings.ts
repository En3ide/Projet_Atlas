export type SettingValue = string | number | boolean
export type SettingsValues = Record<string, SettingValue>
export type SettingField = {
  key: string
  label: string
  type: 'text' | 'number' | 'select' | 'checkbox' | 'color'
  default: SettingValue
  help?: string
  min?: number
  max?: number
  options?: { label: string; value: string }[]
}
export type SettingsSection = {
  id: string
  title: string
  description: string
  fields: SettingField[]
}
export const fontOptions = [
  { label: 'Police du système', value: 'system' },
  { label: 'Arial', value: 'arial' },
  { label: 'Verdana', value: 'verdana' },
  { label: 'Trebuchet MS', value: 'trebuchet' },
  { label: 'Georgia', value: 'georgia' },
  { label: 'Times New Roman', value: 'times' },
  { label: 'Courier New', value: 'mono' },
  { label: 'Doto', value: 'doto' },
]
export const fontStacks: Record<string, string> = {
  system: 'system-ui, sans-serif',
  arial: 'Arial, sans-serif',
  verdana: 'Verdana, sans-serif',
  trebuchet: '"Trebuchet MS", sans-serif',
  georgia: 'Georgia, serif',
  times: '"Times New Roman", serif',
  mono: '"Courier New", monospace',
  doto: '"Doto", sans-serif',
}
export const settingsSections: SettingsSection[] = [
  {
    id: 'general',
    title: 'Général',
    description: 'Identité et formats de votre instance Atlas.',
    fields: [
      {
        key: 'instanceName',
        label: 'Nom de l’instance',
        type: 'text',
        default: 'Atlas',
      },
      {
        key: 'timezone',
        label: 'Fuseau horaire',
        type: 'select',
        default: 'Europe/Paris',
        options: [
          { label: 'Paris', value: 'Europe/Paris' },
          { label: 'Amsterdam', value: 'Europe/Amsterdam' },
          { label: 'UTC', value: 'UTC' },
        ],
      },
      {
        key: 'dateFormat',
        label: 'Format des dates',
        type: 'select',
        default: 'fr-FR',
        options: [
          { label: 'Français — 31/12/2026', value: 'fr-FR' },
          { label: 'ISO — 2026-12-31', value: 'iso' },
        ],
      },
    ],
  },
  {
    id: 'appearance',
    title: 'Apparence',
    description: 'Personnaliser l’affichage de votre instance.',
    fields: [
      {
        key: 'theme',
        label: 'Thème',
        type: 'select',
        default: 'dark',
        options: [
          { label: 'Sombre', value: 'dark' },
          { label: 'Clair', value: 'light' },
          { label: 'Selon le système', value: 'system' },
        ],
      },
      {
        key: 'accent',
        label: 'Couleur principale',
        type: 'color',
        default: '#00ff78',
      },
      {
        key: 'titleFont',
        label: 'Police des titres',
        type: 'select',
        default: 'doto',
        options: fontOptions,
      },
      {
        key: 'bodyFont',
        label: 'Police du texte',
        type: 'select',
        default: 'system',
        options: fontOptions,
      },
      {
        key: 'compact',
        label: 'Affichage compact',
        type: 'checkbox',
        default: false,
      },
    ],
  },
  {
    id: 'dashboard',
    title: 'Dashboard',
    description: 'Fréquence et présentation des mesures du serveur.',
    fields: [
      {
        key: 'refreshSeconds',
        label: 'Actualisation (secondes)',
        type: 'number',
        default: 5,
        min: 2,
        max: 60,
      },
      {
        key: 'historyMinutes',
        label: 'Durée des graphiques (minutes)',
        type: 'number',
        default: 10,
        min: 1,
        max: 60,
      },
      {
        key: 'showInterfaces',
        label: 'Afficher les interfaces réseau',
        type: 'checkbox',
        default: true,
      },
      {
        key: 'showLastScan',
        label: 'Afficher le dernier scan LAN',
        type: 'checkbox',
        default: true,
      },
    ],
  },
  {
    id: 'network',
    title: 'Réseau',
    description: 'Définir les valeurs proposées pour les prochains scans.',
    fields: [
      {
        key: 'defaultInterface',
        label: 'Interface par défaut',
        type: 'text',
        default: '',
        help: 'Facultatif, par exemple eth0. L’interface devra exister sur le serveur.',
      },
      {
        key: 'defaultCidr',
        label: 'Plage IPv4 par défaut',
        type: 'text',
        default: '',
        help: 'Facultatif, par exemple 192.168.1.0/24. Préfixes /20 à /32.',
      },
      {
        key: 'scanTimeout',
        label: 'Délai maximal souhaité (secondes)',
        type: 'number',
        default: 65,
        min: 5,
        max: 65,
        help: 'Limite appliquée aux scans par le serveur.',
      },
    ],
  },
  {
    id: 'cameras',
    title: 'Caméras',
    description: 'Préférences de lecture et disposition de la grille.',
    fields: [
      {
        key: 'cameraColumns',
        label: 'Colonnes sur grand écran',
        type: 'select',
        default: 'auto',
        options: [
          { label: 'Automatique', value: 'auto' },
          { label: 'Une colonne', value: '1' },
          { label: 'Deux colonnes', value: '2' },
          { label: 'Trois colonnes', value: '3' },
        ],
      },
      {
        key: 'autoplay',
        label: 'Démarrer les flux automatiquement',
        type: 'checkbox',
        default: true,
      },
      {
        key: 'muted',
        label: 'Couper le son par défaut',
        type: 'checkbox',
        default: true,
      },
    ],
  },
  {
    id: 'terminal',
    title: 'Terminal',
    description: 'Confort d’utilisation du terminal SSH.',
    fields: [
      {
        key: 'terminalFontSize',
        label: 'Taille de police (pixels)',
        type: 'number',
        default: 15,
        min: 10,
        max: 28,
      },
      {
        key: 'terminalCursor',
        label: 'Curseur clignotant',
        type: 'checkbox',
        default: true,
      },
      {
        key: 'idleMinutes',
        label: 'Inactivité avant déconnexion (minutes)',
        type: 'number',
        default: 15,
        min: 1,
        max: 120,
        help: 'Le délai de session est contrôlé côté serveur.',
      },
    ],
  },
  {
    id: 'alerts',
    title: 'Alertes',
    description: 'Définir les seuils de surveillance.',
    fields: [
      {
        key: 'alertsEnabled',
        label: 'Activer les alertes',
        type: 'checkbox',
        default: true,
      },
      {
        key: 'cpuThreshold',
        label: 'Seuil CPU (%)',
        type: 'number',
        default: 90,
        min: 1,
        max: 100,
      },
      {
        key: 'memoryThreshold',
        label: 'Seuil RAM (%)',
        type: 'number',
        default: 90,
        min: 1,
        max: 100,
      },
      {
        key: 'diskThreshold',
        label: 'Seuil stockage (%)',
        type: 'number',
        default: 85,
        min: 1,
        max: 100,
      },
    ],
  },
  {
    id: 'nas',
    title: 'NAS',
    description:
      'Connexion au stockage partagé et accès aux fichiers par SFTP.',
    fields: [],
  },
  {
    id: 'security',
    title: 'Compte et sécurité',
    description: 'Accès à votre instance et protection des sessions.',
    fields: [],
  },
  {
    id: 'administration',
    title: 'Administration',
    description: 'Gérer les comptes et les droits des utilisateurs.',
    fields: [],
  },
  {
    id: 'about',
    title: 'À propos',
    description: 'Environnement de votre instance Atlas.',
    fields: [],
  },
]
export function defaultSettings(): SettingsValues {
  return Object.fromEntries(
    settingsSections.flatMap((section) =>
      section.fields.map((field) => [field.key, field.default]),
    ),
  )
}

//on ne reprend que les valeurs connues et valides des préférences enregistrées
export function readSettings(value: unknown): SettingsValues {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Invalid settings')
  const saved = value as Record<string, unknown>
  const values = defaultSettings()
  for (const field of settingsSections.flatMap((section) => section.fields)) {
    let item = saved[field.key]
    if (field.type === 'color') {
      const legacy: Record<string, string> = {
        green: '#00ff78',
        blue: '#38bdf8',
        purple: '#a78bfa',
      }
      if (typeof item === 'string') item = legacy[item] ?? item
      if (typeof item !== 'string' || !/^#[0-9a-f]{6}$/i.test(item)) continue
    }
    if (typeof item !== typeof field.default) continue
    if (
      typeof item === 'number' &&
      (!Number.isInteger(item) ||
        item < (field.min ?? -Infinity) ||
        item > (field.max ?? Infinity))
    )
      continue
    if (field.options && !field.options.some((option) => option.value === item))
      continue
    if (typeof item === 'string' && item.length > 100) continue
    values[field.key] = item as SettingValue
  }
  return values
}
