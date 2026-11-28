export type Theme = 'dark' | 'light' | 'system';

export interface ThemeConfig {
  mode: 'system' | 'light' | 'dark';
  lightTheme: {
    preset: string;
    accent: string;
    background: string;
    foreground: string;
    uiFont: string;
    uiFontWeight: string;
    codeFont: string;
    codeFontWeight: string;
    translucentSidebar: boolean;
    contrast: number;
  };
  darkTheme: {
    preset: string;
    accent: string;
    background: string;
    foreground: string;
    uiFont: string;
    uiFontWeight: string;
    codeFont: string;
    codeFontWeight: string;
    translucentSidebar: boolean;
    contrast: number;
  };
  preferences: {
    usePointerCursors: boolean;
    reduceMotion: 'system' | 'on' | 'off';
    uiFontSize: number;
    codeFontSize: number;
    diffMarkers: 'color' | '+/-';
  };
}

export const DEFAULT_THEME_CONFIG: ThemeConfig = {
  mode: 'dark',
  lightTheme: {
    preset: 'Codex',
    accent: '#339CFF',
    background: '#FFFFFF',
    foreground: '#1A1C1F',
    uiFont: 'System default',
    uiFontWeight: 'Regular',
    codeFont: 'System default',
    codeFontWeight: 'Regular',
    translucentSidebar: true,
    contrast: 45
  },
  darkTheme: {
    preset: 'Codex',
    accent: '#339CFF',
    background: '#212121',
    foreground: '#ECECEC',
    uiFont: 'System default',
    uiFontWeight: 'Regular',
    codeFont: 'System default',
    codeFontWeight: 'Regular',
    translucentSidebar: true,
    contrast: 60
  },
  preferences: {
    usePointerCursors: false,
    reduceMotion: 'system',
    uiFontSize: 14,
    codeFontSize: 12,
    diffMarkers: 'color'
  }
};

const STORAGE_KEY = 'vaultdoc_theme_config';
const LEGACY_STORAGE_KEY = 'vaultdoc_theme';

export const getStoredThemeConfig = (): ThemeConfig => {
  if (typeof window === 'undefined') return DEFAULT_THEME_CONFIG;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const merged: ThemeConfig = { ...DEFAULT_THEME_CONFIG, ...parsed };
      if (
        merged.darkTheme?.preset === 'Codex' &&
        ['#181818', '#131316', '#1E1E1E', '#1F1F1F'].includes(merged.darkTheme.background?.toUpperCase?.() || '')
      ) {
        merged.darkTheme = { ...merged.darkTheme, background: '#212121', foreground: '#ECECEC' };
      }
      return merged;
    }
  } catch (e) {}
  return DEFAULT_THEME_CONFIG;
};

export const getStoredTheme = (): Theme => {
  const config = getStoredThemeConfig();
  return config.mode;
};

export const LIGHT_THEME_PRESETS: Record<string, { accent: string; background: string; foreground: string; contrast: number }> = {
  'Codex': { accent: '#339CFF', background: '#FDF8FB', foreground: '#18181B', contrast: 45 },
  'GitHub Light': { accent: '#0969DA', background: '#FFFFFF', foreground: '#1F2328', contrast: 50 },
  'Solarized Light': { accent: '#268BD2', background: '#FDF6E3', foreground: '#073642', contrast: 45 },
};

export const DARK_THEME_PRESETS: Record<string, { accent: string; background: string; foreground: string; contrast: number }> = {
  'Codex': { accent: '#339CFF', background: '#212121', foreground: '#ECECEC', contrast: 60 },
  'Obsidian Slate': { accent: '#38BDF8', background: '#0F172A', foreground: '#F1F5F9', contrast: 65 },
  'Midnight Blue': { accent: '#60A5FA', background: '#090D16', foreground: '#E2E8F0', contrast: 70 },
  'Pure Black OLED': { accent: '#38BDF8', background: '#000000', foreground: '#FFFFFF', contrast: 80 },
};

const UI_FONT_MAP: Record<string, string> = {
  'System default': 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
  'Inter': '"Inter", ui-sans-serif, system-ui, sans-serif',
  'Segoe UI': '"Segoe UI", system-ui, sans-serif',
  'Roboto': '"Roboto", system-ui, sans-serif',
};

const CODE_FONT_MAP: Record<string, string> = {
  'System default': 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  'JetBrains Mono': '"JetBrains Mono", ui-monospace, monospace',
  'Fira Code': '"Fira Code", ui-monospace, monospace',
  'Cascadia Code': '"Cascadia Code", ui-monospace, monospace',
  'Consolas': 'Consolas, ui-monospace, monospace',
};

const WEIGHT_MAP: Record<string, string> = {
  'Light': '300',
  'Regular': '400',
  'Medium': '500',
  'Semibold': '600',
  'Bold': '700',
};

export const applyThemeConfig = (config: ThemeConfig) => {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;

  // Determine active visual mode
  let isDark = true;
  if (config.mode === 'light') {
    isDark = false;
  } else if (config.mode === 'system') {
    isDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  }

  const activePalette = isDark ? config.darkTheme : config.lightTheme;

  if (isDark) {
    root.classList.remove('light');
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
    root.classList.add('light');
  }

  root.style.setProperty('--accent-color', activePalette.accent);
  root.style.setProperty('--bg-primary', activePalette.background);
  root.style.setProperty('--text-primary', activePalette.foreground);
  root.style.setProperty('--ui-font-size', `${config.preferences.uiFontSize}px`);
  root.style.setProperty('--code-font-size', `${config.preferences.codeFontSize}px`);
  root.style.setProperty('--ui-font', UI_FONT_MAP[activePalette.uiFont] || UI_FONT_MAP['System default']);
  root.style.setProperty('--code-font', CODE_FONT_MAP[activePalette.codeFont] || CODE_FONT_MAP['System default']);
  root.style.setProperty('--ui-font-weight', WEIGHT_MAP[activePalette.uiFontWeight] || '400');
  root.style.setProperty('--code-font-weight', WEIGHT_MAP[activePalette.codeFontWeight] || '400');
  root.style.setProperty('--theme-contrast', `${Math.max(0.85, Math.min(1.25, 0.8 + activePalette.contrast / 200))}`);
  root.style.fontSize = `${config.preferences.uiFontSize}px`;

  if (config.preferences.usePointerCursors) {
    root.classList.add('use-pointer-cursors');
  } else {
    root.classList.remove('use-pointer-cursors');
  }

  const shouldReduceMotion =
    config.preferences.reduceMotion === 'on' ||
    (config.preferences.reduceMotion === 'system' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  if (shouldReduceMotion) {
    root.classList.add('reduce-motion');
  } else {
    root.classList.remove('reduce-motion');
  }

  if (activePalette.translucentSidebar) {
    root.classList.add('translucent-sidebar');
  } else {
    root.classList.remove('translucent-sidebar');
  }

  localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  localStorage.setItem(LEGACY_STORAGE_KEY, isDark ? 'dark' : 'light');
  window.dispatchEvent(new CustomEvent('vaultdoc_theme_config_change', { detail: config }));
  window.dispatchEvent(new Event('vaultdoc_theme_change'));
};

export const applyTheme = (theme: Theme) => {
  const config = getStoredThemeConfig();
  config.mode = theme;
  applyThemeConfig(config);
};
