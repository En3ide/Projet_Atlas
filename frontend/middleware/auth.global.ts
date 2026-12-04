export default defineNuxtRouteMiddleware(async (to) => {
  if (
    useAtlasPresentation().enabled &&
    to.path.toLowerCase() === '/faketerminal'
  )
    return navigateTo('/terminal')
  if (import.meta.server) return
  const auth = useAtlasAuth()
  const settings = useAtlasSettings()
  const user = await auth.load()
  if (!user && to.path !== '/login') return navigateTo('/login')
  if (!user) return
  if (to.path === '/login') return navigateTo('/')
  try {
    await settings.load()
  } catch {
    /* La page affiche son erreur API si le backend est indisponible. */
  }
  const route = to.path.toLowerCase()
  const permission =
    route === '/'
      ? 'cameras.read'
      : route === '/dashboard'
        ? 'dashboard.read'
        : route === '/lan'
          ? 'network.scan'
          : route === '/terminal'
            ? 'terminal.connect'
            : route === '/cloud'
              ? 'nas.read'
              : undefined
  if (permission && !auth.can(permission)) return navigateTo('/settings')
})
