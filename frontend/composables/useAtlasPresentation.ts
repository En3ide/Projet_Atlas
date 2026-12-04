import {
  createPresentationState,
  presentationDevices,
  presentationInterfaces,
  presentationMetrics,
} from '~/utils/presentation'
import type { PresentationState } from '~/utils/presentation'
import { rolePermissions, userRoles } from '~/utils/admin-users'
import type { ManagedUser } from '~/utils/admin-users'
import { readSettings } from '~/utils/settings'

export function useAtlasPresentation() {
  const config = useRuntimeConfig()
  const enabled =
    String(config.public.presentationMode).toLowerCase() === 'true'
  const state = useState<PresentationState | null>(
    'atlas-presentation',
    () => null,
  )
  if (enabled && !state.value) state.value = createPresentationState()

  /**
   * Cette fonction remplace les appels API par des réponses de présentation
   *
   * @param input L’adresse demandée par le frontend
   * @param options La méthode et le contenu de la requête simulée
   * @returns Une réponse locale, sans contacter le backend
   */
  const fetch: typeof globalThis.fetch = async (input, options) => {
    if (!enabled || !state.value) throw new Error('Mode présentation inactif')
    const demo = state.value
    const url = new URL(
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : input.url,
      'http://presentation.atlas.invalid',
    )
    const path = url.pathname.replace(/^\/api/, '').replace(/\/$/, '') || '/'
    const method = options?.method?.toUpperCase() ?? 'GET'
    const body =
      typeof options?.body === 'string'
        ? (JSON.parse(options.body) as Record<string, unknown>)
        : {}
    const json = (value: unknown, status = 200) =>
      new Response(JSON.stringify(value), {
        status,
        headers: { 'Content-Type': 'application/json' },
      })
    const failure = (message: string, status = 400) => json({ message }, status)
    const empty = () => new Response(null, { status: 204 })
    const filePath = () => {
      const value =
        url.searchParams.get('path') ??
        (typeof body.path === 'string' ? body.path : '/')
      if (value.includes('\\') || value.split('/').includes('..')) return null
      return '/' + value.split('/').filter(Boolean).join('/')
    }
    const nameValid = (name: unknown): name is string =>
      typeof name === 'string' &&
      !!name &&
      !['.', '..'].includes(name) &&
      !/[/\\]/.test(name) &&
      name.length <= 255
    await new Promise((resolve) => setTimeout(resolve, 80))

    if (path === '/auth/status') return json({ setupRequired: false })
    if (path === '/auth/login' && method === 'POST') {
      demo.active = true
      return json(demo.users[0])
    }
    if (!demo.active) return failure('Session de présentation fermée.', 401)
    if (path === '/auth/me') return json(demo.users[0])
    if (path === '/auth/logout' && method === 'POST') {
      demo.active = false
      return empty()
    }
    if (path === '/auth/password')
      return failure(
        'Les mots de passe réels ne sont pas utilisés en présentation.',
      )
    if (path === '/settings') {
      if (method === 'PATCH')
        demo.settings = readSettings({
          ...demo.settings,
          ...body,
        }) as typeof demo.settings
      return json({
        values: demo.settings,
        globalKeys: ['instanceName', 'scanTimeout', 'idleMinutes'],
      })
    }
    if (path === '/metrics') return json(presentationMetrics())
    if (path === '/network/interfaces') return json(presentationInterfaces)
    if (path === '/network/scans' || path === '/devices') {
      return json({
        network: body.cidr || '192.0.2.0/24',
        scannedAt: new Date().toISOString(),
        devices: presentationDevices,
      })
    }
    if (path === '/cameras') {
      if (method === 'POST') {
        if (
          typeof body.name !== 'string' ||
          typeof body.label !== 'string' ||
          typeof body.url !== 'string'
        )
          return failure('Caméra de démonstration invalide.')
        if (demo.cameras.some((camera) => camera.name === body.name))
          return failure('Cette caméra existe déjà.', 409)
        const camera = { name: body.name, label: body.label, url: body.url }
        demo.cameras.push(camera)
        return json(camera, 201)
      }
      return json(demo.cameras)
    }
    if (path.startsWith('/cameras/') && method === 'DELETE') {
      demo.cameras = demo.cameras.filter(
        (camera) =>
          camera.name !== decodeURIComponent(path.slice('/cameras/'.length)),
      )
      return empty()
    }
    if (path === '/users' || path.startsWith('/users/')) {
      const id = decodeURIComponent(path.slice('/users/'.length))
      if (method === 'GET') return json(demo.users)
      if (id === 'presentation-admin' && method !== 'POST')
        return failure('Le compte de présentation reste administrateur.')
      if (method === 'DELETE') {
        demo.users = demo.users.filter((user) => user.id !== id)
        return empty()
      }
      const role = userRoles.find((role) => role.value === body.role)?.value
      if (
        !role ||
        typeof body.name !== 'string' ||
        typeof body.username !== 'string' ||
        typeof body.active !== 'boolean'
      )
        return failure('Profil invalide.')
      const user: ManagedUser = {
        id: method === 'POST' ? crypto.randomUUID() : id,
        name: body.name,
        username: body.username,
        active: body.active,
        role,
        permissions:
          role === 'custom'
            ? (body.permissions as ManagedUser['permissions'])
            : rolePermissions(role),
      }
      if (
        demo.users.some(
          (item) => item.id !== user.id && item.username === user.username,
        )
      )
        return failure('Cet identifiant existe déjà.', 409)
      if (method === 'POST') demo.users.push(user)
      else demo.users = demo.users.map((item) => (item.id === id ? user : item))
      return json(user, method === 'POST' ? 201 : 200)
    }
    if (path === '/nas/config') {
      if (method === 'DELETE') {
        demo.nas.configured = false
        demo.nas.passwordSaved = false
        return empty()
      }
      if (method === 'PATCH') {
        const { host, port, username, rootPath, fingerprint } = body
        if (
          typeof host !== 'string' ||
          typeof port !== 'number' ||
          typeof username !== 'string' ||
          typeof rootPath !== 'string' ||
          typeof fingerprint !== 'string'
        )
          return failure('Configuration de présentation invalide.')
        demo.nas = {
          host,
          port,
          username,
          rootPath,
          fingerprint,
          protocol: 'sftp',
          configured: true,
          passwordSaved: true,
        }
      }
      return json(demo.nas)
    }
    if (path === '/nas/fingerprint')
      return json({ fingerprint: 'SHA256:' + 'A'.repeat(43) })
    if (path === '/nas/test')
      return json({
        connected: true,
        message: 'Connexion simulée réussie. Aucun NAS réel n’a été contacté.',
      })
    if (path === '/nas/status')
      return json({ configured: demo.nas.configured, protocol: 'sftp' })
    if (path.startsWith('/nas/')) {
      if (!demo.nas.configured)
        return failure('Configure le NAS de démonstration.', 503)
      const folder = filePath()
      if (folder === null) return failure('Chemin de présentation invalide.')
      const files = demo.folders[folder]
      if (path === '/nas/download')
        return new Response(
          'Atlas — fichier fictif de présentation\nChemin : ' + folder + '\n',
          { headers: { 'Content-Type': 'text/plain; charset=utf-8' } },
        )
      if (!files) return failure('Dossier introuvable.', 404)
      if (path === '/nas/files' && method === 'GET')
        return json({
          path: folder,
          files,
          truncated: false,
          maxUploadBytes: 100 * 1024 * 1024,
        })
      const name =
        path === '/nas/folders' ? body.name : url.searchParams.get('name')
      if (!nameValid(name)) return failure('Nom invalide.')
      if (files.some((file) => file.name === name))
        return failure('Un élément porte déjà ce nom.', 409)
      if (path === '/nas/folders' && method === 'POST') {
        files.push({
          name,
          type: 'directory',
          size: 0,
          modified: new Date().toISOString(),
        })
        demo.folders[folder.replace(/\/$/, '') + '/' + name] = []
        return json({ name }, 201)
      }
      if (path === '/nas/files' && method === 'POST') {
        const bytes = options?.body instanceof Blob ? options.body.size : 0
        files.push({
          name,
          type: 'file',
          size: bytes,
          modified: new Date().toISOString(),
        })
        return json({ name, bytes }, 201)
      }
    }
    //on ne bascule jamais vers une vraie API si une action de démo n’est pas prévue
    return failure(
      'Cette action n’est pas disponible dans la présentation.',
      404,
    )
  }
  return { enabled, fetch, initialSettings: state.value?.settings }
}
