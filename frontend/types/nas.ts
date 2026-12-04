export type NasConfig = {
  host: string
  port: number
  username: string
  rootPath: string
  fingerprint: string
}
export type NasConfigView = NasConfig & {
  protocol: 'sftp'
  configured: boolean
  passwordSaved: boolean
}
export type NasFile = {
  name: string
  type: 'directory' | 'file' | 'link' | 'other'
  size: number
  modified: string | null
}
export type NasListing = {
  path: string
  files: NasFile[]
  truncated: boolean
  maxUploadBytes: number
}
