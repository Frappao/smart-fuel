// Caricamento dei video sul canale YouTube di Rifornio (@rifornio) tramite la
// YouTube Data API v3, senza dipendenze esterne.
//
//   npm run youtube:auth                              # autorizza il canale (una volta)
//   npm run youtube:upload -- video.mp4 --meta video.json [--dry-run]
//
// Credenziali FUORI dal repository, in ~/.config/rifornio/ (o nei percorsi
// indicati da YOUTUBE_CLIENT_FILE e YOUTUBE_TOKEN_FILE):
//   youtube-client.json  client OAuth "App desktop" scaricato da Google Cloud
//   youtube-token.json   refresh token salvato da `youtube:auth` (permessi 600)
//
// I video partono privati per impostazione predefinita: finché il progetto
// Google Cloud non supera la verifica, YouTube li forza comunque a privati.
// Guida completa: docs/youtube.md

import { createHash, randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { chmod, mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { execFile } from 'node:child_process'

export const UPLOAD_SCOPE = 'https://www.googleapis.com/auth/youtube.upload'
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const UPLOAD_URL =
  'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status'

// Categoria YouTube "Auto e veicoli".
export const DEFAULT_CATEGORY_ID = '2'

export type PrivacyStatus = 'private' | 'unlisted' | 'public'

export type VideoMetadata = {
  title: string
  description?: string
  tags?: string[]
  privacyStatus?: PrivacyStatus
  /** ISO 8601, solo con privacyStatus "private": YouTube lo pubblica a quell'ora. */
  publishAt?: string
  categoryId?: string
  /** Contenuti realistici generati con l'AI (clip Seedance): dichiararlo è obbligatorio. */
  containsSyntheticMedia?: boolean
}

export type YouTubeVideoResource = {
  snippet: {
    title: string
    description: string
    tags: string[]
    categoryId: string
    defaultLanguage: string
    defaultAudioLanguage: string
  }
  status: {
    privacyStatus: PrivacyStatus
    publishAt?: string
    selfDeclaredMadeForKids: false
    containsSyntheticMedia: boolean
    embeddable: true
    license: 'youtube'
  }
}

const PRIVACY_VALUES: readonly PrivacyStatus[] = ['private', 'unlisted', 'public']

/** Valida i metadati secondo i limiti della YouTube Data API e restituisce gli errori. */
export function validateMetadata(input: unknown): string[] {
  const errors: string[] = []

  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return ['i metadati devono essere un oggetto JSON']
  }

  const meta = input as Record<string, unknown>

  if (typeof meta.title !== 'string' || meta.title.trim() === '') {
    errors.push('"title" è obbligatorio')
  } else {
    if ([...meta.title].length > 100) errors.push('"title" supera 100 caratteri')
    if (/[<>]/.test(meta.title)) errors.push('"title" non può contenere < o >')
  }

  if (meta.description !== undefined) {
    if (typeof meta.description !== 'string') {
      errors.push('"description" deve essere una stringa')
    } else {
      if (Buffer.byteLength(meta.description, 'utf8') > 5000) {
        errors.push('"description" supera 5000 byte')
      }
      if (/[<>]/.test(meta.description)) {
        errors.push('"description" non può contenere < o >')
      }
    }
  }

  if (meta.tags !== undefined) {
    if (!Array.isArray(meta.tags) || meta.tags.some((tag) => typeof tag !== 'string')) {
      errors.push('"tags" deve essere un elenco di stringhe')
    } else if (tagsLength(meta.tags as string[]) > 500) {
      errors.push('"tags" supera 500 caratteri in totale')
    }
  }

  if (
    meta.privacyStatus !== undefined &&
    !PRIVACY_VALUES.includes(meta.privacyStatus as PrivacyStatus)
  ) {
    errors.push('"privacyStatus" deve essere private, unlisted o public')
  }

  if (meta.publishAt !== undefined) {
    if (typeof meta.publishAt !== 'string' || Number.isNaN(Date.parse(meta.publishAt))) {
      errors.push('"publishAt" deve essere una data ISO 8601')
    } else if ((meta.privacyStatus ?? 'private') !== 'private') {
      errors.push('"publishAt" richiede privacyStatus "private"')
    } else if (Date.parse(meta.publishAt) <= Date.now()) {
      errors.push('"publishAt" deve essere nel futuro')
    }
  }

  if (meta.categoryId !== undefined && !/^\d+$/.test(String(meta.categoryId))) {
    errors.push('"categoryId" deve essere un numero di categoria YouTube')
  }

  if (
    meta.containsSyntheticMedia !== undefined &&
    typeof meta.containsSyntheticMedia !== 'boolean'
  ) {
    errors.push('"containsSyntheticMedia" deve essere true o false')
  }

  return errors
}

// YouTube conta i tag con spazi come se fossero tra virgolette (+2 caratteri)
// e aggiunge una virgola tra un tag e l'altro.
function tagsLength(tags: string[]): number {
  return tags.reduce(
    (total, tag, index) =>
      total + [...tag].length + (tag.includes(' ') ? 2 : 0) + (index > 0 ? 1 : 0),
    0,
  )
}

/** Corpo della richiesta videos.insert, con i valori predefiniti di Rifornio. */
export function buildVideoResource(meta: VideoMetadata): YouTubeVideoResource {
  const privacyStatus = meta.privacyStatus ?? 'private'

  return {
    snippet: {
      title: meta.title.trim(),
      description: meta.description ?? '',
      tags: (meta.tags ?? []).map((tag) => tag.trim()).filter(Boolean),
      categoryId: meta.categoryId ?? DEFAULT_CATEGORY_ID,
      defaultLanguage: 'it',
      defaultAudioLanguage: 'it',
    },
    status: {
      privacyStatus,
      ...(meta.publishAt ? { publishAt: new Date(meta.publishAt).toISOString() } : {}),
      selfDeclaredMadeForKids: false,
      containsSyntheticMedia: meta.containsSyntheticMedia ?? true,
      embeddable: true,
      license: 'youtube',
    },
  }
}

export function parseArgs(argv: string[]): {
  command: 'auth' | 'upload'
  videoPath?: string
  metaPath?: string
  dryRun: boolean
} {
  const [command, ...rest] = argv

  if (command !== 'auth' && command !== 'upload') {
    throw new Error('Uso: youtube-upload.ts auth | upload <video.mp4> [--meta file.json] [--dry-run]')
  }

  let videoPath: string | undefined
  let metaPath: string | undefined
  let dryRun = false

  for (let index = 0; index < rest.length; index += 1) {
    const arg = rest[index]

    if (arg === '--dry-run') dryRun = true
    else if (arg === '--meta') metaPath = rest[++index]
    else if (!arg.startsWith('--') && !videoPath) videoPath = arg
    else throw new Error(`Argomento non riconosciuto: ${arg}`)
  }

  if (command === 'upload') {
    if (!videoPath) throw new Error('Indica il file video da caricare')
    // Senza --meta usa il JSON con lo stesso nome del video (video.mp4 → video.json).
    metaPath ??= videoPath.replace(/\.[^./]+$/, '') + '.json'
  }

  return { command, videoPath, metaPath, dryRun }
}

// ---------------------------------------------------------------------------
// OAuth (client "App desktop", redirect su loopback con PKCE)

type ClientSecrets = { client_id: string; client_secret: string }
type StoredToken = { refresh_token: string; scope: string; created_at: string }

const configDir = join(homedir(), '.config', 'rifornio')
const clientFile = () =>
  resolve(process.env.YOUTUBE_CLIENT_FILE ?? join(configDir, 'youtube-client.json'))
const tokenFile = () =>
  resolve(process.env.YOUTUBE_TOKEN_FILE ?? join(configDir, 'youtube-token.json'))

async function readClientSecrets(): Promise<ClientSecrets> {
  const file = clientFile()

  if (!existsSync(file)) {
    throw new Error(
      `Client OAuth non trovato in ${file}. Scaricalo da Google Cloud (tipo "App desktop"): vedi docs/youtube.md`,
    )
  }

  const json = JSON.parse(await readFile(file, 'utf8'))
  const client = json.installed ?? json

  if (!client.client_id || !client.client_secret) {
    throw new Error(`${file} non contiene client_id e client_secret di un client "App desktop"`)
  }

  return { client_id: client.client_id, client_secret: client.client_secret }
}

async function requestToken(params: Record<string, string>) {
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
  })
  const json = await response.json()

  if (!response.ok) {
    throw new Error(`Google OAuth: ${json.error ?? response.status} ${json.error_description ?? ''}`)
  }

  return json as { access_token: string; refresh_token?: string; scope?: string }
}

function openBrowser(url: string) {
  const opener = process.platform === 'darwin' ? 'open' : 'xdg-open'
  execFile(opener, [url], () => {})
}

async function authorize(): Promise<void> {
  const client = await readClientSecrets()
  const verifier = randomBytes(32).toString('base64url')
  const challenge = createHash('sha256').update(verifier).digest('base64url')
  const state = randomBytes(16).toString('hex')

  const code = await new Promise<{ code: string; redirectUri: string }>((resolveCode, reject) => {
    const server = createServer((request, response) => {
      const url = new URL(request.url ?? '/', 'http://127.0.0.1')

      if (url.pathname !== '/') {
        response.writeHead(404).end()
        return
      }

      const ok = url.searchParams.get('state') === state && url.searchParams.get('code')
      response.writeHead(ok ? 200 : 400, { 'Content-Type': 'text/plain; charset=utf-8' })
      response.end(ok ? 'Rifornio: autorizzazione completata, puoi chiudere questa scheda.' : 'Autorizzazione non riuscita.')
      server.close()

      if (ok) resolveCode({ code: url.searchParams.get('code')!, redirectUri })
      else reject(new Error(`Autorizzazione negata: ${url.searchParams.get('error') ?? 'state non valido'}`))
    })

    let redirectUri = ''

    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      if (!address || typeof address === 'string') return reject(new Error('Porta locale non disponibile'))
      redirectUri = `http://127.0.0.1:${address.port}`

      const authUrl = new URL(AUTH_URL)
      authUrl.search = new URLSearchParams({
        client_id: client.client_id,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: UPLOAD_SCOPE,
        access_type: 'offline',
        prompt: 'consent',
        code_challenge: challenge,
        code_challenge_method: 'S256',
        state,
      }).toString()

      console.info('Apro il browser per autorizzare il canale YouTube.')
      console.info(`Se non si apre, visita: ${authUrl}`)
      openBrowser(authUrl.toString())
    })
  })

  const token = await requestToken({
    client_id: client.client_id,
    client_secret: client.client_secret,
    code: code.code,
    code_verifier: verifier,
    grant_type: 'authorization_code',
    redirect_uri: code.redirectUri,
  })

  if (!token.refresh_token) {
    throw new Error('Google non ha restituito un refresh token: revoca l\'accesso dell\'app e riprova')
  }

  const stored: StoredToken = {
    refresh_token: token.refresh_token,
    scope: token.scope ?? UPLOAD_SCOPE,
    created_at: new Date().toISOString(),
  }
  const file = tokenFile()
  await mkdir(dirname(file), { recursive: true, mode: 0o700 })
  await writeFile(file, JSON.stringify(stored, null, 2), { mode: 0o600 })
  await chmod(file, 0o600)
  console.info(`Autorizzazione salvata in ${file}`)
}

async function getAccessToken(): Promise<string> {
  const file = tokenFile()

  if (!existsSync(file)) {
    throw new Error('Canale non ancora autorizzato: esegui prima `npm run youtube:auth`')
  }

  const client = await readClientSecrets()
  const stored = JSON.parse(await readFile(file, 'utf8')) as StoredToken
  const token = await requestToken({
    client_id: client.client_id,
    client_secret: client.client_secret,
    refresh_token: stored.refresh_token,
    grant_type: 'refresh_token',
  })

  return token.access_token
}

// ---------------------------------------------------------------------------
// Upload resumable (un solo PUT: gli Shorts pesano pochi MB)

async function uploadVideo(videoPath: string, resource: YouTubeVideoResource) {
  const accessToken = await getAccessToken()
  const { size } = await stat(videoPath)

  const session = await fetch(UPLOAD_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Length': String(size),
      'X-Upload-Content-Type': 'video/mp4',
    },
    body: JSON.stringify(resource),
  })

  if (!session.ok) throw new Error(`YouTube (avvio upload): ${await describeError(session)}`)

  const location = session.headers.get('location')
  if (!location) throw new Error('YouTube non ha restituito l\'indirizzo di upload')

  const upload = await fetch(location, {
    method: 'PUT',
    headers: { 'Content-Type': 'video/mp4', 'Content-Length': String(size) },
    body: await readFile(videoPath),
  })

  if (!upload.ok) throw new Error(`YouTube (upload): ${await describeError(upload)}`)

  return (await upload.json()) as { id: string; status?: { privacyStatus?: string } }
}

async function describeError(response: Response): Promise<string> {
  try {
    const json = await response.json()
    const reason = json.error?.errors?.[0]?.reason
    return `${response.status} ${reason ?? ''} ${json.error?.message ?? ''}`.trim()
  } catch {
    return String(response.status)
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2))

  if (args.command === 'auth') {
    await authorize()
    return
  }

  const videoPath = resolve(args.videoPath!)
  const metaPath = resolve(args.metaPath!)

  if (!existsSync(videoPath)) throw new Error(`Video non trovato: ${videoPath}`)
  if (!existsSync(metaPath)) throw new Error(`Metadati non trovati: ${metaPath}`)

  const meta = JSON.parse(await readFile(metaPath, 'utf8'))
  const errors = validateMetadata(meta)
  if (errors.length > 0) throw new Error(`Metadati non validi:\n- ${errors.join('\n- ')}`)

  const resource = buildVideoResource(meta as VideoMetadata)

  if (args.dryRun) {
    console.info(JSON.stringify(resource, null, 2))
    console.info(`\nDry run: ${videoPath} non è stato caricato.`)
    return
  }

  console.info(`Carico ${videoPath} (${resource.status.privacyStatus})…`)
  const video = await uploadVideo(videoPath, resource)
  const privacy = video.status?.privacyStatus ?? resource.status.privacyStatus

  console.info(`Caricato: https://youtube.com/shorts/${video.id}`)
  console.info(`Studio:   https://studio.youtube.com/video/${video.id}/edit`)

  if (privacy !== resource.status.privacyStatus) {
    console.warn(
      `Attenzione: YouTube l'ha impostato "${privacy}" invece di "${resource.status.privacyStatus}" (progetto API non ancora verificato).`,
    )
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  })
}
