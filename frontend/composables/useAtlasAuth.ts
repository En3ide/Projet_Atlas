import { defaultSettings } from '~/utils/settings'
export type AtlasUser = {
  id: string
  name: string
  username: string
  role: string
  active: boolean
  permissions: string[]
}
export function useAtlasAuth() {
  const user = useState<AtlasUser | null>('atlas-user', () => null)
  const api = useAtlasApi()
  const router = useRouter()
  const prefs = useState('atlas-settings', defaultSettings)
  const owner = useState('atlas-settings-owner', () => '')
  const scan = useState('last-network-scan', () => null)
  const can = (permission: string) =>
    !!user.value &&
    (user.value.role === 'admin' || user.value.permissions.includes(permission))
  async function load() {
    try {
      user.value = await api<AtlasUser>('/auth/me')
    } catch {
      user.value = null
    }
    return user.value
  }
  async function logout() {
    await api('/auth/logout', { method: 'POST' })
    user.value = null
    prefs.value = defaultSettings()
    owner.value = ''
    scan.value = null
    await router.push('/login')
  }
  return { user, can, load, logout }
}
