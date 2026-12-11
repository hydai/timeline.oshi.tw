/**
 * The line breaking of the headline of every card, which a headline takes together with its own size and weight (hydai,
 * 2026-12-09: a headline must not end on a lone character, 「很難看，不美觀」).
 *
 * - `text-balance` spreads the headline over its lines, so that none is left a character or two. Balance alone cuts a word,
 *   though: it broke 「最常在晚上 9 點開台」 as 「最常在晚」 and 「上 9 點開台」, which tears 「晚上」 in two.
 * - `break-keep` (`word-break: keep-all`) stops that. A line breaks only at a space or after a punctuation mark, never between
 *   two characters. Its price is that a run with no space in it never breaks, so it can reach past the card.
 * - `wrap-anywhere` (`overflow-wrap: anywhere`) is the way out of that price. It breaks inside a run only where the run alone
 *   cannot fit its line, and changes no layout that fits without it (measured in Chromium 156 and WebKit 27.2, at 120 to 400 px).
 *   Its forced breaks are not balanced, so they can leave a lone character: 「這一年最拚的時」 and 「候」 at 200 px.
 *
 * So the fixed copy of a headline has to keep its longest run with no space well inside the narrowest body. The longest was eight
 * characters, 「這一年最拚的時候」, the headline of the records card before Task 10 split it: 224 px at 28 px against a body of 280 px or
 * more. A headline that carries the VTuber's own words, a show or a category, sets those words apart instead, in a span that sets
 * `word-break: normal` (`[word-break:normal]`, not `break-normal`, which resets `overflow-wrap` too): see SeriesCard.
 *
 * The names of the badges and the words of each milestone take it too, being fixed copy of the same kind, at 13 to 15 px. So does the
 * lead of a card whose headline is a number (the longest stream's and the late night's), which is the line that holds its words.
 */
export const HEADLINE = "text-balance break-keep wrap-anywhere";
