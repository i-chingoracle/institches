# Design Brief

## Direction

InStitches — a warm, community-driven needlework app. This refinement turns the About page into one continuous editorial rich-text document on the existing lavender-pink canvas with cream cards.

## Tone

Soft pastel community warmth with a bold golden accent — cozy and handcrafted, never generic SaaS; the About page reads like a well-set magazine feature stitched into the app.

## Differentiation

A single continuous prose column (Fraunces headings, General Sans body, rose links, rounded inline media) on a cream card floating over the lavender canvas — the About page feels authored, not assembled from blocks.

## Color Palette

| Token       | OKLCH          | Role                                          |
| ----------- | -------------- | --------------------------------------------- |
| background  | 0.92 0.035 320 | Lavender-pink page canvas (#F5E1F7)           |
| foreground  | 0.31 0.04 315  | Deep plum text (#4B3755)                      |
| card        | 0.97 0.03 90   | Warm cream card / editor surface (#FFF7E6)    |
| primary     | 0.79 0.16 80   | Golden CTA, active toolbar tool (#F7BC4A)     |
| accent      | 0.64 0.18 10   | Rose — prose links, list bullets (#EA5A7F)    |
| muted       | 0.84 0.06 350  | Soft rose muted / borders (#EBC5D6)           |
| success     | 0.5 0.15 150   | Save-success confirmation green               |
| destructive | 0.55 0.2 25    | Save/upload error red                         |

## Typography

- Display: Fraunces — page h1 "About In Stitches", prose h2/h3 headings
- Body: General Sans — subtitle, paragraphs, toolbar labels, controls
- Scale: page h1 `text-3xl md:text-4xl font-bold tracking-tight`, eyebrow `text-sm font-semibold tracking-widest uppercase`, prose body `1.0625rem / 1.75`, prose h2 `1.75rem`, prose h3 `1.3rem`

## Elevation & Depth

Cream About card floats on the lavender canvas with warm plum-tinted shadows (`shadow-subtle`); inline images and video embeds carry the same soft shadow and `radius + 4px` corners so media feels stitched into the prose.

## Structural Zones

| Zone             | Background    | Border   | Notes                                              |
| ---------------- | ------------- | -------- | -------------------------------------------------- |
| Header (nav)     | bg-card       | border-b | Existing sticky cream nav, "About" link unchanged  |
| About hero       | bg-background | —        | Eyebrow, h1, subtitle above the document card      |
| About document   | bg-card       | border   | Cream card, rounded-2xl, continuous `.about-prose` |
| Admin editor     | bg-card       | border   | SectionCard "About page", toolbar + editor + video |
| Footer           | bg-muted/40   | border-t | Existing muted rose tint                           |

## Spacing & Rhythm

About card uses generous `p-6 md:p-10`; prose line-height 1.75 with `68ch` measure; media breaks out with `1.6em` vertical rhythm; admin toolbar sits flush above the editor with compact 8px grid gaps.

## Component Patterns

- Public prose: `.about-prose` — Fraunces h2/h3, rose underlined links (hover gold), rose dot list bullets, rounded shadowed inline images with italic centered captions, `blockquote` rose left-rule
- Video embed: `.about-embed` — 16:9 `aspect-ratio` frame, rounded, shadowed, inline between paragraphs
- Editor: `.about-editor` — cream writing surface, `min-height 22rem`, golden ring focus, placeholder via `data-placeholder`
- Toolbar: `.about-tool` icon buttons (B, I, H2, H3, list, link, Insert image); active tool `bg-primary`
- Buttons: rounded-full gold primary "Save About page"; ghost/rose secondary for cancel
- Feedback: green `save-success` banner, red `save-error` banner, golden `progress-shimmer` bar during image upload
- Loading: `.about-skeleton` shimmer lines; empty: centered "Nothing here yet" card

## Motion

- Entrance: `animate-fade-in` 0.3s on About hero + document
- Hover: `transition-smooth` on links, toolbar tools, cards
- Feedback: `shimmer` 1.4s linear infinite on loading skeleton and upload progress bar
- Decor: `animate-pop-in` when a video embed is added to the list

## Copy (exact labels)

- Public: eyebrow "About", h1 "About In Stitches", subtitle "The story, the people, and the craft behind the community."
- Empty: "Nothing here yet" / "The story of In Stitches will appear here soon."
- Loading: "Loading the story…"
- Editor SectionCard title: "About page"; editor placeholder "Tell the story of In Stitches…"
- Toolbar tooltips: "Bold", "Italic", "Heading 2", "Heading 3", "Bulleted list", "Insert link", "Insert image"
- Link popover: "Link URL" placeholder "https://", buttons "Apply link" / "Remove link" / "Cancel"
- Image: "Insert image", "Uploading image…", caption field "Caption (optional)"
- Video: "Video embeds", input placeholder "Paste a YouTube link", "Add video", "Move up", "Move down", "Remove"
- Save: "Save About page"; success "About page saved"; error "Couldn't save the About page. Please try again."

## Constraints

- Brownfield: keep the existing OKLCH palette, Fraunces/General Sans, radius 0.75rem and site look; About surface only
- Existing routes, nav, admin structure, draft privacy and backup/restore format unchanged
- Editing is admin-only; public page is read-only for members and visitors
- Links restricted to http/https; videos are YouTube only
- Light mode primary; warm dark mode available

## Signature Detail

The `.about-prose` rose dot list bullets and rose-underlined links — small stitched accents that make the continuous document feel hand-embroidered rather than machine-set.
