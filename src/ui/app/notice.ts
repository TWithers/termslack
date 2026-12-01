import { useSyncExternalStore } from "react";
import { applyTheme, defaultThemeName } from "../theme";

/** A note the status line shows once it is set. */
export type Notice = {
  current(): string | undefined;
  subscribe(listener: () => void): () => void;
};

/** A notice and the way to set it; only the first note counts. */
export function createNotice(): Notice & { set(note: string): void } {
  let note: string | undefined;
  const listeners = new Set<() => void>();

  return {
    current: () => note,
    subscribe(listener) {
      listeners.add(listener);

      return () => void listeners.delete(listener);
    },
    set(next) {
      if (note !== undefined) {
        return;
      }

      note = next;
      listeners.forEach((listener) => listener());
    },
  };
}

/**
 * Sets the notice for each warning about the user's config, only the first
 * of them counting: a `themeName` that names no theme (the default theme is
 * applied instead), the text of a notifications setting that is none of the
 * three, and the text of an `imageCellSize` that is no size.
 */
export function startupNotices(
  notice: { set(note: string): void },
  {
    themeName,
    unknownNotifications,
    unknownImageCellSize,
  }: {
    themeName?: string;
    unknownNotifications?: string;
    unknownImageCellSize?: string;
  },
): void {
  if (themeName !== undefined && !applyTheme(themeName)) {
    applyTheme(defaultThemeName);
    notice.set(
      `Unknown theme "${themeName}", using ${defaultThemeName}. See docs/guide.md for the names.`,
    );
  }

  if (unknownNotifications !== undefined) {
    notice.set(
      `Unknown notifications "${unknownNotifications}", using desktop. Use "desktop", "bell" or "off".`,
    );
  }

  if (unknownImageCellSize !== undefined) {
    notice.set(
      `Unknown imageCellSize "${unknownImageCellSize}", ignoring it. Use the cell's width and height in pixels, like "8x21".`,
    );
  }
}

const noNotice: Notice = {
  current: () => undefined,
  subscribe: () => () => {},
};

export function useNotice(notice: Notice = noNotice): string | undefined {
  return useSyncExternalStore(notice.subscribe, notice.current);
}
