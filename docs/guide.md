# termslack guide

How termslack behaves, in detail. For install and the essentials, see the [README](../README.md).

## Setup in detail

termslack doesn't share a Slack app: each user creates their own private one, and the first run walks you through it. You need:

- A Slack workspace that lets members create apps (some workspaces restrict this to admins; ask an admin if setup is refused).
- A configuration token from <https://api.slack.com/apps> (under "Your App Configuration Tokens", generate a token and copy the **Refresh Token**, which starts with `xoxe-`). termslack uses it once to create the app from a manifest, and keeps it to update the app after upgrades.
- An app-level token with the `connections:write` scope, which setup sends you to generate in the new app's settings.

Setup then opens a browser to authorize the app as you. The app asks for user-token scopes only (it acts as you, not as a bot): reading and writing messages, reactions, channels, DMs, search, presence and Do Not Disturb state. The tokens are stored in your OS keychain, or in `~/.config/termslack/credentials.toml` when there is none. The full list is in `src/setup/manifest.ts`.

## macOS

The binaries are not signed or notarised. A binary downloaded in a browser is quarantined by macOS and refused at first; allow it under System Settings, Privacy & Security (scroll down to the message about `termslack` and choose "Allow Anyway"), or remove the quarantine flag yourself with `xattr -d com.apple.quarantine termslack`. Installing with Homebrew (or downloading with `curl`) doesn't set the flag.

termslack keeps your Slack tokens in the macOS Keychain. macOS asks for Keychain access when termslack first reads its credentials and again after each upgrade, because the binary is a new, differently signed program. Choose "Always Allow" so it doesn't ask again for that version.

## Running termslack

From a source checkout (an installed binary just runs as `termslack`, with the same options):

```bash
bun install
bun start            # or: bun src/index.ts
bun start --log      # plain event log instead of the UI
bun start --raw      # with the event log: raw event JSON instead of formatted lines
bun start --history general   # event log, printing recent messages first
bun start --version  # print the version (also -v) and exit
bun start --help     # print usage (also -h) and exit
```

An option termslack doesn't know prints an error pointing to `--help` and exits non-zero instead of starting. The version comes from `package.json`, which `bun build --compile` bundles, so a built binary and `bun src/index.ts` print the same `termslack 0.1.0`.

`termslack` opens a full-screen terminal UI: conversations on the left (channels sorted by name, then DMs and group DMs, most recently active first) each in a rounded box with its title on the border: the sidebar is titled with the workspace and its bottom border shows the connection (`● connected`, `connecting`, `reconnecting` or `offline`, in the connection colour), the startup unread check's progress while it runs and `muted hidden` while `M` is on, as space allows; the message pane's bottom border is the status line, which shows a `y/n` question if one is waiting, else a notice or warning, else the keys for what has focus (the thread pane shows its own keys on its bottom border while it has focus). Each key is drawn in the theme's focus colour so it stands out from what it does (`j/k` in `j/k move`), on the status line and on popups' bottom borders alike. In a narrow terminal the right-hand labels go first and the keys shorten, always keeping the last one. A notice too long for the border is cut with `…`. The terminal's window and tab title becomes the workspace's name, as the Slack app names its windows (`The HQ - Slack`). Press `q` or Ctrl+C to quit; the terminal is restored as it was, including its previous title in terminals that keep a title stack (xterm, kitty, WezTerm, Ghostty, iTerm2). In tmux the title reaches the outer terminal only with `set -g set-titles on` and `set -g set-titles-string '#T'`. The conversation you had open is reopened on the next start. `--log` shows the plain event log instead, and `--raw` and `--history` imply it.

Links in messages, search results and channel details are terminal hyperlinks: in terminals that support them (OSC 8: iTerm2, kitty, WezTerm, Ghostty, Windows Terminal, recent GNOME Terminal and Konsole, and tmux 3.4+ with `set -as terminal-features ",*:hyperlinks"`) the label opens its address when clicked, usually with Cmd or Ctrl held, and so does the address shown after a label that differs from it. Other terminals draw them as before. Only `http`, `https` and `mailto` addresses are linked, so a click never runs a script or opens a local file; other links show as plain text.

termslack paints the whole screen with its own theme (by default a dark one in the style of Slack's dark mode) instead of your terminal's background and text colours, so it looks the same in every terminal. Terminals limited to 256 colours get the nearest match.

To choose another theme, add a top-level `theme` to `~/.config/termslack/config.toml` (before any `[workspaces...]` table); it is read at startup:

```toml
theme = "nord"
```

The names are `slack-dark` (the default) and [Omarchy](https://github.com/basecamp/omarchy)'s themes (MIT, copyright David Heinemeier Hansson; their palettes are in `src/ui/omarchyPalettes.ts` with its licence): `catppuccin`, `catppuccin-latte`, `ethereal`, `everforest`, `flexoki-light`, `gruvbox`, `hackerman`, `jade-horse`, `kanagawa`, `last-horizon`, `lumon`, `lupine`, `matte-black`, `miasma`, `nord`, `retro-82`, `ristretto`, `rose-pine`, `solitude`, `starship`, `tokyo-night`, `vantablack` and `white`. An unknown name starts termslack with `slack-dark` and says so in the status line.

Press `T` (Shift+T) to switch themes while termslack runs: the arrows move the highlighted row and repaint the whole screen in that theme, typing filters the list, `Enter` keeps the theme and saves it as `theme` in `config.toml`, and `Esc` puts back the one you had.

DMs are ordered by when they last had a message, which Slack's listings don't say. On first run termslack starts from each DM's `updated` time and, in the background, asks for every DM's newest message about one a second (a couple of minutes for ~120 DMs), re-sorting as answers arrive; DMs whose history Slack refuses (deactivated users) are hidden. The results are kept in the state file, so later starts sort at once, and termslack uses `search.messages` (the `search:read` scope) to catch up on DMs that had messages while it was closed. With tokens from the environment nothing is remembered and the pass runs every start.

Shift+Enter inserts a newline only in terminals that speak the kitty keyboard protocol, and termslack doesn't ask for it by default because some terminals and multiplexers mishandle the request. Alt+Enter and Ctrl+J insert a newline everywhere. To turn the protocol on, add a top-level setting to `~/.config/termslack/config.toml` (before any `[workspaces...]` table):

```toml
kittyKeyboard = true
```

The DM section lists only the 10 most recently active DMs and group DMs, plus any with unread messages or mentions and the open conversation, wherever they rank. Its heading says how many are shown: `Direct messages · 10 of 118`. With the sidebar focused, press `a` to list all DMs (`Direct messages · all 118`) and `a` again to go back to recent; the mode is not remembered between runs. Change the number in the workspace's section of `~/.config/termslack/config.toml` (a positive whole number; anything else means 10):

```toml
[workspaces.T0123ABCD]
recentDms = 25
```

## Unread and mention markers

Conversations show as unread (bold, bright) and with a red mention count as messages arrive while termslack runs. When you open a conversation the markers clear.

termslack also finds what was already unread in Slack before it started. Once the conversation list has loaded and the DM activity pass above has finished, it works through your conversations in the background, one Slack call about every 1.3 seconds: recent DMs first, then channels, then older DMs. For each it reads your `last_read` time (`conversations.info`) and compares it with the newest message (a DM's is usually already known from the DM pass; otherwise `conversations.history`). Conversations whose newest message is newer and isn't yours are marked; unread DMs and group DMs count as one mention, channels show unread only (termslack doesn't scan their history for mentions). With ~135 conversations expect around three to five minutes in all; the sidebar updates as results arrive and nothing waits for it. A conversation you open before its check finishes is never marked by it, and messages arriving live mark as usual. The check is skipped with `--log`.

Opening a conversation also marks it read in Slack (`conversations.mark`) once its history has loaded, up to the newest message that loaded, so other devices stop showing it unread; new messages arriving in the open conversation are marked too. Until the history has loaded nothing is marked and the sidebar keeps the conversation's unread marker, so a slow or failed load, or switching away first, never clears messages you haven't seen. Requests are batched (about 0.75 seconds), and failures are ignored: local clearing always works, and if Slack says the token can't mark conversations (for example a missing scope) termslack stops trying for the rest of the session.

## Notifications

termslack alerts you (by default with a desktop notification, with the terminal bell as the fallback; see below) when a message arrives live that would get a mention marker: it mentions you, a user group you're in, or `@here`/`@channel`/`@everyone`, or it is in a DM or group DM (including thread replies that mention you). That is what every channel notifies for by default; a channel can be set to notify for every message, or for nothing (see Channel notifications). Your own messages, edits, deletes, history loads and the startup unread check never ring. While the terminal window has the focus nothing rings, in any conversation: the sidebar's markers are enough while you're looking at termslack (a terminal that never reports focus is treated as unfocused, so it rings). Several messages within about a second ring once, and never more than once every 5 seconds: what arrives within 5 seconds of a ring is held and rings together when they are up. Focusing the terminal, or Do Not Disturb starting, drops what is held. termslack doesn't know which conversations you've muted in Slack, or what you chose to be notified for in each channel there, so neither is followed; channels you mute in termslack (see Muting a channel) never ring.

One top-level setting in `~/.config/termslack/config.toml` (before any `[workspaces...]` table) decides how termslack alerts you:

```toml
notifications = "desktop"
```

- `"desktop"` (the default): a desktop notification through your terminal (see Desktop notifications below). The bell rings only where the terminal can't show one, and for the moment at startup before termslack knows, so a message gets one alert, not a popup and a bell.
- `"bell"`: the bell only; termslack doesn't ask the terminal about desktop notifications.
- `"off"`: nothing at all.

Any other value means `"desktop"`, and the status line says so once. The older settings still work when `notifications` isn't set: `bell = false` means `"off"`, and `desktopNotifications = false` means `"bell"`.

Nothing rings while Slack's Do Not Disturb is on. termslack reads `dnd.info` at startup (the `dnd:read` scope) and follows `dnd_updated` events, for both snooze and scheduled hours, and a scheduled window starts and ends by itself while termslack runs. If `dnd.info` fails or the permission is missing, termslack rings normally and says so in the status line.

termslack asks the terminal to report when its window gains or loses focus (`CSI ? 1004 h`, turned off again however termslack exits). While the terminal is known to be focused, messages in the conversation you have open (or the thread you have open) don't ring, as long as you can see them: the conversation's messages count only while the message pane is on screen (a thread replaces it in a narrow terminal) and the help or the search isn't covering it, and the thread's replies only while the help and the search aren't covering the thread pane. The quick switcher's small popup doesn't count as covering. Terminals that don't report focus are treated as unfocused, so everything rings.

### Channel notifications

**Notifications…** in the channel menu (`m` then `n`) opens a second list in the same popup with what the channel notifies for, the current choice marked with `✓`:

- **Mentions only** (`m`), the default: mentions of you or a user group you're in, and `@here`/`@channel`/`@everyone`.
- **All messages** (`a`): every new message in the channel as well, the same ones that make it unread (not thread replies unless they mention you or are sent to the channel too, nor edits, joins and the like).
- **Off** (`o`): nothing, mentions included. The channel still shows its unread and mention markers as usual.

The choice applies at once and follows the same rules as mentions: nothing while the terminal has the focus or Do Not Disturb is on, bursts within about a second making one, and at most one every 5 seconds across all channels. A muted channel stays quiet whatever it is set to. Slack's API won't share the notification settings you chose in Slack, so this is termslack's own: it is remembered per workspace, by channel ID, in the state file (`~/.local/state/termslack/state.toml`), and leaving a channel (here or on another device) puts it back on mentions only. DMs and group DMs always notify, and have no menu.

### Desktop notifications

With `notifications = "desktop"` (the default), what would ring the bell shows a desktop notification through your terminal instead, so you see who wrote what from another window. Set `notifications = "bell"` or `"off"` (see above) to have the bell only, or nothing.

It is the same message the bell would ring for, so the same rules apply (Do Not Disturb, the terminal being focused, several messages within about a second making one, at most one every 5 seconds). The title is the conversation and the author (`#random · Ana`; just the person for a DM), the body is the message as plain text, cut to 200 characters. A burst shows one notification, "3 new messages in #random" (or just "3 new messages" across conversations), with the newest message's text.

Termslack sends the notification as an escape code, so it comes from the terminal itself, not from another program. That works in terminals that answer kitty's OSC 99 query (kitty and others; termslack asks at startup), in Solo (recognised by `TERM_PROGRAM=solo`), in Ghostty (recognised by its name, or `TERM_PROGRAM=ghostty`) and in iTerm2 (recognised by its name, or `TERM_PROGRAM=iTerm.app`). Where the terminal supports it, a DM or group DM is sent as critical, so it stands out from mentions; Solo doesn't document that, so it gets the plain notification. Under a multiplexer (Solo, tmux) the multiplexer decides what reaches the desktop: Solo shows its own notification or in-app toast, and tmux gets the bell only. iTerm2's notification has a single line of text, so it reads `title: body` (`#random · Ana: the message`) instead of a title above a body. Any other terminal gets the bell instead, and the status line says once that desktop notifications aren't supported by this terminal. Until termslack has the terminal's answer at startup, and when output isn't a terminal, the bell rings and nothing else is sent.

In kitty (terminals that list kitty's `report` action), the notification is also clickable: clicking it brings the terminal forward and opens that conversation, and the thread for a thread reply. A conversation has one notification, which newer messages replace instead of stacking, and a DM is critical where the terminal supports it. A conversation's notification is closed once you open it in termslack, or switch back to the terminal with it open.

If you see none in Ghostty, check macOS: Ghostty must be allowed in System Settings → Notifications, with the style set to Banners or Alerts, and no Focus mode (such as Do Not Disturb) hiding them. Ghostty's own `desktop-notifications` setting is on by default.

If you see none in iTerm2, open Settings → Profiles → Terminal and turn on **Notification Center Alerts**, then press **Filter Alerts…** and tick **Send escape sequence-generated alerts**. macOS must also allow iTerm2 in System Settings → Notifications.

## Presence

DMs show whether the other person is active or away, before their name: a green `●` for active, a dim `○` for away, and nothing while it isn't known. It appears in the sidebar's DM rows (in the cell just before the name, so names stay put, after the `▌` that marks the open conversation) and in the open DM's header (`● @Ana`). Your own presence isn't shown, and group DMs and bots aren't checked.

Slack doesn't send presence changes over Socket Mode to a user token, so termslack polls `users.getPresence` (the `users:read` scope), only for the people on screen: the DMs the sidebar currently draws (not those in a collapsed section, hidden by the recent-DMs filter, or scrolled out of the sidebar) and the open DM. The budget:

- a person is checked again no sooner than every 5 minutes;
- at most 20 calls a minute, one at a time and spread about 3 seconds apart, never a burst; someone who scrolls into view is checked at the next free slot;
- someone off screen for 10 minutes has their presence forgotten, so stale state never shows;
- a 429 that the Slack client's own retries couldn't outwait, or any other temporary failure, doubles the spacing (up to 16 times) until a call works and the person is tried again; nobody is dropped;
- errors about a person (`user_not_found`, ...) leave them unknown until the next refresh, and a missing permission ends the polling for the session; none of it shows in the status line.

The polling stops when termslack quits.

## Sidebar sections

The sidebar is made of collapsible sections: your own, in the order you list them, then **Channels** (every channel no section claims), then **Direct messages**. Slack's own sections aren't available to a user token, so termslack keeps its own. Until the first change you make from inside termslack, they come from the workspace's part of `~/.config/termslack/config.toml`:

```toml
[workspaces.T0123ABCD]
recentDms = 10

[[workspaces.T0123ABCD.sections]]
name = "Work"
channels = ["#deploys", "eng", "C07MZ2P4HJ5"]

[[workspaces.T0123ABCD.sections]]
name = "Fun"
channels = ["random"]
```

Each entry is a channel name (with or without `#`, case-insensitive) or an ID. A channel listed in several sections goes in the first. A channel configured by ID keeps its section when it is renamed; one configured by name follows its current name. Names and IDs that match no channel you are in are ignored, and the status line says so once the channel list has loaded (`not found in sections: #nope`). Malformed sections (no name, no `channels` list, a repeated name) are ignored. termslack never rewrites `config.toml` (the one exception is the theme line, see above), so your comments and key order are kept.

### Moving channels

**Move to section…** in the channel menu (`m` then `s`) opens a second list in the same popup: your sections in order (the channel's current one marked with `✓`), `Channels (no section)` and `New section…`. `Enter`, a click or the item's key chooses (`1`-`9` for the first nine sections, `c` for Channels, `n` for New section) and the channel moves at once, the popup closes, and the sidebar redraws with the channel in its new place, still selected. `Esc` in the list goes back to the menu. `New section…` closes the menu and asks `New section:` on a line at the bottom; type a name and press `Enter` to add the section after your others with the channel in it. An empty name, or one a section already has, is refused with the reason on that line and the prompt stays open; `Esc` (or a click elsewhere) cancels the prompt, leaving nothing changed. A section left empty stays. Changes are kept as described next.

### Where sections live

the first time a section is changed from inside termslack (a channel put in or taken out of one, or a section created, from the channel menu), termslack copies the sections it is showing into the state file (`~/.local/state/termslack/state.toml`), per workspace, and reads them only from there from then on. Channels you listed by name are stored by channel ID, so a renamed channel keeps its section; names and IDs that matched no channel are dropped (they were already ignored), and the not-found warning no longer applies. After the copy a `sections` list left in `config.toml` is ignored, and the status line says so once, when the copy happens (`Sections are now kept by termslack; the ones in config.toml are ignored`); later runs don't repeat it. Which sections are collapsed carries over, since section IDs don't change. A change that would change nothing (taking a channel out of sections it isn't in) doesn't trigger the copy. A section left empty stays, and a channel in several sections goes in the first, as before. Until a change is made, everything works exactly as described above.

### Collapsing sections

Headings are selectable like conversations (the sidebar must be focused). On a heading, `Enter` or `Space` collapses or expands it, `←`/`h` collapses and `→`/`l` expands; `Enter` on a conversation still opens it. `▾` marks an expanded section and `▸` a collapsed one. A collapsed section hides its channels, except the open conversation, which stays listed under it. Its heading shows whether anything inside is unread (bold, bright white) and, as a red badge, how many mentions there are in all (for Direct messages, counting every DM, not just the listed ones). Which sections are collapsed is remembered per workspace in the state file (`~/.local/state/termslack/state.toml`), not in the config; the DM `a` toggle is still not remembered. Up/down moves over headings and the visible conversations, skipping hidden ones.

## Help

`?` from any pane (but not in an input box, where it types a `?`) opens a popup over the panes (about 80% of the area, centred) listing every keyboard shortcut, grouped by where it works. `Esc` or `?` closes it and focus goes back where it was; while it is open it gets every key (`Ctrl+C` still quits), and when it is taller than the popup it scrolls with `j`/`k`, the arrows, `PgUp`/`PgDn` and `g`/`G`. Shortcuts are fixed for now (not customizable yet); they are all defined in one table, `src/ui/app/shortcuts.ts`, which the key handlers and the help screen both read. The help popup is built on a general overlay (`Overlay.tsx`, a compact or large popup with a filter line and a scrollable, selectable list, drawn over the panes) that later screens reuse.

## Quick switcher

`Ctrl+K` from anywhere, including while typing in an input box (the input's text and your drafts are not touched), opens a compact popup near the top of the screen, over the panes, with a filter line over every channel, DM and group DM you're in (private channels are marked; archived ones are left out). Type a few letters and the list narrows to names containing them in order, ignoring case; `Backspace` widens it again, and `j`, `k`, `q` and `?` just type. Exact matches rank first, then prefixes, then matches at the start of a word (`dep` finds `#team-deploys`), then any other in-order match; ties go to conversations with unread messages, then the ones opened most recently. With nothing typed, the conversations you're in come first (the ones you opened most recently this run, then unread ones, then the rest by name), then the channels you aren't in, in that same order. Each result is styled like the sidebar (unread bold, a red count for mentions). `Up`/`Down` or `Ctrl+P`/`Ctrl+N` move the highlight, `PgUp`/`PgDn` page. `Enter` opens it exactly as the sidebar would (revealing it if its section is collapsed or the recent-DMs filter hides it), selects it in the sidebar and moves focus to its messages; `Esc` (or `Ctrl+K` again) closes the switcher and leaves focus and everything else as it was. `Ctrl+K` also works while the help, the search or the reaction prompt is open: it closes that and opens the switcher (the search keeps its query and results for `/`, as on `Esc`); while a `y/n` question is up it cancels the question. The switcher also finds people, so you can message anyone in the workspace: everyone from the workspace's people list that termslack loads in the background, except deleted users and bots (you are included, for your own self-DM). Someone you already have a DM with shows once, as the DM, and matches on their real name and username as well; someone without a DM shows by name with their real name or username alongside when it differs (`@Ray  Raymond Parker · rparker`) and matches on any of them. While the people list is still loading the title says so and the list holds the people known so far. `Enter` on a person without a DM asks Slack to open one (`conversations.open`, the `im:write` scope), adds it to the sidebar once (it counts as recently active, so the recent-DMs filter shows it) and opens it as above (unless you opened another conversation while Slack was answering, then it only lands in the sidebar); if Slack already had that DM it is used, never listed twice. If `im:write` is missing (when Slack reports the granted scopes) the people still show, but `Enter` explains in the status line that starting DMs is off and to run setup again, without calling Slack; if Slack refuses (`user_not_found`, `user_disabled`, ...) the reason is shown there, the switcher closes and nothing changes. The switcher also finds the workspace's public channels you aren't in (archived ones left out). They are listed with `conversations.list` in the background the first time the switcher opens in a session, not at startup, and kept for the session; channels created, renamed, archived or deleted while termslack runs (the channel events) keep the list current. While it loads the title says so and the list holds what has arrived; if it fails the title says that and the next `Ctrl+K` tries again. These channels are dimmed and marked `not a member`, with their member count when Slack gives one (`#design  not a member · 8 members`), and rank below the conversations you're in with an equally good match (and last when nothing is typed). `Enter` on one asks `Join #design? y/n` in the status line; `y` calls `conversations.join` (the `channels:write` scope, which the setup manifest already requests), adds the channel to the sidebar once, in the section your config names it in or else under Channels, and opens it with its history as for any conversation (the `member_joined_channel` echo for you doesn't add it again; if you opened another conversation while Slack was answering, termslack doesn't switch to the channel, it just lands in the sidebar); any other key cancels without calling Slack. If `channels:write` is missing (when Slack reports the granted scopes) `Enter` explains in the status line that joining is off and to run setup again, and asks nothing; if Slack refuses (`is_archived`, `method_not_supported_for_channel_type`, ...) the reason is shown there and nothing changes.

## Message search

`/` from any pane (in an input box it types a `/`) opens a large popup with a query line over the results. Type a query (Slack's own syntax works: `from:@name`, `in:#channel`, quotes, ...; letters like `j` and `k` just type) and press `Enter`: termslack calls `search.messages` (the `search:read` scope, already in the setup manifest), newest first, 20 per page, and lists the matches. Each result is five rows: a header with the conversation (named like the sidebar: `#channel`, `@person`, or a group DM's members; a channel termslack doesn't know shows the name Slack gave), the author, the date and time (and `reply in thread` for a thread reply), then the first three lines of the message, rendered as in the message pane (mentions by name, links, emoji, formatting), cut with `…`. `Up`/`Down` or `Ctrl+P`/`Ctrl+N` move the highlight and `PgUp`/`PgDn` page; reaching the last result loads the next page. The title shows the total match count, `searching…` and `loading more…` while Slack answers, and `end of results` when there are no more pages; an empty answer says `No messages match "query"`. Changing the query and pressing `Enter` starts a new search, and an older search that answers late is dropped, so it can never replace a newer one's results; `Enter` on a query that has been run opens the highlighted result (below). Slack refusing (`invalid_query`, `missing_scope`, a rate limit, ...) shows the reason in the overlay; a page that fails to load keeps the results already there and scrolling to the end tries it again. Names in the results (conversations, authors, mentioned people) that termslack doesn't know yet are looked up before the page is shown, like for any message. If `search:read` is missing (when Slack reports the granted scopes) `/` explains in the status line instead of opening the prompt. `Esc` closes the search and leaves focus where it was; the session remembers the last query and its results, so `/` again starts with them.

## Opening a result

`Enter` on a result closes the search and opens its conversation with the message selected and scrolled to the middle of the view, and moves focus to the messages; opening it counts as opening the conversation (the unread marker clears and Slack is told it's read, as for any conversation, once its history has loaded; that page always runs from the newest message back, so it includes the newest end; it's remembered as the last opened one, a collapsed sidebar section opens). The search keeps its query, results and highlight, so `/` brings them back to try the next result. Loaded history always runs without gaps from the newest message back (Slack's `conversations.history` returns newest first and can't start just after a message), so opening a result loads at most one page of 200 messages back from where history stands (unless the message and about ten before it are already loaded), merged by `ts` with what was loaded; scrolling up carries on from the same cursor, everything newer is already there, and the pane shows `Loading messages…` meanwhile. If the message isn't within that page, the conversation opens at the oldest message loaded and the status line says the result is further back than the last 200 messages and that you can scroll up to load more. A thread reply opens its parent conversation with the parent selected and the thread pane open on the whole thread, the reply selected and focused; a thread parent (Slack's permalink carries its own `thread_ts` too) opens like any message, with no thread pane. A message deleted since is not shown: the conversation opens at the nearest earlier message and the status line says `That message has been deleted.` A public channel you're not in opens read-only if Slack lets you read it (it isn't in the sidebar, its input says you're not a member and points to the quick switcher's join, and termslack doesn't mark it read); if Slack refuses, the reason is in the status line. A conversation termslack can't look up isn't opened and the status line says so.

## Leaving a channel

with a channel or private channel selected in the sidebar, `x` asks `Leave #name? y/n` in the status line (for a private channel it adds that you can't rejoin without an invite); `y` calls `conversations.leave` and any other key cancels without calling Slack. The channel disappears from the sidebar and the switcher's member list (a public channel then shows there as `not a member`, once the switcher's channel listing is loaded), and the selection moves to the entry that followed it. If it was the open conversation, the message pane, thread pane and input close as when nothing is open, its unsent draft is dropped, and it isn't reopened at the next start. `x` on a DM, group DM or section heading does nothing (on a DM the status line says only channels can be left). `channel_left`, `group_left` and your own `member_left_channel` remove a channel the same way without asking, so leaving in the Slack app or on another device shows up here; the echo of termslack's own leave changes nothing more. Public channels need the `channels:write` scope and private ones `groups:write` (both in the setup manifest); when Slack reports the granted scopes and the one needed is missing, `x` explains in the status line and asks nothing. If Slack refuses (`cant_leave_general`, `last_member`, `missing_scope`, ...) the reason is shown there and the channel stays. There is no live test for `conversations.leave`, since it would change your real channel membership; the fake's responses follow Slack's documented shape.

## Channel menu

with a channel or private channel selected in the sidebar, `m` (or a right-click on its entry, which selects it without opening the conversation) opens a compact popup beside the entry, titled with the channel's name, listing what can be done to it; each item shows its letter. `j`/`k` or the arrows move the highlighted row, `Enter` or the item's letter chooses it, a left click on an item chooses it, the wheel moves the highlight, and `Esc` or a click outside closes the menu, back to the sidebar. Like every popup it takes all keys while open (`Ctrl+C` still quits). Its items so far: **Mute channel** / **Unmute channel** (`m`, see Muting a channel), **Notifications…** (`n`, see Channel notifications), **Channel details** (`d`), which closes the menu and opens a read-only popup with what Slack says about the channel, asked fresh each time, **Move to section…** (`s`, see Sidebar sections) and **Leave channel** (`l`), which closes the menu and asks the same `Leave #name? y/n` question as `x` (`x` still works on its own). The details popup shows the channel's name, whether it is public or private, its topic, description (Slack's purpose), who created it and when, its member count, its ID, the sidebar section it is in, whether it is muted and what it notifies for (an empty topic or description reads `none`). Slack formatting in the topic and description (mentions, channel links, emoji, links) is shown as messages show it. It says `Loading…` while Slack answers and gives Slack's reason in the popup if it refuses; long text wraps, and it scrolls with `j`/`k`, `PgUp`/`PgDn`, `g`/`G` or the wheel. `Esc` or a click outside closes it, back to the sidebar. It needs no new permissions (`channels:read`, and `groups:read` for private channels, which termslack already asks for). `m` and a right-click on a DM, group DM or section heading do nothing.

## Muting a channel

**Mute channel** in the channel menu (`m` then `m`; the item reads **Unmute channel** once it is muted) makes a channel quiet in termslack. Slack's API can't mute, so this is termslack's own: Slack and your other devices don't know, and termslack doesn't know what you muted in Slack. Muted channels are remembered per workspace, by channel ID (a renamed channel stays muted), in the state file (`~/.local/state/termslack/state.toml`), and muting or unmuting applies at once. A muted channel never rings the bell or shows a desktop notification, mentions included; it is drawn dimmed in the sidebar, in its usual section, and isn't bold when it has unread messages (nor does it make a collapsed section's heading bold); it still shows its red mention count, and its mentions still count in a collapsed heading's badge. The startup unread check skips it, and the quick switcher marks it `muted` but still finds it. Leaving a channel (here or on another device) forgets that it was muted. With the sidebar focused, `M` hides muted channels from the sidebar, or shows them again (muted channels show by default); the choice is remembered per workspace in the state file. While they are hidden, a muted channel with an unread mention shows anyway, in its section, until it has been read, and the open conversation stays listed even if it is muted (as under a collapsed section). The sidebar's bottom border says `muted hidden` while they are, so a missing channel has an explanation; up/down skip hidden channels and mouse rows follow what is drawn. A section heading is bold for unread messages only by what it shows, while its mention count still counts every channel in the section.

## Writing

`Tab` cycles sidebar, messages and the input box under the open conversation; `i` jumps straight to the input and `Esc` leaves it for the message pane. While the input has focus every key types (even `q` and `j`; `Ctrl+C` still quits). `Enter` sends; `Alt+Enter` and `Ctrl+J` insert a newline, and so does `Shift+Enter` in terminals that support the kitty keyboard protocol (termslack asks the terminal and falls back quietly). The box grows to five lines, then scrolls. Editing keys: arrows, `Home`/`End` (or `Ctrl+A`/`Ctrl+E`), `Alt+←/→` or `Alt+B/F` by word, `Backspace`, `Delete`, `Ctrl+W`. `&`, `<` and `>` are escaped so Slack shows them as typed. Typing `@` or `#` opens a short completion list above the box (people, user groups, `@here`/`@channel`/`@everyone`, channels); it narrows as you type, `Up`/`Down` choose, `Tab` or `Enter` completes and `Esc` closes just the list. Sent text carries real mentions: a completed one always maps to the person, group or channel you picked, a hand-typed `@name` or `#channel` converts only when exactly one matches (otherwise it stays plain text), and nothing converts inside email addresses or backticks. A sent message shows at once, dimmed, and turns normal when Slack confirms it (never twice, whichever of the response and the socket echo arrives first). If sending fails the reason is shown in the status line, the message is marked `(not sent)` and the text goes back into the input; a `missing_scope` error says to run setup again to grant `chat:write`. Unsent text is kept per conversation while termslack runs. termslack reads the granted scopes from `auth.test` at startup; if `chat:write` is missing, the inputs show an explanation instead of taking text and sending, replying, editing and deleting are refused up front, and if `reactions:write` is missing `r` explains instead of opening the prompt (when Slack doesn't report scopes, nothing is switched off and a `missing_scope` refusal is explained when it comes). A send that fails in transit (a dropped connection, a timeout) after Slack posted it is treated as delivered once its echo is seen.

## Threads

with the message pane focused, `Enter` or `t` on a message opens its thread beside the conversation (parent first, then every reply, drawn like the conversation; a reply also sent to the channel shows in both). Opening a thread loads all its replies, since Slack pages them oldest first; live replies appear as they arrive. The thread pane has its own selection (`j`/`k`, arrows, `PgUp`/`PgDn`, `g`/`G`), joins the `Tab` order after the input, and `Esc` closes it and returns to the messages; switching conversation closes it too. When the area beside the sidebar is under 100 columns the thread takes the conversation's place instead.

## Replying

under the thread is a reply box, the same input as the conversation's (mentions, pending/confirmed/failed, escaping). With the thread pane focused, `i` jumps to it and `Esc` returns to the thread; `Tab` visits it after the thread. `Ctrl+T` while typing a reply toggles _also send to #channel_ (shown above the box; it resets after each send, and comes back if the send fails), so the reply shows in the thread and the channel. Starting a thread on a message with no replies opens the pane empty (nothing is fetched) with the reply box focused. A confirmed reply raises the parent's reply count at once, and its socket echo never counts again. Each thread keeps its own unsent draft while termslack runs, apart from the conversation's.

## Editing and deleting

with the message pane or the thread pane focused, `e` on one of your own messages puts its text in that pane's input (mentions back as `@name`/`#channel`) under an _Editing_ notice. `Enter` saves through `chat.update`, `Esc` cancels, and the draft that was in the input before comes back untouched; saving unchanged text just leaves edit mode. `d` on one of your own messages asks `Delete this message? y/n` in the status line; `y` deletes, any other key cancels. Both show at once (an edit as the new text marked `(edited)`, a delete as the message gone) and settle when Slack's echo arrives without applying twice. If Slack refuses (`cant_update_message`, `edit_window_closed`, `cant_delete_message`, `missing_scope`, ...) the message goes back exactly as it was and the reason shows in the status line. On other people's messages (and bots') `e` and `d` only show a hint.

## Reacting

with the message pane or the thread pane focused, `r` on any message (yours or anyone else's; not one still sending) opens a small centred "Add reaction" popup with the emoji prompt. As you type a name it lists matching standard and custom emoji (names starting with what you typed first); `Up`/`Down` choose, `Enter` reacts with the chosen one (or with exactly what you typed when nothing matches), `Tab` copies the chosen name into the prompt so you can edit it, and `Esc` cancels. `tada` and `:tada:` both work, and skin tones are taken as typed (`+1::skin-tone-2`). The prompt says what `Enter` will do: _adds_ a reaction, or _removes_ it when you have already reacted with that emoji. A name Slack doesn't know is still tried; Slack answers `invalid_name` and the status line says so. Your own reactions are drawn inverted in the reaction line, so you can see what a removal would affect. The change shows at once and Slack's `reaction_added`/`reaction_removed` echo settles it without counting twice. If Slack refuses (`too_many_reactions`, `invalid_name`, `missing_scope`, ...) the line goes back and the reason shows in the status line; `already_reacted` and `no_reaction` just leave the line as you wanted it.

## Viewing images

An uploaded image shows in its message as a label with `▣` before its name (`[▣ chart.png]`). So do the images that apps post (a Block Kit image block, named by its alt text or title) and the pictures in Slack's link previews (an attachment's image and thumbnail, named `Image` and `Thumbnail`): they draw where their address used to be, in the same colour, and their addresses are no longer printed. Click one, or press `v` with the message selected in the message pane or the thread pane (it opens the message's first image: the pictures in its blocks and attachments come first, top to bottom, then its uploaded images), to open the image viewer: a popup over the whole screen but a two-cell margin, with the image's name on its top border and the keys on its bottom border (`2/3 · ←/→ · o browser · Esc close · low-resolution preview`; a message with one image shows no count and no `←/→`). `v` on a message with no images does nothing, and neither does `v` or a click on a label in the search results: open the result first.

In terminals that can draw images the picture is shown at full resolution: Ghostty and kitty (kitty graphics) and iTerm2 (its inline images). termslack asks the terminal at startup (the same questions that ask about desktop notifications, whatever `notifications` is set to) and draws the picture itself, scaled to fit, in proportion and centred; the "low-resolution preview" note is then not shown. Everywhere else, including Solo, the picture is drawn in coloured half-blocks, scaled to fit, in proportion and centred, so it is a rough preview (hence "low-resolution preview"). Transparent pixels show the popup's background. The viewer says `Loading…` while the picture downloads (and while the startup questions are still unanswered), and `Couldn't load this image.` with a reminder that `o` opens it in the browser if the download fails or the file can't be decoded.

Both ways are shaped to the cell size the terminal reports (its `CSI 16 t` answer, iTerm2's own report, or its window size over its columns and rows), else for cells twice as tall as they are wide. If your terminal reports it wrongly, pictures look stretched: set the cell size yourself with a top-level setting in `~/.config/termslack/config.toml` (before any `[workspaces...]` table):

```toml
imageCellSize = "8x21"
```

It is the width and height of one cell in pixels, and replaces what the terminal reports; without it nothing is replaced. Solo, for instance, reports cells of 8×16 that are about 8×21, and `"8x21"` makes its circles round. To find the value for your terminal, change it until a round shape (a circle in a test image) looks round. A value that isn't two whole numbers like `"8x21"` is ignored, and the status line says so once.

`←` / `h` and `→` / `l` step through the message's images in the order they are drawn and stop at the first and last. `o` opens the image in your browser: an uploaded image's page in Slack, or an app's or link preview's picture at its own address. `Esc` or a click outside closes the viewer; clicks inside it and the wheel do nothing. Like every popup it takes all keys while open (`Ctrl+C` still quits). Resizing the terminal draws the picture again at the new size without downloading it again. While the viewer is open it follows its message: an edit that keeps the image leaves you on it (the count and the arrows follow the message's new list), a new message arriving changes nothing, and if the message is deleted or an edit removes the image the viewer closes and the status line says `That message has been deleted.` or `That image was removed.`

An image is downloaded only when the viewer opens on it, in the smallest size Slack made that covers the viewer (or the original, when no thumbnail is big enough and it is a PNG, JPEG, GIF, BMP or TIFF of at most 20 MB). The last 20 images opened are kept in memory for the run. Your Slack token is sent only to Slack's own hosts (`slack.com` and `*.slack.com`, over https); a redirect to any other host is followed without it. Images from outside Slack (apps' and link previews' pictures) are fetched from their own address with no token and no cookies, even when it redirects to Slack, and the token is never sent to a Slack Web API address (`/api/…`).

## Copying

With the message pane or the thread pane focused, `y` copies the selected message's text to the clipboard and the status line says so. What is copied is the text the pane shows, as plain text: no bold, italics or code styling, mentions, channels and emoji as they are drawn (`@alice`, `#general`, 🎉), a link's address in brackets after a label that differs from it, and long lines unwrapped. Quote and attachment colour bars and the code block indent are left out; list bullets and numbers stay. Block Kit and attachment content comes one line per block and per field, with a divider as a blank line. Buttons, image and file labels, `(edited)` and `(not sent)` are left out. A message with no text (only files) copies nothing, and the status line says so.

termslack copies with the OSC 52 escape sequence, so the terminal does the copying and it works over SSH. The terminal has to allow it: iTerm2 needs "Applications in terminal may access clipboard" turned on, macOS Terminal.app doesn't support it, and tmux passes it on only with `set -g set-clipboard on`.

## History

`--history` takes a channel name (`general` or `#general`), `@name` for an existing DM with that person, or a channel ID. It prints the latest 50 messages oldest first (thread parents show their reply count) and then carries on with live events. Names are matched among the conversations you're in; an unknown name lists close matches.

## First run

First run walks through setup:

1. Paste an **app configuration refresh token** (api.slack.com/apps → Your App Configuration Tokens). termslack uses it to create your personal app.
2. Paste an **app-level token** (`xapp-`, scope `connections:write`) from the new app's Basic Information page.
3. Authorize in the browser. Slack redirects back to a short-lived listener on `http://127.0.0.1:53682/callback`.

Later runs connect automatically. If a token gets revoked, termslack re-runs only the step it needs. When a new version of termslack changes the app manifest (scopes, events, redirect URL), it pushes the update to your existing app on startup, and asks you to sign in again if the permissions changed.

## Mouse

The mouse is always on; there is no option to turn it off. termslack asks the terminal to report mouse buttons, the wheel and pointer motion, and turns that off again however it exits.

- Click a pane, an input box or the sidebar to focus it (an input box with the cursor at the end of the draft).
- Click a sidebar entry to open it, or a section heading to fold it.
- Right-click a channel in the sidebar to select it and open its channel menu (click an item to choose it).
- Click a message to select it, or its "N replies" line to open the thread.
- Click a button in a message (`[View task]`, from Block Kit or a legacy attachment) to select the message and press it: a button with a web address opens it in your browser; any other button (or menu) would send an action to the app that posted it, which termslack can't do, so the status line says `This action isn't currently supported`. Link buttons are also terminal hyperlinks, for terminals that open those on a modified click.
- Click a file in a message (each shows as `[name]`) to select the message and open the file in your browser: its page in Slack, or its own address for a file stored outside Slack. A deleted or hidden file, and one Slack only partly described, does nothing, and neither does a file in the search results. An uploaded image (one Slack made thumbnails of) shows as `[▣ name]`, and clicking it opens the image viewer on it instead (see Viewing images).
- Click a row in the switcher, search results, theme picker or channel menu to choose it. A click outside a popup closes it; a click during a `y/n` question cancels it.
- The wheel moves the selection under the pointer without moving focus.
- Hovering shades the sidebar row or the message button under the pointer.

With mouse reporting on, the terminal no longer selects text on a plain drag: hold `Shift` while dragging (`Option` in iTerm2) to select and copy as usual. Inside tmux, set `set -g mouse on` so clicks reach termslack.

## Where things live

| What                                                                                                             | Where                                                             |
| ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Config you edit (settings, `recentDms`, `sections` until termslack takes them over)                              | `~/.config/termslack/config.toml` (respects `XDG_CONFIG_HOME`)    |
| What termslack records and remembers (workspace and app IDs, open conversation, when each DM last had a message) | `~/.local/state/termslack/state.toml` (respects `XDG_STATE_HOME`) |
| Tokens and client secret                                                                                         | OS keychain, service `termslack`, one entry per team ID           |
| Fallback when no keychain exists                                                                                 | `~/.config/termslack/credentials.toml` (mode 0600)                |

Setup writes what it learns (team and user names and IDs, app ID, client ID, manifest hash, and which workspace is the default) to the state file, never to `config.toml`; on a fresh machine no `config.toml` exists and termslack runs on defaults. A `config.toml` from an older termslack that still holds those values keeps working: termslack reads each value from the state file first and falls back to the config. A `defaultWorkspace` you write in `config.toml` wins over the recorded one.

Set `TERMSLACK_APP_TOKEN` and `TERMSLACK_USER_TOKEN` to skip setup and the keychain entirely.
