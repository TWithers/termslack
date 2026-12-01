import { render, type RenderOptions } from "ink";
import { App, type AppProps } from "./App";
import { startDesktopNotifier, type DesktopNotifier } from "./desktopNotifications";
import {
  createMouseSource,
  mouseReportingOff,
  mouseReportingOn,
} from "./mouse";
import type { NotificationLevel } from "../../config/config";
import { createFramePainter } from "./framePainter";
import { graphicsFrom, type TerminalGraphics } from "./graphics";
import type { PixelSize } from "../../pixelSize";
import { createNotice, startupNotices } from "./notice";
import { createNotificationActions } from "./notificationActions";
import { createTerminalProbe, terminalProbe } from "./terminalAnswers";
import {
  focusReportingOff,
  focusReportingOn,
  ringBell,
  withoutFocusReports,
} from "./terminalFocus";
import {
  restoreTitle,
  saveTitle,
  setTitle,
  workspaceTitle,
} from "./terminalTitle";

/** Where quit signals come from. Defaults to `process`; tests pass an emitter. */
export type SignalSource = {
  on(signal: "SIGINT" | "SIGTERM", listener: () => void): unknown;
  off(signal: "SIGINT" | "SIGTERM", listener: () => void): unknown;
};

export type RunOptions = Pick<RenderOptions, "stdout" | "stdin"> & {
  signals?: SignalSource;
  /**
   * Whether to ask the terminal for the kitty keyboard protocol, which lets
   * Shift+Enter be told from Enter. Off by default: some terminals and
   * multiplexers mishandle the query, so the config opts in. Alt+Enter and
   * Ctrl+J insert a newline either way.
   */
  kittyKeyboard?: boolean;
  /** The theme to paint with (the config's `theme`). Default: the one already applied. An unknown name means the default, and the status line says so in the status line. */
  themeName?: string;
  /**
   * How mentions and DMs alert (the config's `notifications`): `desktop` shows
   * a desktop notification where the terminal supports one and rings the bell
   * until then and where it doesn't, `bell` only rings, `off` does neither.
   * Without a TTY `desktop` behaves as `bell`. Default `bell`, so a run that
   * isn't asked for notifications sends the terminal no probe; the config
   * reader defaults to `desktop`.
   */
  notifications?: NotificationLevel;
  /** A configured `notifications` value that is no level, named once in the status line. */
  unknownNotifications?: string;
  /** The size of a terminal cell in pixels, from the config's `imageCellSize`; it replaces what the terminal reports. Default: the terminal's own report. */
  imageCellSize?: PixelSize;
  /** A configured `imageCellSize` that is no size, named once in the status line. */
  unknownImageCellSize?: string;
  /** Rings the bell. Default: writes the bell character to stdout. */
  ringBell?: () => void;
  /** The terminal's environment, where `TERM_PROGRAM` names it. Default: `process.env`. */
  env?: Record<string, string | undefined>;
  /** How long to wait for the terminal to answer the startup probe, in ms. Default 1000. */
  probeTimeoutMs?: number;
};

const quitSignals = ["SIGINT", "SIGTERM"] as const;

/**
 * Takes over the terminal (on its own screen, so the shell's content comes
 * back afterwards) and resolves once the user quits, by `q`, Ctrl+C, or a
 * SIGINT/SIGTERM from outside (closing the tab, `kill`). The session is
 * disconnected, the terminal restored and the remembered conversation saved
 * by then.
 */
export async function runApp(
  props: AppProps,
  {
    signals = process,
    kittyKeyboard = false,
    themeName,
    notifications = "bell",
    unknownNotifications,
    imageCellSize,
    unknownImageCellSize,
    ringBell: ring,
    env = process.env,
    probeTimeoutMs = 1000,
    ...streams
  }: RunOptions = {},
): Promise<void> {
  const stdout = streams.stdout ?? process.stdout;
  const painter = createFramePainter(stdout as NodeJS.WriteStream);
  const mouse = createMouseSource();
  const notificationActions = createNotificationActions();
  let notifier: DesktopNotifier | undefined;
  let probe: ReturnType<typeof createTerminalProbe> | undefined;
  const stdin = withoutFocusReports(
    streams.stdin ?? process.stdin,
    (focused) => {
      props.session.setTerminalFocused(focused);

      if (focused) {
        notificationActions.windowFocused();
      }

      if (!focused) {
        mouse.blur();
      }
    },
    mouse.emit,
    (answer) => {
      if (answer.kind !== "notificationClick") {
        probe?.answer(answer);

        return;
      }

      const target = notifier?.activate(answer.identifier);

      if (target) {
        notificationActions.activate(target);
      }
    },
    () => probe?.running === true,
  );
  const notice = createNotice();

  startupNotices(notice, {
    themeName,
    unknownNotifications,
    unknownImageCellSize,
  });

  const ringTheBell = ring ?? (() => void stdout.write(ringBell));
  const hasTerminal = (stdout as { isTTY?: boolean }).isTTY === true;
  const desktopWanted = notifications === "desktop" && hasTerminal;
  const appWith = (graphics: TerminalGraphics) => (
    <App
      {...props}
      notice={notice}
      mouse={mouse}
      notificationActions={notificationActions}
      graphics={graphics}
    />
  );

  if (hasTerminal) {
    // The probe finishes after the first draw: the result reaches the App by
    // rendering it again with the `graphics` it describes.
    probe = createTerminalProbe(probeTimeoutMs, (result) => {
      instance.rerender(
        appWith(
          graphicsFrom(result, {
            painter,
            stdout: stdout as { columns?: number; rows?: number },
            imageCellSize,
            termProgram: env.TERM_PROGRAM,
          }),
        ),
      );

      if (desktopWanted) {
        notifier = startDesktopNotifier(result, {
          session: props.session,
          stdout,
          termProgram: env.TERM_PROGRAM,
          notice,
          notificationActions,
        });
      }
    });
  }

  const instance = render(
    appWith(
      hasTerminal
        ? { painter, probing: true }
        : { cellSize: imageCellSize },
    ),
    {
      ...streams,
      stdout: painter.stdout,
      stdin,
      alternateScreen: true,
      // Ink treats any environment with CI set as non-interactive and draws only
      // the last frame; termslack is interactive whenever it has a terminal.
      interactive: hasTerminal,
      exitOnCtrlC: false,
      ...(kittyKeyboard ? { kittyKeyboard: { mode: "auto" as const } } : {}),
    },
  );
  const quit = () => instance.unmount();
  const restoreTerminal = () => {
    notifier?.closeAll();
    painter.deleteAllKitty();
    stdout.write(mouseReportingOff + focusReportingOff + restoreTitle);
  };
  const stopListeningForAlerts =
    notifications !== "off"
      ? props.session.subscribeToNotifications((notification) =>
          notifier ? notifier.show(notification) : ringTheBell(),
        )
      : undefined;

  stdout.write(
    saveTitle +
      setTitle(workspaceTitle(props.workspaceName)) +
      focusReportingOn +
      mouseReportingOn +
      (hasTerminal ? terminalProbe(desktopWanted) : ""),
  );
  process.once("exit", restoreTerminal);

  for (const signal of quitSignals) {
    signals.on(signal, quit);
  }

  try {
    await instance.waitUntilExit();
  } finally {
    process.off("exit", restoreTerminal);
    restoreTerminal();
    probe?.stop();
    stopListeningForAlerts?.();

    for (const signal of quitSignals) {
      signals.off(signal, quit);
    }
  }

  await props.session.stop();
  await props.conversationMemory?.flush();
  await props.collapseMemory?.flush();
  await props.hideMutedMemory?.flush();
}
