export interface ConsoleKeyboardEventLike {
  readonly code?: string;
  readonly key?: string;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
  readonly altKey?: boolean;
  readonly target?: { readonly tagName?: string; readonly isContentEditable?: boolean } | null;
  preventDefault?: () => void;
}

export interface ConsoleKeyboardControls {
  readonly isPlaying: () => boolean;
  readonly onPlay: () => void;
  readonly onPause: () => void;
  readonly onStop: () => void;
  readonly onReset: () => void;
}

export function handleConsoleKeydown(
  ev: ConsoleKeyboardEventLike,
  controls: ConsoleKeyboardControls
): "play" | "pause" | "stop" | "reset" | null {
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return null;
  const tag = ev.target?.tagName?.toUpperCase();
  if (tag === "TEXTAREA" || tag === "INPUT" || tag === "SELECT" || ev.target?.isContentEditable) return null;

  if (ev.code === "Space" || ev.key === " ") {
    ev.preventDefault?.();
    if (controls.isPlaying()) {
      controls.onPause();
      return "pause";
    }
    controls.onPlay();
    return "play";
  }
  if (ev.code === "KeyS" || ev.key === "s" || ev.key === "S") {
    ev.preventDefault?.();
    controls.onStop();
    return "stop";
  }
  if (ev.code === "KeyR" || ev.key === "r" || ev.key === "R") {
    ev.preventDefault?.();
    controls.onReset();
    return "reset";
  }
  return null;
}
