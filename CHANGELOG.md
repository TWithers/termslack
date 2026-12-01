# Changelog

## 0.5.0 - 2026-12-01

### Added

- Each file in a message is its own label (`[report.pdf]`) instead of one `[files: …]` line, and clicking one opens it in your browser: its Slack page, or its own address for a file stored elsewhere (Google Drive, Dropbox). Labels are highlighted under the mouse pointer. A deleted file, or one Slack's free plan hides, shows its label but does nothing.
- An image viewer. Images are marked `▣`: uploaded images (files Slack made a preview of), images in app messages, and the images in Slack's link previews. Click an image's label, or press `v` on the selected message in the message pane or the thread pane, to open it over the panes. `←`/`→` (or `h`/`l`) step through the message's images, `o` opens the image in your browser, and `Esc` or a click outside closes it. If the message is deleted, or an edit removes the image, the viewer closes and the status line says why.
- In Ghostty and kitty (kitty graphics) and iTerm2 (inline images) the viewer shows images at full resolution; other terminals get a coloured half-block preview, marked "low-resolution preview". termslack asks the terminal what it can draw at startup.
- Images download only when you open them, at the smallest size that fills the viewer, and the last 20 are kept for the session. Your Slack token goes only to Slack's own hosts; images from anywhere else are downloaded without it.
- `imageCellSize` in `config.toml` (for example `imageCellSize = "8x21"`) corrects terminals that report their cell size wrongly, which stretches half-block previews. Solo is one; see docs/guide.md.
- Files Slack only partly describes in a message (common in Slack Connect channels) show as `[file]` until termslack fetches their details, then work like any other file.

### Changed

- Images in app messages and link previews show as `[▣ name]` labels instead of their addresses, and copying a message with `y` leaves them out, like buttons.
- termslack asks the terminal its startup questions whatever `notifications` is set to (before, only with desktop notifications on), because the image viewer needs the answers.

## 0.4.1 - 2026-11-19

### Added

- `y` in the message pane or the thread pane copies the selected message's text to the clipboard, as plain text: what the pane shows without bold, code styling, quote or colour bars, with mentions, channels and emoji as drawn and a link's address after its label. Buttons, file names and `(edited)` are left out. It uses OSC 52, so the terminal does the copying (also over SSH); iTerm2 needs clipboard access allowed, Terminal.app doesn't support it and tmux needs `set -g set-clipboard on`.

## 0.4.0 - 2026-11-19

### Added

- Buttons in messages can be clicked: a button with a web address (`[View task]`) opens it in your browser; any other button or menu would send an action to the app that posted it, which termslack can't do, so the status line says so. Link buttons are also terminal hyperlinks.
- The button under the mouse pointer is highlighted.
- Legacy attachment buttons (`actions`) show as labels.

### Fixed

- Attachments built from Block Kit blocks (ClickUp's task messages, for one) show their blocks inside the colour bar instead of nothing, and give a notification text when they have no other.
- Button labels no longer wrap across two lines.

## 0.3.0 - 2026-11-18

### Added

- Each channel can notify for mentions only (the default), every message, or nothing, chosen from the channel menu (`m` then `n`) and remembered per workspace.
- Desktop notifications come from the terminal itself: termslack asks the terminal what it supports at startup and uses kitty's OSC 99 (and Solo's), Ghostty's OSC 777 or iTerm2's OSC 9. They follow the terminal's own notification settings.
- In kitty, clicking a notification brings the terminal forward and opens the conversation (and the thread, for a thread reply); each conversation keeps one notification, replaced by newer messages; DMs are critical; a notification closes once you open its conversation, and any still shown close when termslack quits.

### Changed

- One `notifications` setting replaces `bell` and `desktopNotifications`: `"desktop"` (the default), `"bell"` or `"off"`. With `"desktop"` the bell rings only where the terminal can't show a notification. Old `bell = false` and `desktopNotifications = false` settings still work.
- Desktop notifications are on by default.
- Notifications come at most every 5 seconds instead of once a minute.

### Removed

- Desktop notifications through `osascript` and `notify-send`.

## 0.2.1 - 2026-11-17

### Fixed

- The reconnect tests no longer fail intermittently: they gave the Slack SDK only 50 ms to see a pong, so a slow frame made it drop a healthy connection and lose the events sent to it. No change to termslack itself.

## 0.2.0 - 2026-11-16

### Added

- Links in messages, search results and channel details are terminal hyperlinks (OSC 8): click a label, or the address after it, to open it in terminals that support them. Only `http`, `https` and `mailto` addresses are linked.

### Changed

- The sidebar, panes and popups are rounded boxes with their titles on the border; the focused one is drawn in the focus colour. Each pane's input sits inside it under a divider.
- The status bar is gone: the message pane's bottom border is now the status line (a question, else notices, else the keys for what has focus), and the connection moves to the sidebar's bottom border. Popups show their keys on their bottom border.
- Keys in the key hints are drawn in the theme's focus colour so they stand out from what they do.
- README is now short; details moved to docs/guide.md and CONTRIBUTING.md.

### Fixed

- Emoji-styled symbols (❤️, ⚠️) are drawn as their plain one-cell symbol and keycaps (1️⃣) as their character, so rows line up in every terminal.
- On macOS, startup no longer shows the Keychain password prompt many times: each workspace's credentials are read once per run and written only when they change.

## 0.1.0 - 2026-11-13

First release.

- A full-screen terminal client for one Slack workspace: channels, private channels, DMs and group DMs, read and written from the keyboard, with mouse support (click to focus, select, scroll, hover).
- Each user creates their own private Slack app from a manifest during setup and connects over Socket Mode, so there is no server to run. Tokens are kept in the OS keychain.
- Messages with Slack formatting, emoji, attachments, Block Kit content, reactions and reply counts; scroll back through history; threads in their own pane with replies.
- Write, reply, edit, delete and react; `@person`, `#channel` and emoji completion.
- Unread and mention markers from Slack's own read state, DMs sorted by recent activity, collapsible sidebar sections, and a channel menu (details, mute, leave, move to a section).
- Quick switcher (`Ctrl+K`) to jump to, start or join conversations, and message search (`/`).
- Terminal bell and optional desktop notifications for mentions and DMs, respecting Do Not Disturb and terminal focus; presence for the DMs on screen.
- Its own theme (Slack-dark by default) plus the Omarchy themes, switchable while running (`T`).
- `termslack --help`, `--version`, and `--log`, `--raw` and `--history` for a plain event log.
