import React, { useRef, useState, useEffect } from "react";

type Pill = {
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  borderRadius: number; // fixed 20px
  roundTopLeft: boolean;
  roundTopRight: boolean;
  roundBottomLeft: boolean;
  roundBottomRight: boolean;
};

const getRandomColor = () =>
  `hsl(${Math.floor(Math.random() * 360)}, 70%, 65%)`;

const PILL_MIN_SIZE = 40; // creation min
const PART_MIN_SIZE = 20; // split min
const FIXED_RADIUS = 20; // always 20px
const MOVE_GAP = 6; // shove too-small parts aside
const DRAG_THRESHOLD = 4; // pixels before drag/draw

function makePill(x: number, y: number, width: number, height: number): Pill {
  return {
    x,
    y,
    width,
    height,
    color: getRandomColor(),
    borderRadius: FIXED_RADIUS,
    roundTopLeft: true,
    roundTopRight: true,
    roundBottomLeft: true,
    roundBottomRight: true,
  };
}

type Dragging = { pillIdx: number; offsetX: number; offsetY: number } | null;

const PillSplitter: React.FC = () => {
  const [mouse, setMouse] = useState({ x: 0, y: 0 });
  const [isDrawing, setIsDrawing] = useState(false);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(
    null
  );
  const [dragCurrent, setDragCurrent] = useState<{
    x: number;
    y: number;
  } | null>(null);

  const [pills, setPills] = useState<Pill[]>([]);
  const [draggingPill, setDraggingPill] = useState<Dragging>(null);
  const [draggingMousePos, setDraggingMousePos] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const [hoveredPillIdx, setHoveredPillIdx] = useState<number | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const animationFrame = useRef<number>(null);
  const suppressNextClickRef = useRef(false);

  // Pending states to decide click vs drag/draw after movement
  const pendingDrawStartRef = useRef<{ x: number; y: number } | null>(null);
  const pendingDragRef = useRef<{
    x: number;
    y: number;
    pillIdx: number;
    offsetX: number;
    offsetY: number;
  } | null>(null);

  // ---------- Helpers ----------
  const clampPointToContainer = (clientX: number, clientY: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0, rect: null as DOMRect | null };
    const rawX = clientX - rect.left;
    const rawY = clientY - rect.top;
    const x = Math.max(0, Math.min(rawX, rect.width));
    const y = Math.max(0, Math.min(rawY, rect.height));
    return { x, y, rect };
  };

  const getPillAt = (x: number, y: number) => {
    for (let i = pills.length - 1; i >= 0; i--) {
      const p = pills[i];
      if (x >= p.x && x <= p.x + p.width && y >= p.y && y <= p.y + p.height)
        return i;
    }
    return null;
  };

  const getSplittablePillIndexes = (x: number, y: number) => {
    const indices: number[] = [];
    for (let i = 0; i < pills.length; i++) {
      const p = pills[i];
      const hitsV = x >= p.x && x <= p.x + p.width;
      const hitsH = y >= p.y && y <= p.y + p.height;
      if (hitsV || hitsH) indices.push(i);
    }
    return indices;
  };

  const movePillAside = (
    pill: Pill,
    mx: number,
    my: number,
    axis: "v" | "h"
  ) => {
    const moved = { ...pill };
    if (axis === "v") {
      const preferLeft = mx - pill.x >= pill.x + pill.width - mx;
      moved.x = preferLeft
        ? Math.min(pill.x, mx - pill.width - MOVE_GAP)
        : Math.max(pill.x, mx + MOVE_GAP);
    } else {
      const preferTop = my - pill.y >= pill.y + pill.height - my;
      moved.y = preferTop
        ? Math.min(pill.y, my - pill.height - MOVE_GAP)
        : Math.max(pill.y, my + MOVE_GAP);
    }
    return moved;
  };

  const clampToContainer = (p: Pill) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return p;
    const maxX = rect.width - p.width;
    const maxY = rect.height - p.height;
    return {
      ...p,
      x: Math.max(0, Math.min(p.x, maxX)),
      y: Math.max(0, Math.min(p.y, maxY)),
    };
  };

  const dist = (a: { x: number; y: number }, b: { x: number; y: number }) =>
    Math.hypot(a.x - b.x, a.y - b.y);

  // ---------- Dragging animation (smooth) ----------
  useEffect(() => {
    if (!draggingPill || !draggingMousePos) return;

    const animate = () => {
      setPills((prev) => {
        const next = [...prev];
        const idx = draggingPill.pillIdx;
        if (next[idx]) {
          const newX = draggingMousePos.x - draggingPill.offsetX;
          const newY = draggingMousePos.y - draggingPill.offsetY;
          if (next[idx].x !== newX || next[idx].y !== newY) {
            next[idx] = clampToContainer({ ...next[idx], x: newX, y: newY });
          }
        }
        return next;
      });
      animationFrame.current = requestAnimationFrame(animate);
    };
    animationFrame.current = requestAnimationFrame(animate);
    return () => {
      if (animationFrame.current) cancelAnimationFrame(animationFrame.current);
    };
  }, [draggingPill, draggingMousePos]);

  // ---------- Global listeners (attach once) ----------
  useEffect(() => {
    const handleMove = (e: MouseEvent) => {
      const { x, y } = clampPointToContainer(e.clientX, e.clientY);

      // Start a real drag after threshold
      if (pendingDragRef.current && !draggingPill) {
        const start = {
          x: pendingDragRef.current.x,
          y: pendingDragRef.current.y,
        };
        if (dist(start, { x, y }) >= DRAG_THRESHOLD) {
          const { pillIdx, offsetX, offsetY } = pendingDragRef.current;
          setDraggingPill({ pillIdx, offsetX, offsetY });
          setDraggingMousePos({ x, y });
        }
      } else if (draggingPill) {
        setDraggingMousePos({ x, y });
      }

      setMouse({ x, y }); // crosshair clamped inside container
    };

    const handleUp = () => {
      if (draggingPill) suppressNextClickRef.current = true; // end real drag → suppress click
      setDraggingPill(null);
      setDraggingMousePos(null);
      pendingDragRef.current = null;
    };

    window.addEventListener("mousemove", handleMove);
    window.addEventListener("mouseup", handleUp);
    return () => {
      window.removeEventListener("mousemove", handleMove);
      window.removeEventListener("mouseup", handleUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draggingPill]); // handlers read refs

  // ---------- Container pointer handlers ----------
  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const { x, y } = clampPointToContainer(e.clientX, e.clientY);

    // Drawing threshold: only start drawing after movement
    if (pendingDrawStartRef.current && !isDrawing) {
      const start = pendingDrawStartRef.current;
      if (dist(start, { x, y }) >= DRAG_THRESHOLD) {
        setIsDrawing(true);
        setDragStart(start);
        setDragCurrent({ x, y });
      }
    } else if (isDrawing) {
      setDragCurrent({ x, y });
    }

    if (!draggingPill) {
      const idx = getPillAt(x, y);
      setHoveredPillIdx(idx);
    }

    setMouse({ x, y }); // crosshair clamped
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return; // left only
    const { x, y } = clampPointToContainer(e.clientX, e.clientY);

    // Reset flags
    suppressNextClickRef.current = false;

    const pillIdx = getPillAt(x, y);
    if (pillIdx !== null) {
      const pill = pills[pillIdx];
      pendingDragRef.current = {
        x,
        y,
        pillIdx,
        offsetX: x - pill.x,
        offsetY: y - pill.y,
      };
    } else {
      pendingDrawStartRef.current = { x, y }; // wait for threshold
      setDragStart(null);
      setDragCurrent(null);
    }
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;

    // Finish drawing only if we actually started drawing
    if (isDrawing && dragStart && dragCurrent) {
      const rx = Math.min(dragStart.x, dragCurrent.x);
      const ry = Math.min(dragStart.y, dragCurrent.y);
      const width = Math.abs(dragStart.x - dragCurrent.x);
      const height = Math.abs(dragStart.y - dragCurrent.y);
      if (width >= PILL_MIN_SIZE && height >= PILL_MIN_SIZE) {
        setPills((prev) => [...prev, makePill(rx, ry, width, height)]);
      }
      suppressNextClickRef.current = true; // suppress click after real draw
    }

    // Reset pending drawing regardless
    setIsDrawing(false);
    setDragStart(null);
    setDragCurrent(null);
    pendingDrawStartRef.current = null;
  };

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;

    // Skip the click that comes right after a real drag/draw
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }

    // If nothing turned into a drag/draw, treat as plain click
    pendingDragRef.current = null;
    pendingDrawStartRef.current = null;

    const mx = mouse.x;
    const my = mouse.y;
    const indexes = getSplittablePillIndexes(mx, my);
    if (!indexes.length) return;

    setPills((prevPills) => {
      const next: Pill[] = [];

      for (let i = 0; i < prevPills.length; i++) {
        const pill = prevPills[i];
        if (!indexes.includes(i)) {
          next.push(pill);
          continue;
        }

        const hitsV = mx >= pill.x && mx <= pill.x + pill.width;
        const hitsH = my >= pill.y && my <= pill.y + pill.height;

        const leftWidth = mx - pill.x;
        const rightWidth = pill.x + pill.width - mx;
        const topHeight = my - pill.y;
        const botHeight = pill.y + pill.height - my;

        const canV = leftWidth >= PART_MIN_SIZE && rightWidth >= PART_MIN_SIZE;
        const canH = topHeight >= PART_MIN_SIZE && botHeight >= PART_MIN_SIZE;

        const R = FIXED_RADIUS;

        // 4-way split
        if (hitsV && hitsH && canV && canH) {
          next.push(
            {
              ...pill,
              width: leftWidth,
              height: topHeight,
              borderRadius: R,
              roundTopLeft: pill.roundTopLeft,
              roundTopRight: false,
              roundBottomLeft: false,
              roundBottomRight: false,
            },
            {
              ...pill,
              x: mx,
              width: rightWidth,
              height: topHeight,
              borderRadius: R,
              roundTopLeft: false,
              roundTopRight: pill.roundTopRight,
              roundBottomLeft: false,
              roundBottomRight: false,
            },
            {
              ...pill,
              y: my,
              width: leftWidth,
              height: botHeight,
              borderRadius: R,
              roundTopLeft: false,
              roundTopRight: false,
              roundBottomLeft: pill.roundBottomLeft,
              roundBottomRight: false,
            },
            {
              ...pill,
              x: mx,
              y: my,
              width: rightWidth,
              height: botHeight,
              borderRadius: R,
              roundTopLeft: false,
              roundTopRight: false,
              roundBottomLeft: false,
              roundBottomRight: pill.roundBottomRight,
            }
          );
          continue;
        }

        // Vertical split
        if (hitsV && canV && (!hitsH || !canH)) {
          next.push(
            {
              ...pill,
              width: leftWidth,
              borderRadius: R,
              roundTopLeft: pill.roundTopLeft,
              roundBottomLeft: pill.roundBottomLeft,
              roundTopRight: false,
              roundBottomRight: false,
            },
            {
              ...pill,
              x: mx,
              width: rightWidth,
              borderRadius: R,
              roundTopLeft: false,
              roundBottomLeft: false,
              roundTopRight: pill.roundTopRight,
              roundBottomRight: pill.roundBottomRight,
            }
          );
          continue;
        }

        // Horizontal split
        if (hitsH && canH && (!hitsV || !canV)) {
          next.push(
            {
              ...pill,
              height: topHeight,
              borderRadius: R,
              roundTopLeft: pill.roundTopLeft,
              roundTopRight: pill.roundTopRight,
              roundBottomLeft: false,
              roundBottomRight: false,
            },
            {
              ...pill,
              y: my,
              height: botHeight,
              borderRadius: R,
              roundTopLeft: false,
              roundTopRight: false,
              roundBottomLeft: pill.roundBottomLeft,
              roundBottomRight: pill.roundBottomRight,
            }
          );
          continue;
        }

        // Too small → move aside
        if (hitsV && !canV && !hitsH) {
          next.push(clampToContainer(movePillAside(pill, mx, my, "v")));
          continue;
        }
        if (hitsH && !canH && !hitsV) {
          next.push(clampToContainer(movePillAside(pill, mx, my, "h")));
          continue;
        }

        // Both cross but neither valid → move diagonally
        if (hitsV && hitsH && !canV && !canH) {
          let moved = movePillAside(pill, mx, my, "v");
          moved = movePillAside(moved, mx, my, "h");
          next.push(clampToContainer(moved));
          continue;
        }

        next.push(pill);
      }

      return next;
    });
  };

  // ---------- UI derived ----------
  let dragRect: { x: number; y: number; width: number; height: number } | null =
    null;
  if (isDrawing && dragStart && dragCurrent) {
    const x = Math.min(dragStart.x, dragCurrent.x);
    const y = Math.min(dragStart.y, dragCurrent.y);
    const width = Math.abs(dragStart.x - dragCurrent.x);
    const height = Math.abs(dragStart.y - dragCurrent.y);
    dragRect = { x, y, width, height };
  }

  const cursorStyle =
    draggingPill || hoveredPillIdx !== null
      ? "cursor-pointer"
      : "cursor-crosshair";

  return (
    <div className="w-screen h-screen flex flex-col items-center justify-center bg-gray-50">
      <h1 className="text-2xl font-bold mb-4">Pill Splitter</h1>
      <div
        ref={containerRef}
        className={`relative bg-white shadow-lg rounded-xl border w-[900px] h-[600px] select-none ${cursorStyle}`}
        tabIndex={0}
        onMouseMove={handleMouseMove}
        onMouseDown={handleMouseDown}
        onMouseUp={handleMouseUp}
        onClick={handleClick}
        style={{ outline: "none" }}
      >
        {/* Pills */}
        {pills.map((pill, idx) => (
          <div
            key={idx}
            className="absolute"
            style={{
              left: pill.x,
              top: pill.y,
              width: pill.width,
              height: pill.height,
              background: pill.color,
              borderTopLeftRadius: pill.roundTopLeft ? pill.borderRadius : 0,
              borderTopRightRadius: pill.roundTopRight ? pill.borderRadius : 0,
              borderBottomLeftRadius: pill.roundBottomLeft
                ? pill.borderRadius
                : 0,
              borderBottomRightRadius: pill.roundBottomRight
                ? pill.borderRadius
                : 0,
              border: "3px solid rgba(31,41,55,0.85)",
              boxShadow: "0 2px 8px rgba(0,0,0,0.08)",
              pointerEvents: "none",
              zIndex: idx + 1,
              transitionProperty: "left, top",
              transitionDuration: "150ms",
            }}
          />
        ))}

        {/* Draw rectangle preview */}
        {dragRect && (
          <div
            className="absolute border-2 border-dashed border-blue-500 bg-blue-100/40"
            style={{
              left: dragRect.x,
              top: dragRect.y,
              width: dragRect.width,
              height: dragRect.height,
              borderRadius: FIXED_RADIUS,
              pointerEvents: "none",
            }}
          />
        )}

        {/* Split lines (always inside container thanks to clamped mouse) */}
        <div
          className="pointer-events-none absolute bg-blue-500/70"
          style={{ left: 0, top: mouse.y - 0.5, width: "100%", height: 1 }}
        />
        <div
          className="pointer-events-none absolute bg-blue-500/70"
          style={{ top: 0, left: mouse.x - 0.5, width: 1, height: "100%" }}
        />

        {/* Cursor indicator */}
        <div
          className="pointer-events-none absolute border-2 border-blue-500 bg-white rounded-full"
          style={{ left: mouse.x - 6, top: mouse.y - 6, width: 12, height: 12 }}
        />
      </div>

      <p className="mt-4 text-gray-600 text-sm text-center">
        <b>Left‑drag</b> on empty space to create a pill (min {PILL_MIN_SIZE}×
        {PILL_MIN_SIZE}).
        <br />
        <b>Single click</b> to split all pills at the crosshair (4‑way when
        possible; otherwise single‑axis). Too‑small parts are moved aside.
        <br />
        <b>Click & hold</b> a pill and move to drag it. Releasing a drag won’t
        split.
      </p>
    </div>
  );
};

export default PillSplitter;
