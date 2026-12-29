import { oauthLoginUrl, oauthHandleRedirectIfPresent } from '@huggingface/hub'
export const isDemo = false
const endpoint = 'https://br-curly-boat-bryhizbm-voxa.compute.c-6.ap-southeast-1.aws.neon.tech/'
const session = 'voxa:login'
let token = ''
export async function signIn() {
  const target = await oauthLoginUrl({ redirectUrl: location.origin + '/', scopes: 'openid profile' })
  location.assign(target)
}
export async function restore() {
  // Keep the platform's private launch URL confined to its own origin.
  if(window.top===window.self&&new URL(location.href).searchParams.has('__sign')){
    history.replaceState({},'',location.pathname)
  }
  const result = await oauthHandleRedirectIfPresent()
  if (result) {
    history.replaceState({}, '', location.pathname)
    sessionStorage.setItem(
      session,
      JSON.stringify({ access: result.accessToken, until: result.accessTokenExpiresAt.getTime() }),
    )
  }
  const stored = JSON.parse(sessionStorage.getItem(session) || 'null')
  if (!stored?.access || Date.now() >= stored.until) return false
  token = stored.access
  return true
}
export function signOut() {
  token = ''
  sessionStorage.removeItem(session)
  location.replace(location.origin + '/')
}
export async function remote(
  path: string,
  data?: object,
  method = data ? 'POST' : 'GET',
  signal?: AbortSignal,
) {
  const res = await fetch(endpoint + path, {
    method,
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: data ? JSON.stringify(data) : undefined,
    keepalive: path === 'message',
    signal,
    redirect: 'error',
  })
  if (!res.ok) {
    if (res.status === 401) sessionStorage.removeItem(session)
    throw Error((await res.json().catch(() => null))?.error || 'Could not reach your private database.')
  }
  return res
}
