/**
 * L3 — GEB
 * Input: なし（型だけ）。
 * Output: 置き手紙の AR 表示の Web 版とネイティブ版が共有するプロパティ。
 * Pos: [L2](L2.md) 置き手紙の AR 表示（検討中の試作）。
 * Effects/Dependencies: なし。
 */
import type { Letter, LetterDetail, LetterReply } from '../shared/contracts';

export interface LetterLensProps {
  /** Letters currently public at the place the viewer is checked in to. */
  letters: Letter[];
  placeName: string;
  /** The viewer, to tell their own letters (which they may delete). */
  userId: string;
  /** Posts a letter at the place, with where it is tied on the AR threads; the lens ties it there when it resolves. */
  onPost: (content: string, arSlot: number | null) => Promise<Letter>;
  /** A letter with its replies, for reading inside the lens. */
  loadDetail: (letterId: string) => Promise<LetterDetail>;
  onReply: (letterId: string, content: string) => Promise<LetterReply>;
  onDelete: (letterId: string) => Promise<void>;
  /** Letters or replies changed inside the lens; the list should be fetched again. */
  onChanged: () => void;
  onClose: () => void;
}
