import type { DeckPage, RemoteBlockId, RemoteLayout, ShortcutItem } from "./types";

export const LAYOUTS_STORAGE_KEY = "remotedeck_layouts_v2";
export const ACTIVE_LAYOUT_STORAGE_KEY = "remotedeck_active_layout_v2";

export const BLOCK_META: Record<RemoteBlockId, { label: string; hint: string }> = {
  now_playing: { label: "Now Playing", hint: "Slim media bar with play/pause" },
  dpad: { label: "D-Pad Ring", hint: "Google TV wheel · swipe mode · hold OK for gyro" },
  nav_row: { label: "Navigation Pills", hint: "Back · Home · Air Mouse · Keyboard" },
  volume: { label: "Volume Control", hint: "Rocker pill or horizontal slider + Mute" },
  media: { label: "Media Transport", hint: "Prev · Rewind · Play/Pause · Fwd · Next" },
  touchpad: { label: "Touchpad Surface", hint: "Thumb trackpad with scroll strip & clicks" },
  quick_shortcuts: { label: "Quick Shortcuts", hint: "Your picked apps, sites & macros" },
  utility_bar: { label: "Tools Dock", hint: "Apps · Macros · Layouts · Keyboard · Settings" },
};

export const DEFAULT_SHORTCUTS: ShortcutItem[] = [
  {
    id: "sc-netflix",
    name: "Netflix",
    icon: "film",
    action: { type: "url", url: "https://www.netflix.com", browser: "edge", app_mode: false },
  },
  {
    id: "sc-youtube",
    name: "YouTube",
    icon: "youtube",
    action: { type: "url", url: "https://www.youtube.com", browser: "brave", app_mode: false },
  },
  {
    id: "sc-prime",
    name: "Prime",
    icon: "play-square",
    action: { type: "url", url: "https://www.primevideo.com", browser: "edge", app_mode: false },
  },
  {
    id: "sc-hotstar",
    name: "Hotstar",
    icon: "sparkles",
    action: { type: "url", url: "https://www.hotstar.com", browser: "edge", app_mode: false },
  },
  {
    id: "sc-movie",
    name: "Movie Mode",
    icon: "clapperboard",
    action: { type: "macro", macro_id: "macro-movie-mode" },
  },
  {
    id: "sc-fullscreen",
    name: "Full Screen",
    icon: "maximize",
    action: { type: "system", command: "fullscreen" },
  },
];

export function deriveShortcutsFromPages(pages?: DeckPage[]): ShortcutItem[] {
  if (!pages || pages.length === 0) return DEFAULT_SHORTCUTS;
  const first = pages[0];
  if (!first?.tiles?.length) return DEFAULT_SHORTCUTS;
  return first.tiles.slice(0, 8).map((t) => ({
    id: `sc-${t.id}`,
    name: t.name,
    icon: t.icon,
    action: t.action,
  }));
}

export function buildPresetLayouts(seedShortcuts?: ShortcutItem[]): RemoteLayout[] {
  const shortcuts = seedShortcuts && seedShortcuts.length > 0 ? seedShortcuts : DEFAULT_SHORTCUTS;

  return [
    {
      id: "preset-google-tv",
      name: "Google TV",
      description: "Clean circular D-pad, minimal pills, quick shortcuts",
      isPreset: true,
      dpadSize: "standard",
      dpadDefaultMode: "dpad",
      volumeStyle: "rocker",
      shortcutColumns: 3,
      shortcuts: shortcuts.slice(0, 6),
      blocks: [
        { id: "now_playing", enabled: true },
        { id: "dpad", enabled: true },
        { id: "nav_row", enabled: true },
        { id: "volume", enabled: true },
        { id: "media", enabled: false },
        { id: "touchpad", enabled: false },
        { id: "quick_shortcuts", enabled: true },
        { id: "utility_bar", enabled: true },
      ],
    },
    {
      id: "preset-touchpad",
      name: "Touchpad-First",
      description: "Big thumb trackpad & pointer controls on top",
      isPreset: true,
      dpadSize: "compact",
      dpadDefaultMode: "touchpad",
      volumeStyle: "compact",
      shortcutColumns: 3,
      shortcuts: shortcuts.slice(0, 3),
      blocks: [
        { id: "touchpad", enabled: true },
        { id: "nav_row", enabled: true },
        { id: "volume", enabled: true },
        { id: "media", enabled: true },
        { id: "dpad", enabled: false },
        { id: "now_playing", enabled: false },
        { id: "quick_shortcuts", enabled: true },
        { id: "utility_bar", enabled: true },
      ],
    },
    {
      id: "preset-media-pro",
      name: "Media Pro",
      description: "Full transport bar, volume slider & compact D-pad",
      isPreset: true,
      dpadSize: "compact",
      dpadDefaultMode: "dpad",
      volumeStyle: "slider",
      shortcutColumns: 4,
      shortcuts: shortcuts.slice(0, 4),
      blocks: [
        { id: "now_playing", enabled: true },
        { id: "media", enabled: true },
        { id: "volume", enabled: true },
        { id: "dpad", enabled: true },
        { id: "nav_row", enabled: true },
        { id: "touchpad", enabled: false },
        { id: "quick_shortcuts", enabled: true },
        { id: "utility_bar", enabled: true },
      ],
    },
    {
      id: "preset-tile-deck",
      name: "Tile Deck",
      description: "Stream Deck–style shortcut grid + quick controls",
      isPreset: true,
      dpadSize: "compact",
      dpadDefaultMode: "dpad",
      volumeStyle: "compact",
      shortcutColumns: 3,
      shortcuts: shortcuts,
      blocks: [
        { id: "now_playing", enabled: true },
        { id: "quick_shortcuts", enabled: true },
        { id: "volume", enabled: true },
        { id: "nav_row", enabled: true },
        { id: "dpad", enabled: false },
        { id: "media", enabled: false },
        { id: "touchpad", enabled: false },
        { id: "utility_bar", enabled: true },
      ],
    },
  ];
}

export function loadLocalLayouts(): { layouts: RemoteLayout[]; activeId: string } | null {
  try {
    const raw = localStorage.getItem(LAYOUTS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      const activeId = localStorage.getItem(ACTIVE_LAYOUT_STORAGE_KEY) || parsed[0].id;
      return { layouts: parsed as RemoteLayout[], activeId };
    }
  } catch {
    // ignore corrupt storage
  }
  return null;
}

export function saveLocalLayouts(layouts: RemoteLayout[], activeId: string): void {
  try {
    localStorage.setItem(LAYOUTS_STORAGE_KEY, JSON.stringify(layouts));
    localStorage.setItem(ACTIVE_LAYOUT_STORAGE_KEY, activeId);
  } catch {
    // ignore quota errors
  }
}

export function cloneLayout(src: RemoteLayout, id: string, name: string): RemoteLayout {
  return {
    ...src,
    id,
    name,
    isPreset: false,
    blocks: src.blocks.map((b) => ({ ...b })),
    shortcuts: src.shortcuts.map((s) => ({ ...s, action: { ...s.action } })),
  };
}
