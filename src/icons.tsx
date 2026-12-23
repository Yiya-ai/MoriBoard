const paths = {
  laser: 'M5 19 14 10M6 14l4 4M16 6V2M19 8l3-3M18 12h4M12 6 9 3M3 19l2 2 4-4-2-2z',
  map: 'M3 5h18v14H3zM6 8h8v6H6zM17 15h1',
  ink: 'M2 17C6 12 7 4 10 5c3 1-5 13-1 13 2 0 6-9 8-7 1 1-3 6-1 6l6-3M3 21q9-2 17-1',
  history: 'M3 5v5h5m-5 0a9 9 0 1 1 1 7m8-10v6l3 2',
  people:
    'M15 20v-1a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v1m10-13a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0M16 4a3.5 3.5 0 0 1 0 7m2 3a5 5 0 0 1 4 5v1',
  table: 'M3 4h18v16H3zM3 9h18M3 14h18M10 9v11',
  assets: 'M3 4h7v7H3zM14 3h7v7h-7zM3 15h7v6H3zM14 14h7v7h-7z',
  focus: 'M9 4H4v5m16 0V4h-5M4 15v5h5m6 0h5v-5',
  more: 'M5 11v2m7-2v2m7-2v2',
  book: 'M12 6c-3-2-6-2-10-1v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1v14',
  files: 'M3 4h6l2 3h10v13H3zM3 10h18',
  board: 'M3 4h18v14H3zM9 21l3-3 3 3M7 9l3 3 6-5',
  down: 'm7 10 5 5 5-5',
  left: 'm14 5-7 7 7 7',
  check: 'm5 12 4 4L19 6',
  plus: 'M5 12h14M12 5v14',
  close: 'M6 6l12 12M18 6 6 18',
  export: 'M12 15V3m-5 5 5-5 5 5M4 13v7h16v-7',
  download: 'M12 3v12m-5-5 5 5 5-5M4 14v6h16v-6',
  upload: 'M4 14V4h16v16h-6M3 21 14 10M6 10h8v8',
  pen: 'm4 16 13-13 4 4L8 20l-5 1zM14 6l4 4',
  trash: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  dup: 'M8 8h13v13H8zM4 16H3V3h13v1',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
  page: 'M5 3h9l5 5v13H5zM14 3v6h5M9 13h6m-6 4h4',
  mind: 'M3 10h6v5H3zM15 3h6v5h-6zM15 16h6v5h-6zM9 12.5h3V5.5h3M12 12v6.5h3',
  flow: 'M4 3h8v6H4zM8 9v7h4m0 0 5-5 5 5-5 5z',
  note: 'M4 4h16v11l-5 5H4zM14 20v-6h6M8 9h7',
  gallery: 'M3 4h18v16H3zM3 17l5-5 4 4 4-6 5 7M9 8a1 1 0 1 0 0 .01',
  link: 'M9 15l6-6m-5 0 4-4a4 4 0 0 1 6 6l-4 4m-2 0-4 4a4 4 0 0 1-6-6l4-4',
  save: 'M7 18a5 5 0 1 1-1-10 7 7 0 0 1 13 1 4.6 4.6 0 0 1-1 9M8 14l3 3 5-6',
  fit: 'M3 9V4h6m6 0h6v5m0 6v5h-6m-6 0H3v-5',
  help: 'M9 9a3 3 0 1 1 5 2c-2 1-2 2-2 3M12 17v.1M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
  grid: 'M4 4h.2m7.8 0h.2m7.8 0h.2M4 12h.2m7.8 0h.2m7.8 0h.2M4 20h.2m7.8 0h.2m7.8 0h.2',
  theme: 'M12 21a9 9 0 1 1 9-9q0 4-4 3c-7-2 0 6-5 6M6 12h.1M9 7h.1M14 7h.1M17 11h.1',
  outline: 'M4 6h2m3 0h11M4 12h2m3 0h11M4 18h2m3 0h11',
  eye: 'M2 12Q12-3 22 12 12 27 2 12M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
}
export type SymbolName = keyof typeof paths
export function Icon({ name, size = 18 }: { name: SymbolName; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={name === 'grid' ? 3 : 1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  )
}
