export const userPermissions = [
  { id: 'dashboard.read', label: 'Consulter le dashboard' },
  { id: 'cameras.read', label: 'Voir les caméras' },
  { id: 'cameras.manage', label: 'Ajouter et supprimer des caméras' },
  { id: 'network.scan', label: 'Lancer un scan réseau' },
  { id: 'terminal.connect', label: 'Accéder au terminal SSH' },
  { id: 'settings.manage', label: 'Modifier les réglages du serveur' },
  { id: 'users.manage', label: 'Gérer les utilisateurs et leurs droits' },
  { id: 'nas.read', label: 'Parcourir et télécharger les fichiers du NAS' },
  {
    id: 'nas.write',
    label: 'Envoyer des fichiers et créer des dossiers sur le NAS',
  },
] as const
export type UserPermission = (typeof userPermissions)[number]['id']
export const userRoles = [
  { value: 'viewer', label: 'Lecteur' },
  { value: 'operator', label: 'Opérateur' },
  { value: 'admin', label: 'Administrateur' },
  { value: 'custom', label: 'Personnalisé' },
] as const
export type UserRole = (typeof userRoles)[number]['value']
export type ManagedUser = {
  id: string
  name: string
  username: string
  role: UserRole
  active: boolean
  permissions: UserPermission[]
}
export function rolePermissions(role: UserRole): UserPermission[] {
  if (role === 'admin')
    return userPermissions.map((permission) => permission.id)
  if (role === 'operator')
    return [
      'dashboard.read',
      'cameras.read',
      'cameras.manage',
      'network.scan',
      'nas.read',
      'nas.write',
    ]
  if (role === 'viewer') return ['dashboard.read', 'cameras.read', 'nas.read']
  return []
}
