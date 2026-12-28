/**
 * The car makers' own free manual pages. We open the maker's copy and never
 * store, translate or re-post it, because their terms don't allow that.
 * Checked December 2026.
 */
export type OwnerManual = { url: string; label: string; language: string; tip: string }

const MANUALS: Record<string, OwnerManual> = {
  toyota: {
    url: 'https://manual.toyota.jp/',
    label: "Toyota's free owner's manuals",
    language: 'Japanese',
    tip: 'Pick your model, then the date your car was made.',
  },
  nissan: {
    url: 'https://www.nissan.co.jp/OPTIONAL-PARTS/NAVIOM/',
    label: "Nissan's free owner's manuals",
    language: 'Japanese',
    tip: 'Pick your model, then the date your car was made.',
  },
  honda: {
    url: 'https://www.honda.co.jp/ownersmanual/HondaMotor/auto/',
    label: "Honda's free owner's manuals",
    language: 'Japanese',
    tip: 'Pick your model, then the year your car was made.',
  },
}

export function ownerManualFor(brand: string | null | undefined): OwnerManual | null {
  return MANUALS[(brand ?? '').trim().toLowerCase()] ?? null
}
