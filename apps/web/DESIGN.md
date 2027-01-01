---
name: DeckAgent Local Web
description: A macOS-style glass window over a soft wallpaper gradient, with a translucent sidebar, one system blue, and light, dark or system theme.
colors:
  ink: "#1d1d1f"
  ink-muted: "#5f5f65"
  accent: "#0066cc"
  accent-text: "#005bb8"
  accent-soft: "rgba(0, 102, 204, 0.12)"
  ok: "#17692f"
  err: "#c4001a"
  window-tint: "rgba(255, 255, 255, 0.38)"
  side: "rgba(244, 245, 250, 0.45)"
  content: "rgba(255, 255, 255, 0.6)"
  card: "rgba(255, 255, 255, 0.74)"
  edge: "rgba(255, 255, 255, 0.75)"
  line: "rgba(60, 60, 67, 0.14)"
  fill: "rgba(60, 60, 67, 0.07)"
  dark-ink: "#f5f5f7"
  dark-ink-muted: "#a8a8b0"
  dark-accent: "#6bb6ff"
  dark-accent-fill: "#0a6ede"
  dark-ok: "#4cd68a"
  dark-err: "#ff7a68"
  dark-window-tint: "rgba(20, 22, 34, 0.45)"
  dark-side: "rgba(18, 20, 32, 0.5)"
  dark-content: "rgba(26, 28, 42, 0.62)"
  dark-card: "rgba(48, 50, 70, 0.78)"
typography:
  body:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI Variable Text', 'Segoe UI', system-ui, 'Helvetica Neue', 'Noto Sans', sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
  chrome:
    fontSize: "13px"
    fontWeight: 500
  meta:
    fontSize: "12px"
  title:
    fontSize: "20px"
    fontWeight: 600
  mono:
    fontFamily: "ui-monospace, 'SF Mono', 'Cascadia Mono', Consolas, monospace"
    fontSize: "12px"
rounded:
  control: "8px"
  row: "10px"
  panel: "16px"
spacing:
  header-height: "52px"
  rail-width: "236px"
  deck-width: "400px"
components:
  window:
    backgroundColor: "{colors.window-tint}"
  rail:
    backgroundColor: "{colors.side}"
    textColor: "{colors.ink}"
    width: "{spacing.rail-width}"
    padding: "14px 10px"
  conversation:
    backgroundColor: "{colors.content}"
    textColor: "{colors.ink}"
  button:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "4px 14px"
    height: "30px"
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "#ffffff"
    rounded: "{rounded.control}"
  message-user:
    backgroundColor: "{colors.accent}"
    textColor: "#ffffff"
    rounded: "18px"
    padding: "8px 14px"
  composer:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.panel}"
    padding: "12px 14px 10px"
  request-record:
    backgroundColor: "{colors.fill}"
    textColor: "{colors.ink}"
    rounded: "{rounded.row}"
    height: "34px"
  request-record-awaiting:
    backgroundColor: "{colors.accent-soft}"
    textColor: "{colors.ink}"
    rounded: "{rounded.row}"
  deck-sidebar:
    backgroundColor: "{colors.side}"
    textColor: "{colors.ink}"
    width: "{spacing.deck-width}"
    padding: "16px"
---

# Design System: DeckAgent Local Web

## Overview

**Creative North Star: "The Glass Window"**

The app is one glass window that fills the whole screen edge to edge, over a soft wallpaper, in the manner of a macOS app. The sidebar and the deck panel are translucent and let the wallpaper tint through; the conversation sits on a more opaque layer so reading stays easy. Controls are small light-glass pills and rectangles with a hairline edge. One color, the system blue, marks the main action and your own messages.

The direction follows the "Liquid Glass" guidance: glass for navigation and controls, content on a separate, calmer layer, colour used sparingly, and a solid fallback when transparency is off.

The theme has three choices: **Light**, **Dark** and **System** (follow the system). The Host keeps the choice (`GET/PUT /api/preferences`, stored in `web.sqlite`) and `/theme.js` applies it before first paint. The `dark` class on the `html` element replaces the `data-theme` attribute: **Dark** adds the class, **Light** removes it, and **System** follows `prefers-color-scheme`. Nothing is kept in browser storage, so a changed local port or a different browser keeps the same theme. If saving fails, the control goes back to the saved choice and shows a hover message.

**Key characteristics:**
- A backdrop behind the window, chosen with **Background** in the settings menu and kept by the Host with the theme. **Default** (`none`) is a fixed wallpaper of soft-edged colour orbs (pink, violet, sky, mint and amber in light; magenta, cobalt, teal and rose in dark) and runs no animation. **Koi pond**, **Night rain**, **Firefly forest**, **Starry sky** and **Cherry blossom** are animated scenes drawn on a canvas by `src/background/`, with no file or network request. The window blurs 48px at 1.9 saturation, so the orbs show as frosted shapes through the sidebar, content and deck. A rim highlight (`#app::after`, `--rim`) lights the top-left edge.
- One blur layer for the whole window (`#app::before`); everything inside is a translucent tint over it. Tints are kept light enough for the blur to read, and heavy enough that text stays at 4.5:1 over the strongest orb (light: window .2 + sidebar .38; dark: window .3 + sidebar .45).
- Sidebar and deck: lighter tint. Conversation and settings: more opaque tint. Composer, popover and menus: strongest tint.
- 1px white edge and a hairline on glass; soft large shadow under the window and the popovers.
- Radii: 8px controls, 10px rows, 16px panels; user bubbles 18px. The window itself has no radius.
- State is a drawn mark plus a text label plus a color, never color alone.
- Migrated application controls use inline SVG from `lucide-react` with a 1.75px stroke and rounded ends. The matching prototype control defines icon size. Controls absent from the prototype keep their size. The blue app tile keeps the DeckAgent wordmark and a white line mark. CSS still draws request state marks and disclosure indicators. System fonts only.
- Motion is short and purposeful (see Motion); reduced motion keeps only a 150ms fade and drops all movement; reduced transparency (or no `backdrop-filter`) switches every glass layer to a solid color.

## Colors

Neutrals plus one blue.

- **Ink / Muted ink**: all text; both pass 4.5:1 on the lightest and darkest glass over the wallpaper in both themes.
- **Accent** (`accent`, `accent-fill`): blue fill for the primary action, your messages, the send button and Save. **Accent text** (`accent-text`; dark `dark-accent`) is the text and ring blue, chosen to pass 4.5:1 on glass.
- **Accent soft**: the tint of the one block waiting for the user (the request row and the waiting chip).
- **Glass layers** (`window-tint`, `side`, `content`, `card`, `edge`, `line`, `fill`): translucent whites in light, translucent indigo-blacks in dark. Solid fallbacks live in `--s-*` tokens.
- **OK / Error**: completed mark, failed mark and failed label only.

### shadcn/ui tokens

`apps/web/src/styles/app.css` maps the raw tokens above to the shadcn/ui CSS variables. `:root` holds the light theme and `.dark` holds the dark theme. `.dark` replaces `data-theme`, so no rule reads `data-theme` any more.

| Variable | Light (`:root`) | Dark (`.dark`) | Raw token |
| --- | --- | --- | --- |
| `--background` | `rgba(255, 255, 255, 0.6)` | `rgba(26, 28, 42, 0.62)` | `content` |
| `--foreground` | `#1d1d1f` | `#f5f5f7` | `ink` |
| `--card`, `--popover` | `rgba(255, 255, 255, 0.74)` | `rgba(48, 50, 70, 0.78)` | `card` |
| `--card-foreground`, `--popover-foreground` | `#1d1d1f` | `#f5f5f7` | `ink` |
| `--primary` | `#0066cc` | `#0a6ede` | `accent` / `dark-accent-fill` |
| `--primary-foreground` | `#ffffff` | `#ffffff` | message text on accent |
| `--secondary`, `--sidebar` | `rgba(244, 245, 250, 0.45)` | `rgba(18, 20, 32, 0.5)` | `side` / `dark-side` |
| `--secondary-foreground`, `--sidebar-foreground` | `#1d1d1f` | `#f5f5f7` | `ink` |
| `--muted` | `rgba(60, 60, 67, 0.07)` | `rgba(235, 235, 245, 0.09)` | `fill` |
| `--muted-foreground` | `#5f5f65` | `#a8a8b0` | `ink-muted` |
| `--accent`, `--sidebar-accent` | `rgba(0, 102, 204, 0.12)` | `rgba(107, 182, 255, 0.18)` | `accent-soft` |
| `--accent-foreground`, `--sidebar-accent-foreground` | `#005bb8` | `#6bb6ff` | `accent-text` |
| `--destructive` | `#c4001a` | `#ff7a68` | `err` |
| `--border`, `--input`, `--sidebar-border` | `rgba(60, 60, 67, 0.14)` | `rgba(235, 235, 245, 0.14)` | `line` |
| `--ring` | `rgba(0, 102, 204, 0.35)` | `rgba(107, 182, 255, 0.5)` | `accent` at 35% |
| `--legacy-accent` | `#0066cc` | `#6bb6ff` | `accent` / `dark-accent` |

The glass tokens of `src/styles/legacy.css` that have no shadcn/ui variable are Tailwind tokens too: `--edge` (`border-edge`), `--scrim` (`bg-scrim`), `--lift` (`shadow-lift`) and `--pop` (`shadow-pop`). Under reduced transparency, or when the browser has no `backdrop-filter`, `--background`, `--card`, `--popover`, `--secondary` and `--sidebar` take the solid `--s-*` values.

The dark `fill` and `line` values have no frontmatter entry. They are the dark glass values `--fill` and `--line` of `src/styles/legacy.css`.

### Named Rules

**The One Blur Rule.** Blur lives on the window layer and on floating surfaces (popover, menus, outline card, wizard). Never put `backdrop-filter` on an ancestor of the model picker: the fixed popover would move.

**The Mark Beside Color Rule.** Every state color travels with a drawn mark and a text label.

**The One Waiting Block Rule.** At most one blue-tinted block is on screen.

## Typography

System sans only. Four sizes: 15px content, 13px chrome, 12px meta and 20px for the welcome heading and the title of a workspace page. Titles in the header and panels are 13px, weight 600; the title of a dialog is 15px, weight 600. Mono (12px) appears only in tool output and model chips. Request codes and captions use tabular numerals.

In Tailwind, `text-xs`, `text-sm`, `text-base` and `text-xl` are 12px, 13px, 15px and 20px, and one spacing step is 4px (`p-2.5` is 10px). `src/styles/app.css` sets these in px, because the root font of 15px would make the rem scale of Tailwind 15/16 of each size.

## Layout

One full-bleed window, no margin, border or radius: sidebar (236px; drag its edge to set 200 to 480px, kept in `localStorage` as `deckagent-nav-width`, press the edge twice to reset), conversation (flexible, minimum 320px) and deck (400px, resizable up to 70vw), separated by hairlines. The header is 52px. The conversation and composer share a 760px column.

From 721 to 1000px the sidebar is 206px and the deck may shrink to 260px. At 720px and below the window stacks; the theme switch and the model-settings icon form a third row of the top area; buttons grow to 44px touch targets.

## Sidebar behaviour

The sidebar follows the Claude app. The top row holds the wordmark and a toggle (a drawn panel icon, **Hide the chat list** / **Show the chat list**). Below it, under the muted heading **Workspaces**, each workspace is a row: a chevron shows or hides the chats of that workspace under the row, a press on the row opens the workspace page (its title, the composer **New chat in <name>** and its chats), and a menu button opens **Rename**, **Change folder** and **Remove workspace**. The default workspace has the suffix " - default"; a workspace whose folder cannot be read shows a warning mark and **Check folder**. **Add workspace** (a plus) ends the list; while only the default workspace exists, a muted hint under it says to add a folder. At 720px and below the rows become a horizontal strip. At the bottom is one trigger row, **Settings**, with a round blue avatar that carries the sliders icon. It opens a glass menu above it (below it on a phone, where the sidebar is a top strip) with: a muted line "Runs on your computer", **Model settings**, the **Theme** switch (Light, Dark, System), the **Background** picker, **Search settings**, **Keyboard shortcuts** and **Connect again / read history**. The menu closes on Escape, on any press outside it, and after choosing an action. The toggle folds the whole sidebar into a 64px rail that keeps the toggle, the icon of each workspace (a warning mark on a workspace whose folder cannot be read), the add-workspace plus and the avatar trigger. The fold state is kept per browser in `localStorage` (`deckagent-nav`), like the deck width, and is ignored at 720px and below. Model choice stays in the composer.

## Motion

Motion is expressive on purpose: the interface should feel alive at the moments a user notices. It is built with anime.js (bundled into the Browser, so the CSP needs no outside script) in `useMotion` of `src/hooks/use-motion.ts`. That hook watches the page with a `MutationObserver`, so the views stay unaware of it. Everything uses `transform`, `opacity`, `clip-path` and a short `box-shadow` ring; nothing animates layout except the sidebar width.

- **First load:** the sidebar rows slide in one after another (60ms apart), then the header drops in and the composer rises and scales up. A soft sheen sweeps across the glass once.
- **Sending:** your message flies up from the composer with a spring (about 0.3 bounce), so a send reads as a physical throw. A reply, a request row or a slide link rises 14px with a lighter spring. Opening a chat with a long history fades its messages in with a short stagger instead, so a long chat never plays a long animation.
- **Request state changes:** completed gives a green ring and a small swell; waiting for you pulses a blue ring three times; failed shakes sideways and flashes a red ring.
- **Menus:** the account menu springs open from the trigger (scale from .9, 0.28 bounce) and its rows slide in one by one. The model popover scales and fades from its corner.
- **Welcome text:** each letter of the heading rises and fades in, 22ms apart. The plain heading is restored afterwards, with an `aria-label` meanwhile.
- **Deck:** the deck panel is revealed from the left edge to the right with a clip, never moved, because the resize divider must stay under the pointer. A newly saved slide thumbnail pops in with a spring, and a thumbnail that finishes (pending to saved) sends out a ring. A slide change scales and fades the slide in.
- **Canvas:** moving to the next slide slides the stage in from the right (40px, 440ms), moving back slides it in from the left; the first slide of a chat, or one reached after a reload, swells in instead. The counter ("2 / 5") rolls 9px up or down by the direction of the change. A thumbnail preview fades in when it arrives. The filmstrip scrolls smoothly to keep the current tile in view, and the ring on the current tile eases over in 180ms (CSS). **Present** swells the stage from 94% and lifts the control pill 18px after a 260ms pause. The pill is centred with auto margins, not a transform, so the script animation does not fight it. The fade of the idle pill stays CSS. These run under the same rule as the rest: nothing here moves layout, and reduced motion drops all of it.
- **Theme switch:** the new theme opens as a circle from the control that was pressed (a view transition clipped with the Web Animations API), 700ms. The segment indicator slides between the three choices in 220ms.
- **Press feedback:** every button scales to 97% in 140ms (CSS). The sidebar width eases in 220ms. The account chevron turns when the menu is open.
- **Not animated, by decision:** keyboard actions, hover colour, chat switching and anything repeated many times a day. No always-running loops and no blur filters on animated elements: the window already blurs its backdrop, and a moving layer above it is expensive.
- **Reduced motion:** `useMotion` does nothing, the CSS fallback shows a 150ms fade only, and the press scale and view transition are off. Without the script (or when it is off) the same elements get plain CSS transitions.

## Elevation

The window carries a large soft shadow and an inner top highlight. Popover, menus and the setup dialog use a soft shadow and a hairline. Buttons and the composer have a 1px lift.

## Components

- **Request record.** A quiet 34px row: mark, muted code ("Yêu cầu n", `#n` when narrow), state label. Marks: green dot (completed), turning blue ring (running), blue bars (awaiting; the row takes the blue tint), hollow ring (stopped), dashed ring (interrupted), red X (failed). Only failed and interrupted rows open.
- **Buttons.** Light glass with a hairline and 1px lift; hover and press are a translucent overlay; primary is solid blue; ghost has no edge. Focus is a 2px blue ring. In code, the `Button` primitive of `src/components/ui/button.tsx` draws them: variants `default` (glass), `primary`, `ghost`, `destructive` (red text, no edge), `menu` (a row of a glass menu: 15px, 10px radius, icon and label at the left) and `close` (the round muted close mark of a dialog header), and size `icon` (32px, 44px at 720px and below).
- **Additional Button roles.** `link` uses accent text. `chip` and `chipActive` show the mode choice. `thumbnail` removes control padding around previews. Sizes `compact`, `chip` and `toolbar` serve small actions, mode controls and formatting icons. Toolbar buttons show their pressed state. Disabled primary buttons use the muted surface.
- **Fields.** Light glass, 8px radius; focus shows a blue border and soft halo.
- **Composer.** 16px glass panel with 12px 14px 10px padding, an 8px toolbar gap and a bordered mode chip; blue ring on focus-within; send is a blue circle; the model picker is plain muted text with a chevron. The research checkbox sits beside its clickable label. An adjacent information button opens search settings and explains the service; it reads **Not set up** while the service is unavailable. Toolbar groups wrap together on narrow screens.
- **Attachment rows.** File icon, file name, actual file size, state icon and state label share a muted row. Preview keeps its ready-state gate. Remove uses a named close button. Rows wrap on narrow screens.
- **Conversation cards.** Interview cards use 14px 16px padding, round answer pills and marked radio or checkbox rows. Outline headers show status, Outline version, slide count and Brief version. Confirmed Outlines add a compact title list. Slide content and sources stay in disclosures. Brief fields use label/value rows that stack on narrow screens. Errors and blockers show an icon with their text.
- **Deck and editor.** The deck header has a 52px minimum height. The viewer uses a 12px radius and a separated horizontal filmstrip. Edit/View, Present and Close wrap when space is limited. Editor actions use the Button primitive. Save uses the primary variant. Formatting buttons use the toolbar size and show their pressed state with application tokens. Save failures and overflow warnings use an icon with their text.
- **Outline actions and clarification question.** A glass panel: blue confirm, light-glass revise and a blue-text action that returns to the proposal. The confirmation area names the Outline version, slide count and Brief version. Only legacy proposals offer cancellation.
- **Theme switch.** A segmented control in a gray track; the active segment is raised white (dark: raised translucent).
- **Settings popup (Model settings).** The `/settings` route is a modal `<dialog>` over the screen that opened it; that screen stays mounted behind the `--scrim`, and a reload of `/settings` shows the screen of the saved history state. The card is glass (`--card` tint, `--blur`, white edge, `--pop` shadow, 16px radius), 840 by 620px at most and 48px smaller than the window on small windows. The header holds the title (15px, weight 600) and a round close mark on the right. With no saved provider, the dialog is a 480px column that lists the providers to add (name, protocol in mono, chevron) and Tavily under **Public sources**. Otherwise the body has two columns: a 224px left column on a `--fill` tint with **Saved providers**, **Add provider** (a plus per unsaved built-in, then Custom model API) and **Public sources** (Tavily); the open item is raised with `--selected`. The state of a key is a drawn mark with its label beside it, never colour alone: a green dot (Key available), a red cross (The saved key cannot be used) or an empty ring (No key, Not set up). The right column has the item name as a 20px title with the key state under it, then Display name, API key (help or an inline error under the field, tied to it), the model IDs as mono chips with an **Add** field and the **Get model catalog** link (off with "Save the provider first" until the provider is saved), and a **Connection** disclosure (Provider ID, API protocol, Base URL; open at once for a new custom API). The footer has **Delete configuration** in red text on the left, a status or error line, and the blue **Save provider** on the right. Escape and the close mark leave through the same unsaved-changes check. The theme switch is only in the settings menu. At 720px and below the dialog fills the screen, the left column becomes a horizontal strip of 36px pill chips, fields and buttons grow to 44px, and the footer stays at the bottom.
- **Keyboard shortcuts dialog.** **Keyboard shortcuts** in the settings menu opens a 440px glass card (the `Dialog` primitive of `src/components/ui/dialog.tsx`: `--card` tint, `--blur`, white edge, `--pop` shadow, 16px radius, `--scrim` behind). The header holds the title (15px, weight 600) and the round close mark. Each row has what the shortcut does (13px, weight 500) and where it works (12px, muted) at the left, and the keys as small `--fill` key caps at the right, separated by hairlines. A glass **Close** button ends the card. Escape, the close mark, Close and a press on the dimmed screen close it, and the focus goes back to **Settings**. At 720px and below the card keeps its 16px margin and the buttons grow to 44px.
- **Deck panel.** The canvas is one dark-or-light viewer surface (`--vw-*` tokens: black in dark mode, a soft light glass in light mode, so the slide never sits in a black hole on a light window). The stage fills the top and fits the slide 16:9 with letterbox bars. A bar under it holds **Previous**, the counter ("2 / 3"), **Next** and **Go to start** with an `R` key hint. The filmstrip runs along the bottom on the same surface: each tile is the saved slide rendered at 1280px and scaled down, its number sits in the bottom-left corner of the tile in white, and the current tile has a 2px ring in the viewer's ink colour. **Present** is the one blue pill in the panel header. A preview is fetched only when its tile scrolls into view, three at a time, and is cached by slide and revision; it runs in the same empty-sandbox iframe and CSP as the stage. A pending tile is dashed and empty. The saved-slide count ("2/3 slides saved") and generation status are visible in the header; the slide caption stays available to screen readers. There is no footer note: the connection line appears as a quiet `--fill` card only when the connection is not healthy. None of these layers uses `backdrop-filter`.
- **Present mode.** **Present** puts the panel itself in fullscreen. The header, the rail and the connection line disappear, the slide fills a black screen at 16:9, and the controls become a dark pill at the bottom centre with **Exit**. The pill and the cursor fade after 2.5s without pointer movement and come back on any movement or key. The slide iframe ignores the pointer here, so a click on the stage goes back (left 30%) or forward (the rest). Keys work while focus is inside the panel: arrows, PageUp/PageDown, Space, Home/End and `R` (first slide); Esc leaves through the browser. Keys are handled on the panel, never on the window, so the composer keeps its own keys.

## Do's and Don'ts

### Do:
- Keep content on the calmer layer and glass on navigation and controls.
- Keep text at 4.5:1 or better on glass in both themes.
- Use `lucide-react` for application control icons. Follow the stroke and size rule in [Overview](#overview).
- Provide the solid fallback for reduced transparency.

### Don't:
- Don't stack extra blur layers on big containers; one window blur is enough.
- Don't use `backdrop-filter` on `.conversation`, `.composer-dock` or `.composer`.
- Don't fake window chrome such as traffic-light buttons.
- Don't request a web font, image or other outside asset.

### Design system review

The library, saved view and setup use the same system font, Liquid Glass surfaces (`--content`, `--card`, `--edge`, `--pop`), blue primary actions and light or dark theme as the chat workspace. Keep the desktop navigation in place on the library. When viewing a saved design or running setup, review or save, hide the sidebar (`data-design-fullscreen`) so the studio gets the full window width and provide a way back in the top toolbar.

The library groups designs under **Yours** and **Built-in** with counts, a search input, dashed empty and no-match states, a three-column card grid and a card actions menu (**View design**, **Create from this**, **Pricing slides**, **Edit**, **Delete**).

Saved design details use an Airbnb-style left inspector listing **Colors**, **Typography**, **Layout & spacing**, **Components**, **Images & icons**, **Logo**, **Design rules** and **Design details and sources**. Clicking a section opens a floating detail popover anchored beside the active row while shifting the preview stage so the popover never covers the slide. Desktop popovers carry no close button (close by toggling the row, clicking outside or pressing `Escape`); narrow stacked layouts (`< 860px`) show a back chevron. Extended palettes include a local search input and independent scrolling.

The setup screen uses a three-step toolbar (**Describe**, **Preview**, **Save**) and a centered single-column layout for the request, starting-style pill (opening a modal picker), six style preset tiles (Calm, Bold, Warm, Minimal, Creative, Academic; a press adds an editable example without submitting, and a second press removes it), reference files, optional context and model selector. Explain how to use an unassigned image or font file and ask before sending reference images or slide diagrams to the model. Show why a reading failed or stopped in the toolbar, which is always in view. When the user goes back from **Preview** to **Describe**, keep the draft and its edits, and show **Back to preview** above the request.

The preview stage displays six sample slides (**Cover**, **Content**, **Cards**, **Key figures**, **Table**, **Quote**) with previous/next controls, keyboard arrow navigation, an enlarge dialog, and a six-tile thumbnail strip. Draw each sample with the margins, type sizes and geometry of the HTML slide layout that it shows, at 1/1280 of the sample width for each pixel, and with nothing that the slides of a deck do not have. Beside settings that the slides do not use (second and third accent, corner radius, spacing, borders, grid columns, suggested layouts and visual guidance), say that they are guidance. Use the resolved cover and content styles from the Host and keep the selected slide when comparing the draft with the starting style or enlarging the slide.

Review splits into a left overview with section rows that drill down into focused inline editors (Colors with swatches and HSL sliders, Typography, Layout & spacing presets, Components, Visual guidance, Logo placement, Rules) with live preview on the right stage, plus an inline refine bar below the stage. Keep the current draft visible while a revision runs, keep conflicts, blockers, open questions and logo placement visible, put detailed values and sources in a disclosure, and preserve the draft name when returning from Save. Give a button for each value of a conflict that the draft can take. Show the count of unused parts in the overview; a press opens their list. Keep the text that the user types in a number field, tell the limits of the field, and keep the actions of an editor on a solid surface (`--s-card`) at the bottom. Show each text file with its kind before the style rules, show the line above a rule in muted text, and give each rule a priority selector and remove button in review (text only in saved view).

## Notes

- Literal colors outside the tokens, on purpose: `#fff` slide paper, `#d8d8dc` thumbnail bars, the blue gradient on the wordmark icon.
- `corepack pnpm@11.28.5 test:ui-visual` compares the home page of the default workspace and the model settings dialog, light and dark, at 1280, 900 and 390px (settings at 1280 and 390px) with approved screenshots in `e2e/fixtures/ui-visual/`.
- Not verified: the running mark was not captured; other screens and widths are not compared with screenshots; the reduced-transparency fallback was checked in Chrome only by the computed background of the settings dialog, not by a screenshot.
- The `requestFullscreen` steps of two smoke tests fail in this environment with every earlier version of the CSS as well.
