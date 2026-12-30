import { mixHexColors, resolveNameColor } from '@boluo/color';
import { type ResolvedTheme } from '@boluo/types';

interface ResolvedThemeSurfaces {
  inGameMessage: string;
  inGameNameBox: string;
  outOfGameNameBox: string;
  pane: string;
}

const mix = (first: string, second: string, firstWeight = 0.5): string =>
  mixHexColors(first, second, firstWeight) ?? second;

const resolveThemeSurfaces = (
  nameOverlay: { color: string; opacity: number },
  message: { inGame: string; outOfGame: string },
  pane: string,
): ResolvedThemeSurfaces => ({
  inGameMessage: message.inGame,
  inGameNameBox: mix(nameOverlay.color, message.inGame, nameOverlay.opacity),
  outOfGameNameBox: mix(nameOverlay.color, message.outOfGame, nameOverlay.opacity),
  pane,
});

const graphitePane = mix('#27272A', '#3F3F46', 0.75);

// Resolve the corresponding Tailwind and theme.tailwind.css tokens to sRGB once at module init.
// Keeping them here lets the hot render path remain synchronous and independent of the DOM.
const resolvedThemeSurfaces: Record<ResolvedTheme, ResolvedThemeSurfaces> = {
  light: resolveThemeSurfaces(
    { color: '#E5E5E5', opacity: 0.35 },
    { inGame: '#F3F6E6', outOfGame: '#FFFFFF' },
    '#FFFFFF',
  ),
  dusha: resolveThemeSurfaces(
    { color: '#DCE8D4', opacity: 0.5 },
    { inGame: '#E8F0E0', outOfGame: '#FCFDF9' },
    '#FCFDF9',
  ),
  dark: resolveThemeSurfaces(
    { color: '#525252', opacity: 0.35 },
    { inGame: '#2D3748', outOfGame: '#1A202C' },
    '#1A202C',
  ),
  graphite: resolveThemeSurfaces(
    { color: '#525252', opacity: 0.35 },
    { inGame: '#3F3F46', outOfGame: graphitePane },
    graphitePane,
  ),
};

export const getInGameColors = (theme: ResolvedTheme): { message: string; nameBox: string } => {
  const { inGameMessage, inGameNameBox } = resolvedThemeSurfaces[theme];
  return { message: inGameMessage, nameBox: inGameNameBox };
};

export type NameColorSurface =
  { type: 'name-box'; inGame: boolean } | { type: 'pane' } | { type: 'solid'; color: string };

export interface NameColorPresentation {
  color: string | undefined;
  useContrastPlate: boolean;
}

const NAME_COLOR_CACHE_LIMIT = 512;
const nameColorPresentationCache = new Map<string, NameColorPresentation>();
const emptyNameColorPresentation: NameColorPresentation = {
  color: undefined,
  useContrastPlate: false,
};

const getSurfaceCacheKey = (surface: NameColorSurface): string => {
  switch (surface.type) {
    case 'name-box':
      return surface.inGame ? 'name-box:in-game' : 'name-box:out-of-game';
    case 'pane':
      return 'pane';
    case 'solid':
      return `solid:${surface.color}`;
  }
};

export const getNameColorPresentation = (
  color: string | undefined,
  theme: ResolvedTheme,
  surface: NameColorSurface,
): NameColorPresentation => {
  if (color == null) return emptyNameColorPresentation;
  const cacheKey = `${color}|${theme}|${getSurfaceCacheKey(surface)}`;
  const cached = nameColorPresentationCache.get(cacheKey);
  if (cached != null) return cached;

  const themeSurfaces = resolvedThemeSurfaces[theme];
  const background =
    surface.type === 'name-box'
      ? surface.inGame
        ? themeSurfaces.inGameNameBox
        : themeSurfaces.outOfGameNameBox
      : surface.type === 'solid'
        ? surface.color
        : themeSurfaces.pane;

  const resolved = resolveNameColor(color, background);
  const result: NameColorPresentation =
    resolved == null
      ? { color, useContrastPlate: false }
      : { color: resolved.color, useContrastPlate: resolved.useContrastPlate };

  if (nameColorPresentationCache.size >= NAME_COLOR_CACHE_LIMIT) {
    const oldestKey = nameColorPresentationCache.keys().next().value;
    if (oldestKey != null) nameColorPresentationCache.delete(oldestKey);
  }
  nameColorPresentationCache.set(cacheKey, result);
  return result;
};
