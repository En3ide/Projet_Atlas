import { createFetch } from 'ofetch'

export function useAtlasApi() {
  const config = useRuntimeConfig()
  const presentation = useAtlasPresentation()
  return createFetch({
    fetch: presentation.enabled ? presentation.fetch : globalThis.fetch,
    defaults: {
      baseURL: presentation.enabled
        ? '/api'
        : String(config.public.apiBase).replace(/\/$/, '') + '/api',
      credentials: 'include',
      retry: 0,
      onResponseError({ response, request }) {
        if (
          import.meta.client &&
          response.status === 401 &&
          !String(request).includes('/auth/login') &&
          !String(request).includes('/auth/me') &&
          location.pathname !== '/login'
        )
          location.assign('/login')
      },
    },
  })
}
