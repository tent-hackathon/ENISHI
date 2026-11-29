/**
 * L3 — GEB
 * Input: デモ用の見本、手紙を解く・結ぶ操作、利用者が選んだ場合のみカメラと方位。
 * Output: 図書館の立体風景、開いた手紙、糸に結んだ本文と位置の親ページへの通知。
 * Pos: [L2](L2.md) 単独体験デモの Web 専用 AR 画面。
 * Effects/Dependencies: LetterLensScene を使用し、同一オリジンの親へ postMessage を送る。手紙はメモリ内で扱う。
 */
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { LETTER_LIMIT, type Letter } from '../shared/contracts';
import { LensScene } from './LetterLensScene';

const sample: Letter = {
  id: 'demo-sample', userId: 'natsu', nickname: 'なつ', placeId: 'library', placeName: '附属図書館',
  content: '窓ぎわの席で、本を一冊読みきりました。',
  createdAt: '2026-11-28T00:01:00Z', expiresAt: '2026-12-05T00:01:00Z',
  expired: false, replyCount: 0, arSlot: null,
};

type LensMessage =
  | { type: 'ready' | 'fallback' | 'close' }
  | { type: 'tied'; text: string; slot: number | null };

function notify(message: LensMessage) {
  if (window.parent !== window) window.parent.postMessage({ source: 'enishi-demo-lens', ...message }, window.location.origin);
}

export default function DemoLetterLens() {
  const stage = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const renderer = useRef<LensScene | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const pointer = useRef<{ x: number; y: number; downX: number; downY: number; drag: boolean } | null>(null);
  const sensorEvents = useRef<AbortController | null>(null);
  const [panel, setPanel] = useState<'scene' | 'read' | 'write' | 'done'>('scene');
  const busy = useRef(false);
  const [animating, setAnimating] = useState(false);
  const [draft, setDraft] = useState('今日も窓ぎわの席が空いていた。');
  const [camera, setCamera] = useState<'off' | 'pending' | 'on' | 'unavailable'>('off');
  const cameraRequested = new URLSearchParams(window.location.search).get('camera') === '1';

  useEffect(() => {
    const host = stage.current;
    if (!host) return;
    let scene: LensScene;
    function stop() {
      sensorEvents.current?.abort();
      sensorEvents.current = null;
      stream.current?.getTracks().forEach(track => track.stop());
      stream.current = null;
      if (video.current) video.current.srcObject = null;
      if (renderer.current === scene && scene) {
        renderer.current = null;
        void scene.dispose();
      }
    }
    function fallback() {
      stop();
      notify({ type: 'fallback' });
    }
    try {
      scene = new LensScene(host, {
        onKnot: () => {}, onPlaced: () => {}, onFloor: () => {}, onHints: () => {}, onXrEnd: () => {},
      });
      renderer.current = scene;
      scene.setLetters([sample]);
      scene.start(null);
      notify({ type: 'ready' });
    } catch {
      fallback();
      return;
    }
    host.addEventListener('webglcontextlost', fallback, true);
    window.addEventListener('pagehide', stop);
    return () => {
      host.removeEventListener('webglcontextlost', fallback, true);
      window.removeEventListener('pagehide', stop);
      stop();
    };
  }, []);

  async function enableCamera() {
    const scene = renderer.current;
    const player = video.current;
    if (!scene || !player || camera !== 'off') return;
    setCamera('pending');
    try {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) throw new Error('No camera');
      const orientation = globalThis.DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> } | undefined;
      // iOS requires the sensor request during the tap; never request it in the scenery path.
      const permission = orientation?.requestPermission?.().catch(() => 'denied') ?? Promise.resolve('granted');
      const media = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      if (renderer.current !== scene) { media.getTracks().forEach(track => track.stop()); return; }
      stream.current = media;
      player.srcObject = media;
      await player.play();
      if (renderer.current !== scene) return;
      scene.start(player);
      setCamera('on');
      if (await permission === 'granted' && renderer.current === scene) {
        const events = new AbortController();
        sensorEvents.current = events;
        window.addEventListener('deviceorientation', event => {
          if (event.alpha === null || event.beta === null) return;
          scene.setOrientation(event.alpha, event.beta, event.gamma ?? 0, window.screen.orientation?.angle ?? 0);
          const compass = (event as DeviceOrientationEvent & { webkitCompassHeading?: number }).webkitCompassHeading;
          if (typeof compass === 'number' && compass >= 0) scene.setCompass(360 - compass);
        }, { signal: events.signal });
        window.addEventListener('deviceorientationabsolute', ((event: DeviceOrientationEvent) => {
          if (event.absolute && event.alpha !== null) scene.setCompass(event.alpha);
        }) as EventListener, { signal: events.signal });
      }
    } catch {
      if (renderer.current !== scene) return;
      stream.current?.getTracks().forEach(track => track.stop());
      stream.current = null;
      player.srcObject = null;
      setCamera('unavailable');
    }
  }

  async function animate(operation: (scene: LensScene) => Promise<void>, complete: () => void) {
    const scene = renderer.current;
    if (!scene || busy.current) return;
    busy.current = true;
    setAnimating(true);
    try {
      await operation(scene);
      if (renderer.current === scene) complete();
    } catch {
      if (renderer.current === scene) notify({ type: 'fallback' });
    } finally {
      busy.current = false;
      if (renderer.current === scene) setAnimating(false);
    }
  }

  function readSample() {
    if (panel === 'scene') void animate(scene => scene.untie(sample.id), () => setPanel('read'));
  }

  function write() {
    if (panel === 'read') void animate(scene => scene.retie(), () => setPanel('write'));
    else setPanel('write');
  }

  function tie() {
    const text = draft.trim();
    if (!text || Array.from(text).length > LETTER_LIMIT) return;
    let slot: number | null = null;
    void animate(async scene => {
      slot = scene.slotInView();
      const letter: Letter = {
        ...sample, id: 'demo-aoi', userId: 'aoi', nickname: 'あおい', createdAt: '2026-11-28T00:10:00Z',
        content: text, arSlot: slot,
      };
      setPanel('scene');
      await scene.tie(letter, [sample, letter], sample.placeName, slot);
    }, () => {
      setPanel('done');
      notify({ type: 'tied', text, slot });
    });
  }

  function startDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (panel !== 'scene' || busy.current) return;
    pointer.current = { x: event.clientX, y: event.clientY, downX: event.clientX, downY: event.clientY, drag: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function move(event: ReactPointerEvent<HTMLDivElement>) {
    const p = pointer.current;
    if (!p) return;
    if (Math.hypot(event.clientX - p.downX, event.clientY - p.downY) > 7) p.drag = true;
    if (p.drag) renderer.current?.turn(event.clientX - p.x, event.clientY - p.y);
    p.x = event.clientX;
    p.y = event.clientY;
  }
  function release(event: ReactPointerEvent<HTMLDivElement>) {
    const p = pointer.current;
    pointer.current = null;
    if (p && !p.drag && renderer.current?.pick(event.clientX, event.clientY) === sample.id) readSample();
  }

  return <main className="demo-lens">
    <style>{css}</style>
    <video ref={video} muted playsInline aria-hidden="true" />
    <div ref={stage} className="stage" onPointerDown={startDrag} onPointerMove={move} onPointerUp={release}
      onPointerCancel={() => { pointer.current = null; }} />
    <header><span>附属図書館の結び所</span><button onClick={() => notify({ type: 'close' })}>閉じる</button></header>
    <div className="controls">
      {animating ? <p role="status">紙が動いています…</p> : panel === 'write' ? <form onSubmit={event => { event.preventDefault(); tie(); }}>
        <label htmlFor="demo-ar-note">あおいの置き手紙</label>
        <textarea id="demo-ar-note" autoComplete="off" value={draft} maxLength={LETTER_LIMIT} onChange={event => setDraft(event.target.value)} />
        <button className="primary" disabled={!draft.trim()}>赤い糸に結ぶ</button>
      </form> : panel === 'read' ? <>
        <p>なつの置き手紙「{sample.content}」</p>
        <button className="primary" onClick={write}>自分も一通結ぶ</button>
      </> : panel === 'done' ? <p role="status">赤い糸に結びました。</p> : <>
        <p>紙の結びを押すと、手元で開きます。</p>
        <div className="buttons">
          <button onClick={readSample}>見本の結びを解く</button>
          <button className="primary" onClick={write}>書いて結ぶ</button>
          {cameraRequested && camera === 'off' && <button onClick={() => void enableCamera()}>カメラを使う</button>}
        </div>
        {camera === 'pending' && <p role="status">カメラの許可を待っています。</p>}
        {camera === 'unavailable' && <p role="status">カメラを利用できないため、仮の風景で体験できます。</p>}
      </>}
    </div>
  </main>;
}

const css = `
.demo-lens{position:fixed;inset:0;overflow:hidden;background:#352c25;color:#fffcf1;font:1rem/1.5 system-ui,sans-serif}
.demo-lens .stage{position:absolute;inset:0;touch-action:none}
.demo-lens video{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}
.demo-lens header,.demo-lens .controls{position:absolute;left:0;right:0;padding:.7rem 1rem;box-sizing:border-box}
.demo-lens header{top:0;display:flex;justify-content:space-between;align-items:center;gap:.5rem;background:linear-gradient(#1e110fea,transparent);font-weight:700}
.demo-lens button{font:inherit;min-height:42px;border:1px solid #eee4d3;border-radius:.5rem;background:#fffbf3;color:#642a32;padding:.45rem .8rem;cursor:pointer}
.demo-lens button:focus-visible,.demo-lens textarea:focus-visible{outline:3px solid #ffbf59;outline-offset:2px}
.demo-lens button.primary{background:#942f43;color:white;border-color:#a84e60}
.demo-lens button:disabled{opacity:.65;cursor:default}
.demo-lens .controls{bottom:0;text-align:center;background:linear-gradient(transparent,#271615ed 30%);padding-top:1.2rem;max-height:85%;overflow:auto}
.demo-lens p{margin:.3rem 0}.demo-lens .buttons{display:flex;gap:.4rem;justify-content:center;flex-wrap:wrap}
.demo-lens form{display:grid;gap:.4rem;max-width:28rem;margin:auto;text-align:left}
.demo-lens textarea{resize:vertical;box-sizing:border-box;border:1px solid #c39781;border-radius:.4rem;background:#fff8e7;color:#341e1a;padding:.5rem;width:100%;font:inherit}
`;
