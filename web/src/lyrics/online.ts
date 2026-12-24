export type OnlineTrack = {
  id: number
  trackName: string
  artistName: string
  albumName: string | null
  duration: number
  instrumental: boolean
  plainLyrics: string | null
  syncedLyrics: string | null
}

export async function searchOnlineSongs(query: string): Promise<OnlineTrack[]> {
  const keyword = query.trim()

  if (!keyword) return []

  const url = new URL('https://lrclib.net/api/search')
  url.searchParams.set('q', keyword)

  const response = await fetch(url, {
    headers: {
      'X-User-Agent': 'Karaoke/1.0 (https://github.com/freeappstore-online/karaoke)',
    },
  })

  if (!response.ok) {
    throw new Error('Online song search failed. Please try again.')
  }

  const data: unknown = await response.json()

  if (!Array.isArray(data)) {
    throw new Error('Unexpected response from lyrics service.')
  }

  return data as OnlineTrack[]
}

export async function getOnlineSongLyrics(
  trackName: string,
  artistName: string,
): Promise<OnlineTrack | null> {
  const params = new URLSearchParams({
    track_name: trackName,
    artist_name: artistName,
  })

  const response = await fetch(`https://lrclib.net/api/get?${params.toString()}`)

  if (response.status === 404) return null

  if (!response.ok) {
    throw new Error('Could not load song lyrics.')
  }

  return (await response.json()) as OnlineTrack
}

export type YouTubeVideo = {
  videoId: string
  title: string
  channelTitle: string
  thumbnail: string
}

export async function searchYouTubeVideos(query: string): Promise<YouTubeVideo[]> {
  const apiKey = import.meta.env.VITE_YOUTUBE_API_KEY

  if (!apiKey) {
    throw new Error('YouTube API key is missing.')
  }

  const params = new URLSearchParams({
    part: 'snippet',
    q: `${query.trim()} karaoke instrumental`,
    type: 'video',
    maxResults: '5',
    key: apiKey,
  })

  const response = await fetch(`https://www.googleapis.com/youtube/v3/search?${params.toString()}`)

  if (!response.ok) {
    throw new Error('YouTube search failed. Please try again.')
  }

  const data = await response.json()

  return data.items.map((item: any) => ({
    videoId: item.id.videoId,
    title: item.snippet.title,
    channelTitle: item.snippet.channelTitle,
    thumbnail: item.snippet.thumbnails.medium.url,
  }))
}
