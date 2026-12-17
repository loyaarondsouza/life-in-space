import { useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import type { WorldId } from "../App";

type Props = { onSelect: (id: WorldId) => void };
type PlanetPosition = { x: number; y: number };
type PlanetConfig = {
  id: WorldId;
  name: string;
  className: string;
  initial: PlanetPosition;
};

const STORAGE_KEY = "life-in-space-planet-positions";
const planets: PlanetConfig[] = [
  { id: "past", name: "THE PAST", className: "space-planet-past", initial: { x: 23, y: 48 } },
  { id: "future", name: "THE FUTURE", className: "space-planet-future", initial: { x: 50, y: 57 } },
  { id: "void", name: "THE VOID", className: "space-planet-void", initial: { x: 77, y: 43 } },
  { id: "kitchen", name: "THE KITCHEN", className: "space-planet-kitchen", initial: { x: 50, y: 25 } },
];

type DragState = {
  id: WorldId;
  pointerId: number;
  startX: number;
  startY: number;
  originX: number;
  originY: number;
  moved: boolean;
};

function loadPositions(): Record<WorldId, PlanetPosition> {
  const defaults = Object.fromEntries(planets.map((p) => [p.id, p.initial])) as Record<WorldId, PlanetPosition>;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return defaults;
    const parsed = JSON.parse(saved) as Partial<Record<WorldId, PlanetPosition>>;
    for (const planet of planets) {
      const position = parsed[planet.id];
      if (position && Number.isFinite(position.x) && Number.isFinite(position.y)) {
        defaults[planet.id] = {
          x: Math.min(91, Math.max(9, position.x)),
          y: Math.min(83, Math.max(19, position.y)),
        };
      }
    }
  } catch {
    // If saved layout is invalid or storage is unavailable, use the default layout.
  }
  return defaults;
}

export default function Universe({ onSelect }: Props) {
  const stageRef = useRef<HTMLElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const [positions, setPositions] = useState<Record<WorldId, PlanetPosition>>(loadPositions);
  const [draggingId, setDraggingId] = useState<WorldId | null>(null);
  const [enteringId, setEnteringId] = useState<WorldId | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(positions));
    } catch {
      // Layout still works for this session if local storage is unavailable.
    }
  }, [positions]);

  useEffect(() => {
    if (!enteringId) return;
    const timer = window.setTimeout(() => onSelect(enteringId), 900);
    return () => window.clearTimeout(timer);
  }, [enteringId, onSelect]);

  const pointerDown = (event: ReactPointerEvent<HTMLButtonElement>, id: WorldId) => {
    if (enteringId || event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const pos = positions[id];
    dragRef.current = {
      id,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: pos.x,
      originY: pos.y,
      moved: false,
    };
    setDraggingId(id);
  };

  const pointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    const stage = stageRef.current;
    if (!drag || !stage || drag.pointerId !== event.pointerId) return;

    const rect = stage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const dx = ((event.clientX - drag.startX) / rect.width) * 100;
    const dy = ((event.clientY - drag.startY) / rect.height) * 100;
    if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 5) {
      drag.moved = true;
    }

    const x = Math.min(91, Math.max(9, drag.originX + dx));
    const y = Math.min(83, Math.max(19, drag.originY + dy));
    setPositions((current) => {
      const previous = current[drag.id];
      if (Math.abs(previous.x - x) < 0.01 && Math.abs(previous.y - y) < 0.01) return current;
      return { ...current, [drag.id]: { x, y } };
    });
  };

  const pointerUp = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const wasDragged = drag.moved;
    const id = drag.id;
    dragRef.current = null;
    setDraggingId(null);
    if (!wasDragged && !enteringId) setEnteringId(id);
  };

  const cancelDrag = () => {
    dragRef.current = null;
    setDraggingId(null);
  };

  return (
    <section
      className={`universe-stage space-2d-stage ${enteringId ? "space-entering" : ""}`}
      ref={stageRef}
      aria-label="Your personal universe"
    >
      <div className="space-star-layer space-stars-back" />
      <div className="space-star-layer space-stars-front" />
      <div className="space-nebula space-nebula-one" />
      <div className="space-nebula space-nebula-two" />
      <div className="space-world-hint">DRAG WORLDS TO EXPLORE · CLICK TO ENTER</div>

      {planets.map((planet) => {
        const position = positions[planet.id];
        const isDragging = draggingId === planet.id;
        const isEntering = enteringId === planet.id;
        return (
          <button
            key={planet.id}
            type="button"
            className={`space-planet ${planet.className} ${isDragging ? "is-dragging" : ""} ${isEntering ? "is-entering" : ""}`}
            style={{ left: `${position.x}%`, top: `${position.y}%` }}
            onPointerDown={(event) => pointerDown(event, planet.id)}
            onPointerMove={pointerMove}
            onPointerUp={pointerUp}
            onPointerCancel={cancelDrag}
            onLostPointerCapture={cancelDrag}
            aria-label={`Drag or enter ${planet.name}`}
            disabled={Boolean(enteringId && !isEntering)}
          >
            <span className="space-planet-sphere" />
            <span className="space-planet-name">{planet.name}</span>
          </button>
        );
      })}

      {enteringId && (
        <div className="space-entry-flash">
          <span>ENTERING {planets.find((p) => p.id === enteringId)?.name}</span>
        </div>
      )}
      <div className="space-instruction-bottom">A UNIVERSE THAT MOVES WITH YOU</div>
    </section>
  );
}
