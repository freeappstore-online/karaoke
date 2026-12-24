import {
  searchOnlineSongs,
  getOnlineSongLyrics,
  searchYouTubeVideos,
  type OnlineTrack,
  type YouTubeVideo,
} from './lyrics/online'
import YouTube from 'react-youtube'
import { parseLrc } from './lyrics/model'
import { useEffect, useRef, useState } from 'react'
import { initApp } from '@freeappstore/sdk'
import { BuildInfo, type NavItem, PageHeader, Shell, useToast } from '@freeappstore/sdk/ui'
import presets from './data/presets.json'
import { type Song } from './lyrics/model'
import { serializeSongPackage } from './lyrics/package'
import { download, loadDrafts, loadSongs, removeSong, type RecordingDraft } from './lyrics/storage'
import { Player } from './components/Player'
import { Editor } from './components/Editor'
const fas = initApp({ appId: 'karaoke' })
const NAV: NavItem[] = [
  { label: 'Sing', href: '/', title: 'Karaoke — Sing along' },
  { label: 'Make a sing-along', href: '/create', title: 'Make a sing-along — Karaoke' },
  { label: 'How it works', href: '/about', title: 'How it works — Karaoke' },
]
export default function App() {
  const [path, setPath] = useState(window.location.pathname)
  const [editorDirty, setEditorDirty] = useState(false)
  const currentHref = useRef(window.location.pathname + window.location.search)
  useEffect(() => {
    if (!editorDirty || path !== '/create') return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [editorDirty, path])
  useEffect(() => {
    const sync = () => {
      if (
        editorDirty &&
        path === '/create' &&
        window.location.pathname + window.location.search !== currentHref.current &&
        !window.confirm('Leave the editor? Unsaved changes will be lost.')
      ) {
        window.history.pushState(null, '', currentHref.current)
        return
      }
      currentHref.current = window.location.pathname + window.location.search
      setEditorDirty(false)
      setPath(window.location.pathname)
    }
    window.addEventListener('popstate', sync)
    return () => window.removeEventListener('popstate', sync)
  }, [editorDirty, path])
  const navigate = (href: string, saved = false) => {
    if (
      !saved &&
      editorDirty &&
      path === '/create' &&
      !window.confirm('Leave the editor? Unsaved changes will be lost.')
    )
      return
    setEditorDirty(false)
    window.history.pushState(null, '', href)
    currentHref.current = href
    setPath(new URL(href, window.location.href).pathname)
  }
  return (
    <Shell app={fas} appName="Karaoke" nav={NAV} onNavigate={navigate}>
      <div className="app-content">
        <Content path={path} navigate={navigate} onEditorDirty={setEditorDirty} />
      </div>
      <BuildInfo />
    </Shell>
  )
}
function Content({
  path,
  navigate,
  onEditorDirty,
}: {
  path: string
  navigate: (href: string, saved?: boolean) => void
  onEditorDirty: (dirty: boolean) => void
}) {
  const [songs, setSongs] = useState<Song[]>(presets as Song[])
  const [searchQuery, setSearchQuery] = useState('')
  const [onlineResults, setOnlineResults] = useState<OnlineTrack[]>([])
  const [onlineLoading, setOnlineLoading] = useState(false)
  const [onlineError, setOnlineError] = useState('')
  const [drafts, setDrafts] = useState<RecordingDraft[]>([])

  const [onlineKaraokeSong, setOnlineKaraokeSong] = useState<Song | null>(null)
  const [lyricsLoading, setLyricsLoading] = useState(false)
  const [lyricsError, setLyricsError] = useState('')

  const [youtubeResults, setYoutubeResults] = useState<YouTubeVideo[]>([])
  const [youtubeLoading, setYoutubeLoading] = useState(false)
  const [youtubeError, setYoutubeError] = useState('')
  const [selectedVideoId, setSelectedVideoId] = useState('')

  const [youtubePlaying, setYoutubePlaying] = useState(false)
  const [youtubePlayer, setYoutubePlayer] = useState<any>(null)
  const playerSectionRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (onlineKaraokeSong && selectedVideoId) {
      playerSectionRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      })
    }
  }, [onlineKaraokeSong, selectedVideoId])

  const [selected, setSelected] = useState(
    new URLSearchParams(location.search).get('song') || presets[0].id,
  )
  const [error, setError] = useState(''),
    toast = useToast()
  useEffect(() => {
    let active = true
    const urls: string[] = []
    void loadSongs()
      .then((local) => {
        if (!active) return
        setSongs([
          ...(presets as Song[]),
          ...local.map((item) => {
            const audioUrl = URL.createObjectURL(item.audio)
            urls.push(audioUrl)
            return { ...item, audioUrl }
          }),
        ])
      })
      .catch(() => setError('Local storage is unavailable. You can still sing the included songs.'))
    return () => {
      active = false
      urls.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [])
  function refreshDrafts() {
    void loadDrafts()
      .then(setDrafts)
      .catch(() => setError('Could not read recording drafts from browser storage.'))
  }
  useEffect(() => {
    refreshDrafts()
  }, [])
  const song = songs.find((item) => item.id === selected) || songs[0]
  const filterSongs = songs.filter((item) => {
    const query = searchQuery.toLowerCase().trim()

    return (
      item.title.toLowerCase().includes(query) || (item.artist || '').toLowerCase().includes(query)
    )
  })

  async function handleOnlineSearch() {
    if (!searchQuery.trim()) return

    setOnlineLoading(true)
    setOnlineError('')
    setOnlineResults([])
    setYoutubeLoading(true)
    setYoutubeError('')

    try {
      const [lyricsResults, videos] = await Promise.all([
        searchOnlineSongs(searchQuery),
        searchYouTubeVideos(`${searchQuery} karaoke instrumental`),
      ])

      setOnlineResults(lyricsResults)
      setYoutubeResults(videos)
    } catch (error) {
      setOnlineError(error instanceof Error ? error.message : 'Something went wrong.')
    } finally {
      setOnlineLoading(false)
      setYoutubeLoading(false)
    }
  }

  async function handleSelectOnlineSong(track: OnlineTrack) {
    setLyricsLoading(true)
    setLyricsError('')

    try {
      const result = await getOnlineSongLyrics(track.trackName, track.artistName)

      if (!result) {
        setLyricsError('Lyrics not found for this song.')
        return
      }

      if (!result.syncedLyrics) {
        setLyricsError(
          'Synced lyrics are unavailable for this song. Only plain lyrics are available.',
        )
        return
      }

      const duration = result.duration

      if (!duration || duration <= 0) {
        setLyricsError('Song duration is unavailable.')
        return
      }

      const parsed = parseLrc(result.syncedLyrics, duration)

      const karaokeSong: Song = {
        id: `online-${result.id}`,
        title: result.trackName,
        artist: result.artistName,
        audioUrl: '',
        duration,
        lines: parsed.lines,
        timing: parsed.timing,
      }

      setOnlineKaraokeSong(karaokeSong)

      setYoutubeLoading(true)
      setYoutubeError('')
      setYoutubeResults([])
      setSelectedVideoId('')

      try {
        const videos = await searchYouTubeVideos(`${track.trackName} ${track.artistName}`)
        setYoutubeResults(videos)
      } catch (error) {
        setYoutubeError(error instanceof Error ? error.message : 'YouTube search failed.')
      } finally {
        setYoutubeLoading(false)
      }

      console.log('Lyrics loaded:', result?.plainLyrics)
    } catch (error) {
      setLyricsError(error instanceof Error ? error.message : 'Could not load lyrics.')
    } finally {
      setLyricsLoading(false)
    }
  }

  function choose(id: string) {
    setOnlineKaraokeSong(null)
    // setOnlineLyrics(null)
    // setSelectedOnlineTrack(null)
    setSelected(id)
    history.replaceState(null, '', `/?song=${encodeURIComponent(id)}`)
  }
  async function exportSong(song: Song) {
    try {
      const response = await fetch(song.audioUrl)
      if (!response.ok) throw new Error('Audio unavailable')
      const blob = await response.blob()
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result))
        reader.onerror = () => reject(reader.error)
        reader.readAsDataURL(
          new Blob([blob], { type: blob.type.startsWith('audio/') ? blob.type : 'audio/wav' }),
        )
      })
      download(
        new Blob([serializeSongPackage(song, data)], {
          type: 'application/json',
        }),
        `${song.id}.karaoke.json`,
      )
      toast.show('Song package exported.', { variant: 'success' })
    } catch (e) {
      toast.show(String(e), { variant: 'error' })
    }
  }
  async function remove(song: Song) {
    try {
      await removeSong(song.id)
      setSongs((old) => old.filter((s) => s.id !== song.id))
      if (song.audioUrl.startsWith('blob:')) URL.revokeObjectURL(song.audioUrl)
      setSelected(presets[0].id)
      toast.show('Removed from this browser. Your exported backups are unchanged.')
    } catch {
      toast.show('Could not remove this song.', { variant: 'error' })
    }
  }
  if (path === '/create')
    return (
      <Editor
        key={location.search || 'new'}
        source={songs.find(
          (item) =>
            item.id ===
            (new URLSearchParams(location.search).get('edit') ||
              new URLSearchParams(location.search).get('song')),
        )}
        edit={Boolean(new URLSearchParams(location.search).get('edit'))}
        draft={drafts.find((item) => item.id === new URLSearchParams(location.search).get('draft'))}
        drafts={drafts}
        onDirtyChange={onEditorDirty}
        onDraftChange={refreshDrafts}
        onResume={(id) => {
          const resumed = drafts.find((item) => item.id === id)
          navigate(
            `/create?draft=${encodeURIComponent(id)}${resumed?.songId ? `&edit=${encodeURIComponent(resumed.songId)}` : ''}`,
          )
        }}
        onSave={(newSong) => {
          onEditorDirty(false)
          setSongs((old) =>
            old.some((item) => item.id === newSong.id)
              ? old.map((item) => (item.id === newSong.id ? newSong : item))
              : [...old, newSong],
          )
          setSelected(newSong.id)
          navigate(`/?song=${newSong.id}`, true)
        }}
      />
    )
  if (path === '/about')
    return (
      <>
        <PageHeader
          title="Your song. Your words. Your moment."
          description="Make a karaoke track, sing along, or let the recording lead."
        />
        <div className="about-grid">
          <section className="panel">
            <span className="step-number">01</span>
            <h2>Pair a recording and lyrics</h2>
            <p>
              Add an audio file you have permission to use. Paste plain lyrics and tap the start of
              each word, or import standard or enhanced LRC timestamps. Save your song locally.
            </p>
          </section>
          <section className="panel">
            <span className="step-number">02</span>
            <h2>Press play and sing</h2>
            <p>
              The audio clock drives highlighting. Seek to a line, slow down for practice, adjust
              timing by a fraction of a second, or fill the screen. Word highlighting uses your word
              timestamps; line-timed LRC highlights the whole line.
            </p>
          </section>
          <section className="panel">
            <span className="step-number">03</span>
            <h2>Follow music nearby</h2>
            <p>
              Select the song, choose Listen & follow, then turn on the microphone. Play the same
              associated recording on a nearby speaker. After several seconds, the app compares
              audio patterns and tries to find its position, including a start halfway through.
            </p>
            <p>
              A different recording, a cover, a cappella singing, large speed changes, loud
              background sound, or identical repeated passages may not match. Uncertain matches stop
              highlighting. This is a reference-recording matcher, not a worldwide
              song-identification service.
            </p>
          </section>
          <section className="panel">
            <span className="step-number">04</span>
            <h2>Keep it yours</h2>
            <p>
              Recordings, lyrics, and microphone processing stay in your browser. Microphone audio
              is never uploaded or saved. Listening stops when you stop it, switch songs or screens,
              or hide the page. No account is needed.
            </p>
            <p>
              Browser storage can be cleared or evicted. Export a song package to back up both the
              recording and timed lyrics; import it on another device.
            </p>
          </section>
        </div>
        <section className="panel">
          <h2>{presets.length} original hymns, ready to sing</h2>
          <p>
            The Church of Elon examples include all three stanzas, original synthesized instrumental
            melodies, a four-beat count-in, and short interludes. Words follow syllables in the
            melody. They are backing tracks for your voice, without a recorded lead singer.
          </p>
          <a href="https://churchofelon.org/hymns">Visit the Church of Elon hymnal ↗</a>
        </section>
        <p className="muted">
          Free, open source, MIT licensed.{' '}
          <a href="https://github.com/freeappstore-online/karaoke">Source code</a> ·{' '}
          <a href="https://freeappstore.online">FreeAppStore</a>
        </p>
      </>
    )
  return (
    <>
      <PageHeader
        title="Find your voice."
        description="Turn your songs into a sing-along. Follow every word, at your own pace."
      />
      {error && (
        <p role="status" className="error-box">
          {error}
        </p>
      )}
      <div className="sing-layout">
        <aside className="library panel" aria-label="Song library">
          <div className="library-title">
            <h2>Your setlist</h2>
            <span>{songs.length}</span>
          </div>
          <p>Choose a song and make it yours.</p>

          <div className="song-search">
            <input
              type="search"
              placeholder="Search songs..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Search songs"
            />
          </div>

          <button
            type="button"
            onClick={() => void handleOnlineSearch()}
            disabled={onlineLoading || !searchQuery.trim()}
          >
            {onlineLoading ? 'Searching...' : 'Search online songs'}
          </button>

          {drafts.length > 0 && (
            <section className="draft-notice" aria-label="Unfinished recordings">
              <h3>Unfinished recordings</h3>
              <p>
                Your accepted recordings are saved here as drafts until you finish the lyrics and
                timing.
              </p>
              {drafts.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() =>
                    navigate(
                      `/create?draft=${encodeURIComponent(item.id)}${item.songId ? `&edit=${encodeURIComponent(item.songId)}` : ''}`,
                    )
                  }
                >
                  Resume {item.title || item.name}
                </button>
              ))}
            </section>
          )}
          <div className="song-list">
            {filterSongs.length > 0 ? (
              filterSongs.map((item, i) => (
                <button
                  key={item.id}
                  aria-pressed={song.id === item.id}
                  onClick={() => choose(item.id)}
                >
                  <span className="song-number">{String(i + 1).padStart(2, '0')}</span>
                  <span>
                    <strong>{item.title}</strong>
                    <small>{item.local ? 'Your recording' : 'Original hymn · 3 stanzas'}</small>
                  </span>
                  <span aria-hidden="true">♪</span>
                </button>
              ))
            ) : onlineResults.length === 0 ? (
              <p className="muted">No songs in your setlist match. Try searching online.</p>
            ) : null}
          </div>

          {onlineError && <p role="alert">{onlineError}</p>}

          {youtubeResults.length > 0 && (
            <div className="youtube-results">
              <h3>Choose a karaoke instrumental</h3>
              {youtubeResults.map((video) => (
                <button
                  key={video.videoId}
                  className="online-song"
                  onClick={async () => {
                    const track = onlineResults[0]
                    if (track) {
                      await handleSelectOnlineSong(track)
                    }
                    setSelectedVideoId(video.videoId)
                  }}
                >
                  <img src={video.thumbnail} alt="" width="120" />
                  <strong>{video.title}</strong>
                  <p>{video.channelTitle}</p>
                </button>
              ))}
            </div>
          )}

          {lyricsLoading && <p>Loading lyrics...</p>}

          {youtubeLoading && <p>Searching karaoke instrumental videos...</p>}

          {youtubeError && <p role="alert">{youtubeError}</p>}

          {lyricsError && <p role="alert">{lyricsError}</p>}

          <button className="add-song" onClick={() => navigate('/create')}>
            ＋ Make a sing-along
          </button>
          <div className="library-note">
            <strong>No account. No uploads.</strong>
            <p>Your recordings and lyrics stay on your device.</p>
          </div>
          {song.local && (
            <button
              className="link-button"
              onClick={() => navigate(`/create?edit=${encodeURIComponent(song.id)}`)}
            >
              Edit song
            </button>
          )}
          <button
            className="link-button"
            onClick={() => navigate(`/create?song=${encodeURIComponent(song.id)}`)}
          >
            Edit a copy
          </button>
          <button className="link-button" onClick={() => void exportSong(song)}>
            ↓ Export song package
          </button>
          {song.local && (
            <button className="link-button danger" onClick={() => void remove(song)}>
              Remove local song
            </button>
          )}
        </aside>

        <div className="player-column">
          {selectedVideoId && (
            <div className="youtube-player">
              <YouTube
                videoId={selectedVideoId}
                opts={{
                  width: '100%',
                  height: '100%',
                  playerVars: {
                    autoplay: 1,
                    controls: 1,
                  },
                }}
                onReady={(event) => setYoutubePlayer(event.target)}
                onPlay={() => setYoutubePlaying(true)}
                onPause={() => setYoutubePlaying(false)}
                onEnd={() => setYoutubePlaying(false)}
              />
            </div>
          )}

          <div ref={playerSectionRef} className="player-section">
            <Player
              key={`${(onlineKaraokeSong ?? song).id}:${(onlineKaraokeSong ?? song).audioUrl}`}
              song={onlineKaraokeSong ?? song}
              youtubePlayer={selectedVideoId ? youtubePlayer : null}
              youtubePlaying={youtubePlaying}
            />
          </div>
        </div>
      </div>
    </>
  )
}
