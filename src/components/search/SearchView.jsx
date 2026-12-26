import React, { useState, useMemo } from 'react'
import { Search, Download, Play, Users, Loader2, AlertTriangle, Film, Globe, ArrowUpDown, Radio } from 'lucide-react'
import { useToast } from '../../contexts/ToastContext'
import { sortResults, SORT_KEYS } from '../../../electron/utils/searchSort.js'
import { formatBytes } from '../../utils/format'
import clsx from 'clsx'

const SORT_LABELS = { seeders: 'Seeders', leechers: 'Leechers', size: 'Size', name: 'Name' }

const HEALTH_STYLES = {
  healthy: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30',
  fair: 'bg-sky-500/15 text-sky-500 border-sky-500/30',
  weak: 'bg-amber-500/15 text-amber-500 border-amber-500/30',
  dead: 'bg-rose-500/15 text-rose-500 border-rose-500/30'
}

export default function SearchView({ onStreamMagnet, defaultPath }) {
  const notify = useToast()
  const [query, setQuery] = useState('')
  const [provider, setProvider] = useState('apibay') // 'apibay' | 'yts'
  const [results, setResults] = useState([])
  const [status, setStatus] = useState('idle') // idle | loading | done | error
  const [error, setError] = useState(null)
  const [busyMagnet, setBusyMagnet] = useState(null)
  const [sortKey, setSortKey] = useState('seeders')
  const [sortDir, setSortDir] = useState('desc')

  // Sorting is a pure derivation, so it re-runs cheaply on every toggle.
  const sorted = useMemo(() => sortResults(results, sortKey, sortDir), [results, sortKey, sortDir])

  const toggleSort = (key) => {
    if (key === sortKey) {
      setSortDir(d => (d === 'desc' ? 'asc' : 'desc'))
    } else {
      setSortKey(key)
      // Name reads best A-Z; every numeric column is most useful high-to-low.
      setSortDir(key === 'name' ? 'asc' : 'desc')
    }
  }

  const runSearch = async (e) => {
    e?.preventDefault()
    if (query.trim().length < 2 || !window.ipcRenderer) return
    setStatus('loading')
    setError(null)
    try {
      const rows = await window.ipcRenderer.invoke('search-torrents', { query: query.trim(), provider })
      setResults(rows || [])
      setStatus('done')
    } catch (err) {
      setError(err.message || 'Search failed')
      setStatus('error')
    }
  }

  const handleDownload = async (row) => {
    if (!window.ipcRenderer) return
    setBusyMagnet(row.magnet)
    try {
      let dest = defaultPath
      if (!dest) dest = await window.ipcRenderer.invoke('get-download-path')
      await window.ipcRenderer.invoke('add-torrent', row.magnet, dest)
      notify(`Added "${row.name}" to your downloads.`, 'success')
    } catch (err) {
      notify(`Failed to add torrent: ${err.message || err}`, 'error')
    } finally {
      setBusyMagnet(null)
    }
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6 animate-in fade-in slide-in-from-bottom-5 duration-500">
      {/* Search hero */}
      <div className="glass-panel p-6 rounded-3xl border border-border shadow-xl">
        <form onSubmit={runSearch} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <label htmlFor="torrent-search-query" className="sr-only">
              {provider === 'yts' ? 'Search movies' : 'Search torrents'}
            </label>
            <input
              id="torrent-search-query"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-describedby="search-query-hint"
              placeholder={provider === 'yts' ? 'Search movies… (e.g. Dune)' : 'Search torrents… (e.g. Big Buck Bunny)'}
              className="w-full bg-secondary/60 border border-border rounded-xl py-3 pl-11 pr-4 text-foreground placeholder:text-muted-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
            />
          </div>
          <div className="flex gap-2">
            {[
              { id: 'apibay', label: 'General', icon: Globe },
              { id: 'yts', label: 'Movies', icon: Film }
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setProvider(p.id)}
                className={clsx(
                  "flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold border transition-colors",
                  provider === p.id
                    ? "bg-primary/20 text-primary border-primary/40"
                    : "bg-secondary/60 text-muted-foreground border-border hover:text-foreground"
                )}
              >
                <p.icon size={14} />
                <span>{p.label}</span>
              </button>
            ))}
            <button
              type="submit"
              disabled={status === 'loading' || query.trim().length < 2}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary hover:bg-primary/90 disabled:opacity-50 text-white text-sm font-semibold shadow-lg shadow-primary/25 transition-all active:scale-95"
            >
              {status === 'loading' ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />}
              <span>Search</span>
            </button>
          </div>
        </form>
        <p id="search-query-hint" className="mt-2 text-xs text-muted-foreground">
          {status === 'loading'
            ? 'Searching…'
            : query.trim().length < 2
              ? 'Enter at least 2 characters to enable Search.'
              : 'Press Enter or select Search.'}
        </p>
        <p className="text-[11px] text-muted-foreground mt-3">
          Results come from public indexes and may vary in availability — check the swarm health before downloading large payloads.
        </p>
      </div>

      {/* Error */}
      {status === 'error' && (
        <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-400 flex items-center gap-2 text-xs">
          <AlertTriangle size={16} className="flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Results */}
      {status === 'done' && (
        <div className="glass-panel p-6 rounded-3xl border border-border shadow-xl space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-border/50">
            <h3 className="text-sm font-bold text-foreground">
              {results.length === 0 ? 'No results found' : `${results.length} result${results.length === 1 ? '' : 's'}`}
            </h3>

            {results.length > 0 && (
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-muted-foreground mr-1">Sort</span>
                {SORT_KEYS.map(key => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => toggleSort(key)}
                    aria-pressed={sortKey === key}
                    className={clsx(
                      "flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors",
                      sortKey === key
                        ? "bg-primary/20 text-primary border-primary/40"
                        : "bg-secondary/60 text-muted-foreground border-border hover:text-foreground"
                    )}
                  >
                    {SORT_LABELS[key]}
                    <ArrowUpDown
                      size={10}
                      className={clsx(
                        sortKey === key ? 'opacity-100' : 'opacity-40',
                        sortKey === key && sortDir === 'asc' && 'rotate-180'
                      )}
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2 max-h-[520px] overflow-y-auto pr-1">
            {sorted.map((row, i) => (
              <div
                key={`${row.infoHash}-${i}`}
                className="p-3.5 rounded-2xl bg-secondary/30 hover:bg-secondary/60 border border-border/40 transition-all flex items-center justify-between gap-4"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-foreground truncate">{row.name}</p>
                  <div className="flex items-center gap-3 text-xs text-muted-foreground mt-1 flex-wrap">
                    <span
                      className={clsx(
                        "flex items-center gap-1 font-semibold",
                        row.isLive
                          ? 'text-emerald-500'
                          : row.seeders > 0 ? 'text-amber-500' : 'text-rose-500'
                      )}
                      title={row.isLive
                        ? 'Live counts scraped from BitTorrent trackers'
                        : 'No tracker answered for this torrent — showing the index cached value'}
                    >
                      <Users size={12} /> {row.seeders} seeds
                    </span>
                    <span title={row.isLive ? 'Live counts' : 'Cached — unverified'}>{row.leechers} leechers</span>
                    {/* formatBytes returns '0 B' for a missing size, so test the raw
                        value to keep showing "Unknown size" for unknown payloads. */}
                    <span>{row.sizeStr || (row.size ? formatBytes(row.size, 1) : null) || 'Unknown size'}</span>
                    {row.completed > 0 && (
                      <span title="Completed downloads reported by the tracker">{row.completed} completed</span>
                    )}
                    <span
                      className={clsx(
                        "uppercase text-[10px] px-1.5 py-0.5 rounded border",
                        row.isLive ? HEALTH_STYLES[row.health] : 'bg-secondary border-border/60 text-muted-foreground'
                      )}
                    >
                      {row.isLive ? row.health : 'cached'}
                    </span>
                    {!row.isLive && (
                      <span className="flex items-center gap-0.5 text-[10px] text-muted-foreground/70">
                        <Radio size={9} /> unverified
                      </span>
                    )}
                    <span className="uppercase text-[10px] px-1.5 py-0.5 rounded bg-secondary border border-border/60">{row.provider}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <button
                    onClick={() => onStreamMagnet && onStreamMagnet(row.magnet)}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-secondary hover:bg-secondary/70 text-foreground text-xs font-semibold border border-border/60 transition-all active:scale-95"
                    title="Preview instantly in Stream Video"
                  >
                    <Play size={13} className="fill-current" />
                    <span>Stream</span>
                  </button>
                  <button
                    onClick={() => handleDownload(row)}
                    disabled={busyMagnet === row.magnet}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary hover:bg-primary/90 disabled:opacity-50 text-white text-xs font-semibold shadow-md shadow-primary/20 transition-all active:scale-95"
                  >
                    {busyMagnet === row.magnet ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
                    <span>Download</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
