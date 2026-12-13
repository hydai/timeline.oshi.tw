/** A length of the drawing to a tenth, so that the markup holds no float of sixteen places. */
const tenth = (value: number): number => Math.round(value * 10) / 10;

/** The drawing is the mockup's (year/04-rhythm): 132 by 140, round a face whose centre is at (66, 74). */
const CENTRE_X = 66;
const CENTRE_Y = 74;

/** The hands, from the centre: the hour's 26 long and 6 wide, the minute's 34 long and 4 wide. */
const HOUR_HAND = 26;
const MINUTE_HAND = 34;

/** The face's twelve ticks, each from 44 out of the centre in to 36 for the four quarters and to 40 for the rest, as the mockup's are. */
const TICKS = Array.from({ length: 12 }, (_, index) => {
  const turn = (index * Math.PI) / 6;
  const at = (radius: number) => [tenth(CENTRE_X + radius * Math.sin(turn)), tenth(CENTRE_Y - radius * Math.cos(turn))] as const;
  const [x1, y1] = at(44);
  const [x2, y2] = at(index % 3 === 0 ? 36 : 40);
  return { x1, y1, x2, y2 };
});

/** How far a hand is turned from the 12, in degrees, about the centre of the face. */
const turned = (degrees: number): string => `rotate(${degrees} ${CENTRE_X} ${CENTRE_Y})`;

/**
 * The alarm clock of the rhythm card (spec §8.2): two bells of the sticker yellow outlined in the ink, two legs of the ink, a ring of the
 * palette's base round a white face with twelve ticks of the line, and the two hands of the ink, which point at `hour:minute` round a centre of
 * the accent. The hour hand moves on with the minutes, as a clock's does: at 21:30 it is halfway from the 9 to the 10.
 *
 * It is a picture that carries data, so it is one image to a screen reader, named by `ariaLabel` (「鬧鐘指著晚上 9 點」, spec §14), and what is
 * inside it is not read. The drawing is in the mockup's own units, so it is drawn at whatever size `className` gives it, 132 by 140 on the page.
 * The colours are classes, so that a role reads its custom property, as an attribute could not.
 */
export function AlarmClock({ hour, minute, ariaLabel, className }: { hour: number; minute: number; ariaLabel: string; className: string }) {
  return (
    <svg role="img" aria-label={ariaLabel} viewBox="0 0 132 140" className={className}>
      <path data-testid="clock-bell" d="M18 40 A22 22 0 0 1 48 12 Z" strokeWidth={3} strokeLinejoin="round" className="fill-[#FDE68A] stroke-recap-ink" />
      <path data-testid="clock-bell" d="M114 40 A22 22 0 0 0 84 12 Z" strokeWidth={3} strokeLinejoin="round" className="fill-[#FDE68A] stroke-recap-ink" />
      <line data-testid="clock-leg" x1={34} y1={118} x2={24} y2={134} strokeWidth={5} strokeLinecap="round" className="stroke-recap-ink" />
      <line data-testid="clock-leg" x1={98} y1={118} x2={108} y2={134} strokeWidth={5} strokeLinecap="round" className="stroke-recap-ink" />
      <circle data-testid="clock-ring" cx={CENTRE_X} cy={CENTRE_Y} r={54} className="fill-recap-base" />
      <circle data-testid="clock-face" cx={CENTRE_X} cy={CENTRE_Y} r={46} className="fill-white" />
      <g data-testid="clock-ticks" strokeWidth={3} strokeLinecap="round" className="stroke-recap-line">
        {TICKS.map((tick) => (
          <line key={`${tick.x1},${tick.y1}`} {...tick} />
        ))}
      </g>
      <line
        data-testid="clock-hour-hand"
        x1={CENTRE_X}
        y1={CENTRE_Y}
        x2={CENTRE_X}
        y2={CENTRE_Y - HOUR_HAND}
        transform={turned(((hour % 12) + minute / 60) * 30)}
        strokeWidth={6}
        strokeLinecap="round"
        className="stroke-recap-ink"
      />
      <line
        data-testid="clock-minute-hand"
        x1={CENTRE_X}
        y1={CENTRE_Y}
        x2={CENTRE_X}
        y2={CENTRE_Y - MINUTE_HAND}
        transform={turned(minute * 6)}
        strokeWidth={4}
        strokeLinecap="round"
        className="stroke-recap-ink"
      />
      <circle data-testid="clock-centre" cx={CENTRE_X} cy={CENTRE_Y} r={6} strokeWidth={2.5} className="fill-recap-accent stroke-recap-ink" />
    </svg>
  );
}
