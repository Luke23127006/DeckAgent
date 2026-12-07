import { DatabaseSync } from 'node:sqlite'

export const acmePayload = JSON.stringify({
  theme: {
    'color.background': '#FFFFFF',
    'color.surface': '#FFF4EC',
    'color.text': '#1E1B18',
    'color.muted': '#6B625A',
    'color.accent': '#F26B1D',
    'color.onAccent': '#FFFFFF',
    'color.border': '#E8DDD3',
    'font.heading': 'system-ui, sans-serif',
    'font.body': 'system-ui, sans-serif',
    'type.display': 52,
    'type.heading': 36,
    'type.body': 22,
    'type.caption': 14,
    'space.unit': 8,
    'type.lineHeight': 1.4,
  },
  rules: ['Put the logo in the bottom-right corner.'],
  brandAssets: [],
})

/** Seeds one custom design system into a closed `web.sqlite` file. No Host route creates one in Revision 1. */
export function insertDesignSystemRow(path, row) {
  const db = new DatabaseSync(path)
  try {
    db.prepare('INSERT INTO design_systems (id, version, name, payload, saved_at) VALUES (?, ?, ?, ?, ?)').run(
      row.id,
      row.version,
      row.name,
      row.payload,
      row.savedAt ?? '2026-11-28T09:00:00.000Z',
    )
  } finally {
    db.close()
  }
}
