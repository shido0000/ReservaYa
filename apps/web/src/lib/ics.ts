export interface IcsEventInput {
  /** Título del evento (SUMMARY) */
  title: string
  /** ISO UTC, p.ej. 2026-07-15T10:00:00.000Z */
  startAt: string
  /** Duración en minutos */
  durationMin: number
  description?: string
  location?: string
}

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

/** Convierte un ISO UTC a formato ICS: 20260715T100000Z */
export function toIcsDate(iso: string): string {
  const d = new Date(iso)
  return (
    `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}` +
    `T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`
  )
}

function icsEscape(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n')
}

function icsLine(key: string, value: string): string {
  // Doblar líneas > 75 octetos según RFC 5545
  const full = `${key}:${value}`
  if (full.length <= 73) return full
  const chunks: string[] = []
  let rest = full
  chunks.push(rest.slice(0, 73))
  rest = rest.slice(73)
  while (rest.length > 0) {
    chunks.push(` ${rest.slice(0, 72)}`)
    rest = rest.slice(72)
  }
  return chunks.join('\r\n')
}

export function buildIcs(event: IcsEventInput): string {
  const start = new Date(event.startAt)
  const end = new Date(start.getTime() + event.durationMin * 60_000)
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ReservaYa//Reserva publica//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    icsLine('UID', `reservaya-${toIcsDate(event.startAt)}-${event.title.length}@reservaya.app`),
    icsLine('DTSTAMP', toIcsDate(new Date().toISOString())),
    icsLine('DTSTART', toIcsDate(event.startAt)),
    icsLine('DTEND', toIcsDate(end.toISOString())),
    icsLine('SUMMARY', icsEscape(event.title)),
    ...(event.description ? [icsLine('DESCRIPTION', icsEscape(event.description))] : []),
    ...(event.location ? [icsLine('LOCATION', icsEscape(event.location))] : []),
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  return lines.join('\r\n')
}

/** Genera y descarga un archivo .ics con el evento indicado. */
export function downloadIcs(filename: string, event: IcsEventInput): void {
  const content = buildIcs(event)
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}
