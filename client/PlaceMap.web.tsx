/**
 * L3 — GEB
 * Input: 公開地点、選択中・滞在中の地点、登録候補の位置・半径、地点選択操作。
 * Output: Web 専用の Leaflet 地図、既存地点と登録候補の表示、選択した座標。
 * Pos: [L2](L2.md) チェックイン画面の地図表示。
 * Effects/Dependencies: Leaflet を使い、OpenStreetMap のタイルを取得する。現在地の取得・チェックインは親画面が担当する。
 */
/// <reference types="expo/types" />

import * as L from 'leaflet';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { PlaceMapProps } from './PlaceMap.types';
import 'leaflet/dist/leaflet.css';
import './PlaceMap.css';

interface MapPlace {
  marker: L.Marker;
  circle: L.Circle;
}

export default function PlaceMap({ places, selectedId, activeId, disabled, palette, onSelect, onPick, draft, focusPoint, onCenterChange }: PlaceMapProps) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const tiles = useRef<L.TileLayer | null>(null);
  const points = useRef(new Map<string, MapPlace>());
  const lastView = useRef<{ center: L.LatLng; zoom: number } | null>(null);
  const selectionCenter = useRef<L.LatLng | null>(null);
  const picking = !!onPick;
  // Expo DOM sends a fresh array for each native prop update. Keep the view while editing the form.
  const placesKey = useMemo(() => JSON.stringify(places), [places]);
  const controls = useRef({ disabled, activeId, selectedId, onSelect, onPick, draft, places, onCenterChange, focusPoint });
  controls.current = { disabled, activeId, selectedId, onSelect, onPick, draft, places, onCenterChange, focusPoint };
  const [tileError, setTileError] = useState(false);

  useEffect(() => {
    if (!container.current) return;
    const instance = L.map(container.current, {
      zoomControl: false,
      scrollWheelZoom: false,
      fadeAnimation: false,
      attributionControl: true,
      minZoom: 0,
      maxZoom: 19,
    });
    map.current = instance;
    instance.on('movestart', () => { selectionCenter.current = null; });
    instance.on('moveend', () => {
      const center = (selectionCenter.current ?? instance.getCenter()).wrap();
      controls.current.onCenterChange?.(center.lat, center.lng);
    });
    if (picking) {
      const pick = (event: L.LeafletMouseEvent) => {
        const current = controls.current;
        if (current.disabled) return;
        const { lat, lng } = event.latlng.wrap();
        void current.onPick?.(lat, lng);
      };
      instance.on('click', pick);
      instance.on('contextmenu', pick);
    }
    const layer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
    });
    tiles.current = layer;
    layer.on('tileerror', () => setTileError(true));
    layer.addTo(instance);
    L.control.zoom({ position: 'bottomright', zoomInTitle: '地図を拡大', zoomOutTitle: '地図を縮小' }).addTo(instance);

    const bounds = L.latLngBounds([]);
    for (const place of controls.current.places) {
      const center: L.LatLngTuple = [place.latitude, place.longitude];
      const circle = L.circle(center, { radius: place.radiusMeters, weight: 1.5, interactive: false }).addTo(instance);
      bounds.extend(L.latLng(center).toBounds(place.radiusMeters * 2));
      const marker = L.marker(center, {
        title: place.name,
        alt: place.name,
        keyboard: !picking,
        interactive: !picking,
        icon: L.divIcon({
          className: 'enishi-map-marker',
          html: '<span class="enishi-map-pin"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg></span>',
          iconSize: [44, 48],
          iconAnchor: [22, 44],
          tooltipAnchor: [0, -42],
        }),
      }).addTo(instance);
      const label = document.createElement('span');
      label.textContent = place.name;
      marker.bindTooltip(label, { direction: 'top', className: 'enishi-map-label' });
      marker.on('click', () => {
        const current = controls.current;
        if (!current.disabled && !current.activeId) void current.onSelect?.(place.id);
      });
      points.current.set(place.id, { marker, circle });
    }
    if (lastView.current) instance.setView(lastView.current.center, lastView.current.zoom, { animate: false });
    else if (bounds.isValid()) instance.fitBounds(bounds, { padding: [40, 48], maxZoom: 17, animate: false });
    else instance.setView([35.050063, 135.783589], 16);
    const observer = new ResizeObserver(() => {
      instance.invalidateSize({ animate: false });
      const current = controls.current;
      if (bounds.isValid() && !current.draft && !current.focusPoint && !current.selectedId && !current.activeId) {
        instance.fitBounds(bounds, { padding: [40, 48], maxZoom: 17, animate: false });
      }
    });
    observer.observe(container.current);
    return () => {
      observer.disconnect();
      lastView.current = { center: instance.getCenter(), zoom: instance.getZoom() };
      points.current.clear();
      instance.remove();
      map.current = null;
      tiles.current = null;
    };
  }, [placesKey, picking]);

  useEffect(() => {
    if (focusPoint && !selectedId && !activeId && !picking) {
      map.current?.setView([focusPoint.latitude, focusPoint.longitude], 15, { animate: false });
    }
  }, [placesKey, picking, focusPoint?.latitude, focusPoint?.longitude, selectedId, activeId]);

  useEffect(() => {
    for (const [id, point] of points.current) {
      const selected = id === (activeId ?? selectedId);
      const tint = activeId === id ? palette.sage : palette.rose;
      point.circle.setStyle({ color: tint, fillColor: tint, fillOpacity: selected ? 0.16 : 0.05, weight: selected ? 2 : 1 });
      point.marker.setZIndexOffset(selected ? 500 : 0);
      const element = point.marker.getElement();
      element?.classList.toggle('is-selected', selected);
      element?.classList.toggle('is-active', activeId === id);
      element?.setAttribute('aria-pressed', String(selected));
      element?.setAttribute('aria-disabled', String(disabled || activeId !== null));
      if (selected) point.marker.openTooltip();
      else point.marker.closeTooltip();
    }
    const selected = controls.current.places.find(place => place.id === (activeId ?? selectedId));
    if (selected && map.current) {
      const instance = map.current;
      const current = instance.getZoom();
      const zoom = current < 14 ? 16 : current;
      const center = L.latLng(selected.latitude, selected.longitude);
      // 選んだ地点へは動きで移る。表示範囲外や拡大率が変わるときは flyTo、近くなら平行移動にする。
      const size = instance.getSize();
      const still = !size.x || !size.y || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (still) instance.setView(center, zoom, { animate: false });
      else if (zoom === current && instance.getBounds().contains(center)) instance.panTo(center, { animate: true, duration: 0.45 });
      else instance.flyTo(center, zoom, { duration: 0.8 });
      // Starting a new movement can finish the previous pan synchronously. Publish the new target last.
      selectionCenter.current = center;
      controls.current.onCenterChange?.(center.lat, center.lng);
    }
  }, [placesKey, picking, selectedId, activeId, disabled, palette.sage, palette.rose]);

  const { latitude, longitude, radiusMeters } = draft ?? {};
  useEffect(() => {
    const instance = map.current;
    if (!instance || latitude === undefined || longitude === undefined || radiusMeters === undefined) return;
    const center: L.LatLngTuple = [latitude, longitude];
    const preview = L.layerGroup([
      L.circle(center, { radius: radiusMeters, color: palette.deep, dashArray: '5 4', fillOpacity: 0.12, interactive: false }),
      L.circleMarker(center, { radius: 7, color: '#fff', fillColor: palette.deep, fillOpacity: 1, interactive: false }),
    ]).addTo(instance);
    if (!instance.getBounds().contains(center) || instance.getZoom() < 14) {
      instance.setView(center, Math.max(16, instance.getZoom()), { animate: false });
    }
    return () => { preview.remove(); };
  }, [placesKey, picking, latitude, longitude, radiusMeters, palette.deep]);

  const variables = Object.fromEntries(Object.entries(palette).map(([key, value]) => [`--map-${key}`, value])) as CSSProperties;

  function showAll() {
    if (!map.current) return;
    const bounds = L.latLngBounds([]);
    for (const point of points.current.values()) bounds.extend(point.circle.getBounds());
    if (draft) bounds.extend(L.latLng(draft.latitude, draft.longitude).toBounds(draft.radiusMeters * 2));
    if (bounds.isValid()) map.current.fitBounds(bounds, { padding: [40, 48], maxZoom: 17, animate: false });
  }

  return (
    <section className={`enishi-map${picking ? ' is-picking' : ''}`} style={variables} aria-label={picking ? 'スポット登録用の地図' : 'チェックイン地点の地図'}>
      <div ref={container} className="enishi-map-canvas" aria-label={picking ? '地図上で登録する位置を選べます。' : '地図。ピンまたは下の一覧から場所を選べます。'} />
      <div className="enishi-map-toolbar">
        <span className="enishi-map-campus">{picking ? '登録する位置' : 'チェックイン地点'}</span>
        <button type="button" className="enishi-map-overview" onClick={showAll}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/></svg>
          全体を表示
        </button>
      </div>
      {tileError && (
        <div className="enishi-map-error" role="status">
          <span>{picking ? '地図を読み込めません。緯度・経度を直接入力できます。' : '地図を読み込めません。下の一覧からも場所を選べます。'}</span>
          <button type="button" onClick={() => { setTileError(false); tiles.current?.redraw(); }}>再読み込み</button>
        </div>
      )}
    </section>
  );
}
