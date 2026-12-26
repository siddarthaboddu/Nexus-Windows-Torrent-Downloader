import React, { useMemo } from 'react';
import { useTheme } from '../../contexts/ThemeProvider';
import { LayoutDashboard, ArrowDownUp, Film, Settings, Activity, Sun, Moon, Search } from 'lucide-react';
import clsx from 'clsx';
import { formatSpeed } from '../../utils/format';

const NavItem = ({ icon: Icon, label, active, onClick }) => (
    <button
        onClick={onClick}
        aria-current={active ? 'page' : undefined}
        className={clsx(
            "flex items-center w-full p-3 mb-2 rounded-xl transition-all duration-300 group",
            active
                ? "bg-primary/15 text-primary shadow-[0_8px_24px_-14px_hsl(var(--primary)/0.55)]"
                : "text-muted-foreground hover:bg-secondary hover:text-foreground"
        )}
    >
        <Icon size={20} className={clsx("mr-3", active && "animate-pulse")} />
        <span className="font-medium">{label}</span>
        {active && <div className="ml-auto w-1 h-1 bg-primary rounded-full shadow-[0_0_10px_currentColor]" />}
    </button>
);

const Sidebar = ({ activeTab, setActiveTab, stats = { downloadSpeed: 0, uploadSpeed: 0 }, config = {} }) => {
    const { theme, setTheme } = useTheme();
    // Session peaks scale the gauge to real throughput. useMemo derives the new
    // peak from the previous one, so this needs no state at all. The old
    // version called setPeakDown() in the render body, re-rendering the sidebar
    // on every 1s telemetry tick even though the peak rarely changes.
    const peakDown = useMemo(
        () => Math.max(10 * 1024 * 1024, stats.downloadSpeed || 0),
        [stats.downloadSpeed]
    );
    const peakUp = useMemo(
        () => Math.max(2 * 1024 * 1024, stats.uploadSpeed || 0),
        [stats.uploadSpeed]
    );

    const maxDown = (config?.downloadLimit && config.downloadLimit > 0) ? config.downloadLimit : Math.max(peakDown, 10 * 1024 * 1024);
    const maxUp = (config?.uploadLimit && config.uploadLimit > 0) ? config.uploadLimit : Math.max(peakUp, 2 * 1024 * 1024);

    const downPercent = Math.min(Math.round((stats.downloadSpeed / maxDown) * 100), 100);
    const upPercent = Math.min(Math.round((stats.uploadSpeed / maxUp) * 100), 100);

    return (
        <aside className="w-64 h-full flex flex-col p-4 glass border-r border-border relative z-10 bg-background/60 backdrop-blur-xl">
            <div className="flex items-center gap-3 px-2 mb-10 mt-6">
                <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-emerald-500 to-green-700 flex items-center justify-center shadow-lg shadow-emerald-700/20">
                    <Activity className="text-white" size={18} />
                </div>
                <h1 className="text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-foreground to-muted-foreground tracking-tight">
                    Nexus Torrent
                </h1>
            </div>

            <nav aria-label="Main navigation" className="flex-1">
                <NavItem
                    icon={LayoutDashboard}
                    label="Dashboard"
                    active={activeTab === 'dashboard'}
                    onClick={() => setActiveTab('dashboard')}
                />
                <NavItem
                    icon={ArrowDownUp}
                    label="Transfers"
                    active={activeTab === 'transfers'}
                    onClick={() => setActiveTab('transfers')}
                />
                <NavItem
                    icon={Film}
                    label="Stream Video"
                    active={activeTab === 'stream'}
                    onClick={() => setActiveTab('stream')}
                />
                <NavItem
                    icon={Search}
                    label="Search"
                    active={activeTab === 'search'}
                    onClick={() => setActiveTab('search')}
                />
                <NavItem
                    icon={Settings}
                    label="Settings"
                    active={activeTab === 'settings'}
                    onClick={() => setActiveTab('settings')}
                />
            </nav>

            {/* Theme Toggle */}
            <div className="mb-4">
                {(() => {
                    const isDark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
                    return (
                        <button
                            onClick={() => setTheme(isDark ? 'light' : 'dark')}
                            aria-pressed={isDark}
                            className="flex items-center justify-between w-full p-3 rounded-xl bg-secondary/50 text-muted-foreground hover:bg-secondary hover:text-foreground transition-all duration-300 border border-border/50"
                        >
                            <span className="text-sm font-medium flex items-center gap-2">
                                {isDark ? <Moon size={16} /> : <Sun size={16} />}
                                {isDark ? 'Dark Mode' : 'Light Mode'}
                            </span>
                            <div className={clsx(
                                "w-8 h-4 rounded-full relative transition-colors duration-300",
                                isDark ? "bg-primary/50" : "bg-emerald-700/35"
                            )}>
                                <div className={clsx(
                                    "absolute top-0.5 w-3 h-3 rounded-full bg-white transition-transform duration-300 shadow-sm",
                                    isDark ? "left-4.5 translate-x-3.5" : "left-0.5"
                                )} />
                            </div>
                        </button>
                    );
                })()}
            </div>

            {/* Mini Stats in Sidebar */}
            <div className="p-4 rounded-xl bg-card/40 border border-border backdrop-blur-sm">
                <div className="flex justify-between items-center mb-2">
                    <span className="text-xs text-muted-foreground">Down</span>
                    <span className="text-xs font-mono text-emerald-700 dark:text-emerald-400">{formatSpeed(stats.downloadSpeed)}</span>
                </div>
                <div className="w-full h-1 bg-secondary rounded-full mb-3 overflow-hidden" title={`Limit/Peak: ${formatSpeed(maxDown)}`}>
                    <div className="h-full bg-emerald-500 transition-all duration-500" style={{ width: `${downPercent}%` }} />
                </div>
                <div className="flex justify-between items-center mb-2">
                    <span className="text-xs text-muted-foreground">Up</span>
                    <span className="text-xs font-mono text-teal-700 dark:text-teal-300">{formatSpeed(stats.uploadSpeed)}</span>
                </div>
                <div className="w-full h-1 bg-secondary rounded-full overflow-hidden" title={`Limit/Peak: ${formatSpeed(maxUp)}`}>
                    <div className="h-full bg-teal-500 transition-all duration-500" style={{ width: `${upPercent}%` }} />
                </div>
            </div>
        </aside>
    );
};

export default Sidebar;
