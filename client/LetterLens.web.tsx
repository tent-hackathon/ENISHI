/**
 * L3 — GEB
 * Input: その場所で公開中の置き手紙、地点名、投稿・開く・閉じる操作。
 * Output: AR の全画面表示。カメラに映る風景を紅葉の絵のような色と光に描きかえ、頭上に張った赤い糸に置き手紙を結んで見せる。手紙と返信を読む・返信する・自分の手紙を削除する画面も AR の中に重ねて出す。結びを解いて読む、書いて結ぶ、まとめて読むを AR の中で行う。
 * Pos: [L2](L2.md) 置き手紙の AR 表示（検討中の試作、Web 版）。3D の描画は LetterLensScene.ts、検討内容は docs/AR-LETTERS.md。
 * Effects/Dependencies: ブラウザーのカメラ・端末の向き・WebXR を使う。映像は端末の中で描くだけで、保存・送信しない。投稿は呼び出し元の API 操作に任せる。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { Modal } from 'react-native';
import { LETTER_LIMIT, letterInput, type Letter, type LetterDetail } from '../shared/contracts';
import { errorText } from './api';
import type { LetterLensProps } from './LetterLens.types';
import { ink, kanjiNumber, letterNumbers, minchoStack } from './LetterLensPaper';
import { color } from './ui';
import { LensScene, looks } from './LetterLensScene';

type Phase = 'intro' | 'starting' | 'placing' | 'ready';
type Sheet = 'none' | 'write' | 'all' | 'detail';

function merge(letters: Letter[], posted: Letter[]) {
  const byId = new Map(letters.map(letter => [letter.id, letter]));
  for (const letter of posted) if (!byId.has(letter.id)) byId.set(letter.id, letter);
  return [...byId.values()];
}

function shortDate(iso: string) {
  const date = new Date(iso);
  return `${date.getMonth() + 1}月${date.getDate()}日`;
}

export default function LetterLens({
  letters, placeName, userId, onPost, loadDetail, onReply, onDelete, onChanged, onClose,
}: LetterLensProps) {
  const [phase, setPhase] = useState<Phase>('intro');
  const [mode, setMode] = useState<'camera' | 'scenery' | 'xr' | null>(null);
  const [xrSupported, setXrSupported] = useState(false);
  const [sensor, setSensor] = useState(false);
  const [floor, setFloor] = useState(false);
  const [lookIndex, setLookIndex] = useState(0);
  const [hints, setHints] = useState({ left: 0, right: 0 });
  const [opened, setOpened] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  const [sheet, setSheet] = useState<Sheet>('none');
  const [draft, setDraft] = useState('');
  const [posting, setPosting] = useState(false);
  const [postError, setPostError] = useState('');
  const [toast, setToast] = useState('');
  const [posted, setPosted] = useState<Letter[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);
  const [detail, setDetail] = useState<LetterDetail | null>(null);
  const [detailFrom, setDetailFrom] = useState<Sheet>('none');
  const [detailError, setDetailError] = useState('');
  const [reply, setReply] = useState('');
  const [replying, setReplying] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const detailFor = useRef<string | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const overlay = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const lens = useRef<LensScene | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const tying = useRef<string | null>(null);
  const sensed = useRef(false);
  const pointer = useRef<{ x: number; y: number; startX: number; startY: number; moved: boolean } | null>(null);
  const closing = useRef(onClose);
  closing.current = onClose;

  const all = useMemo(() => merge(letters, posted).filter(letter => !removed.includes(letter.id)), [letters, posted, removed]);
  const numbers = useMemo(() => letterNumbers(all), [all]);
  const newestFirst = useMemo(() => [...all].sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [all]);
  const valid = letterInput.safeParse({ content: draft }).success;
  const replyValid = letterInput.safeParse({ content: reply }).success;

  // Reading a letter with its replies, replying and deleting all happen on a sheet over the lens.
  async function openDetail(id: string) {
    setDetailFrom(sheet === 'all' ? 'all' : 'none');
    setSheet('detail');
    setDetail(null);
    setDetailError('');
    setReply('');
    setConfirmDelete(false);
    detailFor.current = id;
    try {
      const result = await loadDetail(id);
      if (detailFor.current === id) setDetail(result);
    } catch (reason) {
      if (detailFor.current === id) setDetailError(errorText(reason));
    }
  }

  async function sendReply() {
    if (!detail || !replyValid || replying) return;
    const id = detail.letter.id;
    setReplying(true);
    setDetailError('');
    try {
      await onReply(id, reply);
      setReply('');
      const result = await loadDetail(id);
      if (detailFor.current === id) setDetail(result);
      onChanged();
    } catch (reason) {
      setDetailError(errorText(reason));
    } finally {
      setReplying(false);
    }
  }

  async function removeLetter() {
    if (!detail || deleting) return;
    const id = detail.letter.id;
    setDeleting(true);
    setDetailError('');
    try {
      await onDelete(id);
      if (opened === id) {
        lens.current?.discardHeld();
        setOpened(null);
      }
      setRemoved(current => [...current, id]);
      setSheet('none');
      setToast('削除しました');
      onChanged();
    } catch (reason) {
      setDetailError(errorText(reason));
    } finally {
      setDeleting(false);
      setConfirmDelete(false);
    }
  }

  useEffect(() => {
    void navigator.xr?.isSessionSupported('immersive-ar').then(setXrSupported).catch(() => setXrSupported(false));
  }, []);
  useEffect(() => { lens.current?.setLetters(all, tying.current); }, [all]);
  useEffect(() => { lens.current?.setLook(lookIndex); }, [lookIndex]);

  // Reads and writes refs only, so one handler serves the whole lifetime (and can be removed on close).
  const onOrientation = useCallback((event: DeviceOrientationEvent) => {
    if (event.alpha === null || event.beta === null) return;
    const angle = screen.orientation?.angle ?? 0;
    lens.current?.setOrientation(event.alpha, event.beta, event.gamma ?? 0, angle);
    // iOS gives the compass heading (clockwise from north) with each event.
    const compass = (event as DeviceOrientationEvent & { webkitCompassHeading?: number }).webkitCompassHeading;
    if (typeof compass === 'number' && compass >= 0) lens.current?.setCompass(360 - compass);
    if (!sensed.current) {
      sensed.current = true;
      setSensor(true);
    }
  }, []);

  // Android's Chrome reports the heading from north in a separate, absolute event.
  const onAbsolute = useCallback((event: DeviceOrientationEvent) => {
    if (event.alpha !== null && event.absolute) lens.current?.setCompass(event.alpha);
  }, []);

  // Everything the lens started stops when it closes: the scene, the camera, the motion sensor.
  useEffect(() => () => {
    window.removeEventListener('deviceorientation', onOrientation);
    window.removeEventListener('deviceorientationabsolute' as 'deviceorientation', onAbsolute);
    stream.current?.getTracks().forEach(track => track.stop());
    void lens.current?.dispose();
    lens.current = null;
  }, [onOrientation, onAbsolute]);

  useEffect(() => {
    const element = overlay.current;
    if (!element) return;
    // In WebXR, taps on the lens's own buttons must not also count as taps in the scene.
    const guard = (event: Event) => { if ((event.target as Element | null)?.closest('[data-ui]')) event.preventDefault(); };
    element.addEventListener('beforexrselect', guard);
    return () => element.removeEventListener('beforexrselect', guard);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 2400);
    return () => clearTimeout(timer);
  }, [toast]);


  function makeScene() {
    if (!stage.current) throw new Error('stage missing');
    const scene = new LensScene(stage.current, {
      onKnot: id => void untieLatest.current(id),
      onHints: (left, right) => setHints({ left, right }),
      onPlaced: () => setPhase('ready'),
      onFloor: found => setFloor(found),
      onXrEnd: () => closing.current(),
    });
    scene.setLook(lookIndex);
    scene.setLetters(all);
    lens.current = scene;
    return scene;
  }

  // iOS asks for motion permission only from inside a tap, so everything starts from the button.
  async function start() {
    setPhase('starting');
    if (xrSupported && overlay.current) {
      try {
        window.addEventListener('deviceorientationabsolute' as 'deviceorientation', onAbsolute);
        await makeScene().startXr(overlay.current);
        setMode('xr');
        setPhase('placing');
        return;
      } catch {
        await lens.current?.dispose();
        lens.current = null;
      }
    }
    // iOS fires orientation events only after this permission; elsewhere they simply start arriving.
    const Orientation = globalThis.DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> } | undefined;
    const permission = typeof Orientation?.requestPermission === 'function'
      ? Orientation.requestPermission().catch(() => 'denied') : Promise.resolve('granted');
    window.addEventListener('deviceorientation', onOrientation);
    window.addEventListener('deviceorientationabsolute' as 'deviceorientation', onAbsolute);
    const camera = window.isSecureContext && navigator.mediaDevices?.getUserMedia
      ? navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false }).catch(() => null)
      : Promise.resolve(null);
    const [, media] = await Promise.all([permission, camera]);
    let playing = false;
    if (media && video.current) {
      stream.current = media;
      video.current.srcObject = media;
      playing = await video.current.play().then(() => true, () => false);
    }
    makeScene().start(playing ? video.current : null);
    setMode(playing ? 'camera' : 'scenery');
    setPhase('ready');
  }

  async function untie(id: string) {
    const scene = lens.current;
    if (!scene || moving || opened || sheet !== 'none') return;
    setMoving(true);
    await scene.untie(id);
    setOpened(id);
    setMoving(false);
  }

  const untieLatest = useRef(untie);
  untieLatest.current = untie;

  async function retie() {
    const scene = lens.current;
    if (!scene || moving) return;
    setOpened(null);
    setMoving(true);
    await scene.retie();
    setMoving(false);
  }

  async function tie() {
    const scene = lens.current;
    if (!scene || !valid || posting) return;
    setPosting(true);
    setPostError('');
    try {
      // The place on the threads in front of the viewer is saved with the letter, so others see it there too.
      const slot = scene.slotInView();
      const letter = await onPost(draft, slot);
      const next = merge(all, [letter]);
      tying.current = letter.id;
      setSheet('none');
      setDraft('');
      setMoving(true);
      setPosted(current => [...current, letter]);
      await scene.tie(letter, next, placeName, slot);
      tying.current = null;
      setMoving(false);
      setToast('結びました');
    } catch (reason) {
      setPostError(errorText(reason));
    } finally {
      setPosting(false);
    }
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    pointer.current = { x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, moved: false };
  }
  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const current = pointer.current;
    if (!current) return;
    if (Math.hypot(event.clientX - current.startX, event.clientY - current.startY) > 8) current.moved = true;
    if (current.moved && !sensor && mode !== 'xr') lens.current?.turn(event.clientX - current.x, event.clientY - current.y);
    current.x = event.clientX;
    current.y = event.clientY;
  }
  function onPointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    const current = pointer.current;
    pointer.current = null;
    if (!current || current.moved || mode === 'xr' || phase !== 'ready') return;
    const id = lens.current?.pick(event.clientX, event.clientY);
    if (id) void untie(id);
  }

  const openedLetter = opened ? all.find(letter => letter.id === opened) : undefined;
  const guide = phase === 'placing'
    ? floor ? '輪が出ている床をタップすると、頭上に赤い糸を張ります。' : 'スマホをゆっくり動かして、床を映してください。'
    : all.length === 0 ? 'まだ何も結ばれていません。「書いて結ぶ」から最初の一通を結べます。'
      : mode === 'xr' ? '糸の下を歩いて見て回れます。結びを押すと解いて読めます。'
        : sensor ? '少し見上げると、赤い糸に置き手紙が結ばれています。結びを押すと解いて読めます。' : 'ドラッグして見回し、結びを押すと解いて読めます。';

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <div style={styles.root} role="dialog" aria-label={`${placeName}の結び所を AR で見る`}>
        <style>{keyframes}</style>
        <video ref={video} muted playsInline style={styles.video} aria-hidden />
        <div ref={stage} style={styles.stage} onPointerDown={onPointerDown} onPointerMove={onPointerMove}
          onPointerUp={onPointerUp} onPointerCancel={() => { pointer.current = null; }} />
        <div ref={overlay} style={styles.overlay}>
          <div style={styles.top} data-ui>
            <button type="button" style={styles.close} onClick={onClose} aria-label="AR 表示を閉じる">×</button>
            <span style={styles.badge}>AR</span>
            <span style={styles.title}>{placeName}の結び所</span>
          </div>

          {toast && <div style={styles.toast} role="status">{toast}</div>}

          {phase === 'ready' && !opened && sheet === 'none' && !moving && (
            <div style={styles.hints} aria-hidden>
              <span>{hints.left ? `← ${hints.left} 通` : ''}</span>
              <span>{hints.right ? `${hints.right} 通 →` : ''}</span>
            </div>
          )}

          {(phase === 'ready' || phase === 'placing') && sheet === 'none' && (
            <div style={styles.bottom} data-ui>
              {openedLetter ? (
                <div style={styles.row}>
                  <button type="button" style={styles.primary} disabled={moving} onClick={() => void openDetail(openedLetter.id)}>手紙と返信を読む</button>
                  <button type="button" style={styles.secondary} disabled={moving} onClick={() => void retie()}>結びなおす</button>
                </div>
              ) : (
                <>
                  <p style={styles.guide}>
                    {guide}
                    {mode === 'scenery' && ' カメラを使えないため、背景は仮の風景です。'}
                  </p>
                  {phase === 'ready' && (
                    <div style={styles.row}>
                      <button type="button" style={styles.primary} disabled={moving} onClick={() => { setPostError(''); setSheet('write'); }}>書いて結ぶ</button>
                      <button type="button" style={styles.secondary} disabled={moving || all.length === 0} onClick={() => setSheet('all')}>まとめて読む</button>
                    </div>
                  )}
                  <div style={styles.row} role="radiogroup" aria-label="風景の雰囲気">
                    {looks.map((look, index) => (
                      <button key={look.name} type="button" role="radio" aria-checked={index === lookIndex}
                        style={{ ...styles.chip, ...(index === lookIndex ? styles.chipOn : null) }} onClick={() => setLookIndex(index)}>
                        {look.name}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          {sheet === 'write' && (
            <div style={styles.sheetVeil} data-ui>
              <div style={styles.slip}>
                <p style={styles.slipTitle}>{placeName}に結ぶ置き手紙</p>
                <textarea style={styles.textarea} value={draft} maxLength={LETTER_LIMIT * 2} disabled={posting} autoFocus
                  aria-label="置き手紙の本文" placeholder="この場所を訪れた人へ、ひとこと" onChange={event => setDraft(event.target.value)} />
                <p style={styles.slipNote}>{Array.from(draft).length} / {LETTER_LIMIT}文字。個人情報や、日時・行き先などの予定は書かないでください。7日間、この場所を訪れた人が読めます。</p>
                <p style={styles.slipNote}>同じ場所ですれ違い、縁を結んだ相手には、公開期間中の手紙が「二人の足跡」にも表示されます。二人とも書いた回は、AI が双方の原文を読み、共通点があれば一言添えます。削除した手紙は足跡から消えます。</p>
                {!!postError && <p style={styles.error} role="alert">{postError}</p>}
                <div style={styles.row}>
                  <button type="button" style={styles.primary} disabled={!valid || posting} onClick={() => void tie()}>{posting ? '送っています…' : '結ぶ'}</button>
                  <button type="button" style={styles.secondary} disabled={posting} onClick={() => setSheet('none')}>やめる</button>
                </div>
              </div>
            </div>
          )}

          {sheet === 'all' && (
            <div style={styles.sheetVeil} data-ui>
              <div style={styles.sheet}>
                <div style={styles.sheetHead}>
                  <span style={styles.sheetTitle}>{placeName}の置き手紙　{all.length}通</span>
                  <button type="button" style={styles.secondarySmall} onClick={() => setSheet('none')}>閉じる</button>
                </div>
                <div style={styles.sheetList}>
                  {newestFirst.map(letter => (
                    <article key={letter.id} style={styles.paper}>
                      <div style={styles.paperHead}>
                        <span style={styles.paperNumber}>第{kanjiNumber(numbers.get(letter.id) ?? 0)}番</span>
                        <span style={styles.paperTitle}>置 き 手 紙</span>
                        <span style={styles.seal}>{Array.from(letter.nickname)[0] ?? '縁'}</span>
                      </div>
                      <p style={styles.paperFrom}>{letter.nickname}<span style={styles.paperDate}>{shortDate(letter.createdAt)}</span></p>
                      <p style={styles.paperText}>{letter.content}</p>
                      <button type="button" style={styles.link} onClick={() => void openDetail(letter.id)}>手紙と返信を読む（返信 {letter.replyCount}件） ›</button>
                    </article>
                  ))}
                </div>
              </div>
            </div>
          )}

          {sheet === 'detail' && (
            <div style={styles.sheetVeil} data-ui>
              <div style={styles.sheet}>
                <div style={styles.sheetHead}>
                  <span style={styles.sheetTitle}>手紙と返信</span>
                  <button type="button" style={styles.secondarySmall} onClick={() => { detailFor.current = null; setSheet(detailFrom); }}>
                    {detailFrom === 'all' ? '一覧へ戻る' : '閉じる'}
                  </button>
                </div>
                <div style={styles.sheetList}>
                  {!detail && !detailError && <p style={styles.slipNote}>読み込んでいます…</p>}
                  {!!detailError && <p style={styles.error} role="alert">{detailError}</p>}
                  {detail && (
                    <>
                      <article style={styles.paper}>
                        <div style={styles.paperHead}>
                          <span style={styles.paperNumber}>第{kanjiNumber(numbers.get(detail.letter.id) ?? 0)}番</span>
                          <span style={styles.paperTitle}>置 き 手 紙</span>
                          <span style={styles.seal}>{Array.from(detail.letter.nickname)[0] ?? '縁'}</span>
                        </div>
                        <p style={styles.paperFrom}>{detail.letter.nickname}<span style={styles.paperDate}>{shortDate(detail.letter.createdAt)}</span></p>
                        <p style={styles.paperText}>{detail.letter.content}</p>
                      </article>
                      <p style={styles.repliesTitle}>返信 {detail.replies.length}件</p>
                      {detail.replies.length === 0 && <p style={styles.slipNote}>まだ返信はありません。</p>}
                      {detail.replies.map(item => (
                        <div key={item.id} style={styles.reply}>
                          <p style={styles.paperFrom}>{item.nickname}<span style={styles.paperDate}>{shortDate(item.createdAt)}</span></p>
                          <p style={styles.paperText}>{item.content}</p>
                        </div>
                      ))}
                      {detail.canReply && !detail.letter.expired ? (
                        <div style={styles.replyBox}>
                          <textarea style={{ ...styles.textarea, minHeight: 90 }} value={reply} maxLength={LETTER_LIMIT * 2} disabled={replying}
                            aria-label="返信の本文" placeholder="返信を書く" onChange={event => setReply(event.target.value)} />
                          <p style={styles.slipNote}>{Array.from(reply).length} / {LETTER_LIMIT}文字。個人情報や、日時・行き先などの予定は書かないでください。</p>
                          <button type="button" style={styles.primary} disabled={!replyValid || replying} onClick={() => void sendReply()}>
                            {replying ? '送っています…' : '返信する'}
                          </button>
                        </div>
                      ) : (
                        <p style={styles.slipNote}>{detail.letter.expired ? '公開期間が終了したため返信できません。' : '返信するには、この場所にチェックインしてください。'}</p>
                      )}
                      {detail.letter.userId === userId && (confirmDelete ? (
                        <div style={styles.confirm}>
                          <p style={styles.slipNote}>この置き手紙を削除しますか？返信もすべて削除され、取り消せません。</p>
                          <div style={styles.row}>
                            <button type="button" style={styles.danger} disabled={deleting} onClick={() => void removeLetter()}>{deleting ? '削除しています…' : '削除する'}</button>
                            <button type="button" style={styles.secondarySmall} disabled={deleting} onClick={() => setConfirmDelete(false)}>やめる</button>
                          </div>
                        </div>
                      ) : (
                        <button type="button" style={styles.deleteLink} onClick={() => setConfirmDelete(true)}>この置き手紙を削除する</button>
                      ))}
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {(phase === 'intro' || phase === 'starting') && (
            <div style={styles.intro} data-ui>
              <p style={styles.introTitle}>この場所の結び所を、目の前に</p>
              <p style={styles.introBody}>
                カメラに映る風景を、紅葉の絵のような色と光に描きかえます。頭上に張った赤い糸に、{placeName}の置き手紙が結ばれています。結びを解いて読んだり、書いた手紙を結んだりできます。
              </p>
              {xrSupported && <p style={styles.introNote}>この端末では床を検出して、その場の頭上に糸を張れます。</p>}
              <p style={styles.introNote}>糸はスマホの方位に合わせて張るので、結んだ手紙はこの場所に来た人みんなに同じ方角で見えます。</p>
              <p style={styles.introNote}>カメラの映像は画面に表示するだけで、保存も送信もしません。歩きながら使わず、周りに気をつけてください。</p>
              <button type="button" style={styles.start} disabled={phase === 'starting'} onClick={() => void start()}>
                {phase === 'starting' ? '準備しています…' : 'はじめる'}
              </button>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}

const keyframes = `
@keyframes lens-toast { 0% { opacity: 0; transform: translate(-50%, -8px); } 12% { opacity: 1; transform: translate(-50%, 0); }
  80% { opacity: 1; } 100% { opacity: 0; } }
`;

// The lens's own text and controls follow the rest of the app (its typeface, rose buttons, rounded cards);
// only the letters themselves keep the brushed, omikuji-like paper.
const sans = '-apple-system, BlinkMacSystemFont, "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans JP", system-ui, sans-serif';

const button: CSSProperties = {
  minHeight: 46, padding: '0 20px', borderRadius: 14, fontFamily: sans, fontSize: 15, fontWeight: 700, cursor: 'pointer',
};

const styles: Record<string, CSSProperties> = {
  root: {
    position: 'fixed', inset: 0, zIndex: 1000, overflow: 'clip', background: '#1E1410', userSelect: 'none',
    fontFamily: sans, color: color.white,
  },
  video: { position: 'absolute', width: 1, height: 1, opacity: 0, pointerEvents: 'none' },
  stage: { position: 'absolute', inset: 0, touchAction: 'none' },
  overlay: { position: 'absolute', inset: 0, pointerEvents: 'none' },
  top: {
    position: 'absolute', top: 0, left: 0, right: 0, display: 'flex', alignItems: 'center', gap: 10, pointerEvents: 'auto',
    padding: 'max(14px, env(safe-area-inset-top)) 16px 18px', background: 'linear-gradient(180deg, rgba(30,14,10,0.6), rgba(30,14,10,0))',
  },
  close: {
    width: 40, height: 40, borderRadius: 20, border: '1px solid rgba(255,255,255,0.45)', background: 'rgba(30,14,10,0.35)',
    color: color.white, fontSize: 24, lineHeight: '36px', cursor: 'pointer',
  },
  badge: { padding: '3px 9px', borderRadius: 10, background: color.rose, fontSize: 11, fontWeight: 800, letterSpacing: 0.5 },
  title: { fontSize: 16, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', textShadow: '0 1px 6px rgba(0,0,0,0.5)' },
  toast: {
    position: 'absolute', top: 84, left: '50%', padding: '10px 20px', borderRadius: 20, background: color.paper,
    color: color.deep, fontSize: 15, fontWeight: 700, boxShadow: '0 10px 30px rgba(0,0,0,0.3)',
    animation: 'lens-toast 2.4s ease forwards',
  },
  hints: {
    position: 'absolute', top: '46%', left: 14, right: 14, display: 'flex', justifyContent: 'space-between',
    fontSize: 13, fontWeight: 700, textShadow: '0 1px 6px rgba(0,0,0,0.7)',
  },
  bottom: {
    position: 'absolute', left: 0, right: 0, bottom: 0, display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center', pointerEvents: 'auto',
    padding: '28px 16px max(18px, env(safe-area-inset-bottom))', background: 'linear-gradient(0deg, rgba(30,14,10,0.7), rgba(30,14,10,0))',
  },
  guide: { margin: 0, fontSize: 14, lineHeight: 1.7, textAlign: 'center', textShadow: '0 1px 6px rgba(0,0,0,0.6)', maxWidth: 420 },
  row: { display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' },
  primary: { ...button, border: `1px solid ${color.rose}`, background: color.rose, color: color.white },
  secondary: { ...button, border: '1px solid rgba(255,255,255,0.6)', background: 'rgba(30,14,10,0.4)', color: color.white, backdropFilter: 'blur(6px)' },
  secondarySmall: { ...button, minHeight: 36, padding: '0 14px', fontSize: 14, border: `1px solid ${color.line}`, background: color.white, color: color.deep },
  chip: {
    padding: '7px 16px', borderRadius: 20, border: '1px solid rgba(255,255,255,0.45)', background: 'rgba(30,14,10,0.35)',
    color: color.white, fontFamily: sans, fontSize: 13, fontWeight: 700, cursor: 'pointer', backdropFilter: 'blur(6px)',
  },
  chipOn: { background: color.paper, color: color.deep, border: `1px solid ${color.paper}` },
  sheetVeil: {
    position: 'absolute', inset: 0, display: 'flex', alignItems: 'flex-end', justifyContent: 'center', pointerEvents: 'auto',
    background: 'rgba(20, 10, 6, 0.45)', padding: '0 12px max(12px, env(safe-area-inset-bottom))',
  },
  slip: {
    width: '100%', maxWidth: 440, marginBottom: 'auto', marginTop: 76, padding: 18, borderRadius: 21, background: color.white,
    color: color.ink, border: `1px solid ${color.line}`, boxShadow: '0 24px 60px rgba(0,0,0,0.35)',
    display: 'flex', flexDirection: 'column', gap: 12,
  },
  slipTitle: { margin: 0, fontSize: 17, fontWeight: 700 },
  textarea: {
    minHeight: 140, padding: 12, borderRadius: 13, border: `1px solid ${color.line}`, background: color.paper, color: color.ink,
    fontFamily: sans, fontSize: 16, lineHeight: 1.7, resize: 'none', userSelect: 'text',
  },
  slipNote: { margin: 0, fontSize: 12, lineHeight: 1.7, color: color.secondary },
  error: { margin: 0, fontSize: 13, lineHeight: 1.6, color: color.rose },
  sheet: {
    width: '100%', maxWidth: 480, maxHeight: '82%', display: 'flex', flexDirection: 'column', borderRadius: '24px 24px 16px 16px',
    background: color.background, color: color.ink, boxShadow: '0 -10px 40px rgba(0,0,0,0.35)', overflow: 'hidden',
  },
  sheetHead: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '16px 18px', borderBottom: `1px solid ${color.line}` },
  sheetTitle: { fontSize: 16, fontWeight: 700 },
  sheetList: { overflowY: 'auto', padding: 14, display: 'flex', flexDirection: 'column', gap: 14, userSelect: 'text' },
  // The letter itself stays a washi slip with vermilion lines, in a brushed typeface.
  paper: {
    padding: '14px 16px', borderRadius: 4, background: ink.washi, color: ink.sumi, fontFamily: minchoStack,
    boxShadow: `inset 0 0 0 2px ${ink.shu}, inset 0 0 0 5px ${ink.washi}, inset 0 0 0 6px ${ink.shu}`,
  },
  paperHead: { display: 'flex', alignItems: 'center', justifyContent: 'space-between' },
  paperNumber: { fontSize: 13, color: ink.shu, minWidth: 64 },
  paperTitle: { fontSize: 17, fontWeight: 700, letterSpacing: 2 },
  seal: {
    width: 28, height: 28, border: `2px solid ${ink.shu}`, borderRadius: 3, color: ink.shu, fontWeight: 700, fontSize: 15,
    display: 'flex', alignItems: 'center', justifyContent: 'center', transform: 'rotate(-7deg)', marginLeft: 36,
  },
  paperFrom: { margin: '10px 0 0', fontSize: 15, fontWeight: 700, display: 'flex', justifyContent: 'space-between' },
  paperDate: { fontWeight: 400, fontSize: 13, color: color.secondary },
  paperText: { margin: '8px 0', fontSize: 16, lineHeight: 1.85, whiteSpace: 'pre-wrap' },
  repliesTitle: { margin: '4px 0 0', fontSize: 14, fontWeight: 700 },
  reply: { padding: '12px 14px', borderRadius: 13, background: color.white, border: `1px solid ${color.line}` },
  replyBox: { display: 'flex', flexDirection: 'column', gap: 8 },
  confirm: { display: 'flex', flexDirection: 'column', gap: 8, padding: 14, borderRadius: 13, background: color.soft, border: `1px solid ${color.line}` },
  danger: { ...button, border: `1px solid ${color.rose}`, background: color.rose, color: color.white },
  deleteLink: {
    alignSelf: 'flex-start', border: 'none', background: 'transparent', padding: '6px 0', color: color.secondary, fontFamily: sans,
    fontSize: 13, textDecoration: 'underline', cursor: 'pointer',
  },
  link: {
    border: 'none', background: 'transparent', padding: '4px 0', color: color.rose, fontFamily: sans, fontSize: 14,
    fontWeight: 700, cursor: 'pointer',
  },
  intro: {
    position: 'absolute', left: 20, right: 20, top: '50%', transform: 'translateY(-50%)', maxWidth: 420, margin: '0 auto', pointerEvents: 'auto',
    padding: 22, borderRadius: 21, background: color.white, color: color.ink, border: `1px solid ${color.line}`,
    display: 'flex', flexDirection: 'column', gap: 12, boxShadow: '0 24px 60px rgba(20, 8, 14, 0.4)',
  },
  introTitle: { margin: 0, fontSize: 19, fontWeight: 800 },
  introBody: { margin: 0, fontSize: 14, lineHeight: 1.7, color: color.secondary },
  introNote: { margin: 0, fontSize: 12, lineHeight: 1.7, color: color.secondary },
  start: { ...button, marginTop: 4, minHeight: 50, border: 'none', background: color.rose, color: color.white, fontSize: 16 },
};
