'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';

export type HapticKind = 'light' | 'medium' | 'warning' | 'success';

/**
 * Trigger subtle tactile vibration on supported devices, degrading silently elsewhere.
 */
export function triggerHaptic(kind: HapticKind = 'light'): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
    return;
  }
  const pattern: number | number[] =
    kind === 'light'
      ? 8
      : kind === 'medium'
        ? 14
        : kind === 'success'
          ? [10, 30, 14]
          : [18, 35, 28];
  try {
    navigator.vibrate(pattern);
  } catch {
    // Ignore restricted/unsupported vibration contexts
  }
}

/**
 * Safe localStorage JSON reader for SSR / restricted browser storage contexts.
 */
export function readStoredJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/**
 * Safe localStorage JSON writer.
 */
export function writeStoredJson<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota / private mode failures
  }
}

/**
 * Tracks browser connectivity for graceful offline degradation.
 */
export function useOnlineStatus(): boolean {
  const [online, setOnline] = useState(true);

  useEffect(() => {
    if (typeof navigator !== 'undefined') {
      setOnline(navigator.onLine);
    }
    const handleOnline = () => setOnline(true);
    const handleOffline = () => setOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return online;
}

export interface HoldToConfirmOptions {
  durationMs?: number;
  tolerancePx?: number;
  disabled?: boolean;
  onConfirm: () => void;
}

/**
 * Hysteresis hold-to-confirm gesture hook with pointer capture, drift tolerance,
 * early-release cancellation, rAF progress telemetry, and keyboard hold support.
 */
export function useHoldToConfirm({
  durationMs = 650,
  tolerancePx = 12,
  disabled = false,
  onConfirm,
}: HoldToConfirmOptions) {
  const [holding, setHolding] = useState(false);
  const [progress, setProgress] = useState(0);

  const rafRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);
  const originRef = useRef<{ x: number; y: number } | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const completedRef = useRef(false);
  const onConfirmRef = useRef(onConfirm);
  onConfirmRef.current = onConfirm;

  const cancel = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    originRef.current = null;
    pointerIdRef.current = null;
    completedRef.current = false;
    setHolding(false);
    setProgress(0);
  }, []);

  useEffect(() => cancel, [cancel]);

  useEffect(() => {
    if (disabled && holding) cancel();
  }, [disabled, holding, cancel]);

  const startLoop = useCallback(() => {
    completedRef.current = false;
    startTimeRef.current = performance.now();
    setHolding(true);
    triggerHaptic('light');

    const step = (now: number) => {
      const elapsed = now - startTimeRef.current;
      const pct = Math.min(1, elapsed / durationMs);
      setProgress(pct);
      if (pct >= 1) {
        rafRef.current = null;
        completedRef.current = true;
        setHolding(false);
        setProgress(0);
        triggerHaptic('warning');
        onConfirmRef.current();
        return;
      }
      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
  }, [durationMs]);

  const onPointerDown = useCallback(
    (e: PointerEvent<HTMLButtonElement>) => {
      if (disabled || e.button !== 0) return;
      originRef.current = { x: e.clientX, y: e.clientY };
      pointerIdRef.current = e.pointerId;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Synthetic events may lack active pointer capture
      }
      startLoop();
    },
    [disabled, startLoop],
  );

  const onPointerMove = useCallback(
    (e: PointerEvent<HTMLButtonElement>) => {
      if (!holding || !originRef.current) return;
      const dx = e.clientX - originRef.current.x;
      const dy = e.clientY - originRef.current.y;
      if (Math.hypot(dx, dy) > tolerancePx) {
        cancel();
      }
    },
    [holding, tolerancePx, cancel],
  );

  const finishPointer = useCallback(
    (e: PointerEvent<HTMLButtonElement>) => {
      if (pointerIdRef.current !== null) {
        try {
          if (e.currentTarget.hasPointerCapture(pointerIdRef.current)) {
            e.currentTarget.releasePointerCapture(pointerIdRef.current);
          }
        } catch {
          // Ignore release mismatch
        }
      }
      if (!completedRef.current) {
        cancel();
      } else {
        originRef.current = null;
        pointerIdRef.current = null;
        completedRef.current = false;
      }
    },
    [cancel],
  );

  const onKeyDown = useCallback(
    (e: KeyboardEvent<HTMLButtonElement>) => {
      if (disabled) return;
      if ((e.key === ' ' || e.key === 'Enter') && !e.repeat && !holding) {
        e.preventDefault();
        startLoop();
      }
    },
    [disabled, holding, startLoop],
  );

  const onKeyUp = useCallback(
    (e: KeyboardEvent<HTMLButtonElement>) => {
      if (e.key === ' ' || e.key === 'Enter') {
        if (!completedRef.current) {
          cancel();
        }
      }
    },
    [cancel],
  );

  return {
    holding,
    progress,
    bind: {
      onPointerDown,
      onPointerMove,
      onPointerUp: finishPointer,
      onPointerCancel: finishPointer,
      onKeyDown,
      onKeyUp,
      onBlur: cancel,
    },
  };
}
