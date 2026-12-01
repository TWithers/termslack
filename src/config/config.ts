import type { PixelSize } from "../pixelSize";
import { readToml, writeTextAtomic } from "./files";
import { configFile } from "./paths";

/**
 * A workspace's section of `config.toml`. The setup-recorded fields (team and
 * user names and IDs, app ID, client ID, manifest hash) live in the state file
 * now; they appear here only when an older termslack wrote them, and are read as a
 * fallback (see `loadWorkspace`).
 */
export type WorkspaceConfig = {
  teamId: string;
  teamName?: string;
  userId?: string;
  userName?: string;
  appId?: string;
  clientId?: string;
  manifestHash?: string;
  /** How many of the most recent DMs the sidebar lists (the user edits this). */
  recentDms?: number;
  /** Named sidebar sections, in order (the user edits these). Unvalidated: see `parseSections`. */
  sections?: unknown;
};

/** A sidebar section the user defined: a name and the channels in it, by name (with or without `#`) or ID. */
export type SectionConfig = {
  name: string;
  channels: string[];
};

/**
 * The usable sections in a workspace's configured `sections`, in order.
 * Lenient: anything that isn't a list of `{name, channels}` tables is
 * ignored, as are non-string channels and repeats of an earlier section's
 * name.
 */
export function parseSections(configured: unknown): SectionConfig[] {
  if (!Array.isArray(configured)) {
    return [];
  }

  const sections: SectionConfig[] = [];

  for (const item of configured) {
    if (typeof item !== "object" || item === null) {
      continue;
    }

    const { name, channels } = item as Record<string, unknown>;

    if (typeof name !== "string" || !name.trim() || !Array.isArray(channels)) {
      continue;
    }

    if (sections.some((section) => section.name === name.trim())) {
      continue;
    }

    sections.push({
      name: name.trim(),
      channels: channels.flatMap((channel) =>
        typeof channel === "string" && channel.trim() ? [channel.trim()] : [],
      ),
    });
  }

  return sections;
}

export const defaultRecentDms = 10;

/** The configured `recentDms`, or the default unless it is a positive whole number. */
export function recentDmLimit(configured: unknown): number {
  return typeof configured === "number" &&
    Number.isInteger(configured) &&
    configured > 0
    ? configured
    : defaultRecentDms;
}

/**
 * Whether the user turned on the kitty keyboard protocol (the top-level
 * `kittyKeyboard` in `config.toml`). Off unless it is exactly `true`.
 */
export function kittyKeyboardEnabled(configured: unknown): boolean {
  return configured === true;
}

export type NotificationLevel = "desktop" | "bell" | "off";

const notificationLevels: readonly unknown[] = ["desktop", "bell", "off"];

/**
 * How termslack alerts the user (the top-level `notifications` in
 * `config.toml`). An explicit valid `notifications` wins; otherwise the old
 * settings still count: `bell = false` means off, then
 * `desktopNotifications = false` means the bell only. An invalid
 * `notifications` means desktop, and comes back as `unknown` (its text) so the
 * status line can name it.
 */
export function notificationLevel(
  config: Pick<Config, "notifications" | "bell" | "desktopNotifications">,
): { level: NotificationLevel; unknown?: string } {
  const { notifications, bell, desktopNotifications } = config;

  if (notificationLevels.includes(notifications)) {
    return { level: notifications as NotificationLevel };
  }

  if (notifications !== undefined) {
    return { level: "desktop", unknown: String(notifications) };
  }

  if (bell === false) {
    return { level: "off" };
  }

  return { level: desktopNotifications === false ? "bell" : "desktop" };
}

/**
 * The theme the user chose (the top-level `theme` in `config.toml`), as text
 * to look up: nothing when it is not set, otherwise the configured value, so
 * a value that is no theme's name can be named in the warning.
 */
export function chosenThemeName(configured: unknown): string | undefined {
  if (configured === undefined) {
    return undefined;
  }

  return typeof configured === "string" ? configured : String(configured);
}

const imageCellSizeText = /^(\d+)\s*[x×]\s*(\d+)$/i;

/**
 * The cell size the user set (the top-level `imageCellSize` in `config.toml`,
 * `"8x21"`: width by height in pixels), which replaces what the terminal
 * reports. Off when it is not set; a value that isn't two positive whole
 * numbers is ignored and comes back as `unknown` (its text) so the status
 * line can name it.
 */
export function imageCellSize(configured: unknown): {
  cell?: PixelSize;
  unknown?: string;
} {
  if (configured === undefined) {
    return {};
  }

  const match = imageCellSizeText.exec(
    typeof configured === "string" ? configured.trim() : "",
  );
  const width = Number(match?.[1]);
  const height = Number(match?.[2]);

  if (!match || width < 1 || height < 1) {
    return { unknown: String(configured) };
  }

  return { cell: { width, height } };
}

const sectionHeader = /^\s*\[\[?\s*[\w"'.\- ]+\]\]?\s*(#.*)?$/;
const keyLine = /^\s*[\w"'.\-]+\s*=/;
const themeLine = /^\s*theme\s*=/;

/**
 * `text`, a config file's TOML, with the top-level `theme` set to `name`,
 * and nothing else changed (comments, order and other keys stay as written):
 * an existing `theme = …` line is replaced, else one is added above the first
 * top-level key or, with none, the first `[section]` (and the comment above it).
 */
export function withThemeLine(text: string, name: string): string {
  const line = `theme = ${JSON.stringify(name)}`;
  const lines = text === "" ? [] : text.replace(/\n$/, "").split("\n");
  const firstSection = lines.findIndex((each) => sectionHeader.test(each));
  const topLevel = lines.slice(
    0,
    firstSection === -1 ? lines.length : firstSection,
  );
  const existing = topLevel.findIndex((each) => themeLine.test(each));

  if (existing !== -1) {
    lines[existing] = line;

    return `${lines.join("\n")}\n`;
  }

  // Before the first top-level key, never after one: a key's value may run
  // over several lines (a multi-line array), and a line after it could land
  // inside the value.
  const firstKey = topLevel.findIndex((each) => keyLine.test(each));
  const before = firstKey === -1 ? firstSection : firstKey;

  if (before === -1) {
    lines.push(line);

    return `${lines.join("\n")}\n`;
  }

  let at = before;

  while (at > 0 && lines[at - 1]!.trimStart().startsWith("#")) {
    at--;
  }

  lines.splice(at, 0, ...(firstKey === -1 ? [line, ""] : [line]));

  return `${lines.join("\n")}\n`;
}

/** Saves `name` as the config's `theme`, editing just that line of the file (see `withThemeLine`). */
export async function saveThemeChoice(name: string): Promise<void> {
  const file = Bun.file(configFile);
  const text = (await file.exists()) ? await file.text() : "";

  await writeTextAtomic(configFile, withThemeLine(text, name), 0o644);
}

export type Config = {
  defaultWorkspace?: string;
  /** Ask the terminal for the kitty keyboard protocol, so Shift+Enter inserts a newline (the user edits this). Unvalidated: see `kittyKeyboardEnabled`. */
  kittyKeyboard?: unknown;
  /** How to alert for mentions and DMs: `desktop` (the default), `bell` or `off` (the user edits this). Unvalidated: see `notificationLevel`. */
  notifications?: unknown;
  /** Older setting: `false` means `notifications = "off"`. Unvalidated: see `notificationLevel`. */
  bell?: unknown;
  /** Older setting: `false` means `notifications = "bell"`. Unvalidated: see `notificationLevel`. */
  desktopNotifications?: unknown;
  /** The theme to paint with, by name: `slack-dark` (the default) or one of Omarchy's (the user edits this). Unvalidated: see `chosenThemeName`. */
  theme?: unknown;
  /** The size of a terminal cell in pixels as `"WIDTHxHEIGHT"`, for terminals that report it wrongly (the user edits this). Unvalidated: see `imageCellSize`. */
  imageCellSize?: unknown;
  workspaces: Record<string, WorkspaceConfig>;
};

export async function loadConfig(): Promise<Config> {
  const config = await readToml<Partial<Config>>(configFile, {});

  return { ...config, workspaces: config.workspaces ?? {} };
}
