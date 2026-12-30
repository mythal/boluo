import { assistColor, type ColorVision } from '@boluo/color';
import { atom, useAtomValue } from 'jotai';
import { atomWithStorage } from 'jotai/utils';

export interface VisionSettings extends ColorVision {
  names: boolean;
  maps: boolean;
}
export const colorVisionAtom = atomWithStorage<VisionSettings>('color-vision:v1', {
  mode: 'none',
  strength: 1,
  names: true,
  maps: true,
});
const mapVisionAtom = atom((get) => {
  const settings = get(colorVisionAtom);
  return settings.maps && settings.mode !== 'none' && settings.strength > 0 ? settings : undefined;
});
export const useMapVision = () => useAtomValue(mapVisionAtom);

const nameDisplayAtom = atom((get) => {
  const settings = get(colorVisionAtom);
  function mapNameColor(color: string): string;
  function mapNameColor(color: string | undefined): string | undefined;
  function mapNameColor(color: string | undefined) {
    return color && settings.names ? assistColor(color, settings) : color;
  }
  return mapNameColor;
});
export const useNameColorMapper = () => useAtomValue(nameDisplayAtom);
