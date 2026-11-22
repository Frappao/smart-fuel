import { describe, expect, test } from 'vitest'

import {
  buildVideoResource,
  DEFAULT_CATEGORY_ID,
  parseArgs,
  validateMetadata,
} from './youtube-upload'

describe('validateMetadata', () => {
  test('accepts minimal metadata', () => {
    expect(validateMetadata({ title: 'Il distributore più economico non sempre conviene' })).toEqual([])
  })

  test('requires a title within YouTube limits', () => {
    expect(validateMetadata({})).toContain('"title" è obbligatorio')
    expect(validateMetadata({ title: 'x'.repeat(101) })).toContain('"title" supera 100 caratteri')
    expect(validateMetadata({ title: 'a <b>' })).toContain('"title" non può contenere < o >')
  })

  test('limits description bytes and total tag length', () => {
    expect(validateMetadata({ title: 't', description: 'è'.repeat(2501) })).toContain(
      '"description" supera 5000 byte',
    )
    expect(validateMetadata({ title: 't', tags: ['a'.repeat(250), 'b'.repeat(250)] })).toContain(
      '"tags" supera 500 caratteri in totale',
    )
  })

  test('only allows publishAt on future private videos', () => {
    const future = new Date(Date.now() + 86_400_000).toISOString()

    expect(validateMetadata({ title: 't', publishAt: future })).toEqual([])
    expect(validateMetadata({ title: 't', publishAt: future, privacyStatus: 'public' })).toContain(
      '"publishAt" richiede privacyStatus "private"',
    )
    expect(validateMetadata({ title: 't', publishAt: '2020-01-01T00:00:00Z' })).toContain(
      '"publishAt" deve essere nel futuro',
    )
  })

  test('rejects unknown privacy values', () => {
    expect(validateMetadata({ title: 't', privacyStatus: 'draft' })).toContain(
      '"privacyStatus" deve essere private, unlisted o public',
    )
  })
})

describe('buildVideoResource', () => {
  test('defaults to a private, Italian, not-for-kids video with AI disclosure', () => {
    const resource = buildVideoResource({ title: '  Titolo  ', tags: [' benzina ', ''] })

    expect(resource.snippet).toMatchObject({
      title: 'Titolo',
      description: '',
      tags: ['benzina'],
      categoryId: DEFAULT_CATEGORY_ID,
      defaultLanguage: 'it',
      defaultAudioLanguage: 'it',
    })
    expect(resource.status).toEqual({
      privacyStatus: 'private',
      selfDeclaredMadeForKids: false,
      containsSyntheticMedia: true,
      embeddable: true,
      license: 'youtube',
    })
  })

  test('keeps an explicit schedule and synthetic-media choice', () => {
    const resource = buildVideoResource({
      title: 't',
      publishAt: '2030-01-02T08:00:00+01:00',
      containsSyntheticMedia: false,
    })

    expect(resource.status.publishAt).toBe('2030-01-02T07:00:00.000Z')
    expect(resource.status.containsSyntheticMedia).toBe(false)
  })
})

describe('parseArgs', () => {
  test('derives the metadata file from the video name', () => {
    expect(parseArgs(['upload', 'reviews/short.mp4'])).toEqual({
      command: 'upload',
      videoPath: 'reviews/short.mp4',
      metaPath: 'reviews/short.json',
      dryRun: false,
    })
  })

  test('reads --meta and --dry-run', () => {
    expect(parseArgs(['upload', 'a.mp4', '--meta', 'm.json', '--dry-run'])).toMatchObject({
      metaPath: 'm.json',
      dryRun: true,
    })
  })

  test('rejects missing video and unknown commands', () => {
    expect(() => parseArgs(['upload'])).toThrow('Indica il file video')
    expect(() => parseArgs(['publish'])).toThrow('Uso:')
  })
})
