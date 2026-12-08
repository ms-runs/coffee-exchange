# Round brand: rules for the new build

Condensed from `Round brand guidelines.pdf` v1.0 (Nov 2026). The PDF is the source; this is the checklist builders work from. Tokens: [`../../app/src/brand/tokens.css`](../../app/src/brand/tokens.css).

## Idea and principles

One table, four cities. A coffee club where every coffee is picked by someone you know. Every decision is judged against five principles:

1. **The number leads.** Every coffee is a number first: 01, 02, 03.
2. **Always signed.** Picked by a person, never "the team". A name sits beside every coffee.
3. **Colour belongs to the coffee.** The brand stays one blue so each bag brings its own colour.
4. **Made to travel.** Works at 16 px, on an A6 card, on a parcel and above a door.
5. **Plain data.** Scores and notes shown as they are. No stars, no badges, no hype.

## The mark

A cup seen from above, built from one unit (u = 1/12 of the cup's width).

- **Rim** = the brand. Always Atlantic blue or one ink. Never changes colour. 2u.
- **Gap** 1u. **Disc** = the coffee, 3u radius: blue for the brand, the bag colour for a coffee.
- **Handle** = the picker. 2.5u wide, 2u long. At three o'clock for the brand; on a coffee it points at the picker's seat.
- **Name** "Round" in Outfit, cap height 9u, 2u from the handle.
- **Seats** (degrees clockwise from 12): New York 0, London 90, Barcelona 180, Cincinnati 270.
- **Cuts:** regular 40 px and up, small 20 to 39 px, micro 16 to 19 px (rim thickens, gap widens).
- **Lockups:** horizontal (first choice), stacked (ranged left, never centred), mark, wordmark.
- **Clear space** x = the disc's radius on every side. Smallest: mark 16 px / 6 mm, lockup 70 px / 26 mm.
- **Versions:** blue on Paper or Spray; white on Atlantic blue or Deep water; one ink; white on dark. The blue logo never sits on photos or coffee colours.
- **Never:** stretch, recolour the rim, point the handle between seats for effect, outline, retype the name, put the blue logo on a coffee colour.
- **Next turn:** an empty cup, rim in Ghost.

## Colour

| Name | Hex | Use |
| --- | --- | --- |
| Atlantic blue | `#1A3FA0` | Logo, buttons, links |
| Deep water | `#0F2566` | Hover, pressed, dark panels |
| Ink | `#10162A` | Text, one-ink print |
| Spray | `#E9EEF8` | Quiet panels, fills |
| Paper | `#FFFFFF` | Ground |
| Secondary | `#46506A` | Labels, captions |
| Muted | `#6B7590` (site uses `#5F6984`) | Hints, empty states |
| Rule | `#C5CEE2` | Lines, borders |

Mix: Paper 60%, Spray 20%, Blue 12%, Ink 6%; coffee colours take the last sliver, numbers and discs only.

**Coffee colours:** take the bag's main colours, merge near-identical shades, darken each just enough to reach 3:1 on white (large numbers only). Same colour fills the disc and the number.

**Dark mode** follows the system: Midnight `#0B1124` background, Surface `#151D3A`, White text/logo/buttons, Mist `#B4BEDB` secondary. Blue is only 2.0:1 on Midnight, so rim, logo and buttons turn white. Coffee colours lifted to 4.5:1 on Midnight. Printed cards stay white.

## Type

Outfit, 400 and 600 only (SIL OFL). Fallback Arial.

| Style | Size / line height | Use |
| --- | --- | --- |
| Number | 104 / 0.9 | Coffee number on cards and pages |
| Title | 44 / 1.05 | Page headlines |
| Heading | 30 / 1.15 | Coffee names, section heads |
| Body | 17 / 1.5 | Reading text |
| Small | 15 / 1.45 | Table values, roaster lines |
| Caption | 13 / 1.4 | Labels above fields |

Tabular figures in tables; display numbers keep proportional spacing.

## Voice

Talk like the friend who picked it: curious, exact, generous, dry. Sentence case everywhere. No exclamation marks, no emoji, no claims we cannot back up.

| Say | Not |
| --- | --- |
| Round | Round Coffee Club, Round Co. |
| A turn | Round 3, Season 1 |
| Coffee 01 | No. 1, #1, Coffee one |
| Picked by Ben | Curated by, Selected by |
| The record | Archive, database |
| Seat | Location, hub |
| Rate | Review, score it |

## Digital

- Logo top left: horizontal lockup at 30 px (small cut).
- One filled button per page: "Rate a coffee".
- The record is a grid of cups (mark + number in its coffee colour); the next turn is an empty cup. The globe sits beside it.
- Phone: one coffee and one action per screen; targets at least 44 px; the action sits at the bottom.
- Corners: 8 px on buttons and fields, fully round on chips, square on tiles.
- Every control has default, hover, focus, loading, disabled, error and empty states drawn first.
- Icons: line, 24 px grid, 1.5 px stroke, round ends, one set (`assets/icons.svg`, 42 icons).
- Motion: one curve, ease-out, 240 ms. New turn: the handle sweeps to the next picker's seat. Loading: the cup circles once every 1.2 s. Reduce Motion: snap, no spin.
- App icon: white cup on Atlantic blue, handle at three o'clock. Favicon: micro cut at 16, small cut at 32.

## Physical

- **Card:** A6 Swiss grid (spec in `docs/card-design-spec.md`), Outfit, lockup top right with the disc in the coffee colour over "Picked by". Four to an A4, cut guides, white uncoated 300 gsm+.
- **Post:** one colour on kraft (blue or white, always on a white label); label = the card's top half; blue tape with white cups (`round-tape-A.svg`); 40 mm round sticker; the address sticker's handle points at the sender's seat.
- **Print:** match Atlantic blue to a Pantone on a drawdown; outline the wordmark; supply the mark as SVG and PDF, never rebuild it.
