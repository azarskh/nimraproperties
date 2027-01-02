const levels = [0, 1, 2, 3, 4, 5, 6, 7];

function Tower({ x, y, floors }: { x: number; y: number; floors: number }) {
  const height = floors * 17;
  return (
    <g transform={`translate(${x} ${y})`}>
      <path
        fill="#e0c18a"
        fillOpacity=".06"
        d={`M0 0H74V${height}H0Zm74 0 27 16v${height}l-27-16Z`}
      />
      <path
        d={`M0 ${height}V0L27-15H101V${height + 16}L74 ${height}ZM0 0H74L101-15M74 0V${height}M101-15V16L74 0M17 0V${height}M58 0V${height}`}
      />
      {levels.slice(0, floors).map((floor) => (
        <g key={floor} transform={`translate(0 ${floor * 17})`}>
          <path
            stroke="#e5c78f"
            d="M0 15H74l27 16M4 12V4h9v8m9-7h31v7H22zm40 7V4h8v8M21 14h33m-27-9v7m9-7v7m9-7v7M78 8l18 10v6L78 14Z"
          />
          <path d="M20 13v3h36v-3m-36 3 4 2h32" />
        </g>
      ))}
    </g>
  );
}

function Garden() {
  return (
    <g stroke="#d7b77b">
      <path d="M7 227c38-3 61-2 88-1s39-2 70-2m6 4h98m-257-9c11-10 14-10 25-13m-19 12c9-3 17-2 28-1m9-4c8-10 21-10 35 1m132 5c13-8 30-5 39 1" />
      <path
        fill="#d7b77b"
        fillOpacity=".05"
        d="M20 205c-10-5-8-13-3-17-1-7 3-11 9-11 4-5 11-2 13 2 7 2 10 8 6 13 2 5-2 11-8 12-4 4-11 4-17 1Z"
      />
      <path d="M30 221v-33m0 12-9-6m9 11 9-11" />
    </g>
  );
}

export function HomeArchitecture() {
  return (
    <div
      aria-hidden="true"
      className="home-architecture pointer-events-none absolute inset-0 -z-10"
    >
      <svg
        className="absolute bottom-0 left-0 h-auto w-[49%] max-w-[31rem] sm:w-[34%] [mask-image:linear-gradient(to_right,black_42%,transparent_98%)]"
        viewBox="0 0 370 232"
        fill="none"
        stroke="#e5c78f"
        strokeWidth=".8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <g opacity=".42">
        <Tower x={24} y={35} floors={8} />
        <Tower x={143} y={68} floors={6} />
        <g stroke="#d7b77b">
          <path fill="#d7b77b" fillOpacity=".08" d="m4 186 31-17h87l35 15v41H4Z" />
          <path d="m4 186 90 1 28-18m0 1v55m35-41-35 14m-118-9 94 1v35m-94-9h152M10 198h64v23H10zm17 0v23m15-23v23m15-23v23m44-13 15-8m-15 16 15-8m12-7 22-10v15l-22 11Z" />
          <path d="m31 169 9-7h75l19 11m-91-7h68m42 48 15-6h58l11 5m-87 7h100" />
        </g>
        <Garden />
        </g>
      </svg>
      <svg
        className="absolute right-0 bottom-0 h-auto w-[51%] max-w-[34rem] sm:w-[36%] [mask-image:linear-gradient(to_left,black_42%,transparent_98%)]"
        viewBox="0 0 410 232"
        fill="none"
        stroke="#e5c78f"
        strokeWidth=".8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <g opacity=".75" transform="translate(410 0) scale(-1 1)">
          <Tower x={26} y={28} floors={8} />
          <Tower x={117} y={68} floors={7} />
          <g stroke="#d7b77b">
            <path fill="#d7b77b" fillOpacity=".08" d="m4 199 22-12h95l28 12v26H4Z" />
            <path d="M4 199h106l11-12m-11 12v25m11-35v35m-110-20h93m-89 1v15m19-15v15m19-15v15m19-15v15m19-15v15m34-13 19-8v12l-19 8" />
          </g>
          <Garden />
        </g>
      </svg>
    </div>
  );
}
