/**
 * L3 — GEB
 * Input: 公開地点、選択中・滞在中の地点、既存 UI の色、地点選択操作。
 * Output: Web と Expo アプリで共用する Leaflet の地図、地点ピンと判定半径。
 * Pos: [L2](L2.md) チェックイン画面の地図表示。
 * Effects/Dependencies: Leaflet と Expo DOM を使い、OpenStreetMap のタイルを取得する。現在地の取得・チェックインは親画面が担当する。
 */
/// <reference types="expo/types" />
'use dom';

import type { DOMProps } from 'expo/dom';
import * as L from 'leaflet';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Place } from '../shared/contracts';
import type { color } from './ui';
import 'leaflet/dist/leaflet.css';
import './PlaceMap.css';

type Palette = Pick<typeof color, 'rose' | 'deep' | 'paper' | 'line' | 'soft' | 'secondary' | 'ink' | 'sage'>;

interface PlaceMapProps {
  places: Place[];
  selectedId: string | null;
  activeId: string | null;
  disabled: boolean;
  palette: Palette;
  onSelect: (id: string) => Promise<void>;
  dom?: DOMProps;
}

interface MapPlace {
  marker: L.Marker;
  circle: L.Circle;
}

export default function PlaceMap({ places, selectedId, activeId, disabled, palette, onSelect }: PlaceMapProps) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const tiles = useRef<L.TileLayer | null>(null);
  const points = useRef(new Map<string, MapPlace>());
  const controls = useRef({ disabled, activeId, selectedId, onSelect });
  controls.current = { disabled, activeId, selectedId, onSelect };
  const [tileError, setTileError] = useState(false);

  useEffect(() => {
    if (!container.current || places.length === 0) return;
    const instance = L.map(container.current, {
      zoomControl: false,
      scrollWheelZoom: false,
      fadeAnimation: false,
      attributionControl: true,
      minZoom: 14,
      maxZoom: 19,
    });
    map.current = instance;
    const layer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
    });
    tiles.current = layer;
    layer.on('tileerror', () => setTileError(true));
    layer.addTo(instance);
    L.control.zoom({ position: 'bottomright', zoomInTitle: '地図を拡大', zoomOutTitle: '地図を縮小' }).addTo(instance);

    const bounds = L.latLngBounds([]);
    for (const place of places) {
      const center: L.LatLngTuple = [place.latitude, place.longitude];
      const circle = L.circle(center, { radius: place.radiusMeters, weight: 1.5, interactive: false }).addTo(instance);
      bounds.extend(L.latLng(center).toBounds(place.radiusMeters * 2));
      const marker = L.marker(center, {
        title: place.name,
        alt: place.name,
        keyboard: true,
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
        if (!current.disabled && !current.activeId) void current.onSelect(place.id);
      });
      points.current.set(place.id, { marker, circle });
    }
    instance.fitBounds(bounds, { padding: [40, 48], maxZoom: 17, animate: false });
    const observer = new ResizeObserver(() => {
      instance.invalidateSize({ animate: false });
      const current = controls.current;
      if (!current.selectedId && !current.activeId) {
        instance.fitBounds(bounds, { padding: [40, 48], maxZoom: 17, animate: false });
      }
    });
    observer.observe(container.current);
    return () => {
      observer.disconnect();
      points.current.clear();
      instance.remove();
      map.current = null;
      tiles.current = null;
    };
  }, [places]);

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
    const selected = places.find(place => place.id === (activeId ?? selectedId));
    if (selected && map.current) map.current.panTo([selected.latitude, selected.longitude], { animate: false });
  }, [places, selectedId, activeId, disabled, palette]);

  const variables = Object.fromEntries(Object.entries(palette).map(([key, value]) => [`--map-${key}`, value])) as CSSProperties;

  function showAll() {
    if (!map.current || points.current.size === 0) return;
    const bounds = L.latLngBounds([]);
    for (const point of points.current.values()) bounds.extend(point.circle.getBounds());
    map.current.fitBounds(bounds, { padding: [40, 48], maxZoom: 17, animate: false });
  }

  return (
    <section className="enishi-map" style={variables} aria-label="松ヶ崎キャンパスのチェックイン地点">
      <div ref={container} className="enishi-map-canvas" aria-label="地図。ピンまたは下の一覧から場所を選べます。" />
      <div className="enishi-map-toolbar">
        <span className="enishi-map-campus">松ヶ崎キャンパス</span>
        <button type="button" className="enishi-map-overview" onClick={showAll}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/></svg>
          全体を表示
        </button>
      </div>
      {tileError && (
        <div className="enishi-map-error" role="status">
          <span>地図を読み込めません。下の一覧からも場所を選べます。</span>
          <button type="button" onClick={() => { setTileError(false); tiles.current?.redraw(); }}>再読み込み</button>
        </div>
      )}
    </section>
  );
}
