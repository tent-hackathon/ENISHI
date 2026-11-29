/**
 * L3 — GEB
 * Input: なし（型だけ）。
 * Output: 置き手紙の AR 表示の Web 版とネイティブ版が共有するプロパティ。
 * Pos: [L2](L2.md) 置き手紙の AR 表示（検討中の試作）。
 * Effects/Dependencies: なし。
 */
import type { Letter } from '../shared/contracts';

export interface LetterLensProps {
  /** Letters currently public at the place the viewer is checked in to. */
  letters: Letter[];
  placeName: string;
  /** Posts a letter at the place, with where it is tied on the AR threads; the lens ties it there when it resolves. */
  onPost: (content: string, arSlot: number | null) => Promise<Letter>;
  onOpen: (letterId: string) => void;
  onClose: () => void;
}
