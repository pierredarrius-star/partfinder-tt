/**
 * Reads PartSouq catalogue pages (as Firecrawl markdown/html) into plain data.
 *
 * Pure functions, no network and no keys, so they can be tested against saved
 * pages: `npm test`. Everything here is copied from the page by fixed rules.
 * Nothing is guessed: when a page does not look right, the answer is null.
 */

export type OemCategory = { name: string; url: string }
export type OemPart = { part_number: string; part_name: string; remarks: string | null }

export type VehicleDetails = {
  brand: string | null
  name: string | null
  modelCode: string | null // full code, e.g. "NZE144-AEXNK", "DAA-RU3"
  chassis: string | null // lowercase prefix, e.g. "nze144", "ru3"
  year: number | null
  trim: string | null // e.g. "X TYPE", "Medalist Grade", "HYBRID X"
  engine: string | null
  transmission: string | null
  body: string | null
  drive: string | null
  production: string | null // e.g. "2006-09 to 2008-10"
  colorCode: string | null
  trimColor: string | null
}

export type VehiclePage = { url: string | null; details: VehicleDetails; categories: OemCategory[] }

/** One row of a "which of these is it?" list. */
export type VehicleRow = { url: string; name: string; code: string | null; year: number | null; period: string | null }

const BASE = 'https://partsouq.com'

const unescape = (s: string) => s.replace(/\\([\\`*_{}[\]()#+\-.!|~<>])/g, '$1').replace(/&amp;/g, '&')
const clean = (s: string) => unescape(s).replace(/\*\*/g, '').replace(/\s+/g, ' ').trim()

/** Only real PartSouq catalogue addresses may be fetched or stored. */
export function catalogPath(url: unknown): string | null {
  if (typeof url !== 'string') return null
  try {
    const u = new URL(url)
    if (u.protocol !== 'https:' || u.hostname !== 'partsouq.com' || u.port || u.username) return null
    return u.pathname
  } catch {
    return null
  }
}
export const isVehicleUrl = (url: unknown): url is string =>
  /^\/catalogs\/[a-z-]+\/vehicle\/./.test(catalogPath(url) ?? '')
export const isDiagramUrl = (url: unknown): url is string =>
  /^\/catalogs\/[a-z-]+\/diagram\/./.test(catalogPath(url) ?? '')

// ── Japanese catalogue words ────────────────────────────────────────────────
// Honda's Japan catalogue is written in Japanese. These are fixed dictionary
// terms, longest first. A name with any word missing from the list keeps its
// Japanese text beside the English so nothing is hidden.
const JA: [string, string][] = ([
  ['オイルフィルター', 'Oil Filter'], ['エアークリーナー', 'Air Cleaner'], ['エアクリーナー', 'Air Cleaner'],
  ['エアコンフィルター', 'Cabin Air Filter'], ['オイルストレーナー', 'Oil Strainer'], ['オイルストレイナー', 'Oil Strainer'],
  ['オイルポンプ', 'Oil Pump'], ['オイルパン', 'Oil Pan'], ['オイルシール', 'Oil Seal'], ['オイルジェット', 'Oil Jet'],
  ['プラグトップコイル', 'Ignition Coil'], ['スパークプラグ', 'Spark Plug'], ['プラグ', 'Plug'], ['ドレンプラグ', 'Drain Plug'],
  ['ジェネレーターベルト', 'Alternator Belt'], ['ジェネレーター', 'Alternator'], ['ベルト', 'Belt'], ['ファンベルト', 'Fan Belt'],
  ['オートテンショナー', 'Auto Tensioner'], ['テンショナー', 'Tensioner'],
  ['スターターモーター', 'Starter Motor'], ['モーター', 'Motor'], ['ウォーターポンプ', 'Water Pump'],
  ['ウォーターホース', 'Water Hose'], ['サーモスタット', 'Thermostat'], ['ラジエターホース', 'Radiator Hose'],
  ['ラジエターキャップ', 'Radiator Cap'], ['ラジエター', 'Radiator'], ['リザーブタンク', 'Reserve Tank'],
  ['シリンダーブロック', 'Cylinder Block'], ['シリンダーヘッドカバー', 'Cylinder Head Cover'], ['シリンダーヘッド', 'Cylinder Head'],
  ['シリンダー', 'Cylinder'], ['ガスケットキット', 'Gasket Kit'], ['ガスケット', 'Gasket'],
  ['スロットルボディ', 'Throttle Body'], ['インテークマニホールド', 'Intake Manifold'], ['コンバーター', 'Converter'],
  ['カムシャフト', 'Camshaft'], ['カムチェン', 'Cam Chain'], ['チェンケース', 'Chain Case'], ['バルブボディ', 'Valve Body'],
  ['バルブ', 'Valve'], ['ロッカーアーム', 'Rocker Arm'], ['ピストン', 'Piston'], ['クランクシャフト', 'Crankshaft'],
  ['フューエルインジェクター', 'Fuel Injector'], ['フューエルタンク', 'Fuel Tank'], ['フューエルパイプ', 'Fuel Pipe'],
  ['フューエルフィラーパイプ', 'Fuel Filler Pipe'], ['フューエルフィルター', 'Fuel Filter'], ['フューエル', 'Fuel'],
  ['エキゾーストパイプ', 'Exhaust Pipe'], ['サイレンサー', 'Silencer'], ['ブリーザーパイプ', 'Breather Pipe'],
  ['トルクコンバーターケース', 'Torque Converter Case'], ['トルクコンバーター', 'Torque Converter'],
  ['トランスミッションケース', 'Transmission Case'], ['トランスミッション', 'Transmission'],
  ['フォワードクラッチ', 'Forward Clutch'], ['クラッチ', 'Clutch'], ['ディファレンシャル', 'Differential'],
  ['ファイナルドライブシャフト', 'Final Drive Shaft'], ['コントロールシャフト', 'Control Shaft'], ['ステーターシャフト', 'Stator Shaft'],
  ['フロントドライブシャフト', 'Front Drive Shaft'], ['ドライブシャフト', 'Drive Shaft'], ['ハーフシャフト', 'Half Shaft'],
  ['ブレーキマスターシリンダー', 'Brake Master Cylinder'], ['マスターシリンダー', 'Master Cylinder'], ['マスターパワー', 'Brake Booster'],
  ['ブレーキパイプ', 'Brake Pipe'], ['ブレーキホース', 'Brake Hose'], ['ブレーキスプラッシュ', 'Brake Splash'],
  ['ブレーキ', 'Brake'], ['パッドセット', 'Pad Set'], ['パッド', 'Pad'], ['シューセット', 'Shoe Set'], ['シュー', 'Shoe'],
  ['ディスク', 'Disc'], ['ドラム', 'Drum'], ['キャリパーセット', 'Caliper Set'], ['キャリパーサブ', 'Caliper Sub-'], ['キャリパー', 'Caliper'],
  ['アクチュエーター', 'Actuator'], ['リテーナー', 'Retainer'], ['シールセット', 'Seal Set'], ['シール', 'Seal'],
  ['ベアリング', 'Bearing'], ['ハブ', 'Hub'], ['アクスル', 'Axle'], ['ダンパー', 'Shock Absorber'], ['ロアーアーム', 'Lower Arm'],
  ['ボールジョイント', 'Ball Joint'], ['スタビライザー', 'Stabilizer'], ['ブッシュ', 'Bush'], ['スプリング', 'Spring'],
  ['サブフレーム', 'Subframe'], ['タイヤ', 'Tyre'], ['ホイールディスク', 'Wheel'], ['ホイール', 'Wheel'],
  ['ギヤーボックス', 'Steering Gearbox'], ['ステアリングコラム', 'Steering Column'], ['ステアリングホイール', 'Steering Wheel'],
  ['ペダル', 'Pedal'], ['セレクトレバー', 'Select Lever'], ['エンジンマウント', 'Engine Mount'],
  ['バッテリー', 'Battery'], ['キャパシター', 'Capacitor'], ['ヘッドライト', 'Headlight'], ['テールライト', 'Tail Light'],
  ['フォグライト', 'Fog Light'], ['ライセンスライト', 'Licence Plate Light'], ['インテリアライト', 'Interior Light'],
  ['ライト', 'Light'], ['ハロゲン', 'Halogen'], ['アンテナ', 'Antenna'], ['スピーカー', 'Speaker'], ['メーター', 'Meter'],
  ['コンビネーションスイッチ', 'Combination Switch'], ['スイッチ', 'Switch'], ['センサー', 'Sensor'], ['ユニット', 'Unit'],
  ['コントロールユニット', 'Control Unit'], ['ワイヤーハーネス', 'Wire Harness'], ['エンジンワイヤーハーネス', 'Engine Wire Harness'],
  ['エンジンルーム', 'Engine Room'], ['エンジン', 'Engine'], ['ヒーターブロアー', 'Heater Blower'], ['ヒーターユニット', 'Heater Unit'],
  ['ブロアー', 'Blower'], ['ヒーター', 'Heater'], ['オートエアコンコントロール', 'Auto A/C Control'], ['エアコン', 'Air Conditioner'],
  ['コンプレッサー', 'Compressor'], ['コンデンサー', 'Condenser'], ['エアーインテークダクト', 'Air Intake Duct'], ['エアーフロー', 'Air Flow'],
  ['ワイパー', 'Wiper'], ['ブレード', 'Blade'], ['ウインドシールドウォッシャー', 'Windshield Washer'],
  ['ウインドシールドガラス', 'Windshield Glass'], ['ウインドシールド', 'Windshield '], ['ウォッシャー', 'Washer'],
  ['アーム', 'Arm'], ['ラバー', 'Rubber'], ['フロント', 'Front '], ['リヤー', 'Rear '], ['リヤ', 'Rear '],
  ['バンパー', 'Bumper'], ['フェンダー', 'Fender'], ['ボンネット', 'Bonnet'], ['グリル', 'Grille'], ['ミラー', 'Mirror'],
  ['ドアー', 'Door '], ['ガラス', 'Glass'], ['レギュレーター', 'Regulator'], ['テールゲート', 'Tailgate'], ['アウターハンドル', 'Outer Handle'],
  ['ロック', 'Lock'], ['パネル', 'Panel'], ['シートベルト', 'Seat Belt'], ['シート', 'Seat'], ['エレメント', 'Element'],
  ['フィルター', 'Filter'], ['カートリッジ', 'Cartridge'], ['ケースセット', 'Case Set'], ['ケース', 'Case'], ['カバー', 'Cover'],
  ['ホルダー', 'Holder'], ['ホース', 'Hose'], ['チューブ', 'Tube'], ['パイプ', 'Pipe'], ['クランプ', 'Clamp'], ['クリップ', 'Clip'],
  ['ボルト', 'Bolt'], ['ナット', 'Nut'], ['ワッシャー', 'Washer'], ['スクリュー', 'Screw'], ['ピン', 'Pin'], ['Oリング', 'O-Ring'],
  ['オーリング', 'O-Ring'], ['リング', 'Ring'], ['フランジ', 'Flange '], ['シーリング', 'Sealing '], ['ブリーダー', 'Bleeder '],
  ['キャップ', 'Cap'], ['ステー', 'Stay'], ['ブラケット', 'Bracket'], ['プレート', 'Plate'], ['ガード', 'Guard'], ['カラー', 'Collar'],
  ['グロメット', 'Grommet'], ['ジョイント', 'Joint'], ['ポンプ', 'Pump'], ['オイル', 'Oil'], ['セット', 'Set'], ['サブ', 'Sub-'],
  ['ツール', 'Tool'], ['ジャッキ', 'Jack'], ['サービスキット', 'Service Kit'], ['部品', 'Parts'], ['運転席側', "Driver's Side"],
  ['助手席側', 'Passenger Side'], ['運転席ガワ', "Driver's Side"], ['ウンテンセキガワ', "Driver's Side"], ['ジョシュセキガワ', 'Passenger Side'],
  ['電装', 'Electrical'], ['吸排気', 'Intake & Exhaust'], ['室内', 'Cabin'], ['電動', 'Electric'], ['マーレテネックス', 'Mahle Tennex'],
  ['トウヨウロキ', 'Toyo Roki'], ['パナソニック', 'Panasonic'], ['フルカワ', 'Furukawa'], ['ニッポンサーモスタット', 'Nippon Thermostat'],
  ['マツシタ', 'Matsushita'], ['ブラック', 'Black'], ['バンド', 'Band'], ['スパーク', 'Spark'], ['コイル', 'Coil'], ['プラグトップ', 'Plug Top'],
  ['ウォーター', 'Water'], ['エアー', 'Air'], ['ブレーキディスク', 'Brake Disc'], ['ドレン', 'Drain'], ['パッキン', 'Gasket (Packing)'],
  ['リリーフ', 'Relief'], ['ストレーナー', 'Strainer'], ['サーモスタットマウンティング', 'Thermostat Mounting'],
  ['マウンティング', 'Mounting'], ['マウンテイング', 'Mounting'], ['セッティング', 'Setting'], ['アウトレット', 'Outlet'], ['パッセージ', 'Passage'],
  ['ターミナル', 'Terminal'], ['アース', 'Earth'], ['ケーブル', 'Cable'], ['ボックス', 'Box'], ['ベント', 'Vent'], ['ハーネス', 'Harness'],
  ['スタッド', 'Stud'], ['テンパレチャー', 'Temperature'], ['テンプレチャー', 'Temperature'], ['ウエーブ', 'Wave'], ['6カク', 'Hex'],
  ['アッパー', 'Upper'], ['ロアー', 'Lower'], ['バンプストッパー', 'Bump Stopper'], ['リバウンドストップ', 'Rebound Stop'], ['ダスト', 'Dust'],
  ['スリーブ', 'Sleeve'], ['ノック', 'Knock'], ['モジュレーター', 'Modulator'], ['コントロール', 'Control'], ['コネクター', 'Connector'],
  ['エレクトリカル', 'Electrical'], ['スマート', 'Smart'], ['キーシリンダー', 'Key Cylinder'], ['ショートパーツ', 'Small Parts'],
  ['レゾネーターチャンバー', 'Resonator Chamber'], ['キャニスター', 'Canister'], ['フロアーマット', 'Floor Mat'], ['フロアー', 'Floor'],
  ['インストルメント', 'Instrument'], ['ガーニッシュ', 'Garnish'], ['ルーフライニング', 'Roof Lining'], ['ルーフレール', 'Roof Rail'],
  ['ライニング', 'Lining'], ['ピラー', 'Pillar'], ['ダクト', 'Duct'], ['センターコンソール', 'Centre Console'], ['カーゴ', 'Cargo'],
  ['サイドシル', 'Side Sill'], ['サイド', 'Side'], ['アンダー', 'Under'], ['インナー', 'Inner'], ['アウター', 'Outer'], ['エンブレム', 'Emblem'],
  ['コーションラベル', 'Caution Label'], ['モールディング', 'Moulding'], ['バルクヘッド', 'Bulkhead'], ['ダッシュボード', 'Dashboard'],
  ['カップ', 'Cup'], ['ライセンス', 'Licence Plate'], ['ウォーマー', 'Warmer'], ['パージ', 'Purge'], ['ソレノイド', 'Solenoid'],
  ['スペシャル', 'Special'], ['タッピング', 'Tapping'], ['エンド', 'End'], ['ピボット', 'Pivot'], ['リンク', 'Link'], ['ウインド', 'Window'], ['マーク', 'Mark'], ['脱臭', 'Odour'], ['微細塵', 'Fine Dust'], ['フィルタ', 'Filter'], ['バンドー', 'Bando'], ['三菱', 'Mitsubishi'], ['三葉', 'Mitsuba'],
] as [string, string][]).sort((a, b) => b[0].length - a[0].length)

// The catalogue often prints small kana full size (ﾌﾞﾛﾂｸ for ブロック). Compare
// with every small kana made big, so both spellings find the same word.
const BIG: Record<string, string> = { ァ: 'ア', ィ: 'イ', ゥ: 'ウ', ェ: 'エ', ォ: 'オ', ッ: 'ツ', ャ: 'ヤ', ュ: 'ユ', ョ: 'ヨ' }
const bigKana = (s: string) => s.replace(/[ァィゥェォッャュョ]/g, (c) => BIG[c])
const JA_BIG = JA.map(([ja, en]) => [bigKana(ja), en] as const)
const JAPANESE = /[぀-ヿ㐀-鿿]/

export function englishName(raw: string): string {
  const normal = clean(raw).normalize('NFKC').replace(/\s+/g, ' ').trim()
  if (!JAPANESE.test(normal)) return normal
  let out = bigKana(normal)
  for (const [ja, en] of JA_BIG) out = out.split(ja).join(` ${en} `)
  out = out
    .replace(/\s*-\s+/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.)/])/g, '$1')
    .replace(/([(/])\s+/g, '$1')
    .replace(/,(?=\S)/g, ', ')
    .trim()
  // Some words not in the list: the leftover English could name the wrong thing
  // ("gasket for the water pump" must not read as "Water Pump"), so say so and
  // keep the original beside it.
  if (JAPANESE.test(out)) {
    const english = out.replace(/[぀-ヿ㐀-鿿・]+/g, ' ').replace(/\s+/g, ' ').replace(/^[\s,/.&-]+|[\s,/&-]+$/g, '').trim()
      .replace(/\(\s*\)/g, '').replace(/^[\s;,)]+|[\s;]+$/g, '').replace(/\s+/g, ' ')
    return /[A-Za-z]{3}/.test(english) ? `Related to: ${english} [${normal}]` : normal
  }
  return out
}

// ── Vehicle page ────────────────────────────────────────────────────────────

/** "| Detail | Value |" rows. A label can appear twice; the later one reads friendlier. */
function detailRows(markdown: string): Map<string, string[]> | null {
  const start = markdown.search(/^\| Detail \| Value \|/m)
  if (start === -1) return null
  const map = new Map<string, string[]>()
  for (const line of markdown.slice(start).split('\n').slice(2)) {
    if (!line.startsWith('|')) break
    const [, key, value] = line.split(/(?<!\\)\|/).map(clean)
    if (key && value) map.set(key, [...(map.get(key) ?? []), value])
  }
  return map.size > 0 ? map : null
}

const monthYear = (s: string) => {
  const m = s.match(/^(\d{4})(\d{2})$/)
  return m ? `${m[1]}-${m[2]}` : s
}

/**
 * The gearbox in plain words. Toyota writes "AUTOMATIC TRANSMISSION" for a CVT too;
 * the car's own diagrams say which it is, and the two need different fluids.
 */
export function gearboxName(raw: string | null, categories: OemCategory[]): string | null {
  if (!raw) return null
  if (/manual|^[4-7]?\s*mt$/i.test(raw)) return 'Manual'
  if (/cvt|continuously variable/i.test(raw)) return 'CVT (automatic)'
  if (!/automatic|^[4-9]?\s*at$/i.test(raw)) return raw
  const has = (tag: string) => categories.some((c) => c.name.toUpperCase().includes(tag))
  return has('(CVT)') && !has('(ATM)') ? 'CVT (automatic)' : 'Automatic'
}

export function parseVehiclePage(markdown: string, url: string | null = null): VehiclePage | null {
  const rows = detailRows(markdown)
  if (!rows) return null
  const first = (...keys: string[]) => keys.map((k) => rows.get(k)?.[0]).find(Boolean) ?? null
  const last = (...keys: string[]) => keys.map((k) => rows.get(k)?.at(-1)).find(Boolean) ?? null

  const modelCode = first('Model Code')
  const brand = first('Brand')?.toLowerCase() ?? null
  // Honda: "Frame Prefix". Nissan: "Model Short" ("E12"). Toyota: start of the model code.
  const chassis = (first('Frame Prefix') ?? first('Model Short') ?? modelCode)?.split('-')[0].trim().toLowerCase() || null
  const production = first('Production')
  const [from, to] = (production ?? '').split('-').map((s) => monthYear(s.trim()))
  const year = Number((first('Produced', 'Year', 'Production Date') ?? '').match(/\d{4}/)?.[0]) || null

  const categories = parseDiagrams(markdown)
  return {
    url,
    details: {
      brand,
      name: first('Vehicle')?.toLowerCase() ?? null,
      modelCode,
      chassis,
      year,
      trim: last('Grade', 'Vehicle Grade'),
      engine: first('Engine')?.toUpperCase() ?? null,
      transmission: gearboxName(last('Transmission Description', 'Transmission'), categories),
      body: last('Body Description', 'Body')?.toLowerCase() ?? null,
      drive: last('Drivetrain', 'Drive'),
      production: from ? (to ? `${from} to ${to}` : `from ${from}`) : null,
      colorCode: first('Color Code'),
      trimColor: first('Trim Code'),
    },
    categories,
  }
}

/** Every diagram of the car. The vehicle page lists them all, so one page load is enough. */
export function parseDiagrams(markdown: string): OemCategory[] {
  const start = markdown.indexOf('## Parts Diagrams')
  if (start === -1) return []
  const found: { name: string; code: string; url: string }[] = []
  const re = /\)([^[\]\n]*?)\*\*([^\n]+?)\*\*\]\((https:\/\/partsouq\.com\/catalogs\/[^)\s]+)\)/g
  for (const m of markdown.slice(start).matchAll(re)) {
    if (isDiagramUrl(m[3])) found.push({ code: clean(m[1]), name: englishName(m[2]), url: m[3] })
  }
  // The same diagram is listed under several headings: keep one. Different
  // diagrams that share a name get their code added, because names are our key.
  const seen = new Set<string>()
  const unique = found.filter((d) => {
    const key = `${d.code}|${d.name}`
    return !seen.has(key) && seen.add(key)
  })
  const count = new Map<string, number>()
  for (const d of unique) count.set(d.name, (count.get(d.name) ?? 0) + 1)
  const used = new Set<string>()
  return unique.map((d) => {
    let name = count.get(d.name)! > 1 && d.code ? `${d.name} (${d.code})` : d.name
    for (let n = 2; used.has(name); n++) name = `${d.name} (${n})`
    used.add(name)
    return { name, url: d.url }
  })
}

// ── Parts table ─────────────────────────────────────────────────────────────

const NOTE_LABELS = ['Note', 'Spec', 'Production', 'Replacements', 'Specification Code Meanings', 'Specification', 'Technical Parts Information', 'Fitment']
const NOTE_RE = new RegExp(`(${NOTE_LABELS.join('|')}):`, 'g')

function readNote(cell: string): { note: string | null; made: string | null; spec: string | null; extra: string | null } {
  const text = clean(cell)
  const marks = [...text.matchAll(NOTE_RE)]
  const get = (label: string) =>
    marks.flatMap((m, i) => (m[1] === label ? [text.slice(m.index + m[0].length, marks[i + 1]?.index ?? text.length).trim()] : []))
  const made = get('Production')[0]
  return {
    note: get('Note').join('; ') || null,
    made: made ? made.replace(/\s*–\s*/, ' to ').replace(/ to $/, ' onwards') : null,
    spec: get('Specification')[0] || null,
    extra: get('Spec').map((x) => englishName(x).replace('Related to: ', '')).join('; ') || null,
  }
}

/**
 * The parts of one diagram. Returns null when the page has no parts table, so a
 * page that failed to load is never mistaken for "this car has no parts here".
 */
export function parseParts(markdown: string): OemPart[] | null {
  const start = markdown.search(/^\| Part number \| Description \|/m)
  if (start === -1) return null

  type Row = { part_number: string; part_name: string; qty: string; bits: string[]; newer: string[] }
  const rows: Row[] = []
  let current: Row | null = null

  for (const line of markdown.slice(start).split('\n').slice(2)) {
    if (!line.startsWith('|')) break
    const cells = line.split(/(?<!\\)\|/).slice(1, -1)
    const link = cells[0]?.match(/\[([^[\]]+)\]\(https:\/\/partsouq\.com\/en\/search\/all\?q=[^)\s]*\s+"([^"]*)"\)/)

    if (link) {
      const number = clean(link[1])
      if (link[2].startsWith('Replacements')) {
        if (current && !current.newer.includes(number)) current.newer.push(number)
        continue
      }
      const name = englishName(cells[1] ?? '')
      const qty = clean(cells[3] ?? '')
      // "standard" rows are plain nuts and bolts with no description.
      current = { part_number: number, part_name: name === 'standard' ? 'Standard hardware (bolt, nut or clip)' : name, qty, bits: [], newer: [] }
      if (name && name !== '—') rows.push(current)
      continue
    }
    if (cells.length === 1 && current) {
      const { note, made, spec, extra } = readNote(cells[0])
      if (note) current.bits.push(note)
      if (spec) current.bits.push(`For ${spec}`)
      if (extra) current.bits.push(extra)
      if (made) current.bits.push(`Made ${made}`)
      continue
    }
    current = null // e.g. "Part does not apply to this vehicle configuration."
  }

  const seen = new Set<string>()
  return rows.flatMap((r) => {
    const remarks = [
      ...r.bits,
      ...(r.newer.length ? [`Replaced by ${r.newer.join(', ')}`] : []),
      ...(/^\d+$/.test(r.qty) ? [`Qty ${Number(r.qty)}`] : []),
    ].join(' · ')
    const key = `${r.part_number}|${r.part_name}|${remarks}`
    if (seen.has(key)) return []
    seen.add(key)
    return [{ part_number: r.part_number, part_name: r.part_name, remarks: remarks || null }]
  })
}

// ── Lists of vehicles ───────────────────────────────────────────────────────

/** Rows of a search result list or a "Matching vehicles" list. */
export function parseVehicleRows(markdown: string): VehicleRow[] {
  const rows: VehicleRow[] = []
  const seen = new Set<string>()
  for (const line of markdown.split('\n')) {
    if (!line.startsWith('|')) continue
    const link = line.match(/\[([^[\]]+)\]\((https:\/\/partsouq\.com\/catalogs\/[a-z-]+\/vehicle\/[^)\s]+)\)/)
    if (!link || !isVehicleUrl(link[2]) || seen.has(link[2])) continue
    seen.add(link[2])
    const code = line.match(/\*\*([^*]+)\*\*/)?.[1] ?? link[2].match(/\/types\/(\d+)\//)?.[1] ?? null
    rows.push({
      url: link[2],
      name: clean(link[1]),
      code: code ? clean(code) : null,
      year: Number(line.match(/\|\s*((?:19|20)\d{2})\s*\|/)?.[1]) || null,
      period: link[2].match(/\/at\/(\d{4}-\d{2})\//)?.[1] ?? null,
    })
  }
  return rows
}

export function parseNextPage(markdown: string): string | null {
  const url = markdown.match(/\[Next page\]\((https:\/\/partsouq\.com\/catalogs\/[^)\s]+)\)/)?.[1]
  return url && catalogPath(url) ? url : null
}

/** Honda lists have no trim column; it is in the address: ".../vezel-hybrid-hybrid-x-at5-cypu3/". */
export function trimFromUrl(url: string, modelName: string): string | null {
  const slug = catalogPath(url)?.match(/\/vehicle\/([^/]+)\/$/)?.[1]
  const model = modelName.toLowerCase().replace(/[^a-z0-9]+/g, '-')
  if (!slug?.startsWith(`${model}-`)) return null
  const rest = slug.slice(model.length + 1).replace(/-[a-z0-9]+$/, '').replace(/(^|-)(at|mt)\d*$/, '')
  return rest ? rest.replace(/-/g, ' ').toUpperCase() : null
}

// ── Finding a model by name ─────────────────────────────────────────────────

/** The current catalogue id, e.g. "toyota202608", from a brand's page. */
export function parseCatalogId(text: string, brand: string): string | null {
  return text.match(new RegExp(`/catalogs/${brand}/select/${brand}/catalog/([a-z0-9]+)/`))?.[1] ?? null
}

export function parseModelNames(html: string): string[] {
  const names = new Set<string>()
  for (const [tag] of html.matchAll(/<(?:option|button)\b[^>]*>/g)) {
    if (tag.startsWith('<button') && !/name="value"/.test(tag)) continue
    const value = tag.match(/\svalue="([^"]+)"/)?.[1]
    if (value) names.add(value.replace(/&amp;/g, '&'))
  }
  return [...names]
}

const tokens = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)

/** Every catalogue model that fits what the person typed, closest first. */
export function matchModels(typed: string, models: string[]): string[] {
  const want = tokens(typed)
  if (want.length === 0) return []
  const squash = want.join('')
  return models
    .map((m) => ({ m, t: tokens(m) }))
    .filter(({ t }) => want.every((w) => t.includes(w)) || t.join('') === squash)
    .sort((a, b) => a.t.length - b.t.length || a.m.localeCompare(b.m))
    .map(({ m }) => m)
}

/** Best catalogue model for what the person typed: every word must be there, fewest extras wins. */
export function matchModel(typed: string, models: string[]): string | null {
  return matchModels(typed, models)[0] ?? null
}

export function modelListUrl(brand: string, catalogId: string, model: string): string {
  const lower = model.toLowerCase().trim()
  const slug = /\s/.test(lower) ? `words/${lower.split(/\s+/).map(encodeURIComponent).join('-')}` : encodeURIComponent(lower)
  return `${BASE}/catalogs/${brand}/select/${brand}/catalog/${catalogId}/models/parameters/changes/model/${slug}/done/market/jp/`
}
