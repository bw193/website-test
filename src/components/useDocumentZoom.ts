import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

const FIT = { x: 0, y: 0, scale: 1 };
export const MAX_ZOOM = 4;
type Point = { x: number; y: number };
type Gesture = { start: Point; moved: boolean; onPaper: boolean; pinched: boolean };

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const midpoint = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(value, limit));

/** Translations are measured from the centre of the fitted document in CSS pixels. */
export function useDocumentZoom(onStep: (delta: number) => void, onDismiss: () => void) {
  const stage = useRef<HTMLDivElement>(null);
  const paper = useRef<HTMLImageElement>(null);
  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef<Gesture | null>(null);
  const [view, setView] = useState(FIT);

  function reset() {
    gesture.current = null;
    pointers.current.clear();
    setView(FIT);
  }

  useEffect(() => {
    const surface = stage.current;
    // Stop a quick swipe from starting a browser fling that swallows the next tap.
    const preventFling = (event: TouchEvent) => { if (event.cancelable) event.preventDefault(); };
    surface?.addEventListener('touchmove', preventFling, { passive: false });
    window.addEventListener('resize', reset);
    return () => {
      surface?.removeEventListener('touchmove', preventFling);
      window.removeEventListener('resize', reset);
    };
  }, []);

  // Keep the point being inspected under the pointer, clamping at the page edges.
  function transform(factor: number, from: Point = FIT, to: Point = from) {
    const image = paper.current;
    const area = stage.current;
    if (!image || !area) return;
    const imageWidth = image.offsetWidth, imageHeight = image.offsetHeight;
    const width = area.clientWidth, height = area.clientHeight;
    setView(prev => {
      const scale = Math.max(1, Math.min(MAX_ZOOM, prev.scale * factor));
      if (scale === 1) return FIT;
      const ratio = scale / prev.scale;
      return {
        scale,
        x: clamp(to.x + (prev.x - from.x) * ratio, Math.max(0, (imageWidth * scale - width) / 2)),
        y: clamp(to.y + (prev.y - from.y) * ratio, Math.max(0, (imageHeight * scale - height) / 2)),
      };
    });
  }

  // Buttons and keys snap to half steps, even after a free pinch.
  const zoomIn = () => transform((Math.floor(view.scale * 2) + 1) / (view.scale * 2));
  const zoomOut = () => transform((Math.ceil(view.scale * 2) - 1) / (view.scale * 2));

  function point(e: PointerEvent<HTMLDivElement>): Point {
    const box = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - box.left - box.width / 2, y: e.clientY - box.top - box.height / 2 };
  }

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    const active = pointers.current;
    if (e.button !== 0 || active.size >= 2) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const start = point(e);
    if (active.size === 0) {
      gesture.current = { start, moved: false, onPaper: e.target === paper.current, pinched: false };
    } else if (gesture.current) {
      gesture.current.pinched = true;
    }
    active.set(e.pointerId, start);
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const active = pointers.current;
    const prev = active.get(e.pointerId);
    const current = gesture.current;
    if (!prev || !current) return;
    const next = point(e);
    if (!current.pinched && !current.moved && distance(current.start, next) < 5) return;
    current.moved = true;
    if (active.size === 2) {
      const other = Array.from(active.values()).find(p => p !== prev)!;
      const factor = distance(next, other) / Math.max(1, distance(prev, other));
      transform(factor, midpoint(prev, other), midpoint(next, other));
    } else if (view.scale > 1) {
      transform(1, prev, next);
    }
    active.set(e.pointerId, next);
  }

  function onPointerUp(e: PointerEvent<HTMLDivElement>) {
    const current = gesture.current;
    if (!pointers.current.delete(e.pointerId) || !current) return;
    if (pointers.current.size) return;
    gesture.current = null;
    if (current.pinched) return;
    const end = point(e);
    const dx = end.x - current.start.x;
    const dy = end.y - current.start.y;
    if (!current.moved && distance(current.start, end) < 6) {
      if (!current.onPaper) onDismiss();
      else if (view.scale > 1) reset();
      else transform(2.5, end);
    } else if (view.scale === 1 && Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      onStep(dx < 0 ? 1 : -1);
    }
  }

  function cancelGesture(e: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.clear();
    gesture.current = null;
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const pan = view.scale > 1;
    switch (e.key) {
      case '+': case '=': zoomIn(); break;
      case '-': zoomOut(); break;
      case '0': reset(); break;
      case 'ArrowLeft': pan ? transform(1, FIT, { x: 80, y: 0 }) : onStep(-1); break;
      case 'ArrowRight': pan ? transform(1, FIT, { x: -80, y: 0 }) : onStep(1); break;
      case 'ArrowUp': if (!pan) return; transform(1, FIT, { x: 0, y: 80 }); break;
      case 'ArrowDown': if (!pan) return; transform(1, FIT, { x: 0, y: -80 }); break;
      default: return;
    }
    e.preventDefault();
  }

  return {
    scale: view.scale,
    reset,
    zoomIn,
    zoomOut,
    onKeyDown,
    stage,
    stageProps: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: cancelGesture, onLostPointerCapture: cancelGesture },
    paper,
    transform: `translate3d(${view.x}px, ${view.y}px, 0) scale(${view.scale})`,
  };
}
