import React, { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Pause, Play, Trash2, Package, ChevronDown, ChevronUp, Folder, RotateCw, Link, Check, Search, PauseCircle, PlayCircle, Plus } from 'lucide-react';
import { formatBytes, formatEta } from '../../utils/format';
import TorrentDetails from './TorrentDetails';
import clsx from 'clsx';

const ProgressBar = ({ progress }) => (
    <div className="w-full h-1.5 bg-secondary rounded-full overflow-hidden mt-2">
        <div
            className={clsx("h-full transition-all duration-300 ease-out",
                progress >= 1 ? "bg-emerald-500" : "bg-primary"
            )}
            style={{ width: `${progress * 100}%` }}
        />
    </div>
);

const SORT_KEY = 'nexus:transfer-sort'
const SORT_OPTIONS = new Set(['default', 'name', 'progress', 'speed', 'size'])

const loadSortPreference = () => {
    try {
        const saved = localStorage.getItem(SORT_KEY)
        return SORT_OPTIONS.has(saved) ? saved : 'default'
    } catch {
        return 'default'
    }
}

const TorrentCard = ({
    torrent,
    onRemove,
    onTogglePause,
    onReverify,
    openFolder,
    compactMode,
    onToggleFile,
    onSetStrategy,
    openFile,
    openFileFolder,
    showFileContextMenu,
    showTorrentContextMenu
}) => {
    const [expanded, setExpanded] = useState(false);

    const handleContextMenu = (e) => {
        if (e.target.closest('.custom-scrollbar') || e.target.closest('button') || e.target.closest('input')) {
            return;
        }
        e.preventDefault();
        if (showTorrentContextMenu) {
            showTorrentContextMenu(torrent.infoHash);
        } else if (window.ipcRenderer) {
            window.ipcRenderer.invoke('show-torrent-context-menu', torrent.infoHash);
        }
    };

    return (
        <div
            className={clsx("glass-panel rounded-xl mb-3 hover:bg-secondary/40 transition-all group",
                compactMode ? "p-2" : "p-4"
            )}
            onContextMenu={handleContextMenu}
        >
            <TorrentHeader
                torrent={torrent}
                expanded={expanded}
                compactMode={compactMode}
                onToggleExpand={() => setExpanded(!expanded)}
                onTogglePause={onTogglePause}
                onRemove={onRemove}
                openFolder={openFolder}
                onReverify={onReverify}
            />

            {expanded && (
                <TorrentDetails
                    torrent={torrent}
                    onToggleFile={(fileIndices, selected) => onToggleFile && onToggleFile(torrent.infoHash, fileIndices, selected)}
                    onSetStrategy={onSetStrategy}
                    onOpenFile={openFile}
                    onOpenFileFolder={openFileFolder}
                    onContextMenu={showFileContextMenu}
                />
            )}
        </div>
    )
}

// Header row: re-rendered at most when a display-rounded field actually changes,
// instead of on every 1s torrents-update broadcast. The expanded details below
// stay live because TorrentCard itself still re-renders each tick.
const TorrentHeader = React.memo(({
    torrent,
    expanded,
    compactMode,
    onToggleExpand,
    onTogglePause,
    onRemove,
    openFolder,
    onReverify
}) => {
    const [copied, setCopied] = useState(false);

    const handleCopyMagnet = (e) => {
        e.stopPropagation();
        if (torrent.magnetURI) {
            navigator.clipboard.writeText(torrent.magnetURI);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        }
    };

    return (
        <>
            <div
                className="flex justify-between items-start mb-2 cursor-pointer rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
                onClick={onToggleExpand}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToggleExpand(); } }}
                role="button"
                tabIndex={0}
                aria-expanded={expanded}
                aria-label={`${torrent.name || 'Torrent'}: ${torrent.state || ''}. Activate to ${expanded ? 'collapse' : 'expand'} details.`}
            >
                <div className="flex items-center gap-3 overflow-hidden">
                    <div className={clsx("rounded-lg transition-colors flex items-center justify-center",
                        torrent.state === 'Seeding' ? "bg-emerald-500/10 text-emerald-500" :
                            torrent.state === 'Completed' ? "bg-muted text-muted-foreground" :
                                "bg-primary/10 text-primary",
                        compactMode ? "p-1.5 w-8 h-8" : "p-2 w-10 h-10"
                    )}>
                        <Package size={compactMode ? 16 : 20} />
                    </div>
                    <div className="min-w-0">
                        <h4 className={clsx("font-medium text-foreground truncate", compactMode ? "text-xs" : "text-sm")}>{torrent.name || 'Fetching metadata...'}</h4>
                        {!compactMode && (
                            <div className="flex items-center gap-2">
                                <span className={clsx("text-xs font-medium px-2 py-0.5 rounded-full inline-block",
                                    torrent.state === 'Seeding' ? "bg-emerald-500/10 text-emerald-500" :
                                        torrent.state === 'Completed' ? "bg-secondary text-muted-foreground" :
                                            "text-muted-foreground p-0 bg-transparent"
                                )}>
                                    {torrent.state}
                                </span>
                            </div>
                        )}
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    {/* Actions always visible on hover or if expanded */}
                    <div className={clsx("flex gap-2 transition-opacity", expanded ? "opacity-100" : "opacity-0 group-hover:opacity-100")}>
                        <button
                            onClick={(e) => { e.stopPropagation(); onTogglePause() }}
                            className="p-1.5 hover:bg-secondary rounded text-muted-foreground hover:text-foreground transition"
                            title={torrent.state === 'Paused' || torrent.state === 'Completed' ? "Resume" : "Pause"}
                            aria-label={torrent.state === 'Paused' || torrent.state === 'Completed' ? `Resume ${torrent.name || 'torrent'}` : `Pause ${torrent.name || 'torrent'}`}
                        >
                            {torrent.state === 'Paused' || torrent.state === 'Completed' ? <Play size={16} /> : <Pause size={16} />}
                        </button>

                        <button
                            onClick={handleCopyMagnet}
                            className="p-1.5 hover:bg-secondary rounded text-muted-foreground hover:text-foreground transition"
                            title={copied ? "Magnet link copied!" : "Copy Magnet Link"}
                            aria-label="Copy magnet link"
                        >
                            {copied ? <Check size={16} className="text-emerald-500" /> : <Link size={16} />}
                        </button>

                        <button
                            onClick={(e) => { e.stopPropagation(); openFolder && openFolder(torrent.infoHash); }}
                            className="p-1.5 hover:bg-secondary rounded text-muted-foreground hover:text-foreground transition"
                            title="Open Folder"
                            aria-label={`Open folder for ${torrent.name || 'torrent'}`}
                        >
                            <Folder size={16} />
                        </button>

                        <button
                            onClick={(e) => { e.stopPropagation(); onRemove(torrent.infoHash); }}
                            className="p-1.5 hover:bg-destructive/20 rounded text-muted-foreground hover:text-destructive transition"
                            title="Delete Torrent"
                            aria-label={`Delete ${torrent.name || 'torrent'}`}
                        >
                            <Trash2 size={16} />
                        </button>

                        <button
                            onClick={(e) => { e.stopPropagation(); onReverify && onReverify(torrent.infoHash); }}
                            className="p-1.5 hover:bg-secondary rounded text-muted-foreground hover:text-foreground transition"
                            title="Force Re-check"
                            aria-label={`Force re-check ${torrent.name || 'torrent'}`}
                        >
                            <RotateCw size={16} />
                        </button>
                    </div>
                    <div className="text-muted-foreground pl-2 border-l border-border">
                        {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                    </div>
                </div>
            </div>

            <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
                <div className="flex items-center gap-2">
                    <span className="font-medium text-foreground">{((torrent.progress || 0) * 100).toFixed(1)}%</span>
                    <span>•</span>
                    <span>{formatBytes(torrent.downloaded || 0)} / {formatBytes(torrent.length || 0)}</span>
                    {torrent.state === 'Downloading' && torrent.timeRemaining ? (
                        <span className="text-muted-foreground/70">• {formatEta(torrent.timeRemaining)} remaining</span>
                    ) : null}
                </div>
                <div className="flex gap-3">
                    <span className="flex items-center gap-1 text-emerald-500"><ArrowDown size={12} /> {formatBytes(torrent.downloadSpeed)}/s</span>
                    <span className="flex items-center gap-1 text-blue-500"><ArrowUp size={12} /> {formatBytes(torrent.uploadSpeed)}/s</span>
                    <span title={`${torrent.connectedPeers || 0} Leechers, ${torrent.connectedSeeds || 0} Seeds`} className="cursor-help border-b border-dotted border-muted-foreground/50">
                        {torrent.numPeers || 0} peers
                    </span>
                </div>
            </div>

            <ProgressBar progress={torrent.progress || 0} />
        </>
    );
}, (prev, next) => {
    // Re-render only when a display-rounded field changes. Function props
    // (actions) are intentionally ignored: they key off infoHash/state, and
    // every state transition below re-renders through the torrent object.
    const a = prev.torrent;
    const b = next.torrent;
    return a.infoHash === b.infoHash
        && a.name === b.name
        && a.magnetURI === b.magnetURI
        && a.state === b.state
        && a.paused === b.paused
        && Math.round((a.progress || 0) * 1000) === Math.round((b.progress || 0) * 1000)
        && Math.round((a.downloadSpeed || 0) / 1024) === Math.round((b.downloadSpeed || 0) / 1024)
        && Math.round((a.uploadSpeed || 0) / 1024) === Math.round((b.uploadSpeed || 0) / 1024)
        && (a.numPeers || 0) === (b.numPeers || 0)
        && Math.round((a.downloaded || 0) / 10240) === Math.round((b.downloaded || 0) / 10240)
        && Math.round(a.length || 0) === Math.round(b.length || 0)
        && Math.round(a.timeRemaining || 0) === Math.round(b.timeRemaining || 0)
        && prev.expanded === next.expanded
        && prev.compactMode === next.compactMode;
});

// formatBytes / formatTime now live in ../../utils/format (shared, unit-tested).

const TorrentList = ({
    torrents,
    onRemove,
    onPause,
    onResume,
    onReverify,
    openFolder,
    compactMode,
    onToggleFile,
    onSetStrategy,
    onPauseAll,
    onResumeAll,
    openFile,
    openFileFolder,
    showFileContextMenu,
    showTorrentContextMenu,
    onAddTorrent
}) => {
    const [searchQuery, setSearchQuery] = useState('');
    const [sortBy, setSortBy] = useState(loadSortPreference);

    useEffect(() => {
        try { localStorage.setItem(SORT_KEY, sortBy) } catch { /* preference is best-effort */ }
    }, [sortBy]);

    if (torrents.length === 0) {
        return (
            <section
                aria-labelledby="empty-transfers-title"
                className="glass-panel flex flex-col items-center justify-center rounded-2xl border border-dashed border-border px-6 py-16 text-center"
            >
                <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                    <Package size={24} aria-hidden="true" />
                </div>
                <h3 id="empty-transfers-title" className="text-lg font-semibold text-foreground">No transfers yet</h3>
                <p className="mt-2 max-w-md text-sm text-muted-foreground">
                    Add a magnet link or choose a .torrent file to get started. You can also drag a .torrent file into the app.
                </p>
                {onAddTorrent && (
                    <button
                        type="button"
                        onClick={onAddTorrent}
                        className="mt-6 inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 font-medium text-white shadow-lg shadow-primary/20 transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                    >
                        <Plus size={16} aria-hidden="true" />
                        Add your first torrent
                    </button>
                )}
            </section>
        )
    }

    const q = searchQuery.trim().toLowerCase();
    const filteredTorrents = q
        ? torrents.filter(t => (t.name || '').toLowerCase().includes(q) || (t.infoHash || '').toLowerCase().includes(q))
        : torrents;

    const sortGroup = (items) => {
        if (sortBy === 'default') return items
        const sorted = [...items]
        if (sortBy === 'name') {
            return sorted.sort((a, b) => (a.name || '').localeCompare(b.name || '', undefined, { numeric: true, sensitivity: 'base' }))
        }
        if (sortBy === 'progress') {
            return sorted.sort((a, b) => (a.progress || 0) - (b.progress || 0))
        }
        if (sortBy === 'speed') {
            return sorted.sort((a, b) => (b.downloadSpeed || 0) - (a.downloadSpeed || 0))
        }
        return sorted.sort((a, b) => (b.length || 0) - (a.length || 0))
    }

    const groups = {
        Downloading: sortGroup(filteredTorrents.filter(t => t.state === 'Downloading')),
        Seeding: sortGroup(filteredTorrents.filter(t => t.state === 'Seeding')),
        Paused: sortGroup(filteredTorrents.filter(t => t.state === 'Paused')),
        Completed: sortGroup(filteredTorrents.filter(t => t.state === 'Completed'))
    };

    const groupOrder = ['Downloading', 'Seeding', 'Paused', 'Completed'];

    return (
        <div className="w-full space-y-6">
            {/* Toolbar: Search and Bulk Actions */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-card/30 p-2.5 rounded-xl border border-border/50">
                <div className="relative flex-1 max-w-md">
                    <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <input
                        type="text"
                        placeholder="Search torrents by name or hash..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="w-full pl-9 pr-8 py-1.5 bg-secondary/50 border border-border/50 rounded-lg text-sm text-foreground focus:outline-none focus:border-primary transition-colors placeholder:text-muted-foreground/60"
                    />
                    {searchQuery && (
                        <button
                            onClick={() => setSearchQuery('')}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground hover:text-foreground p-1"
                        >
                            ✕
                        </button>
                    )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                    <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <span>Sort</span>
                        <select
                            aria-label="Sort transfers"
                            value={sortBy}
                            onChange={(e) => setSortBy(e.target.value)}
                            className="max-w-36 rounded-lg border border-border/50 bg-secondary/60 px-2 py-1.5 text-xs text-foreground focus:outline-none focus:border-primary"
                        >
                            <option value="default">Default order</option>
                            <option value="name">Name A–Z</option>
                            <option value="progress">Least complete</option>
                            <option value="speed">Fastest download</option>
                            <option value="size">Largest first</option>
                        </select>
                    </label>
                    {onPauseAll && (
                        <button
                            onClick={onPauseAll}
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-secondary/60 hover:bg-secondary border border-border/50 rounded-lg text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
                            title="Pause all active transfers"
                        >
                            <PauseCircle size={14} />
                            <span>Pause All</span>
                        </button>
                    )}
                    {onResumeAll && (
                        <button
                            onClick={onResumeAll}
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-secondary/60 hover:bg-secondary border border-border/50 rounded-lg text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
                            title="Resume all paused transfers"
                        >
                            <PlayCircle size={14} />
                            <span>Resume All</span>
                        </button>
                    )}
                </div>
            </div>

            {filteredTorrents.length === 0 && searchQuery ? (
                <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                    <p className="text-sm">No torrents matching "{searchQuery}"</p>
                </div>
            ) : (
                <div className="space-y-8">
                    {groupOrder.map(status => {
                        const list = groups[status];
                        if (!list || list.length === 0) return null;

                        return (
                            <div key={status} className="animate-in fade-in slide-in-from-bottom-2 duration-300">
                                <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-3 px-1 flex items-center gap-2">
                                    {status}
                                    <span className="bg-secondary text-secondary-foreground px-2 py-0.5 rounded-full text-xs">{list.length}</span>
                                </h3>
                                <div className="space-y-3">
                                    {list.map((torrent) => (
                                        <TorrentCard
                                            key={torrent.infoHash}
                                            torrent={torrent}
                                            onRemove={onRemove}
                                            onTogglePause={() => {
                                                if (torrent.state === 'Paused' || torrent.state === 'Completed') {
                                                    onResume(torrent.infoHash)
                                                } else {
                                                    onPause(torrent.infoHash)
                                                }
                                            }}
                                            openFolder={openFolder}
                                            onReverify={onReverify}
                                            compactMode={compactMode}
                                            onToggleFile={onToggleFile}
                                            onSetStrategy={onSetStrategy}
                                            openFile={openFile}
                                            openFileFolder={openFileFolder}
                                            showFileContextMenu={showFileContextMenu}
                                            showTorrentContextMenu={showTorrentContextMenu}
                                        />
                                    ))}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
};

export default TorrentList;
