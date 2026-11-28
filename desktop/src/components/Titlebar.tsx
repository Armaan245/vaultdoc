import React, { useState, useEffect, useRef } from 'react';
import {
  PanelLeft,
  ChevronLeft,
  ChevronRight,
  Minus,
  Square,
  X,
  Search,
  Bell
} from 'lucide-react';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';

type MenuKey = 'file' | 'edit' | 'view' | 'help' | null;

interface TitlebarProps {
  isSidebarOpen?: boolean;
  onToggleSidebar?: () => void;
  onToggleInspector?: () => void;
  onOpenSettings?: (category?: string) => void;
  onNewChat?: () => void;
  onOpenFolder?: () => void;
  onNavigateBack?: () => void;
  onNavigateForward?: () => void;
  canGoBack?: boolean;
  canGoForward?: boolean;
}

export const Titlebar: React.FC<TitlebarProps> = ({
  isSidebarOpen = true,
  onToggleSidebar,
  onToggleInspector,
  onOpenSettings,
  onNewChat,
  onOpenFolder,
  onNavigateBack,
  onNavigateForward,
  canGoBack = false,
  canGoForward = false
}) => {
  const [isMaximized, setIsMaximized] = useState(false);
  const [activeMenu, setActiveMenu] = useState<MenuKey>(null);
  const [showAbout, setShowAbout] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!activeMenu) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setActiveMenu(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveMenu(null);
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [activeMenu]);

  const handleMinimize = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await invoke('app_minimize');
    } catch {
      try {
        const win = getCurrentWindow();
        await win.minimize();
      } catch (err) {
        console.warn('Minimize fallback error:', err);
      }
    }
  };

  const handleMaximize = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await invoke('app_maximize');
      setIsMaximized(prev => !prev);
    } catch {
      try {
        const win = getCurrentWindow();
        await win.toggleMaximize();
        setIsMaximized(prev => !prev);
      } catch (err) {
        console.warn('Maximize fallback error:', err);
      }
    }
  };

  const handleClose = async (e?: React.MouseEvent) => {
    e?.stopPropagation();
    try {
      await invoke('app_close');
    } catch {
      try {
        const win = getCurrentWindow();
        await win.close();
      } catch (err) {
        console.warn('Close fallback error:', err);
      }
    }
  };

  const handleStartDragging = async (e: React.MouseEvent) => {
    if (e.button === 0) {
      try {
        const win = getCurrentWindow();
        await win.startDragging();
      } catch (_) {}
    }
  };

  const runEditCommand = (cmd: string) => {
    setActiveMenu(null);
    try {
      document.execCommand(cmd);
    } catch (_) {}
  };

  const handleToggleFullscreen = async () => {
    setActiveMenu(null);
    try {
      const win = getCurrentWindow();
      const fs = await win.isFullscreen();
      await win.setFullscreen(!fs);
    } catch (_) {}
  };

  const menuDropdownStyle: React.CSSProperties = {
    backgroundColor: 'var(--bg-elevated, var(--bg-primary))',
    borderColor: 'var(--border-subtle)',
    color: 'var(--text-primary)'
  };

  return (
    <>
      <div
        className="h-9 w-full bg-[#141416] border-b border-white/[0.04] flex items-center justify-between px-2 select-none relative z-50 flex-shrink-0 print:hidden"
      >
        {/* Left: Navigation, Sidebar Toggle & Menus */}
        <div
          ref={menuContainerRef}
          className="flex items-center space-x-2 z-20 relative pointer-events-auto"
          style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
        >
          {/* Toggle Sidebar Icon with Tooltip */}
          <div className="relative group flex items-center">
            <button
              type="button"
              onClick={onToggleSidebar}
              className={`p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer ${
                !isSidebarOpen ? 'text-sky-400' : ''
              }`}
              title="Toggle sidebar (Ctrl+B)"
            >
              <PanelLeft size={15} />
            </button>
            <div className="absolute top-full left-0 mt-1 hidden group-hover:flex items-center gap-1.5 px-2 py-1 bg-[#1e1e24] text-[11px] text-slate-300 rounded-md border border-white/10 shadow-xl whitespace-nowrap pointer-events-none z-50">
              <span>Toggle sidebar</span>
              <kbd className="bg-white/10 px-1 py-0.5 rounded text-[9px] font-mono text-slate-400">Ctrl+B</kbd>
            </div>
          </div>

          {/* Navigation Arrows */}
          <div className="flex items-center space-x-0.5 text-slate-500">
            <button
              type="button"
              onClick={onNavigateBack}
              disabled={!canGoBack}
              className={`p-1 transition-colors ${
                canGoBack ? 'hover:text-white cursor-pointer' : 'opacity-35 cursor-default'
              }`}
              title="Back"
            >
              <ChevronLeft size={14} />
            </button>
            <button
              type="button"
              onClick={onNavigateForward}
              disabled={!canGoForward}
              className={`p-1 transition-colors ${
                canGoForward ? 'hover:text-white cursor-pointer' : 'opacity-35 cursor-default'
              }`}
              title="Forward"
            >
              <ChevronRight size={14} />
            </button>
          </div>

          {/* Menu Items */}
          <div className="flex items-center space-x-1 text-xs font-normal text-slate-400 pl-1 relative">
            {/* File */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setActiveMenu(prev => (prev === 'file' ? null : 'file'))}
                onMouseEnter={() => activeMenu && setActiveMenu('file')}
                className={`px-1.5 py-0.5 rounded hover:bg-white/10 hover:text-white transition-colors cursor-pointer ${
                  activeMenu === 'file' ? 'bg-white/10 text-white' : ''
                }`}
              >
                File
              </button>
              {activeMenu === 'file' && (
                <div
                  className="absolute left-0 top-full mt-1 w-48 rounded-lg border shadow-xl py-1 text-xs z-50"
                  style={menuDropdownStyle}
                >
                  <button
                    type="button"
                    onClick={() => { setActiveMenu(null); onNewChat?.(); }}
                    className="w-full text-left px-3 py-1.5 hover:bg-white/10 flex items-center justify-between cursor-pointer"
                  >
                    <span>New Chat</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { setActiveMenu(null); onOpenFolder?.(); }}
                    className="w-full text-left px-3 py-1.5 hover:bg-white/10 flex items-center justify-between cursor-pointer"
                  >
                    <span>Add Project Folder...</span>
                  </button>
                  <div className="my-1 border-t border-white/10" />
                  <button
                    type="button"
                    onClick={() => { setActiveMenu(null); onOpenSettings?.('general'); }}
                    className="w-full text-left px-3 py-1.5 hover:bg-white/10 flex items-center justify-between cursor-pointer"
                  >
                    <span>Settings...</span>
                  </button>
                  <div className="my-1 border-t border-white/10" />
                  <button
                    type="button"
                    onClick={() => { setActiveMenu(null); handleClose(); }}
                    className="w-full text-left px-3 py-1.5 hover:bg-white/10 text-rose-400 flex items-center justify-between cursor-pointer"
                  >
                    <span>Exit</span>
                  </button>
                </div>
              )}
            </div>

            {/* Edit */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setActiveMenu(prev => (prev === 'edit' ? null : 'edit'))}
                onMouseEnter={() => activeMenu && setActiveMenu('edit')}
                className={`px-1.5 py-0.5 rounded hover:bg-white/10 hover:text-white transition-colors cursor-pointer ${
                  activeMenu === 'edit' ? 'bg-white/10 text-white' : ''
                }`}
              >
                Edit
              </button>
              {activeMenu === 'edit' && (
                <div
                  className="absolute left-0 top-full mt-1 w-44 rounded-lg border shadow-xl py-1 text-xs z-50"
                  style={menuDropdownStyle}
                >
                  <button type="button" onClick={() => runEditCommand('undo')} className="w-full text-left px-3 py-1.5 hover:bg-white/10 flex justify-between cursor-pointer">
                    <span>Undo</span><span className="opacity-50 font-mono text-[10px]">Ctrl+Z</span>
                  </button>
                  <button type="button" onClick={() => runEditCommand('redo')} className="w-full text-left px-3 py-1.5 hover:bg-white/10 flex justify-between cursor-pointer">
                    <span>Redo</span><span className="opacity-50 font-mono text-[10px]">Ctrl+Y</span>
                  </button>
                  <div className="my-1 border-t border-white/10" />
                  <button type="button" onClick={() => runEditCommand('cut')} className="w-full text-left px-3 py-1.5 hover:bg-white/10 flex justify-between cursor-pointer">
                    <span>Cut</span><span className="opacity-50 font-mono text-[10px]">Ctrl+X</span>
                  </button>
                  <button type="button" onClick={() => runEditCommand('copy')} className="w-full text-left px-3 py-1.5 hover:bg-white/10 flex justify-between cursor-pointer">
                    <span>Copy</span><span className="opacity-50 font-mono text-[10px]">Ctrl+C</span>
                  </button>
                  <button type="button" onClick={() => runEditCommand('selectAll')} className="w-full text-left px-3 py-1.5 hover:bg-white/10 flex justify-between cursor-pointer">
                    <span>Select All</span><span className="opacity-50 font-mono text-[10px]">Ctrl+A</span>
                  </button>
                </div>
              )}
            </div>

            {/* View */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setActiveMenu(prev => (prev === 'view' ? null : 'view'))}
                onMouseEnter={() => activeMenu && setActiveMenu('view')}
                className={`px-1.5 py-0.5 rounded hover:bg-white/10 hover:text-white transition-colors cursor-pointer ${
                  activeMenu === 'view' ? 'bg-white/10 text-white' : ''
                }`}
              >
                View
              </button>
              {activeMenu === 'view' && (
                <div
                  className="absolute left-0 top-full mt-1 w-48 rounded-lg border shadow-xl py-1 text-xs z-50"
                  style={menuDropdownStyle}
                >
                  <button
                    type="button"
                    onClick={() => { setActiveMenu(null); onToggleSidebar?.(); }}
                    className="w-full text-left px-3 py-1.5 hover:bg-white/10 flex justify-between cursor-pointer"
                  >
                    <span>Toggle Sidebar</span><span className="opacity-50 font-mono text-[10px]">Ctrl+B</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { setActiveMenu(null); onToggleInspector?.(); }}
                    className="w-full text-left px-3 py-1.5 hover:bg-white/10 flex justify-between cursor-pointer"
                  >
                    <span>Toggle Context Panel</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleFullscreen}
                    className="w-full text-left px-3 py-1.5 hover:bg-white/10 flex justify-between cursor-pointer"
                  >
                    <span>Toggle Fullscreen</span><span className="opacity-50 font-mono text-[10px]">F11</span>
                  </button>
                  <div className="my-1 border-t border-white/10" />
                  <button
                    type="button"
                    onClick={() => { setActiveMenu(null); window.location.reload(); }}
                    className="w-full text-left px-3 py-1.5 hover:bg-white/10 flex justify-between cursor-pointer"
                  >
                    <span>Reload Window</span>
                  </button>
                </div>
              )}
            </div>

            {/* Help */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setActiveMenu(prev => (prev === 'help' ? null : 'help'))}
                onMouseEnter={() => activeMenu && setActiveMenu('help')}
                className={`px-1.5 py-0.5 rounded hover:bg-white/10 hover:text-white transition-colors cursor-pointer ${
                  activeMenu === 'help' ? 'bg-white/10 text-white' : ''
                }`}
              >
                Help
              </button>
              {activeMenu === 'help' && (
                <div
                  className="absolute left-0 top-full mt-1 w-48 rounded-lg border shadow-xl py-1 text-xs z-50"
                  style={menuDropdownStyle}
                >
                  <button
                    type="button"
                    onClick={() => { setActiveMenu(null); onOpenSettings?.('general'); }}
                    className="w-full text-left px-3 py-1.5 hover:bg-white/10 cursor-pointer"
                  >
                    Preferences & AI Setup
                  </button>
                  <button
                    type="button"
                    onClick={() => { setActiveMenu(null); setShowAbout(true); }}
                    className="w-full text-left px-3 py-1.5 hover:bg-white/10 cursor-pointer"
                  >
                    About VaultDoc
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* When sidebar is collapsed, show quick Search & Bell in the titlebar */}
          {!isSidebarOpen && (
            <div className="flex items-center space-x-1 pl-2 border-l border-white/10">
              <button
                type="button"
                onClick={onToggleSidebar}
                className="p-1 text-slate-400 hover:text-white transition-colors cursor-pointer"
                title="Open Sidebar"
              >
                <Search size={13} />
              </button>
              <button
                type="button"
                onClick={() => onOpenSettings?.('general')}
                className="p-1 text-slate-400 hover:text-white transition-colors cursor-pointer"
                title="Settings & Status"
              >
                <Bell size={13} />
              </button>
            </div>
          )}
        </div>

        {/* Drag Surface (Spanning the background) */}
        <div
          data-tauri-drag-region
          onMouseDown={handleStartDragging}
          onDoubleClick={handleMaximize}
          className="absolute inset-0 flex items-center justify-center cursor-default z-10"
          style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
        />

        {/* Right: Window Controls */}
        <div
          className="flex items-center space-x-1 text-slate-400 z-20 relative pointer-events-auto"
          style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
        >
          <button
            type="button"
            onClick={handleMinimize}
            className="h-9 w-10 flex items-center justify-center hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
            title="Minimize"
          >
            <Minus size={13} />
          </button>
          <button
            type="button"
            onClick={handleMaximize}
            className="h-9 w-10 flex items-center justify-center hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
            title={isMaximized ? 'Restore' : 'Maximize'}
          >
            <Square size={11} />
          </button>
          <button
            type="button"
            onClick={handleClose}
            className="h-9 w-10 flex items-center justify-center hover:bg-rose-600 hover:text-white transition-colors cursor-pointer"
            title="Close"
          >
            <X size={13} />
          </button>
        </div>
      </div>

      {/* About VaultDoc Modal */}
      {showAbout && (
        <div
          className="fixed inset-0 z-[200] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowAbout(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border p-5 shadow-2xl space-y-3"
            style={menuDropdownStyle}
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">VaultDoc</h3>
              <button
                type="button"
                onClick={() => setShowAbout(false)}
                className="p-1 rounded-md opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>
            <p className="text-xs opacity-80 leading-relaxed">
              Version <strong>v0.2.0-beta.1</strong> — Local-first AST codebase intelligence, architecture mapping, and client-ready documentation workbench.
            </p>
            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setShowAbout(false)}
                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-white/10 hover:bg-white/20 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default Titlebar;
