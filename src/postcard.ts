// Original travel stickers. Inline SVG keeps them portable in .drawnix files.
function svg(w: number, h: number, body: string) {
  const xml = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`
  return (
    'data:image/svg+xml;base64,' +
    btoa(Array.from(new TextEncoder().encode(xml), (b) => String.fromCharCode(b)).join(''))
  )
}
function roof(y: number, s: number) {
  return `<g transform="translate(178 ${y}) scale(${s})">
    <path fill="#ae4532" d="M-35 0H35V40H-35z"/>
    <path fill="#ffac6b" d="M-32 11H32V31H-32z"/>
    <path stroke="#902e27" stroke-width="5" d="M-31 6V35 M31 6V35M-13 5V33M13 5V33"/>
    <path fill="#493a41" d="M-9 14H9V33H-9z"/>
    <path fill="#d64b2b" d="M-47 0H47V8H-47z"/>
    <path fill="#242e41" d="M-66 -5Q-43 1 0-27Q42 1 66-5L51 7H-51Z"/>
    <path stroke="#f39654" fill="none" stroke-width="2" d="M-63-3Q-45 5 0-24Q42 4 63-3M-50 8H50"/>
  </g>`
}
function blossoms() {
  let marks = '',
    seed = 28
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const colors = ['#ffb6a8', '#fb937f', '#fa6977', '#ffd7bd', '#ffb1b2', '#ffe1d4']
  for (const [cx, cy, r] of [
    [20, 52, 35],
    [44, 24, 21],
    [27, 12, 28],
    [75, 29, 15],
    [19, 112, 26],
    [30, 138, 24],
    [54, 124, 22],
    [263, 116, 22],
    [245, 147, 30],
    [264, 58, 22],
    [216, 177, 29],
    [23, 180, 28],
    [84, 167, 17],
  ]) {
    for (let i = 0; i < 80; i++) {
      const t = random() * 6.28,
        d = random() * r
      marks += `<circle cx="${Math.floor(cx + Math.cos(t) * d)}" cy="${Math.floor(cy + Math.sin(t) * d * 0.8)}" r="${1 + Math.floor(random() * 5)}" fill="${colors[Math.floor(random() * 6)]}"/>`
    }
  }
  return marks
}
export const postcard = svg(
  294,
  288,
  `
  <defs>
    <linearGradient id="sky" x2="0" y2="1"><stop stop-color="#76b9eb"/><stop offset=".68" stop-color="#ffe7cc"/><stop offset="1" stop-color="#ffb69a"/></linearGradient>
    <clipPath id="photo"><path d="M21 29H273V221H21Z"/></clipPath>
    <filter id="shadow" x="-20%" width="140%" y="-20%" height="150%"><feDropShadow dx="1" dy="4" stdDeviation="4" flood-color="#333142" flood-opacity=".18"/></filter>
  </defs>
  <rect x="10" y="18" width="274" height="254" rx="2" fill="white" filter="url(#shadow)"/>
  <g clip-path="url(#photo)">
  <rect width="294" height="235" fill="url(#sky)"/>
  <circle cx="94" cy="90" r="29" fill="#fff2cc"/>
  <path fill="#fff9e7" d="M38 70q4-5 12-3 8-15 21-3 7-2 10 3l35 3zm157 12q4-5 10-4 9-13 18-1 6-2 11 2l26 3z"/>
  <path fill="#829bb2" d="M0 125L41 95 67 112 93 99 123 115 150 109 230 136 300 94V220H0Z"/>
  <path fill="#57768d" d="M-4 112L77 142 112 129 135 139 169 119 244 142 302 103V221H0Z"/>
  <g stroke="#fff2da" stroke-width="2"><path d="M12 121H104M60 127H148M209 125H234"/></g>
  <path fill="#e2a578" d="M0 155H300V225H0Z"/>
  <g stroke="#352d37" fill="none" stroke-width="2"><path d="M178 46V96m-5-29h10m-10 4h10m-9-8h8m-7-4h6m-5-4h4"/></g>
  ${roof(90, 0.62)}${roof(111, 0.72)}${roof(133, 0.82)}${roof(157, 0.94)}${roof(183, 1.05)}
  <path fill="#ffce9d" d="M86 187H118L182 230H0Z"/>
  <path fill="#353142" d="M-4 227V143L84 177V206l-15 4v-11l-19 9v17zm297-63v69h-116l-54-42z"/>
  <path fill="#bd5f42" d="M19 169l58 16v11l-58 20zm123 24 142-24v52h-77z"/>
  <path fill="#2e3948" d="M-3 162l40-32 60 57-42-7zM116 192l104-49 69 7-4 27-89 4z"/>
  <path stroke="#efb079" stroke-width="3" d="M34 182v21m12-18v15m11-14v10m10-8v6m101-1v6m13-8v13m17-15v22m20-26v32m22-34v44"/>
  <path stroke="#4a3541" stroke-width="4" fill="none" d="M22 94q3-36 62-66M48 51l-4-32M9 185l40-63 33 2M284 161l-55 5"/>
  ${blossoms()}
  <path fill="none" stroke="#4b4857" stroke-width="1.6" d="M93 49q6-2 9 2 4-6 9-5m-3 14q4-2 7 1 2-4 7-4"/>
  </g>
  <text x="140" y="256" text-anchor="middle" fill="#373749" font-family="Segoe Print,Comic Sans MS,cursive" font-weight="bold" font-size="24" transform="rotate(-3 140 256)">Kyoto</text>
  <path fill="none" stroke="#ef706e" stroke-width="2.6" stroke-linecap="round" d="M191 247c-15-10-8-19-2-12 6-10 16-4 2 12z"/>
  <path fill="#fae4af" opacity=".79" d="M96 11l5-2 99-6-2 5 3 5-2 6 3 6-104 8 1-4-3-6 2-6z"/>
`,
)
export const flight = svg(
  258,
  116,
  `
<g fill="none" stroke="#6863bb" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
<path stroke-dasharray="6 7" d="M8 82q89-2 76-40C70 4 21 75 99 89q48 7 94-44"/>
<path fill="#ebe8ff" stroke-width="3" d="m174 29 72-21-25 64-16-26-15 13 3-21z"/>
<path d="m193 38 48-27-36 35-15 13"/>
</g>`,
)
export const shine = svg(
  70,
  62,
  `<path stroke="#f6a32d" stroke-linecap="round" stroke-width="4.5" fill="none" d="m6 24 11 13m13-31 3 20m26-17-12 18"/>`,
)
export const swash = svg(
  150,
  23,
  `<path fill="none" stroke="#ffb045" stroke-width="4" stroke-linecap="round" d="M4 14Q68 1 143 8M38 19q22-6 79-6"/>`,
)
export const arrow = svg(
  145,
  110,
  `<path fill="none" stroke="#444461" stroke-linecap="round" stroke-width="3.4" d="M5 23c52-31 136-2 116 50-10 28-38-7-15-10 18-2 26 21 25 38m-15-14q7 8 15 14l11-22"/>`,
)
