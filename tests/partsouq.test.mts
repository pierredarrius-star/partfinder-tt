// Run with: npm test. Uses saved copies of real catalogue pages, no network.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  englishName, gearboxName, isDiagramUrl, isVehicleUrl, matchModel, matchModels, modelListUrl, parseCatalogId, parseModelNames,
  parseNextPage, parseParts, parseVehiclePage, parseVehicleRows, trimFromUrl,
} from '../src/lib/partsouq-parse.ts'
import { chassisOf, chooseTrim, modelForLabel, sameChassis, splitCarName, toyotaOptions } from '../src/lib/partsouq-choose.ts'
import { SERVICE_PARTS, diagramFor, pickServiceParts } from '../src/lib/maintenance-parts.ts'
import { sizeNote, sizesFromHits, sizesFromName, splitSizeNote, withSizeNote } from '../src/lib/part-sizes.ts'

const load = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8')
const vehicle = (name: string) => parseVehiclePage(load(`vehicle-${name}.md`))!
const parts = (name: string) => parseParts(load(`parts-${name}.md`))!
const item = (key: string) => SERVICE_PARTS.find((p) => p.key === key)!

test('Toyota Axio: exact model, trim and all diagrams', () => {
  const { details: d, categories } = vehicle('toyota-nze144')
  assert.equal(d.modelCode, 'NZE144-AEXNK')
  assert.equal(d.chassis, 'nze144')
  assert.equal(d.year, 2007)
  assert.equal(d.trim, 'X TYPE')
  assert.equal(d.colorCode, '040')
  assert.equal(d.production, '2006-09 to 2008-10')
  assert.equal(categories.length, 133)
})

test('Nissan Note and Honda Vezel: chassis and trim', () => {
  const note = vehicle('nissan-e12')
  assert.equal(note.details.chassis, 'e12')
  assert.equal(note.details.trim, 'Medalist Grade')
  assert.equal(note.details.engine, 'HR12DDR')
  const vezel = vehicle('honda-ru1')
  assert.equal(vezel.details.chassis, 'ru1')
  assert.equal(vezel.details.trim, 'G')
  assert.equal(vezel.details.year, null)
})

test('diagram names are unique, because parts are stored under the name', () => {
  for (const v of ['toyota-nze144', 'nissan-e12', 'honda-ru1']) {
    const names = vehicle(v).categories.map((c) => c.name)
    assert.equal(new Set(names).size, names.length)
    assert.ok(vehicle(v).categories.every((c) => c.name && isDiagramUrl(c.url)))
  }
})

test('every service part has a diagram on all three cars', () => {
  for (const v of ['toyota-nze144', 'nissan-e12', 'honda-ru1']) {
    const { categories } = vehicle(v)
    for (const s of SERVICE_PARTS) assert.ok(diagramFor(s, categories), `${v}: ${s.key}`)
  }
})

test('parts table: numbers, notes and replacements', () => {
  const pads = pickServiceParts(item('front-pads'), parts('t-front-brake'))
  assert.deepEqual(pads.map((p) => p.part_number), ['04465-02220'])
  assert.match(pads[0].remarks!, /Mark ADVICS PV565H · Made 2007-02 to 2008-10.*Qty 1/)
  const shim = parts('t-front-brake').find((p) => p.part_number === '04945-12100')!
  assert.match(shim.remarks!, /Replaced by 04945-12110/)
  assert.ok(!parts('t-front-brake').some((p) => p.part_number === '04945-12110'))
  assert.ok(!parts('t-cooler').some((p) => p.part_number === '—'))
})

test('service parts on real pages', () => {
  const numbers = (key: string, page: string) => pickServiceParts(item(key), parts(page)).map((p) => p.part_number)
  assert.deepEqual(numbers('cabin-filter', 't-cooler'), ['87139-50060', '87139-52020'])
  assert.deepEqual(numbers('rear-brakes', 'n-rear-brake'), ['D4060-3HA0C'])
  assert.deepEqual(numbers('oil-filter', 'h-oilpump'), ['15400RTA003', '15400RTA004'])
  assert.deepEqual(numbers('front-pads', 'h-front-brake'), ['45022T4NH01'])
  assert.deepEqual(numbers('front-discs', 'h-front-brake'), ['45251TA0A01'])
  assert.deepEqual(numbers('wheel-bearing', 'h-front-brake'), ['44300T6AJ51'])
})

test('a page that did not load is an error, not an empty list', () => {
  assert.equal(parseParts('# Some page\n\nVerification failed.'), null)
  assert.equal(parseVehiclePage('Nothing found.'), null)
})

test('Japanese names: full translation, or the original kept beside it', () => {
  assert.equal(englishName('ﾌﾛﾝﾄﾌﾞﾚｰｷ'), 'Front Brake')
  assert.equal(englishName('ｴﾚﾒﾝﾄASSY.,ｴｱｰｸﾘｰﾅｰ'), 'Element ASSY., Air Cleaner')
  assert.match(englishName('ナゾノ,ウォーターポンプ'), /^Related to: .*\[ナゾノ,ウォーターポンプ\]$/)
  assert.equal(englishName('ＦＫ１６ＨＲ１１'), 'FK16HR11')
  assert.equal(englishName('PAD KIT, DISC BRAKE, FRONT'), 'PAD KIT, DISC BRAKE, FRONT')
})

test('lists of vehicles', () => {
  const frame = parseVehicleRows(load('list-c-ru3.md'))
  assert.ok(frame.length > 5 && frame[0].code === '440078')
  const vezel = parseVehicleRows(load('list-l-vezel.md'))
  assert.deepEqual([...new Set(vezel.map((r) => trimFromUrl(r.url, r.name)))], ['HYBRID', 'HYBRID X', 'HYBRID Z', 'HYBRID X L PACKAGE'])
  const axio = parseVehicleRows(load('list-l-axio.md'))
  assert.equal(axio.length, 50)
  assert.deepEqual([axio[0].code, axio[0].year, axio[0].period], ['NKE165-AEXEB', 2013, '2013-07'])
  assert.match(parseNextPage(load('list-l-axio.md'))!, /offset\/50/)
})

test('finding a model by the name a person types', () => {
  const html = load('models-toyota.html')
  const models = parseModelNames(html)
  assert.equal(parseCatalogId(html, 'toyota'), 'toyota202608')
  assert.equal(matchModel('axio', models), 'COROLLA-AXIO-FIELDER')
  assert.equal(matchModel('Yaris Cross', models), 'YARIS-CROSS')
  assert.equal(matchModel('chr', models), 'C-HR')
  assert.equal(matchModel('hyryder', models), null)
  assert.ok(matchModels('corolla', models).length > 1)
  assert.ok(matchModels('corolla', models).includes('COROLLA-AXIO-FIELDER'))
  assert.deepEqual(matchModels('corolla axio', models), ['COROLLA-AXIO-FIELDER'])
  assert.match(modelListUrl('honda', 'honda202406', 'VEZEL HYBRID'), /model\/words\/vezel-hybrid\/done/)
})

test('only PartSouq catalogue addresses are accepted', () => {
  assert.ok(isVehicleUrl('https://partsouq.com/catalogs/toyota/vehicle/frame/nze144-6008051/cj78h/'))
  for (const bad of ['http://partsouq.com/catalogs/toyota/vehicle/x/', 'https://partsouq.com.evil.tt/catalogs/toyota/vehicle/x/',
    'https://partsouq.com@evil.tt/catalogs/toyota/vehicle/x/', 'https://partsouq.com/en/catalog/genuine/parts?c=1', 42]) {
    assert.ok(!isVehicleUrl(bad) && !isDiagramUrl(bad))
  }
})

test('sizes: agreeing sites, no box sizes, no other part numbers', () => {
  const hits = JSON.parse(load('search-sizes.json'))
  const oil = sizesFromHits('90915-10003', hits['s-oil'])
  const od = oil.sizes.find((s) => s.key === 'od')!
  assert.ok(od.mm >= 65 && od.mm <= 66 && od.sites >= 2, JSON.stringify(oil))
  const air = sizesFromHits('17801-21050', hits['s-air'])
  assert.deepEqual(air.sizes.map((s) => [s.key, s.mm, s.sites]), [['length', 241, 1], ['width', 176, 1], ['height', 53, 1]])
  assert.deepEqual(sizesFromHits('43512-52130', hits['s-disc']).sizes, [])
  const hit = (description: string) => sizesFromHits('43512-12710', [{ url: 'https://a.tt/', title: '43512-12710', description }]).sizes
  assert.deepEqual(hit('Package dimensions: length 280 mm'), [])
  assert.deepEqual(hit('Length (A) = 242,5 mm')[0], { key: 'length', mm: 242.5, sites: 1 })
})

test('sizes: sites that disagree give no answer', () => {
  const hits = [55, 90].map((mm, i) => ({ url: `https://s${i}.tt/`, title: '90915-10003', description: `Outer diameter: ${mm} mm` }))
  assert.deepEqual(sizesFromHits('90915-10003', hits).sizes, [])
})

test('sizes: maker size in a Honda name, and the saved note', () => {
  assert.deepEqual(sizesFromName('Oil Seal, 80X94X8'), { id: 80, od: 94, width: 8 })
  assert.equal(sizesFromName('Bolt, Flange 6X16'), null)
  const note = sizeNote({ sizes: [{ key: 'od', mm: 65, sites: 2 }], thread: null, sources: [] })
  for (const remarks of [null, 'Made 2006 · Qty 1']) {
    const saved = withSizeNote(withSizeNote(remarks, 'old'), note)
    assert.deepEqual(splitSizeNote(saved), { remarks, size: 'Outside diameter (OD) 65 mm (2 sites agree)' })
  }
})

test('chassis codes in all the ways they are written', () => {
  for (const [written, code] of [['nze144', 'NZE144'], ['NZE144-6008051', 'NZE144'], ['DBA-RU1', 'RU1'], ['DAA-NHP10', 'NHP10'], ['nze161g', 'NZE161G']]) {
    assert.equal(chassisOf(written), code)
  }
  for (const no of ['', null, 'vezel', '12345']) assert.equal(chassisOf(no), null)
  assert.ok(sameChassis('nze144g', 'NZE144') && !sameChassis('nze141', 'NZE144') && !sameChassis('ru1', 'RU3') && !sameChassis(null, null))
})

test('Toyota by name: the version in force in the car\'s year, or ask for the chassis', () => {
  const rows = parseVehicleRows(load('list-l-axio.md'))
  const mine = rows.filter((r) => sameChassis(r.code!.split('-')[0], 'NZE144'))
  const trims = toyotaOptions(mine, rows, 2009)
  assert.ok(trims.kind === 'choose' && trims.by === 'trim')
  assert.equal(new Set(trims.options.map((o) => o.label)).size, trims.options.length)
  for (const o of trims.options) assert.ok(Number(o.detail!.match(/\d{4}/)![0]) <= 2009, o.detail!)
  const ask = toyotaOptions([], rows, 2009)
  assert.ok(ask.kind === 'choose' && ask.by === 'chassis' && ask.options.some((o) => o.label === 'NZE141'))
})

test('Honda by name: one choice per trim', () => {
  const rows = parseVehicleRows(load('list-l-vezel.md'))
  const pick = chooseTrim(rows.map((r) => ({ url: r.url, name: r.name, trim: trimFromUrl(r.url, r.name) })))
  assert.ok(pick.kind === 'choose')
  assert.deepEqual(pick.options.map((o) => o.label), ['VEZEL HYBRID, HYBRID', 'VEZEL HYBRID, HYBRID X', 'VEZEL HYBRID, HYBRID Z', 'VEZEL HYBRID, HYBRID X L PACKAGE'])
  assert.ok(pick.options.every((o) => o.urls.length >= 1 && o.urls.length <= 5))
})

test('a car typed the way people say it still gives the chassis code', () => {
  for (const code of ['NZE 144', 'nze-144', 'DBA-NZE144', 'NZE 144-6008051', 'NZE144-AEXNK']) {
    assert.equal(chassisOf(code), 'NZE144', code)
  }
  assert.equal(chassisOf('RU3-1100123'), 'RU3')
  assert.deepEqual(splitCarName('Toyota Corolla Axio NZE 144', 'toyota'), { model: 'Corolla Axio', chassis: 'NZE144' })
  assert.deepEqual(splitCarName('corolla axio', 'toyota'), { model: 'corolla axio', chassis: null })
  assert.deepEqual(splitCarName('Yaris Cross', 'toyota'), { model: 'Yaris Cross', chassis: null })
  assert.deepEqual(splitCarName('RAV4', 'toyota'), { model: 'RAV4', chassis: null })
})

test('the gearbox comes from the catalogue, and a CVT is not called a plain automatic', () => {
  const cats = (...names: string[]) => names.map((name) => ({ name, url: '' }))
  assert.equal(gearboxName('AUTOMATIC TRANSMISSION', cats('Transaxle Assy(CVT)')), 'CVT (automatic)')
  assert.equal(gearboxName('AUTOMATIC TRANSMISSION', cats('Valve Body (ATM)', 'Transaxle Assy(CVT)')), 'Automatic')
  assert.equal(gearboxName('AT', []), 'Automatic')
  assert.equal(gearboxName('MANUAL TRANSMISSION', cats('Transaxle Assy(CVT)')), 'Manual')
  assert.equal(gearboxName('Continuously Variable Transmission', []), 'CVT (automatic)')
  assert.equal(gearboxName(null, []), null)
})

test('the chassis code settles which Corolla it is', () => {
  const corollas = ['COROLLA', 'COROLLA-CROSS', 'COROLLA-FIELDER', 'COROLLA-AXIO-FIELDER']
  assert.equal(modelForLabel(corollas, 'Toyota Corolla Axio (E140, 2011–2012, 4WD)'), 'COROLLA-AXIO-FIELDER')
  assert.equal(modelForLabel(corollas, null), null)
  assert.equal(modelForLabel(['VEZEL', 'VEZEL-HYBRID'], 'Honda Vezel (RU1, 2013–2021)'), 'VEZEL')
  assert.equal(modelForLabel(['VEZEL', 'VEZEL-HYBRID'], 'Honda Vezel Hybrid (RU3)'), 'VEZEL-HYBRID')
})
