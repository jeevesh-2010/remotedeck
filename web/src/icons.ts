import type { LucideIcon } from "lucide-react";
import {
  AppWindow,
  ArrowLeft,
  Bookmark,
  Clapperboard,
  Command,
  Compass,
  Film,
  Flame,
  Folder,
  Gamepad2,
  Globe,
  Headphones,
  Home,
  Keyboard,
  Layers,
  Lock,
  Maximize,
  Monitor,
  Moon,
  Music,
  Pause,
  Play,
  PlaySquare,
  Power,
  Radio,
  Search,
  Shield,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Square,
  Star,
  Tv,
  Volume1,
  Volume2,
  VolumeX,
  Youtube,
  Zap,
} from "lucide-react";

export const ICON_MAP: Record<string, LucideIcon> = {
  tv: Tv,
  film: Film,
  clapperboard: Clapperboard,
  youtube: Youtube,
  "play-square": PlaySquare,
  sparkles: Sparkles,
  music: Music,
  headphones: Headphones,
  play: Play,
  pause: Pause,
  square: Square,
  "skip-back": SkipBack,
  "skip-forward": SkipForward,
  "volume-2": Volume2,
  "volume-1": Volume1,
  "volume-x": VolumeX,
  maximize: Maximize,
  monitor: Monitor,
  "arrow-left": ArrowLeft,
  home: Home,
  layers: Layers,
  globe: Globe,
  shield: Shield,
  compass: Compass,
  zap: Zap,
  lock: Lock,
  moon: Moon,
  power: Power,
  folder: Folder,
  "app-window": AppWindow,
  gamepad: Gamepad2,
  radio: Radio,
  search: Search,
  star: Star,
  bookmark: Bookmark,
  flame: Flame,
  command: Command,
  keyboard: Keyboard,
  "sliders-horizontal": SlidersHorizontal,
};

export const ICON_NAMES = Object.keys(ICON_MAP);

export function getIcon(name?: string): LucideIcon {
  if (!name) return Zap;
  return ICON_MAP[name] || Zap;
}

export const TILE_COLORS = [
  "#991b1b", // Crimson (Netflix)
  "#b91c1c", // Red (YouTube)
  "#7c2d12", // Burnt Amber (Movie)
  "#075985", // Deep Sky (Prime)
  "#1e3a8a", // Royal Blue (Hotstar)
  "#0c4a6e", // Ocean (Edge)
  "#881337", // Rose Wine (Music)
  "#4c1d95", // Indigo Violet (Relax)
  "#065f46", // Emerald
  "#3f3f46", // Slate
  "#27272a", // Charcoal
  "#1e293b", // Midnight
];
