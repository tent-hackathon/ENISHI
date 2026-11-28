/**
 * L3 — GEB
 * Input: 公開地点、選択中・滞在中の地点、登録候補の位置・半径、地点選択操作。
 * Output: Web 用 Google Maps、既存地点と登録候補の表示、選択した座標。
 * Pos: [L2](L2.md) チェックイン画面の地図表示。
 * Effects/Dependencies: Google Maps JavaScript API と Advanced Marker を使う。キーは Web ビルドに設定し、現在地の取得・チェックインは親画面が担当する。
 */
/// <reference types="expo/types" />

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { googleMapsConfigured, loadGoogleMaps, subscribeToGoogleMapsAuthFailure } from './googleMaps.web';
import type { PlaceMapProps } from './PlaceMap.types';
import './PlaceMap.css';

type MapState = 'loading' | 'ready' | 'missing-key' | 'error' | 'auth-error';
const fallback = { lat: 35.050063, lng: 135.783589 };
const padding = { top: 80, right: 44, bottom: 48, left: 44 };
const position = (point: { latitude: number; longitude: number }) => ({ lat: point.latitude, lng: point.longitude });

export default function PlaceMap({ places, selectedId, activeId, disabled, palette, onSelect, onPick, draft, focusPoint, onCenterChange }: PlaceMapProps) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<google.maps.Map | null>(null);
  const circles = useRef<google.maps.Circle[]>([]);
  const controls = useRef({ disabled, activeId, onSelect, onPick, draft, places, focusPoint, onCenterChange });
  controls.current = { disabled, activeId, onSelect, onPick, draft, places, focusPoint, onCenterChange };
  const [state, setState] = useState<MapState>(googleMapsConfigured ? 'loading' : 'missing-key');
  const [attempt, setAttempt] = useState(0);
  const [ready, setReady] = useState(false);
  const focusedId = activeId ?? selectedId;
  const picking = !!onPick;
  const placesKey = JSON.stringify(places);

  function showAll() {
    const instance = map.current;
    if (!instance) return;
    const bounds = new google.maps.LatLngBounds();
    for (const circle of circles.current) {
      const area = circle.getBounds();
      if (area) bounds.union(area);
    }
    if (!bounds.isEmpty()) instance.fitBounds(bounds, padding);
  }

  useEffect(() => {
    if (!googleMapsConfigured || !container.current) return;
    let disposed = false;
    let instance: google.maps.Map | undefined;
    let observer: ResizeObserver | undefined;
    let authFailed = false;
    setReady(false);
    setState('loading');
    const timer = window.setTimeout(() => { if (!authFailed) setState('error'); }, 20_000);
    const unsubscribe = subscribeToGoogleMapsAuthFailure(() => {
      authFailed = true;
      window.clearTimeout(timer);
      setState('auth-error');
    });
    void loadGoogleMaps().then(([{ Map }]) => {
      if (disposed || authFailed || !container.current) return;
      const current = controls.current;
      const first = current.draft ?? current.focusPoint ?? current.places[0];
      instance = new Map(container.current, {
        center: first ? position(first) : fallback,
        zoom: 16,
        // Google's demo map ID supports Advanced Markers for the hackathon.
        // Set an own JavaScript map ID for production (see README).
        mapId: process.env.EXPO_PUBLIC_GOOGLE_MAPS_MAP_ID?.trim() || 'DEMO_MAP_ID',
        disableDefaultUI: true,
        zoomControl: true,
        zoomControlOptions: { position: google.maps.ControlPosition.RIGHT_BOTTOM },
        gestureHandling: 'cooperative',
        clickableIcons: false,
        keyboardShortcuts: true,
        minZoom: 2,
        maxZoom: 20,
        tilt: 0,
        heading: 0,
        renderingType: google.maps.RenderingType.RASTER,
      });
      map.current = instance;
      instance.addListener('click', (event: google.maps.MapMouseEvent) => {
        const latest = controls.current;
        if (event.latLng && !latest.disabled && !latest.activeId) {
          void latest.onPick?.(event.latLng.lat(), event.latLng.lng());
        }
      });
      instance.addListener('idle', () => {
        if (!disposed && !authFailed) {
          window.clearTimeout(timer);
          setState('ready');
          const center = instance?.getCenter();
          if (center) controls.current.onCenterChange?.(center.lat(), center.lng());
        }
      });
      observer = new ResizeObserver(() => {
        if (instance) google.maps.event.trigger(instance, 'resize');
      });
      observer.observe(container.current);
      setReady(true);
    }).catch(() => {
      window.clearTimeout(timer);
      if (!disposed && !authFailed) setState('error');
    });
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      unsubscribe();
      observer?.disconnect();
      if (instance) google.maps.event.clearInstanceListeners(instance);
      map.current = null;
      container.current?.replaceChildren();
    };
  }, [attempt]);

  useEffect(() => {
    const instance = map.current;
    if (!ready || !instance) return;
    const markers: google.maps.marker.AdvancedMarkerElement[] = [];
    const layers: google.maps.Circle[] = [];
    const locked = disabled || activeId !== null;
    const addPoint = (point: { latitude: number; longitude: number; radiusMeters: number }, name: string, selected: boolean, active: boolean, id?: string) => {
      const tint = active ? palette.sage : selected ? palette.deep : palette.rose;
      const circle = new google.maps.Circle({
        map: instance, center: position(point), radius: point.radiusMeters,
        strokeColor: tint, strokeWeight: selected ? 2 : 1, strokeOpacity: 1,
        fillColor: tint, fillOpacity: selected ? 0.16 : 0.05, clickable: false,
      });
      layers.push(circle);
      const content = document.createElement('div');
      content.className = `enishi-map-marker${selected ? ' is-selected' : ''}${active ? ' is-active' : ''}`;
      // Only static icon markup is inserted; names are assigned as text.
      content.innerHTML = '<span class="enishi-map-pin"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg></span>';
      if (selected) {
        const label = document.createElement('span');
        label.className = 'enishi-map-label';
        label.textContent = name;
        content.append(label);
      }
      const marker = new google.maps.marker.AdvancedMarkerElement({
        map: instance, position: position(point), title: name,
        gmpClickable: !!id && !picking && !locked,
        zIndex: selected ? 2 : 1,
      });
      marker.append(content);
      marker.setAttribute('aria-pressed', String(selected));
      marker.setAttribute('aria-disabled', String(locked || picking));
      if (id && !picking) marker.addListener('click', () => {
        const current = controls.current;
        if (!current.disabled && !current.activeId) void current.onSelect?.(id);
      });
      markers.push(marker);
    };
    for (const place of controls.current.places) addPoint(place, place.name, place.id === focusedId, place.id === activeId, place.id);
    if (draft) addPoint(draft, '登録する位置', true, false);
    circles.current = layers;
    return () => {
      for (const marker of markers) {
        google.maps.event.clearInstanceListeners(marker);
        marker.map = null;
      }
      for (const circle of layers) circle.setMap(null);
      circles.current = [];
    };
  }, [ready, attempt, placesKey, focusedId, activeId, disabled, picking, palette, draft?.latitude, draft?.longitude, draft?.radiusMeters]);

  useEffect(() => {
    const instance = map.current;
    if (!ready || !instance) return;
    const selected = draft ?? places.find(place => place.id === focusedId) ?? focusPoint;
    if (selected) {
      instance.setCenter(position(selected));
      if (!focusedId && !draft) instance.setZoom(15);
      else if ((instance.getZoom() ?? 0) < 16) instance.setZoom(17);
    } else showAll();
  }, [ready, attempt, placesKey, focusedId, draft?.latitude, draft?.longitude, focusPoint?.latitude, focusPoint?.longitude]);

  const variables = Object.fromEntries(Object.entries(palette).map(([key, value]) => [`--map-${key}`, value])) as CSSProperties;
  const messages = {
    loading: '地図を読み込んでいます…',
    'missing-key': '地図の準備ができていません。',
    error: '地図を読み込めませんでした。',
    'auth-error': '地図を表示できません。管理者に地図の設定確認を依頼してください。',
  };

  return (
    <section className={`enishi-map${picking ? ' is-picking' : ''}`} style={variables} aria-label={picking ? 'スポット登録用の地図' : 'チェックイン地点の地図'}>
      <div ref={container} className="enishi-map-canvas" aria-label={picking ? '地図上で登録する位置を選べます。' : '地図。ピンまたは下の一覧から場所を選べます。'} />
      <div className="enishi-map-toolbar">
        <span className="enishi-map-campus">{picking ? '登録する位置' : 'チェックイン地点'}</span>
        <button type="button" className="enishi-map-overview" disabled={!ready || state !== 'ready'} onClick={showAll}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/></svg>
          全体を表示
        </button>
      </div>
      {state !== 'ready' && (
        <div className="enishi-map-error" role="status">
          <span>{messages[state]}{state !== 'loading' && (picking ? ' 緯度・経度を直接入力できます。' : ' 下の一覧から場所を選べます。')}</span>
          {state === 'error' && <button type="button" onClick={() => setAttempt(value => value + 1)}>再読み込み</button>}
        </div>
      )}
    </section>
  );
}
