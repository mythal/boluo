import AlertTriangle from '@boluo/icons/AlertTriangle';
import BrickWall from '@boluo/icons/BrickWall';
import Cloud from '@boluo/icons/Cloud';
import CloudFog from '@boluo/icons/CloudFog';
import Edit from '@boluo/icons/Edit';
import Flag from '@boluo/icons/Flag';
import Key from '@boluo/icons/Key';
import Layers from '@boluo/icons/Layers';
import Mask from '@boluo/icons/Mask';
import Mountain from '@boluo/icons/Mountain';
import Package from '@boluo/icons/Package';
import PawPrint from '@boluo/icons/PawPrint';
import ScrollText from '@boluo/icons/ScrollText';
import Sparkles from '@boluo/icons/Sparkles';
import Sun from '@boluo/icons/Sun';
import Users from '@boluo/icons/Users';
import { type ComponentType, type SVGProps } from 'react';
import { type Layer, type LayerIcon, type LayerKind, type PresetLayer } from '../model';

export type IconComponent = ComponentType<SVGProps<SVGSVGElement>>;

export const LAYER_ICON_COMPONENTS: Record<LayerIcon, IconComponent> = {
  layers: Layers,
  mountain: Mountain,
  wall: BrickWall,
  package: Package,
  sparkles: Sparkles,
  paw: PawPrint,
  users: Users,
  flag: Flag,
  cloud: Cloud,
  mask: Mask,
  scroll: ScrollText,
  key: Key,
  alert: AlertTriangle,
  sun: Sun,
};

export const LAYER_KIND_ICONS: Record<LayerKind, IconComponent> = {
  normal: Layers,
  draft: Edit,
  mask: CloudFog,
};

const PRESET_DEFAULT_ICONS: Record<PresetLayer, LayerIcon> = {
  terrain: 'mountain',
  object: 'package',
  effect: 'sparkles',
  creature: 'paw',
  overlay: 'flag',
};

const KIND_DEFAULT_ICONS: Record<LayerKind, LayerIcon> = {
  normal: 'layers',
  draft: 'scroll',
  mask: 'cloud',
};

export const defaultIconForKind = (kind: LayerKind): LayerIcon => KIND_DEFAULT_ICONS[kind];

export const resolveLayerIcon = (layer: Pick<Layer, 'name' | 'kind' | 'icon'>): LayerIcon => {
  if (layer.icon != null) return layer.icon;
  if (layer.name.kind === 'preset') return PRESET_DEFAULT_ICONS[layer.name.preset];
  return KIND_DEFAULT_ICONS[layer.kind];
};

export const layerIconComponent = (layer: Pick<Layer, 'name' | 'kind' | 'icon'>): IconComponent =>
  LAYER_ICON_COMPONENTS[resolveLayerIcon(layer)];
