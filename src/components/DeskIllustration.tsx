// The keyboard, carriage and paper share an ink outline so the drawing scales with the headline.
export function DeskIllustration({ value }: { value: string }) {
  const last = value.slice(-1).toUpperCase();
  const ink = '#162f30',
    ivory = '#fff9e9',
    brass = '#f1b354';
  return (
    <svg
      className="desk-illustration"
      viewBox="0 0 480 266"
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke={ink}
      strokeWidth="2"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <defs>
        <pattern
          id="desk-hatch"
          width="5"
          height="5"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(39)"
        >
          <path d="M1 0v5" strokeWidth="1.6" />
        </pattern>
        <pattern id="desk-grain" width="4" height="4" patternUnits="userSpaceOnUse">
          <circle cx="1" cy="1" r=".65" stroke="none" fill={ink} />
        </pattern>
      </defs>
      <g stroke="none">
        <ellipse cx="253" cy="236" rx="188" ry="12" fill="url(#desk-hatch)" opacity=".36" />
        <ellipse cx="233" cy="235" rx="121" ry="8" fill={ink} />
        <path d="M71 86a94 94 0 1 1 181 51L78 167Z" fill="url(#desk-grain)" opacity=".23" />
      </g>
      {/* A loose page and pencil */}
      <g transform="translate(25 178) rotate(-13 64 30)">
        <path d="M0 0h108v56H0z" fill="#ddcbad" />
        <path d="M5 -5h100v56H5z" fill={ivory} />
        <path d="M18 6h56m-56 7h37m-37 7h48M18 37q6-13 9-3t8 0q3-4 6 1l9-2" strokeWidth="1.5" />
        <g transform="translate(42 60) rotate(-42)">
          <path d="M0 0l13-5h66V5H13Z" fill={brass} />
          <path d="M0 0l13-5v10Z" fill={ivory} />
          <path d="M0 0l5-2v4Z" fill={ink} />
          <path d="M14 0h59M70-5V5" strokeWidth="1.2" />
        </g>
      </g>
      {/* Enamel coffee cup */}
      <g transform="translate(369 145)">
        <path d="M53 19q38-10 31 17-3 13-30 16v-9q19-2 21-12 1-9-22-3Z" fill={brass} />
        <path d="M-8 61q35-6 84 0-2 14-41 14T-8 61Z" fill="#d78848" />
        <ellipse cx="34" cy="61" rx="42" ry="8" fill={ivory} />
        <path d="M1 10q2 52 22 53h20q18-1 21-53Z" fill="#ffc167" />
        <path
          d="M42 63q18-4 21-50L48 17q0 30-11 45Z"
          fill="url(#desk-hatch)"
          stroke="none"
          opacity=".6"
        />
        <path d="M10 26q2 14 7 19" stroke={ivory} strokeWidth="3" />
        <ellipse cx="32.5" cy="10" rx="31.5" ry="10" fill={ivory} />
        <ellipse cx="32" cy="12" rx="26" ry="6.5" fill="#673d29" />
        <path
          d="M20-8c8-11-12-11 0-24m14 22c11-13-14-17 1-33m13 34c10-9-10-12 1-22"
          className="steam"
          strokeWidth="2"
        />
      </g>
      <g transform="rotate(-3 223 180)">
        {/* carriage and return lever */}
        <path d="M99 103H70L55 83H20v-6h39l15 20h25" fill="#d0aa63" />
        <path d="M18 73h29v9H18q-6-4 0-9Z" fill={ink} />
        <rect x="73" y="97" width="294" height="9" rx="3" fill={brass} />
        {[65, 358].map((x) => (
          <g key={x}>
            <rect x={x} y="86" width="19" height="30" rx="5" fill="#183c3f" />
            <path d={`M${x + 6} 90v18m6-18v18`} stroke="#729997" strokeWidth="1.5" />
          </g>
        ))}
        <rect x="95" y="81" width="250" height="41" rx="7" fill="#2e5556" />
        <rect x="98" y="89" width="244" height="24" rx="5" fill={ink} />
        <g className="type-paper">
          <path d="M141 103V27q0-13-8-17h153q11 1 11 17v76Z" fill="#e3ccb3" />
          <path d="M148 102V24q0-11-10-17h153q13 1 13 17v78Z" fill={ivory} />
          <path d="M157 8q7 5 7 19v69" stroke="#deb9aa" strokeWidth="1.2" />
          <path d="M239 6a5 5 0 0 1 10 0v14a3 3 0 0 1-6 0V9" stroke="#b16b36" strokeWidth="2.1" />
          <rect x="175" y="25" width="62" height="6" fill={ink} stroke="none" />
          <g strokeWidth="1.4">
            <path d="M176 45h104m-104 7h78m-78 7h94M176 74h105m-105 7h48" />
            <path d="M175 52h43M231 74h33" stroke={brass} strokeWidth="7" opacity=".7" />
            <path d="M269 36l6 4 12-14" stroke="#237b70" strokeWidth="3" />
          </g>
        </g>
        <path d="M98 100h245v6H98Z" fill="#cea870" />
        <path d="M127 94v17h12V94zm182 0v17h12V94Z" fill="#597e76" />
        <path d="M215 107l-7-18h7l7 11 7-11h7l-7 18" fill={brass} />
        {/* Cast metal case */}
        <path d="M99 111h242l20 88-5 33-8 4H92l-9-7-4-30Z" fill={ink} />
        <path
          d="M112 112q-11 0-15 13L79 202q-3 16 11 17h260q13 0 10-17l-18-77q-3-13-15-13Z"
          fill="#398886"
        />
        <path d="M81 208h278v13q0 9-11 9H92q-11 0-11-9Z" fill="#23595b" />
        <path d="M89 212h260" stroke="#91cec1" strokeWidth="2" />
        <rect x="102" y="116" width="236" height="34" rx="6" fill="#5ba6a0" />
        <path d="M107 145h225" stroke="#236163" strokeWidth="2.5" />
        <path d="M105 124h226" stroke="#a2d5c3" strokeWidth="2.5" />
        <path d="M108 117h224v32H108Z" fill="url(#desk-grain)" stroke="none" opacity=".25" />
        <rect x="182" y="121" width="78" height="22" rx="4" fill={ink} />
        <text
          x="221"
          y="136"
          fill={ivory}
          textAnchor="middle"
          fontFamily="Georgia,serif"
          fontWeight="bold"
          fontSize="13"
          stroke="none"
        >
          BriefReady
        </text>
        <path d="M86 200l14-60 8 10-7 50Z" fill="url(#desk-hatch)" stroke="none" />
        <path d="M348 201l-10-51 4-10 14 62Z" fill="url(#desk-hatch)" stroke="none" />
        <path d="M111 151h217l14 54H97Z" fill="#163636" />
        {['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'].map((row, r) => (
          <g key={row} transform={`translate(${220 - (row.length - 1) * 10} ${158 + 16 * r})`}>
            {Array.from(row, (key, j) => (
              <g key={key} transform={`translate(${j * 20})`}>
                <rect x="-8" y="-5" width="16" height="14" rx="6" fill="#ba9f76" strokeWidth="1.2" />
                <g key={last === key ? value.length : -1} className={last === key ? 'pressed-key' : ''}>
                  <rect x="-8" y="-6" width="16" height="12" rx="6" fill={ivory} strokeWidth="1.1" />
                  <text
                    textAnchor="middle"
                    y="3"
                    fontFamily="monospace"
                    fontSize="8"
                    fill={ink}
                    stroke="none"
                  >
                    {key}
                  </text>
                </g>
              </g>
            ))}
          </g>
        ))}
        <path d="M159 200h123v8H159Z" fill={ivory} />
        <rect x="111" y="184" width="30" height="12" rx="5" fill="#d77142" />
        <rect x="299" y="184" width="30" height="12" rx="5" fill={brass} />
        <path d="M101 151l-11 41M337 151l10 41" stroke="#90c9be" strokeWidth="2" />
      </g>
      <g className="ink-notes" strokeWidth="2.6">
        <path d="M102 63 86 52m27 6-6-22M94 77l-16-1M352 35v26m-13-13h26m-22-9 18 18m-18 0 18-18" />
        <path d="M410 58v13m-6-6h12M45 120v16m-8-8h16" />
      </g>
    </svg>
  );
}
