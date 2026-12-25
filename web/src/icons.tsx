const PATHS = {
  hear: 'M4 9.5v5h3.5L12 19V5L7.500 9.500zM15.500 9a4 4 0 0 1 0 6M18 6.500a7.500 7.500 0 0 1 0 11',
  slow: 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
  hint: 'M9.500 18h5M10.500 21h3M8.500 14.500A6 6 0 1 1 15.500 14.500c-.7.6-1 1.200-1 2h-5c0-.8-.3-1.400-1-2z',
  mic: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5.500 11a6.500 6.500 0 0 0 13 0M12 17.500V21',
  stop: 'M7 7h10v10H7z',
  redo: 'M4 12a8 8 0 1 0 2.600-5.900M4 4v4.500h4.500',
  history: 'M4 12a8 8 0 1 0 2.600-5.900M4 4v4.500h4.500M12 8v4.500l3 1.800',
  skip: 'M6 5l9 7-9 7zM18.500 5v14',
  play: 'M7 4.500l12 7.500-12 7.500z',
  write: 'M4 20l1-4L16 5l3 3L8 19zM13.500 7.500l3 3',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  plus: 'M12 5v14M5 12h14',
  edit: 'M4 20h4L19 9l-4-4L4 16z',
  bin: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
  check: 'M4.500 12.500l5 5 10-11',
  close: 'M6 6l12 12M18 6L6 18',
  down: 'M6 9l6 6 6-6',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return (
    <svg aria-hidden="true" className="shrink-0" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d={PATHS[name]} />
    </svg>
  );
}
