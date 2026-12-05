'use client';

import React, { useState, useRef } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripHorizontal, GripVertical, MoveHorizontal } from 'lucide-react';

interface SortableSectionBlockProps {
  id: string;
  label: string;
  enabled: boolean;
  children: React.ReactNode;
  className?: string;
}

function SortableSectionBlockInner({
  id,
  label,
  children,
  className = '',
}: Omit<SortableSectionBlockProps, 'enabled'>) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });

  const style: React.CSSProperties = {
    transform: CSS.Translate.toString(transform),
    transition,
    zIndex: isDragging ? 40 : undefined,
    opacity: isDragging ? 0.85 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`relative group/section transition-shadow ${
        isDragging
          ? 'ring-2 ring-sky-500 rounded-md bg-sky-50/20 shadow-lg'
          : 'hover:outline hover:outline-1 hover:outline-dashed hover:outline-sky-500/55 rounded-sm'
      } ${className}`}
    >
      {/* Canva Floating Section Drag Handle */}
      <div
        {...attributes}
        {...listeners}
        data-studio-ui="true"
        className="no-print studio-edit-indicator opacity-0 group-hover/section:opacity-100 focus-within:opacity-100 transition-opacity absolute -left-2.5 top-1/2 -translate-y-1/2 z-30 flex items-center gap-0.5 px-1 py-1 rounded-md bg-slate-900 text-white shadow-md cursor-grab active:cursor-grabbing border border-slate-700"
        title={`Drag to reorder "${label}"`}
        onClick={(e) => e.stopPropagation()}
      >
        <GripVertical className="w-3 h-3 text-sky-300" />
      </div>

      <span
        data-studio-ui="true"
        className="no-print studio-edit-indicator pointer-events-none opacity-0 group-hover/section:opacity-100 transition-opacity absolute -top-2.5 right-1 z-30 px-1.5 py-0.2 rounded bg-sky-600 text-white text-[8.5px] font-sans font-bold uppercase tracking-wider shadow-xs"
      >
        {label}
      </span>

      {children}
    </div>
  );
}

export function SortableSectionBlock({
  id,
  label,
  enabled,
  children,
  className = '',
}: SortableSectionBlockProps) {
  if (!enabled) {
    return <>{children}</>;
  }
  return (
    <SortableSectionBlockInner id={id} label={label} className={className}>
      {children}
    </SortableSectionBlockInner>
  );
}

interface SortableResizableThProps {
  id: string;
  enabled: boolean;
  sortable?: boolean;
  resizable?: boolean;
  widthPx?: number;
  minWidthPx?: number;
  maxWidthPx?: number;
  onResizeWidth?: (nextWidthPx: number) => void;
  rowSpan?: number;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}

function SortableResizableThInner({
  id,
  sortable = false,
  resizable = false,
  widthPx,
  minWidthPx = 28,
  maxWidthPx = 320,
  onResizeWidth,
  rowSpan,
  className = '',
  style,
  children,
}: Omit<SortableResizableThProps, 'enabled'>) {
  const thRef = useRef<HTMLTableCellElement | null>(null);
  const [liveWidth, setLiveWidth] = useState<number | null>(null);

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id, disabled: !sortable });

  const setMergedRef = (node: HTMLTableCellElement | null) => {
    thRef.current = node;
    if (sortable) {
      setNodeRef(node);
    }
  };

  const handleResizePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!onResizeWidth) return;

    const el = thRef.current;
    const rectW = el?.getBoundingClientRect().width || 0;
    const offsetW = el?.offsetWidth || 0;
    const scale = offsetW > 0 && rectW > 0 ? rectW / offsetW : 1;

    const startX = e.clientX;
    const measuredStart = widthPx && widthPx > 0 ? widthPx : offsetW || 60;
    let latestWidth = Math.round(measuredStart);
    setLiveWidth(latestWidth);

    const onMove = (moveEvt: PointerEvent) => {
      const delta = (moveEvt.clientX - startX) / scale;
      latestWidth = Math.round(
        Math.min(maxWidthPx, Math.max(minWidthPx, measuredStart + delta))
      );
      setLiveWidth(latestWidth);
      onResizeWidth(latestWidth);
    };

    const onUp = () => {
      setLiveWidth(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const activeWidth = liveWidth ?? widthPx;
  const mergedStyle: React.CSSProperties = {
    ...style,
    ...(activeWidth && activeWidth > 0
      ? { width: `${activeWidth}px`, minWidth: `${activeWidth}px` }
      : {}),
    ...(sortable
      ? {
          transform: CSS.Translate.toString(transform),
          transition,
          opacity: isDragging ? 0.65 : 1,
        }
      : {}),
  };

  return (
    <th
      ref={setMergedRef}
      rowSpan={rowSpan}
      style={mergedStyle}
      className={`relative group/th ${isDragging ? 'bg-sky-100/80 z-30' : ''} ${className}`}
    >
      {sortable && (
        <span
          {...attributes}
          {...listeners}
          data-studio-ui="true"
          className="no-print studio-edit-indicator opacity-0 group-hover/th:opacity-100 transition-opacity absolute -top-2.5 left-1/2 -translate-x-1/2 z-30 px-1 py-0.2 rounded bg-slate-900 text-sky-300 shadow-sm cursor-grab active:cursor-grabbing border border-slate-700"
          title="Drag column left or right"
          onClick={(e) => e.stopPropagation()}
        >
          <GripHorizontal className="w-3 h-2.5" />
        </span>
      )}

      {children}

      {resizable && onResizeWidth && (
        <div
          data-studio-ui="true"
          onPointerDown={handleResizePointerDown}
          onClick={(e) => e.stopPropagation()}
          title="Drag to resize column width"
          className="no-print studio-edit-indicator absolute top-0 bottom-0 -right-1 w-2.5 z-20 cursor-col-resize flex items-center justify-center group/resizer"
        >
          <div className="w-[2px] h-full bg-transparent group-hover/th:bg-sky-400/70 group-hover/resizer:bg-sky-600 transition-colors" />
          {liveWidth !== null && (
            <span className="absolute -top-5 right-0 px-1.5 py-0.5 rounded bg-slate-900 text-white font-mono text-[9px] font-bold shadow-md whitespace-nowrap">
              {liveWidth}px
            </span>
          )}
        </div>
      )}
    </th>
  );
}

export function SortableResizableTh(props: SortableResizableThProps) {
  if (!props.enabled) {
    const mergedStyle: React.CSSProperties = {
      ...props.style,
      ...(props.widthPx && props.widthPx > 0
        ? { width: `${props.widthPx}px`, minWidth: `${props.widthPx}px` }
        : {}),
    };
    return (
      <th rowSpan={props.rowSpan} style={mergedStyle} className={props.className}>
        {props.children}
      </th>
    );
  }
  return <SortableResizableThInner {...props} />;
}

interface SortableSignatoryCardProps {
  id: string;
  enabled: boolean;
  children: React.ReactNode;
  className?: string;
}

function SortableSignatoryCardInner({
  id,
  children,
  className = '',
}: Omit<SortableSignatoryCardProps, 'enabled'>) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });

  const style: React.CSSProperties = {
    transform: CSS.Translate.toString(transform),
    transition,
    opacity: isDragging ? 0.7 : 1,
    zIndex: isDragging ? 35 : undefined,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`relative group/sig ${
        isDragging ? 'ring-2 ring-sky-500 rounded-md bg-sky-50/40' : ''
      } ${className}`}
    >
      <span
        {...attributes}
        {...listeners}
        data-studio-ui="true"
        className="no-print studio-edit-indicator opacity-0 group-hover/sig:opacity-100 transition-opacity absolute -top-3 left-1/2 -translate-x-1/2 z-30 px-1.5 py-0.5 rounded bg-slate-900 text-sky-300 shadow-sm cursor-grab active:cursor-grabbing border border-slate-700 inline-flex items-center gap-0.5 text-[8.5px] font-sans font-bold"
        title="Drag to reorder signatory"
        onClick={(e) => e.stopPropagation()}
      >
        <GripHorizontal className="w-2.5 h-2.5" />
      </span>
      {children}
    </div>
  );
}

export function SortableSignatoryCard({
  id,
  enabled,
  children,
  className = '',
}: SortableSignatoryCardProps) {
  if (!enabled) {
    return <div className={className}>{children}</div>;
  }
  return (
    <SortableSignatoryCardInner id={id} className={className}>
      {children}
    </SortableSignatoryCardInner>
  );
}

interface CanvaResizableBoxProps {
  enabled: boolean;
  label: string;
  widthPx?: number;
  heightPx?: number;
  minW?: number;
  maxW?: number;
  minH?: number;
  maxH?: number;
  resizeWidth?: boolean;
  resizeHeight?: boolean;
  onResize: (next: { widthPx?: number; heightPx?: number }) => void;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}

export function CanvaResizableBox({
  enabled,
  label,
  widthPx,
  heightPx,
  minW = 40,
  maxW = 420,
  minH = 24,
  maxH = 180,
  resizeWidth = false,
  resizeHeight = false,
  onResize,
  className = '',
  style,
  children,
}: CanvaResizableBoxProps) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [liveInfo, setLiveInfo] = useState<string | null>(null);

  if (!enabled) {
    return (
      <div className={className} style={style}>
        {children}
      </div>
    );
  }

  const startDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();

    const el = boxRef.current;
    const rect = el?.getBoundingClientRect();
    const offW = el?.offsetWidth || 0;
    const scale = offW > 0 && rect && rect.width > 0 ? rect.width / offW : 1;

    const startX = e.clientX;
    const startY = e.clientY;
    const baseW = widthPx && widthPx > 0 ? widthPx : offW || 120;
    const baseH = heightPx && heightPx > 0 ? heightPx : el?.offsetHeight || 48;

    const onMove = (moveEvt: PointerEvent) => {
      const dx = (moveEvt.clientX - startX) / scale;
      const dy = (moveEvt.clientY - startY) / scale;
      const nextPayload: { widthPx?: number; heightPx?: number } = {};
      const parts: string[] = [];

      if (resizeWidth) {
        const w = Math.round(Math.min(maxW, Math.max(minW, baseW + dx)));
        nextPayload.widthPx = w;
        parts.push(`W:${w}px`);
      }
      if (resizeHeight) {
        const h = Math.round(Math.min(maxH, Math.max(minH, baseH + dy)));
        nextPayload.heightPx = h;
        parts.push(`H:${h}px`);
      }
      setLiveInfo(parts.join(' × '));
      onResize(nextPayload);
    };

    const onUp = () => {
      setLiveInfo(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div
      ref={boxRef}
      style={style}
      className={`relative group/rbox hover:outline hover:outline-1 hover:outline-dashed hover:outline-sky-500/70 rounded-xs ${className}`}
    >
      {children}

      {/* Canva Corner Resize Handle */}
      <div
        data-studio-ui="true"
        onPointerDown={startDrag}
        onClick={(e) => e.stopPropagation()}
        title={`Drag corner to resize ${label}`}
        className={`no-print studio-edit-indicator opacity-0 group-hover/rbox:opacity-100 transition-opacity absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 rounded-full bg-white border-2 border-sky-600 shadow-md z-30 ${
          resizeWidth && resizeHeight
            ? 'cursor-nwse-resize'
            : resizeWidth
            ? 'cursor-ew-resize'
            : 'cursor-ns-resize'
        }`}
      />

      {liveInfo && (
        <span
          data-studio-ui="true"
          className="no-print studio-edit-indicator absolute -top-5 right-0 z-40 px-1.5 py-0.5 rounded bg-slate-900 text-white font-mono text-[9px] font-bold shadow-md whitespace-nowrap"
        >
          {label}: {liveInfo}
        </span>
      )}
    </div>
  );
}

interface BioSplitDividerHandleProps {
  enabled: boolean;
  label: string;
  currentWidthPx: number;
  minPx?: number;
  maxPx?: number;
  onChangeWidth: (nextPx: number) => void;
}

export function BioSplitDividerHandle({
  enabled,
  label,
  currentWidthPx,
  minPx = 70,
  maxPx = 190,
  onChangeWidth,
}: BioSplitDividerHandleProps) {
  const [liveW, setLiveW] = useState<number | null>(null);

  if (!enabled) return null;

  const handleDown = (e: React.PointerEvent<HTMLSpanElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const sheetEl = (e.currentTarget as HTMLElement).closest<HTMLElement>('.a4-marksheet-sheet');
    const scale =
      sheetEl && sheetEl.offsetWidth > 0
        ? sheetEl.getBoundingClientRect().width / sheetEl.offsetWidth
        : 1;
    const startX = e.clientX;
    const base = currentWidthPx;

    const onMove = (moveEvt: PointerEvent) => {
      const next = Math.round(
        Math.min(maxPx, Math.max(minPx, base + (moveEvt.clientX - startX) / scale))
      );
      setLiveW(next);
      onChangeWidth(next);
    };

    const onUp = () => {
      setLiveW(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <span
      data-studio-ui="true"
      onPointerDown={handleDown}
      onClick={(e) => e.stopPropagation()}
      title={`Drag to resize ${label} width`}
      className="no-print studio-edit-indicator relative inline-flex items-center justify-center w-3.5 h-4 cursor-ew-resize text-sky-600/80 hover:text-sky-700 align-middle"
    >
      <MoveHorizontal className="w-2.5 h-2.5" />
      {liveW !== null && (
        <span className="absolute -top-5 left-1/2 -translate-x-1/2 z-40 px-1.5 py-0.5 rounded bg-slate-900 text-white font-mono text-[9px] font-bold whitespace-nowrap shadow-md">
          {liveW}px
        </span>
      )}
    </span>
  );
}

interface CanvaDropPlacementZoneProps {
  placementId: 'below-header' | 'above-table' | 'below-summary' | 'above-signatures';
  label: string;
  enabled: boolean;
  isDraggingPaletteItem: boolean;
}

function CanvaDropPlacementZoneInner({
  placementId,
  label,
}: {
  placementId: 'below-header' | 'above-table' | 'below-summary' | 'above-signatures';
  label: string;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `drop:${placementId}`,
  });

  return (
    <div
      ref={setNodeRef}
      data-studio-ui="true"
      className={`no-print studio-edit-indicator my-1 py-2 px-3 rounded-lg border-2 border-dashed text-center text-[10px] font-sans font-bold uppercase tracking-wider transition-all ${
        isOver
          ? 'border-sky-600 bg-sky-100/90 text-sky-900 scale-[1.01] shadow-sm'
          : 'border-sky-400/60 bg-sky-50/60 text-sky-700'
      }`}
    >
      Drop Element Here — {label}
    </div>
  );
}

export function CanvaDropPlacementZone({
  placementId,
  label,
  enabled,
  isDraggingPaletteItem,
}: CanvaDropPlacementZoneProps) {
  if (!enabled || !isDraggingPaletteItem) return null;
  return <CanvaDropPlacementZoneInner placementId={placementId} label={label} />;
}
