import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { radioApi, resetScanPool, type RadioStation } from './radioApi'

function makeStation(id: string, countrycode: string, overrides: Partial<RadioStation> = {}): RadioStation {
  return {
    stationuuid: id,
    name: `Station ${id}`,
    url_resolved: `https://example.invalid/${id}.mp3`,
    homepage: '',
    favicon: '',
    tags: 'music',
    country: countrycode,
    countrycode,
    votes: 10,
    codec: 'MP3',
    bitrate: 128,
    lastcheckok: 1,
    ...overrides,
  }
}

describe('radioApi.getRandomStation', () => {
  beforeEach(() => {
    resetScanPool()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('uses random offsets with no-store cache and never repeats back-to-back stations or countries', async () => {
    const batch = [
      makeStation('us-1', 'US'),
      makeStation('jp-1', 'JP'),
      makeStation('th-1', 'TH'),
      makeStation('de-1', 'DE'),
      makeStation('broken-1', 'FR', { lastcheckok: 0 }),
      makeStation('unmapped-1', 'ZZ'),
    ]
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => batch,
    })
    vi.stubGlobal('fetch', fetchMock)

    const first = await radioApi.getRandomStation({ excludeUuid: 'us-1', excludeCountry: 'US' })
    expect(first).not.toBeNull()
    expect(first?.stationuuid).not.toBe('us-1')
    expect(first?.countrycode).not.toBe('US')
    expect(first?.lastcheckok).toBe(1)

    // Verify request bypasses Radio Browser edge cache via random offset + batch limit + no-store
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toContain('order=random')
    expect(url).toContain('limit=40')
    expect(url).toMatch(/offset=\d+/)
    expect(init.cache).toBe('no-store')

    // Subsequent scans serve distinct stations from the pool without repeating previous uuid or country
    const second = await radioApi.getRandomStation({ excludeUuid: first?.stationuuid, excludeCountry: first?.countrycode })
    expect(second).not.toBeNull()
    expect(second?.stationuuid).not.toBe(first?.stationuuid)
    expect(second?.countrycode).not.toBe(first?.countrycode)

    const third = await radioApi.getRandomStation({ excludeUuid: second?.stationuuid, excludeCountry: second?.countrycode })
    expect(third).not.toBeNull()
    expect(new Set([first?.stationuuid, second?.stationuuid, third?.stationuuid]).size).toBe(3)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('retries with offset=0 fallback when earlier random offsets return empty batches', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => [] })
      .mockResolvedValueOnce({ ok: true, json: async () => [] })
      .mockResolvedValueOnce({ ok: true, json: async () => [makeStation('gb-1', 'GB')] })
    vi.stubGlobal('fetch', fetchMock)

    const picked = await radioApi.getRandomStation()
    expect(picked?.stationuuid).toBe('gb-1')
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect((fetchMock.mock.calls[2] as [string])[0]).toContain('offset=0')
  })
})
