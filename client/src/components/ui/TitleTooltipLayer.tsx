import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface TipState {
  text: string;
  rect: DOMRect;
}

const MAX_WIDTH = 300;
const GAP = 8;
const VIEWPORT_MARGIN = 8;
const SHOW_DELAY_MS = 160;

/**
 * Replaces the browser's native `title` tooltip with one card in the TMS look:
 * card background, border, soft shadow and a primary accent. It works on every
 * element that already has a `title`, with no per-page changes.
 */
export default function TitleTooltipLayer() {
  const [tip, setTip] = useState<TipState | null>(null);
  const anchorRef = useRef<HTMLElement | null>(null);
  const showTimer = useRef<number | null>(null);
  const hideTimer = useRef<number | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{
    left: number; top: number; placement: 'top' | 'bottom'; arrowLeft: number;
  } | null>(null);

  const clearTimers = useCallback(() => {
    if (showTimer.current !== null) { window.clearTimeout(showTimer.current); showTimer.current = null; }
    if (hideTimer.current !== null) { window.clearTimeout(hideTimer.current); hideTimer.current = null; }
  }, []);

  const restoreTitle = useCallback(() => {
    const el = anchorRef.current;
    if (el) {
      const original = el.dataset.hapTitle;
      if (original !== undefined) {
        delete el.dataset.hapTitle;
        if (!el.hasAttribute('title')) el.setAttribute('title', original);
      }
    }
    anchorRef.current = null;
  }, []);

  const hide = useCallback(() => {
    clearTimers();
    restoreTitle();
    setTip(null);
    setCoords(null);
  }, [clearTimers, restoreTitle]);

  const scheduleHide = useCallback(() => {
    clearTimers();
    hideTimer.current = window.setTimeout(hide, 40);
  }, [clearTimers, hide]);

  const scheduleShow = useCallback((el: HTMLElement) => {
    clearTimers();
    const text = (el.getAttribute('title') || '').trim();
    if (!text) return;

    showTimer.current = window.setTimeout(() => {
      showTimer.current = null;
      if (!el.isConnected) return;

      // Suppress the native tooltip by moving the text to a data attribute.
      const previous = anchorRef.current;
      if (previous && previous !== el) {
        const prevOriginal = previous.dataset.hapTitle;
        delete previous.dataset.hapTitle;
        if (prevOriginal !== undefined && !previous.hasAttribute('title')) {
          previous.setAttribute('title', prevOriginal);
        }
      }
      el.dataset.hapTitle = text;
      el.removeAttribute('title');
      anchorRef.current = el;
      setTip({ text, rect: el.getBoundingClientRect() });
    }, SHOW_DELAY_MS);
  }, [clearTimers]);

  useEffect(() => {
    const findTarget = (node: EventTarget | null): HTMLElement | null => {
      if (!(node instanceof Element)) return null;
      const el = node.closest('[title]') as HTMLElement | null;
      if (!el) return null;
      if (el.closest('[data-hap-tooltip-layer]')) return null;
      if (el.hasAttribute('data-hap-tooltip-ignore')) return null;
      return el;
    };

    const onMouseOver = (e: MouseEvent) => {
      const el = findTarget(e.target);
      if (!el || el === anchorRef.current) return;
      // Moving into the element that is already showing keeps the card open.
      scheduleShow(el);
    };

    const onMouseOut = (e: MouseEvent) => {
      const related = e.relatedTarget as Element | null;
      if (anchorRef.current && related && anchorRef.current.contains(related)) return;
      if (related && findTarget(related) === anchorRef.current) return;
      scheduleHide();
    };

    const onLeaveWindow = () => scheduleHide();
    const onScroll = () => { if (anchorRef.current) hide(); };
    const onMouseDown = () => { if (anchorRef.current) hide(); };

    document.addEventListener('mouseover', onMouseOver, true);
    document.addEventListener('mouseout', onMouseOut, true);
    document.addEventListener('mousedown', onMouseDown, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('blur', onLeaveWindow);
    document.documentElement.addEventListener('mouseleave', onLeaveWindow);
    return () => {
      document.removeEventListener('mouseover', onMouseOver, true);
      document.removeEventListener('mouseout', onMouseOut, true);
      document.removeEventListener('mousedown', onMouseDown, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('blur', onLeaveWindow);
      document.documentElement.removeEventListener('mouseleave', onLeaveWindow);
      clearTimers();
      restoreTitle();
    };
  }, [clearTimers, hide, restoreTitle, scheduleHide, scheduleShow]);

  useLayoutEffect(() => {
    if (!tip || !cardRef.current) return;
    const card = cardRef.current.getBoundingClientRect();
    const { rect } = tip;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    const fitsAbove = rect.top - card.height - GAP >= VIEWPORT_MARGIN;
    const placement: 'top' | 'bottom' = fitsAbove ? 'top' : 'bottom';
    const rawTop = placement === 'top' ? rect.top - card.height - GAP : rect.bottom + GAP;
    const top = Math.max(VIEWPORT_MARGIN, Math.min(rawTop, vh - card.height - VIEWPORT_MARGIN));

    const anchorCenter = rect.left + rect.width / 2;
    const left = Math.max(
      VIEWPORT_MARGIN,
      Math.min(anchorCenter - card.width / 2, vw - card.width - VIEWPORT_MARGIN),
    );
    const arrowLeft = Math.max(14, Math.min(anchorCenter - left, card.width - 14));

    setCoords({ left, top, placement, arrowLeft });
  }, [tip]);

  if (!tip || typeof document === 'undefined') return null;

  return createPortal(
    <div
      data-hap-tooltip-layer
      className="fixed z-[100000] pointer-events-none animate-fade-in"
      style={{
        left: coords?.left ?? 0,
        top: coords?.top ?? 0,
        visibility: coords ? 'visible' : 'hidden',
      }}
    >
      <div className="relative">
        <div
          ref={cardRef}
          role="tooltip"
          className="relative z-10 max-w-[300px] rounded-xl border border-border bg-card px-3 py-2 text-[12px] font-medium leading-relaxed text-text shadow-[0_10px_30px_-8px_rgba(15,23,42,0.35)] whitespace-pre-line break-words"
          style={{ maxWidth: MAX_WIDTH }}
        >
          <span className="mr-2 inline-block h-1.5 w-1.5 -translate-y-px rounded-full bg-primary align-middle" />
          {tip.text}
        </div>
        {coords && (
          <span
            aria-hidden="true"
            className="absolute z-0 h-2.5 w-2.5 rotate-45 border border-border bg-card"
            style={{
              left: coords.arrowLeft - 5,
              top: coords.placement === 'top' ? undefined : -5,
              bottom: coords.placement === 'top' ? -5 : undefined,
            }}
          />
        )}
      </div>
    </div>,
    document.body,
  );
}
