/**
 * The parts a car needs for normal servicing, and where each one sits in the
 * catalogue. Patterns were written against real Toyota, Nissan and Honda pages.
 * They only choose which catalogue rows to show; numbers always come from the
 * catalogue itself.
 */
import type { OemCategory, OemPart } from '@/lib/partsouq-parse'

export type ServicePart = {
  key: string
  label: string
  /** Diagram names, best first. */
  diagrams: RegExp[]
  part: RegExp
  not?: RegExp
}

export const SERVICE_PARTS: ServicePart[] = [
  {
    key: 'oil-filter', label: 'Oil filter',
    diagrams: [/^oil filter$/i, /^oil pump & filter/i, /^oil pump\/oil strainer/i],
    part: /filter.*\boil\b|\boil filter/i, not: /union|stud|holder|bracket|bolt|gasket|cap/i,
  },
  {
    key: 'air-filter', label: 'Engine air filter',
    diagrams: [/^air cleaner$/i, /air cleaner & duct, air cleaner/i, /^air cleaner/i],
    part: /element/i,
  },
  {
    key: 'cabin-filter', label: 'Cabin (A/C) filter',
    diagrams: [/clean filter/i, /cooler unit/i, /^heater blower/i, /blower case \(auto/i, /blower case/i],
    part: /filter, clean air|clean filter|element, filter|filter.*(cabin|air condition)/i, not: /case|lid|cover/i,
  },
  {
    key: 'spark-plugs', label: 'Spark plugs',
    diagrams: [/spark plug/i, /engine ignition system/i, /^ignition coil\/plug/i],
    part: /plug, ?spark|spark plug/i, not: /coil|tube|gasket/i,
  },
  {
    key: 'belt', label: 'Drive belt (fan belt)',
    diagrams: [/^v-belt$/i, /belt assembly$/i, /alternator belt/i],
    part: /^belt/i,
  },
  {
    key: 'front-pads', label: 'Front brake pads',
    diagrams: [/^front disc brake/i, /^front brake/i],
    part: /pad (kit|set)/i,
  },
  {
    key: 'front-discs', label: 'Front brake discs',
    diagrams: [/^front axle hub$/i, /^front axle$/i, /^front brake/i],
    part: /^disc, front|rotor-disc/i,
  },
  {
    key: 'rear-brakes', label: 'Rear brake shoes or pads',
    diagrams: [/^rear d(rum|isc) brake/i, /^rear brake/i],
    part: /(shoe|pad) (kit|set)/i,
  },
  {
    key: 'wheel-bearing', label: 'Front wheel bearing',
    diagrams: [/^front axle hub$/i, /^front axle$/i, /^front brake/i],
    part: /^bearing/i,
  },
  {
    key: 'wipers', label: 'Front wiper blades and rubbers',
    diagrams: [/^windshield wiper$/i, /^front windshield wiper/i],
    part: /^blade|^rubber, (wiper|blade)|refill/i,
  },
  {
    key: 'water-pump', label: 'Water pump and thermostat',
    diagrams: [/^water pump/i],
    part: /^pump|^thermostat/i,
  },
  {
    key: 'front-shocks', label: 'Front shocks (struts)',
    diagrams: [/^front spring & shock absorber/i, /^front suspension, strut/i, /^front shock absorber/i],
    part: /absorber assy|strut kit|shock absorber unit/i,
  },
  {
    key: 'battery', label: 'Battery',
    diagrams: [/^battery & battery (cable|mounting)/i, /^battery$/i],
    part: /^battery/i,
  },
]

export function diagramFor(item: ServicePart, categories: OemCategory[]): OemCategory | null {
  for (const pattern of item.diagrams) {
    const hit = categories
      .filter((c) => pattern.test(c.name))
      .sort((a, b) => a.name.length - b.name.length)[0]
    if (hit) return hit
  }
  return null
}

export function pickServiceParts(item: ServicePart, parts: OemPart[]): OemPart[] {
  return parts.filter(
    (p) => item.part.test(p.part_name) && !item.not?.test(p.part_name) && !p.part_name.startsWith('Related to:'),
  )
}
