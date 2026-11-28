/**
 * L3 — GEB
 * Input: 地点一覧、選択・滞在状態、共通 UI の色と選択操作。
 * Output: ネイティブと Web の地図が共用するプロパティ型。
 * Pos: [L2](L2.md) プラットフォーム別の地図と親画面の契約。
 * Effects/Dependencies: 共有地点型と UI の色型を参照する。実行時の副作用はない。
 */
import type { Place } from '../shared/contracts';
import type { color } from './ui';

export interface PlaceMapProps {
  places: Place[];
  selectedId: string | null;
  activeId: string | null;
  disabled: boolean;
  palette: Pick<typeof color, 'rose' | 'deep' | 'paper' | 'line' | 'soft' | 'secondary' | 'ink' | 'sage'>;
  onSelect?: (id: string) => Promise<void>;
  onPick?: (latitude: number, longitude: number) => Promise<void>;
  draft?: Pick<Place, 'latitude' | 'longitude' | 'radiusMeters'>;
  focusPoint?: Pick<Place, 'latitude' | 'longitude'>;
  onCenterChange?: (latitude: number, longitude: number) => void;
}
