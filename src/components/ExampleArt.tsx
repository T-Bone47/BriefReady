// Miniatures use the same ink, paper, and limited palette as the scope clipboard.
export function ExampleArt({ index }: { index: number }) {
  const ink = '#234c40',
    paper = '#fffdf4',
    gold = '#ffcf65',
    mint = '#9ed5bc';
  return (
    <svg
      className="sample-art"
      aria-hidden="true"
      width="76"
      height="62"
      viewBox="0 0 80 64"
      fill="none"
      stroke={ink}
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {index === 3 ? (
        <g transform="rotate(-6 40 32)">
          <rect x="14" y="12" width="48" height="42" rx="5" fill={paper} />
          <path d="M14 24V16Q14 12 19 12H57Q62 12 62 16V24Z" fill="#f1ac93" />
          <path d="M25 8V17M52 8V17M22 32H28M35 32H41M48 32H54M22 42H28M35 42H41" strokeWidth="3" />
          <circle cx="57" cy="45" r="12" fill={gold} />
          <path d="M57 37v8l6 3M7 15l-3-3M67 18l5-4" />
        </g>
      ) : index === 4 ? (
        <g transform="rotate(4 40 32)">
          <path d="M13 26h53v28H13Z" fill={paper} />
          <path d="M21 35h13v19H21ZM42 35h16v11H42Z" fill={mint} />
          <path
            d="M10 24l7-13h45l7 13q0 11-12 4-6 8-12 0-6 8-12 0-6 8-12 0-11 6-11-4Z"
            fill="#f5bc9b"
          />
          <path d="M20 27l6-16m7 16 2-16m10 16-1-16m13 16-4-16M8 54h63" />
          <path d="M50 37v7" />
        </g>
      ) : index === 5 ? (
        <g transform="rotate(-5 40 32)">
          <rect x="9" y="19" width="59" height="34" rx="5" fill={mint} />
          <path d="M24 19l5-8h18l6 8ZM9 27h59" fill={paper} />
          <circle cx="38" cy="36" r="14" fill={paper} />
          <circle cx="38" cy="36" r="9" fill="#b5a8dc" />
          <path d="M33 36q0-5 5-5" stroke={paper} strokeWidth="3" />
          <path d="M56 23h6m-52-8-4-4m8 1-1-6" />
          <path d="M65 4q0 8-7 9 7 0 7 9 1-9 8-9-8-1-8-9Z" fill={gold} />
        </g>
      ) : index === 0 ? (
        <g transform="rotate(-7 40 32)">
          <rect x="13" y="14" width="55" height="40" rx="4" fill={mint} />
          <rect x="9" y="10" width="55" height="40" rx="4" fill={paper} />
          <path d="M9 18h55" />
          <path d="M15 14h.4m4 0h.4m4 0h.4" strokeWidth="2.5" />
          <path d="M15 24h18v19H15Z" fill={mint} />
          <path d="m15 39 6-7 5 5 3-3 4 4" strokeWidth="1.2" />
          <circle cx="27" cy="29" r="2" fill={gold} strokeWidth="1.2" />
          <path d="M39 26h18m-18 5h12m-12 5h8" />
          <path d="M51 38l18 9-8 2-4 8Z" fill={gold} />
          <path d="m68 14 5-4m-4 9h6M64 6l2-4" />
        </g>
      ) : index === 1 ? (
        <g transform="rotate(6 40 32)">
          <path d="M14 45V14a4 4 0 0 1 4-4h44a4 4 0 0 1 4 4v31" fill="#ada3dd" />
          <path d="M19 15h42v26H19Z" fill={paper} />
          <path d="M6 46h68l-5 6H11Z" fill="#d3caef" />
          <path d="M33 46v2h14v-2M15 55h50" />
          <path d="m32 23-6 5 6 5m16-10 6 5-6 5m-5-13-6 16" strokeWidth="2.4" />
          <path d="M63 4q0 9-8 10 8 1 8 10 1-9 9-10-9-1-9-10Z" fill={gold} />
          <path d="m9 23-5-2m5 8H5" />
        </g>
      ) : (
        <g>
          <path d="M53 28q21-5 15 10-2 6-16 7" fill="#eeaa70" />
          <path d="M54 32q13-3 9 5-1 3-10 4" fill={paper} />
          <path d="M8 47q28-4 58 0l6 3Q64 57 41 57T6 51Z" fill={gold} />
          <path d="M13 25q1 24 15 26h15q14-4 14-26Z" fill="#f7bc88" />
          <ellipse cx="35" cy="25" rx="22" ry="5" fill={paper} />
          <ellipse cx="35" cy="26.5" rx="17" ry="3" fill="#87502d" strokeWidth="1.25" />
          <path d="M19 33q1 8 7 11" stroke={paper} strokeWidth="3" />
          <path d="M28 16c-7-7 5-6 0-12m9 12c-7-5 5-7 0-13m9 13c-6-5 5-6 1-11" strokeWidth="1.6" />
          <path d="M66 6q0 7-6 8 6 0 6 7 1-7 7-7-7-1-7-8Z" fill={gold} />
        </g>
      )}
    </svg>
  );
}
