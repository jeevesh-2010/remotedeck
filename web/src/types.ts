export type TileSize = "1x1" | "2x1";
export type BrowserKey = "edge" | "brave";

export interface TileAction {
  type: "url" | "browser" | "macro" | "app" | "media" | "volume" | "key" | "hotkey" | "system";
  url?: string;
  browser?: BrowserKey;
  profile?: string;
  app_mode?: boolean;
  macro_id?: string;
  path?: string;
  command?: string;
  step?: number;
  level?: number;
  key?: string;
  keys?: string;
}

export interface Tile {
  id: string;
  name: string;
  icon: string;
  color: string;
  size: TileSize;
  action: TileAction;
}

export interface DeckPage {
  id: string;
  name: string;
  icon: string;
  tiles: Tile[];
}

export interface MacroStep {
  id: string;
  type:
    | "open_url"
    | "open_browser"
    | "launch_app"
    | "focus_app"
    | "close_app"
    | "volume_set"
    | "mute"
    | "media"
    | "key_press"
    | "hotkey"
    | "fullscreen"
    | "minimize_all"
    | "wait"
    | "lock_screen"
    | "sleep_pc";
  label?: string;
  delay_ms?: number;
  url?: string;
  browser?: BrowserKey;
  profile?: string;
  app_mode?: boolean;
  path?: string;
  target?: string;
  level?: number;
  command?: string;
  key?: string;
  keys?: string;
}

export interface Macro {
  id: string;
  name: string;
  description?: string;
  icon: string;
  color: string;
  steps: MacroStep[];
}

export interface FavoriteApp {
  id: string;
  name: string;
  path: string;
  category?: string;
}

export interface RunningApp {
  hwnd: number;
  pid: number;
  title: string;
  exe: string;
  name: string;
}

export interface TrustedDevice {
  id: string;
  name: string;
  platform: string;
  created_at?: number;
  last_seen?: number;
  online?: boolean;
}

export interface MonitorInfo {
  id: string;
  name: string;
  primary: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface BrowserConfig {
  name: string;
  path: string;
  default_profile: string;
  installed?: boolean;
}

export interface PublicState {
  server: {
    laptop_name: string;
    port: number;
    target_monitor: string;
  };
  browsers: {
    edge: BrowserConfig;
    brave: BrowserConfig;
  };
  pages: DeckPage[];
  macros: Macro[];
  favorite_apps: FavoriteApp[];
  trusted_devices: TrustedDevice[];
}

export interface VolumeState {
  level: number;
  muted: boolean;
  supported: boolean;
}

export interface NowPlaying {
  available: boolean;
  title: string;
  artist: string;
  status: string;
  source: string;
}

export interface MacroProgress {
  running: boolean;
  macro_id?: string;
  macro_name?: string;
  step_index?: number;
  total_steps?: number;
  step_label?: string;
  warnings?: string[];
  cancelled?: boolean;
}

export type TabId = "dashboard" | "remote" | "apps" | "macros" | "settings";

export interface SessionCreds {
  host: string;
  token: string;
  deviceId: string;
  deviceName: string;
  laptopName: string;
}
