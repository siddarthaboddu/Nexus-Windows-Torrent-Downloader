import { useState, useEffect, useRef, useCallback, lazy, Suspense } from 'react'
import Layout from './components/layout/Layout'
import TorrentList from './components/dashboard/TorrentList'
import AddTorrentModal from './components/modals/AddTorrentModal'
import DeleteTorrentModal from './components/modals/DeleteTorrentModal'
import StreamView from './components/streaming/StreamView'
import { useTorrents } from './hooks/useTorrents'
import { useToast } from './contexts/ToastContext'
import { ArrowLeft, Plus } from 'lucide-react'

// Settings and Search are only reachable from their own tab, so neither is
// needed for first paint. Splitting them keeps them out of the initial bundle
// and out of the startup parse cost.
const Settings = lazy(() => import('./components/dashboard/Settings'))
const SearchView = lazy(() => import('./components/search/SearchView'))

// Shown while a lazily-loaded tab resolves.
const TabFallback = () => (
  <div className="flex items-center justify-center py-20 text-sm text-muted-foreground">Loading…</div>
)

function App() {
  const notify = useToast()
  const [activeTab, setActiveTab] = useState('dashboard')
  const tabHistoryRef = useRef([])
  const [isAddModalOpen, setIsAddModalOpen] = useState(false)
  const {
    torrents,
    addTorrent,
    removeTorrent,
    pauseTorrent,
    resumeTorrent,
    openFolder,
    reverify,
    toggleFileSelection,
    setTorrentStrategy,
    pauseAll,
    resumeAll,
    openFile,
    openFileFolder,
    showFileContextMenu,
    showTorrentContextMenu
  } = useTorrents()

  const [deleteModal, setDeleteModal] = useState({ isOpen: false, torrent: null })
  const [isRemovingTorrent, setIsRemovingTorrent] = useState(false)
  const [defaultPath, setDefaultPath] = useState('')
  const [appConfig, setAppConfig] = useState({ compactMode: false })
  const [initialMagnet, setInitialMagnet] = useState('')
  const [initialFile, setInitialFile] = useState(null)
  const [isDraggingFile, setIsDraggingFile] = useState(false)
  const [streamRequest, setStreamRequest] = useState(null) // { magnet, ts } from Search

  const navigateToTab = useCallback((tab) => {
    if (activeTab === tab) return
    tabHistoryRef.current.push(activeTab)
    setActiveTab(tab)
  }, [activeTab])

  const goBack = useCallback(() => {
    const previousTab = tabHistoryRef.current.pop()
    if (previousTab) {
      setActiveTab(previousTab)
    } else {
      setActiveTab(current => current === 'dashboard' ? current : 'dashboard')
    }
  }, [])

  const canGoBack = tabHistoryRef.current.length > 0 || activeTab !== 'dashboard'

  useEffect(() => {
    const handleBackShortcut = (event) => {
      if (event.altKey && event.key === 'ArrowLeft' && canGoBack) {
        event.preventDefault()
        goBack()
      }
    }

    window.addEventListener('keydown', handleBackShortcut)
    return () => window.removeEventListener('keydown', handleBackShortcut)
  }, [canGoBack, goBack])

  const torrentsRef = useRef(torrents)
  useEffect(() => {
    torrentsRef.current = torrents
  }, [torrents])

  const openDeleteModal = useCallback((infoHash) => {
    const targetHash = (infoHash || '').toLowerCase()
    const torrent = torrentsRef.current.find(t => (t.infoHash || '').toLowerCase() === targetHash)
    if (torrent) {
      setDeleteModal({ isOpen: true, torrent })
    }
  }, [])

  const handleReverify = useCallback(async (infoHash) => {
    try {
      const result = await reverify(infoHash)
      if (result?.alreadyRunning) {
        notify('A recheck is already running for this torrent.', 'info')
      } else if (!result?.started) {
        throw new Error(result?.reason === 'not-found'
          ? 'This torrent is no longer in the transfer list.'
          : 'The integrity check could not be started.')
      } else {
        notify('Integrity check queued. The torrent will resume if it was paused.', 'success')
      }
    } catch (error) {
      notify(`Could not recheck torrent: ${error.message || 'Unknown error'}`, 'error')
    }
  }, [reverify, notify])

  useEffect(() => {
    let mounted = true;
    let removeConfigListener = null;
    let removeMagnetListener = null;
    let removeIncomingListener = null;
    let removeTogglePause = null;
    let removeDeleteTorrent = null;
    let removeReverify = null;

    const initConfig = async () => {
      try {
        if (window.ipcRenderer) {
          // Fetch default download path
          const path = await window.ipcRenderer.invoke('get-download-path')
          if (!mounted) return;
          setDefaultPath(path)

          // Fetch full config
          const config = await window.ipcRenderer.invoke('get-config')
          if (!mounted) return;
          setAppConfig(config)

          // Listen for updates
          if (mounted) {
            removeConfigListener = window.ipcRenderer.on('config-updated', (newConfig) => {
              if (mounted) setAppConfig(newConfig)
            })

            // Listen for magnet links from main process
            removeMagnetListener = window.ipcRenderer.on('open-magnet-link', (magnetLink) => {
              console.log('[App] Received magnet link:', magnetLink)
              if (mounted) {
                setInitialMagnet(magnetLink)
                setInitialFile(null)
                setIsAddModalOpen(true)
              }
            })

            // Listen for incoming torrents (.torrent files or magnets)
            removeIncomingListener = window.ipcRenderer.on('open-incoming-torrent', (incoming) => {
              console.log('[App] Received incoming torrent:', incoming)
              if (!mounted) return;
              if (incoming.type === 'magnet') {
                setInitialMagnet(incoming.value)
                setInitialFile(null)
                setIsAddModalOpen(true)
              } else if (incoming.type === 'file') {
                setInitialFile({ name: incoming.name, path: incoming.path })
                setInitialMagnet('')
                setIsAddModalOpen(true)
              }
            })

            // Context menu event listeners
            removeTogglePause = window.ipcRenderer.on('context-menu-toggle-pause', (hash) => {
              const target = torrentsRef.current.find(t => t.infoHash === hash)
              if (target) {
                if (target.state === 'Paused' || target.state === 'Completed') {
                  resumeTorrent(hash)
                } else {
                  pauseTorrent(hash)
                }
              }
            })

            removeDeleteTorrent = window.ipcRenderer.on('context-menu-delete-torrent', (hash) => {
              openDeleteModal(hash)
            })

            removeReverify = window.ipcRenderer.on('context-menu-reverify', (hash) => {
              handleReverify(hash)
            })
          }
        }
      } catch (e) {
        console.error('Failed to load initial config:', e)
      }
    }
    initConfig()

    return () => {
      mounted = false;
      if (removeConfigListener) removeConfigListener();
      if (removeMagnetListener) removeMagnetListener();
      if (removeIncomingListener) removeIncomingListener();
      if (removeTogglePause) removeTogglePause();
      if (removeDeleteTorrent) removeDeleteTorrent();
      if (removeReverify) removeReverify();
    }
  }, [handleReverify, openDeleteModal, pauseTorrent, resumeTorrent])

  const handleWindowDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDraggingFile) setIsDraggingFile(true);
  }

  const handleWindowDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    // Only deactivate if leaving the window
    if (e.relatedTarget === null) {
      setIsDraggingFile(false);
    }
  }

  const handleWindowDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingFile(false);

    const file = e.dataTransfer.files?.[0];
    if (file) {
      if (!file.name.toLowerCase().endsWith('.torrent')) {
        alert('Unsupported file type. Please drop a valid .torrent file.');
        return;
      }
      const reader = new FileReader();
      reader.onload = (evt) => {
        if (evt.target.readyState === FileReader.DONE) {
          setInitialFile({
            name: file.name,
            data: evt.target.result
          });
          setInitialMagnet('');
          setIsAddModalOpen(true);
        }
      };
      reader.readAsArrayBuffer(file);
    }
  }


  const handleConfirmDelete = async (deleteData) => {
    if (!deleteModal.torrent || isRemovingTorrent) return
    setIsRemovingTorrent(true)
    try {
      const result = await removeTorrent(deleteModal.torrent.infoHash, deleteData)
      if (result?.removed === false) {
        throw new Error(result.removeError || 'Torrent was not found in the transfer list.')
      }
      if (deleteData && result?.filesDeleted === false) {
        notify(`Torrent removed, but its files could not be deleted: ${result.fileDeleteError || 'Unknown error'}`, 'error')
      } else {
        notify('Torrent removed from transfers.', 'success')
      }
      setDeleteModal({ isOpen: false, torrent: null })
    } catch (error) {
      notify(`Could not remove torrent: ${error.message || 'Unknown error'}`, 'error')
    } finally {
      setIsRemovingTorrent(false)
    }
  }

  console.log('[App] Rendering...', { activeTab, isAddModalOpen })

  const stats = {
    downloadSpeed: torrents.reduce((acc, t) => acc + t.downloadSpeed, 0),
    uploadSpeed: torrents.reduce((acc, t) => acc + t.uploadSpeed, 0)
  }

  return (
    <div
      onDragOver={handleWindowDragOver}
      onDragLeave={handleWindowDragLeave}
      onDrop={handleWindowDrop}
      className="h-full w-full"
    >
      <Layout activeTab={activeTab} setActiveTab={navigateToTab} stats={stats} config={appConfig}>
        {isDraggingFile && (
          <div className="fixed inset-0 z-[999] bg-background/80 backdrop-blur-md border-4 border-dashed border-primary flex flex-col items-center justify-center pointer-events-none animate-in fade-in zoom-in-95 duration-200">
            <div className="p-6 rounded-2xl bg-card border border-border shadow-2xl flex flex-col items-center gap-3">
              <Plus size={48} className="text-primary animate-bounce" />
              <h3 className="text-xl font-bold text-foreground">Drop .torrent file to download</h3>
              <p className="text-sm text-muted-foreground">Release anywhere to open and add this torrent</p>
            </div>
          </div>
        )}

        <div className="p-8 pb-20">
          <div className="flex justify-between items-center mb-8 animate-accordion-down">
            <div className="flex items-center gap-4 min-w-0">
              <button
                type="button"
                onClick={goBack}
                disabled={!canGoBack}
                aria-label="Go back"
                title="Go back (Alt+Left)"
                className="flex shrink-0 items-center gap-2 rounded-xl border border-border bg-secondary/50 px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ArrowLeft size={17} />
                <span>Back</span>
              </button>
              <h2 className="text-3xl font-bold text-foreground tracking-tight truncate">
                {activeTab === 'dashboard' ? 'Overview' :
                  activeTab === 'transfers' ? 'Active Transfers' :
                    activeTab === 'stream' ? 'Stream Video' :
                      activeTab === 'search' ? 'Search Torrents' :
                        'Settings'}
              </h2>
            </div>

            <button
              onClick={() => setIsAddModalOpen(true)}
              className="flex items-center gap-2 px-4 py-2 bg-primary hover:bg-primary/90 rounded-lg text-white font-medium transition-colors shadow-lg shadow-primary/25"
            >
              <Plus size={18} />
              <span>Add Torrent</span>
            </button>
          </div>

          {activeTab === 'dashboard' && (
            <div className="space-y-8 animate-in slide-in-from-bottom-5 duration-500">
              {/* Stats Row */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="glass-panel p-6 rounded-2xl flex flex-col justify-between h-32 relative overflow-hidden group">
                  <div className="absolute right-0 top-0 p-3 opacity-10 group-hover:opacity-20 transition-opacity">
                    <svg width="100" height="100" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5" /></svg>
                  </div>
                  <span className="text-muted-foreground font-medium text-sm">Downloading</span>
                  <span className="text-3xl font-bold text-foreground">{torrents.filter(t => t.state === 'Downloading').length}</span>
                </div>
                <div className="glass-panel p-6 rounded-2xl flex flex-col justify-between h-32 relative overflow-hidden">
                  <div className="w-20 h-20 bg-blue-500/20 rounded-full blur-2xl absolute -right-4 -top-4" />
                  <span className="text-muted-foreground font-medium text-sm">Total Download Speed</span>
                  <span className="text-3xl font-bold text-emerald-600 dark:text-emerald-400">
                    {/* Calculate total speed */}
                    {(() => {
                      const totalSpeed = torrents.reduce((acc, t) => acc + t.downloadSpeed, 0);
                      const k = 1024;
                      const sizes = ['B', 'KB', 'MB', 'GB'];
                      if (totalSpeed === 0) return '0 KB/s';
                      const i = Math.floor(Math.log(totalSpeed) / Math.log(k));
                      return `${parseFloat((totalSpeed / Math.pow(k, i)).toFixed(1))} ${sizes[i]}/s`;
                    })()}
                  </span>
                </div>
                <div className="glass-panel p-6 rounded-2xl flex flex-col justify-between h-32 relative overflow-hidden">
                  <div className="w-20 h-20 bg-purple-500/20 rounded-full blur-2xl absolute -right-4 -top-4" />
                  <span className="text-muted-foreground font-medium text-sm">Active Peers</span>
                  <span className="text-3xl font-bold text-indigo-600 dark:text-indigo-400">
                    {torrents.reduce((acc, t) => acc + t.numPeers, 0)}
                  </span>
                </div>
              </div>

              {/* Recent Activity */}
              <div>
                <h3 className="text-lg font-semibold text-foreground mb-4">Recent Activity</h3>
                <TorrentList
                  torrents={torrents}
                  onRemove={openDeleteModal}
                  onPause={pauseTorrent}
                  onResume={resumeTorrent}
                  onReverify={handleReverify}
                  openFolder={openFolder}
                  compactMode={appConfig.compactMode}
                  onToggleFile={toggleFileSelection}
                  onSetStrategy={setTorrentStrategy}
                  onPauseAll={pauseAll}
                  onResumeAll={resumeAll}
                  openFile={openFile}
                  openFileFolder={openFileFolder}
                  showFileContextMenu={showFileContextMenu}
                  showTorrentContextMenu={showTorrentContextMenu}
                  onAddTorrent={() => setIsAddModalOpen(true)}
                />
              </div>
            </div>
          )}

          {activeTab === 'transfers' && (
            <div className="animate-in slide-in-from-bottom-5 duration-500">
              <TorrentList
                torrents={torrents}
                onRemove={openDeleteModal}
                onPause={pauseTorrent}
                onResume={resumeTorrent}
                onReverify={handleReverify}
                openFolder={openFolder}
                compactMode={appConfig.compactMode}
                onToggleFile={toggleFileSelection}
                onPauseAll={pauseAll}
                onResumeAll={resumeAll}
                openFile={openFile}
                openFileFolder={openFileFolder}
                showFileContextMenu={showFileContextMenu}
                showTorrentContextMenu={showTorrentContextMenu}
                onAddTorrent={() => setIsAddModalOpen(true)}
              />
            </div>
          )}

          <div className={activeTab === 'stream' ? 'block animate-in slide-in-from-bottom-5 duration-500' : 'hidden'}>
            <StreamView activeTorrents={torrents} streamRequest={streamRequest} />
          </div>

          <Suspense fallback={<TabFallback />}>
          {activeTab === 'search' && (
            <div className="animate-in slide-in-from-bottom-5 duration-500">
              <SearchView
                defaultPath={defaultPath}
                onStreamMagnet={(magnet) => {
                  setStreamRequest({ magnet, ts: Date.now() })
                  navigateToTab('stream')
                }}
              />
            </div>
          )}

          {activeTab === 'settings' && (
            <Settings />
          )}
          </Suspense>
        </div>

        <AddTorrentModal
          key={isAddModalOpen ? `${initialMagnet}-${initialFile?.name || 'manual'}` : 'closed'}
          isOpen={isAddModalOpen}
          onClose={() => {
            setIsAddModalOpen(false)
            setInitialMagnet('') // Reset after closing
            setInitialFile(null)
          }}
          onAdd={addTorrent}
          defaultPath={defaultPath}
          initialMagnet={initialMagnet}
          initialFile={initialFile}
        />

        <DeleteTorrentModal
          isOpen={deleteModal.isOpen}
          onClose={() => setDeleteModal({ ...deleteModal, isOpen: false })}
          onConfirm={handleConfirmDelete}
          torrentName={deleteModal.torrent?.name}
          isBusy={isRemovingTorrent}
        />
      </Layout>
    </div>
  )
}

export default App
