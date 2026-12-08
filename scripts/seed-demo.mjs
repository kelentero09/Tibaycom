// DEVELOPMENT-ONLY demo content for the LOCAL database and image bucket used by `pnpm dev`.
//
//   pnpm db:seed:demo            add (or refresh) demo members, photos, projects, posts, reviews and requests
//   pnpm db:seed:demo --remove   remove everything this script added
//
// Unlike `pnpm db:seed` it never deletes your own data: every row it creates has an id starting with `demo_`
// and every image key contains `/de0de0de-`, so a re-run (or --remove) only touches what it added.
// Existing profiles only get a photo/cover where they have none, and projects only where they have none.
//
//   node scripts/seed-demo.mjs --production            the same sample content on the DEPLOYED site (owner's decision)
//   node scripts/seed-demo.mjs --production --remove   remove it from the deployed site
// In production mode the sample accounts cannot be signed in to, no phone numbers are published, real members'
// profiles are never touched, and and no private requests are created. Sample reviews are included, none marked verified.
// Photos are freely licensed images from Wikimedia Commons, downloaded once into .wrangler/demo-images/.
import { randomBytes, randomUUID, scryptSync } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { getPlatformProxy } from 'wrangler';

const PROD = process.argv.includes('--production');
if (!PROD && (process.argv.includes('--remote') || process.env.APP_ENV === 'production')) {
  console.error('Refusing to run: this script is for local development only.');
  process.exit(1);
}

const REMOVE = process.argv.includes('--remove');
const DEV_PASSWORD = 'tibay-dev-password';
const DAY = 86_400_000;
const now = Date.now();
const IMAGE_DIR = new URL('../.wrangler/demo-images/', import.meta.url);
const KEY_MARK = 'de0de0de';

/* ------------------------------------------------------------------ */
/* Deterministic randomness so re-runs produce the same demo           */
/* ------------------------------------------------------------------ */
let seed = 20261124;
const rand = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = (list) => list[Math.floor(rand() * list.length)];
const between = (min, max) => min + Math.floor(rand() * (max - min + 1));
const shuffle = (list) => [...list].sort(() => rand() - 0.5);
let counter = 0;
const demoId = (prefix) => `demo_${prefix}_${(++counter).toString(36).padStart(4, '0')}`;
const day = (msAgo) => new Date(now - msAgo).toISOString().slice(0, 10);

/* ------------------------------------------------------------------ */
/* Images                                                              */
/* ------------------------------------------------------------------ */
const IMAGE_SETS = {
  house: [
    'modern house Philippines', 'bungalow house Philippines', 'two storey house residential', 'modern residential house exterior', 'house facade Philippines', 'residential house Cebu',
    'house Quezon City', 'subdivision houses Philippines', 'townhouse Philippines', 'new house exterior', 'detached house modern architecture', 'house Davao', 'house Laguna Philippines', 'duplex house',
  ],
  construction: [
    'house under construction Philippines', 'concrete hollow blocks construction', 'reinforced concrete construction site', 'building construction scaffolding', 'construction site Philippines',
    'construction workers concrete pouring', 'rebar reinforcement construction', 'formwork concrete construction', 'building under construction Manila', 'house construction site', 'excavator construction site',
    'concrete mixer truck', 'construction site foundation', 'building frame construction',
  ],
  interior: ['modern living room interior', 'modern kitchen interior', 'bedroom interior design', 'dining room interior', 'condominium interior', 'home office interior'],
  bathroom: ['modern bathroom interior', 'bathroom wall tiles', 'bathroom sink faucet', 'shower room interior', 'bathroom renovation'],
  roof: ['metal roofing house', 'roof truss construction', 'roofing installation', 'corrugated metal roof', 'roof construction workers', 'house roof gutter'],
  steel: ['steel gate design', 'welding steel fabrication', 'steel truss structure', 'wrought iron gate', 'steel staircase', 'steel frame building construction'],
  electrical: ['electrical panel board', 'electrical wiring installation', 'electrician working', 'circuit breaker panel', 'electrical conduit installation', 'electric meter house'],
  plumbing: ['plumbing pipes installation', 'water pipes plumbing', 'plumber working', 'PVC pipes construction', 'water tank house', 'water pump installation'],
  paint: ['painted house facade colorful', 'painting wall roller', 'house exterior painting', 'house painter working', 'paint cans brushes', 'freshly painted wall interior'],
  landscape: ['landscaped garden', 'garden landscape design tropical', 'garden pathway stones', 'tropical garden Philippines', 'backyard garden lawn', 'garden pond landscape'],
  solar: ['rooftop solar panels house', 'solar panel installation roof', 'solar panels Philippines', 'photovoltaic installation workers', 'solar inverter installation'],
  glass: ['glass facade building', 'aluminum window frames', 'glass curtain wall', 'sliding glass door', 'glass railing balcony', 'shop front glass'],
  aircon: ['split air conditioner indoor unit', 'air conditioner outdoor units wall', 'air conditioning installation', 'air conditioner condenser unit', 'HVAC ducting ceiling'],
  masonry: ['brick wall masonry', 'stone wall masonry', 'plastering wall', 'concrete block wall', 'mason laying blocks', 'stone cladding wall'],
  carpentry: ['wooden kitchen cabinets', 'woodworking carpentry workshop', 'wooden staircase', 'carpenter working wood', 'wooden door house', 'built-in wardrobe'],
  tiles: ['ceramic floor tiles', 'tile installation floor', 'mosaic tiles', 'porcelain tiles floor', 'tiler laying tiles', 'tiled terrace floor'],
  cover: [
    'Makati skyline', 'Cebu City skyline', 'Davao City skyline', 'construction crane skyline', 'Bonifacio Global City', 'Ortigas skyline', 'Iloilo City skyline', 'Manila skyline', 'Quezon City skyline',
    'Baguio City view', 'Cagayan de Oro city', 'Bacolod city', 'Tagaytay view', 'Philippines city aerial',
  ],
  logo: [
    'hard hat helmet', 'claw hammer', 'toolbox tools', 'tape measure', 'spirit level tool', 'masonry trowel', 'paint brushes', 'adjustable wrench', 'cordless drill', 'excavator', 'architectural blueprint',
    'pipe wrench', 'welding helmet', 'hand saw', 'paint roller', 'pliers tool', 'screwdriver set', 'angle grinder', 'circular saw', 'safety vest construction', 'work gloves', 'wheelbarrow', 'ladder tool', 'chisel tool',
  ],
};
/** How many photos each set should hold. Houses and construction sites are used by the most members and posts. */
const TARGET = { house: 85, construction: 85, cover: 36, logo: 64 };
const DEFAULT_TARGET = 30;
const PER_QUERY = { logo: 4, cover: 4 };
const DEFAULT_PER_QUERY = 9;
const BAD_TITLE = /map|logo|diagram|flag|coat of arms|seal|chart|plan of|svg|icon|poster|stamp|painting by|portrait/i;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Wikimedia rate-limits bursts: back off (honouring Retry-After) and try again. */
async function fetchJson(url) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const res = await fetch(url, { headers: { 'User-Agent': 'TibayDevSeed/1.0 (local development demo data)' } });
    if (res.status === 429 || res.status >= 500) {
      const wait = Number(res.headers.get('retry-after')) * 1000 || 5000 * (attempt + 1);
      await sleep(Math.min(wait, 60_000));
      continue;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    await sleep(1000);
    return res.json();
  }
  throw new Error('still rate-limited');
}

async function download(url, file) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url, { headers: { 'User-Agent': 'TibayDevSeed/1.0 (local development demo data)' } });
    if (res.status === 429 || res.status >= 500) {
      await new Promise((r) => setTimeout(r, 5000 * (attempt + 1)));
      continue;
    }
    if (!res.ok) return false;
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return false; // JPEG only
    writeFileSync(file, bytes);
    return true;
  }
  return false;
}

/** Downloads each image set once; later runs reuse the files. A set that is too small is downloaded again in full. */
async function ensureImages() {
  mkdirSync(IMAGE_DIR, { recursive: true });
  const seenEverywhere = new Set(); // one Commons file is never used by two sets
  for (const [set, queries] of Object.entries(IMAGE_SETS)) {
    const dir = new URL(`${set}/`, IMAGE_DIR);
    const target = TARGET[set] ?? DEFAULT_TARGET;
    const have = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.jpg')).length : 0;
    if (have >= target * 0.8) continue;
    if (have) rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    const width = set === 'logo' ? 400 : set === 'cover' ? 1280 : 960;
    let n = 0;
    for (const query of queries) {
      if (n >= target) break;
      const api = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(`filetype:bitmap ${query}`)}&gsrnamespace=6&gsrlimit=40&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=${width}&format=json`;
      let pages = [];
      try {
        pages = Object.values((await fetchJson(api)).query?.pages ?? {}).sort((a, b) => a.index - b.index);
      } catch (err) {
        console.warn(`  search failed for "${query}": ${err.message}`);
      }
      let taken = 0;
      for (const page of pages) {
        const info = page.imageinfo?.[0];
        if (!info || info.mime !== 'image/jpeg' || BAD_TITLE.test(page.title) || seenEverywhere.has(page.title)) continue;
        if (info.width < (set === 'logo' ? 300 : 900) || (set !== 'logo' && info.width < info.height)) continue; // landscape photos for projects/covers
        seenEverywhere.add(page.title);
        if (await download(info.thumburl, new URL(`${n}.jpg`, dir))) {
          n++;
          taken++;
        }
        await new Promise((r) => setTimeout(r, 400));
        if (taken >= (PER_QUERY[set] ?? DEFAULT_PER_QUERY) || n >= target) break;
      }
    }
    console.log(`  ${set}: ${n} images`);
  }
}

const imageCache = new Map();
/** Unused photos of a set, in a shuffled order. */
function imageFiles(set) {
  if (!imageCache.has(set)) {
    const dir = new URL(`${set}/`, IMAGE_DIR);
    const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.jpg')).sort((a, b) => parseInt(a) - parseInt(b)) : [];
    const all = files.map((f) => readFileSync(new URL(f, dir)));
    imageCache.set(set, { all, unused: shuffle(all) });
  }
  return imageCache.get(set);
}
const repeats = { work: 0, other: 0 };
const cursor = new Map();
const WORK_FALLBACK = ['construction', 'house', 'interior', 'masonry', 'carpentry', 'tiles', 'paint', 'roof', 'steel', 'bathroom', 'landscape', 'glass', 'electrical', 'plumbing', 'aircon', 'solar'];
/**
 * A photo of the set that has not been used yet. When the set runs out, project/post photos take an unused photo
 * from another work set; only when every set is used up does a photo repeat (counted in `repeats`).
 */
function nextImage(set) {
  const own = imageFiles(set);
  if (own.unused.length) return own.unused.pop();
  const work = set !== 'logo' && set !== 'cover';
  if (work)
    for (const other of WORK_FALLBACK) {
      const pool = imageFiles(other);
      if (pool.unused.length) return pool.unused.pop();
    }
  const all = own.all.length ? own.all : imageFiles('construction').all;
  if (!all.length) return null;
  repeats[work ? 'work' : 'other']++;
  const i = cursor.get(set) ?? 0;
  cursor.set(set, i + 1);
  return all[i % all.length];
}

/* ------------------------------------------------------------------ */
/* Writing                                                             */
/* ------------------------------------------------------------------ */
const statements = [];
const insert = (table, row, verb = 'INSERT') => statements.push([`${verb} INTO ${table} (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row).map(() => '?').join(', ')})`, Object.values(row).map((v) => (typeof v === 'boolean' ? Number(v) : v ?? null))]);
const run = (sql, ...params) => statements.push([sql, params]);
const uploads = [];
/** Queues an R2 upload and returns the key. */
function image(kind, userId, set) {
  const bytes = nextImage(set);
  if (!bytes) return null;
  const key = `${kind}/${userId}/${KEY_MARK}${randomUUID().slice(8)}.jpg`;
  uploads.push([key, bytes]);
  return { key, size: bytes.length };
}

function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const key = scryptSync(password.normalize('NFKC'), salt, 64, { N: 16384, r: 16, p: 1, maxmem: 128 * 16384 * 16 * 2 });
  return `${salt}:${key.toString('hex')}`;
}

/* ------------------------------------------------------------------ */
/* Content                                                             */
/* ------------------------------------------------------------------ */
const TRADE_SET = {
  'general-contractor': ['house', 'construction'], architect: ['house', 'interior'], 'civil-engineer': ['construction', 'house'], 'electrical-engineer': ['solar', 'electrical'],
  'mechanical-engineer': ['aircon', 'construction'], 'sanitary-engineer': ['plumbing'], 'interior-designer': ['interior', 'bathroom'], foreman: ['construction', 'house'], mason: ['masonry', 'construction'],
  carpenter: ['carpentry', 'interior'], electrician: ['electrical', 'solar'], plumber: ['plumbing', 'bathroom'], painter: ['paint', 'house'], welder: ['steel'], 'tile-setter': ['tiles', 'bathroom'],
  roofer: ['roof', 'house'], 'glass-aluminum': ['glass'], 'hvac-technician': ['aircon'], landscaper: ['landscape'], 'heavy-equipment': ['construction'], supplier: ['construction'],
};

const PROJECTS = {
  house: [
    ['Two-storey family home', 'Design-and-build of a 160 sqm four-bedroom home with a roof deck and two-car garage.'],
    ['Modern bungalow', 'Three-bedroom bungalow on a 200 sqm lot with an open-plan living and dining area.'],
    ['Townhouse row (4 units)', 'Four 2-storey townhouse units with individual parking, built for a local developer.'],
  ],
  construction: [
    ['Three-storey mixed-use building', 'Ground-floor commercial space with two residential floors. Reinforced concrete frame.'],
    ['Warehouse extension', '600 sqm steel-and-concrete warehouse extension with loading bay.'],
    ['Second-floor addition', 'Added a full second floor with two bedrooms and a bath on an existing bungalow.'],
  ],
  interior: [
    ['Condo interior fit-out', 'Full interior of a 48 sqm condo: built-in cabinets, lighting and kitchen.'],
    ['Café interior', 'Warm wood-and-concrete café interior for 40 seats, finished in six weeks.'],
    ['Living and dining makeover', 'New ceiling, lighting, flooring and built-ins for a family living area.'],
  ],
  bathroom: [
    ['Master bathroom renovation', 'Walk-in shower, large-format tiles and new fixtures.'],
    ['Two-bathroom upgrade', 'Waterproofing, retiling and new plumbing fixtures for two bathrooms.'],
    ['Powder room fit-out', 'Compact powder room under the stairs with wall-hung fixtures.'],
    ['Condo bathroom refresh', 'New vanity, glass shower enclosure and anti-slip floor tiles.'],
  ],
  roof: [
    ['Roof replacement', 'Replaced old GI sheets with pre-painted long-span metal roofing and new gutters.'],
    ['Steel roof framing', 'Light-gauge steel trusses and insulated roofing for a two-storey home.'],
    ['Roof leak repair and gutters', 'Sealed leaks, replaced flashing and installed new box gutters and downspouts.'],
    ['Carport roofing', 'Steel-framed carport with polycarbonate and metal roofing for two cars.'],
  ],
  steel: [['Steel gate and fence', 'Sliding steel gate with matching perimeter fence, powder-coated.'], ['Steel staircase', 'Spiral steel staircase with wooden treads for a roof deck.'], ['Steel trusses for warehouse', 'Fabrication and installation of 18 m span steel trusses.'], ['Window grills and railings', 'Custom window grills and balcony railings for a two-storey home.']],
  electrical: [
    ['House rewiring', 'Complete rewiring of a 30-year-old house, new panel board and dedicated aircon lines.'],
    ['Commercial electrical fit-out', 'Lighting, outlets and 3-phase panel for a retail space.'],
    ['Panel board upgrade', 'Replaced an old fuse box with a new breaker panel and grounding.'],
    ['Lighting and CCTV installation', 'LED lighting layout and an 8-camera CCTV system for a family home.'],
  ],
  plumbing: [
    ['Water line replacement', 'Replaced corroded GI pipes with PPR lines and installed a pressure pump.'],
    ['Septic and drainage works', 'New 3-chamber septic tank and drainage for a new house.'],
    ['Water tank and pump installation', 'Overhead stainless tank with booster pump for a 3-storey apartment.'],
    ['Kitchen and bath plumbing rough-in', 'Supply and waste lines for a kitchen and three bathrooms.'],
  ],
  paint: [
    ['Exterior repaint', 'Pressure washing, crack repair, waterproofing and two coats of elastomeric paint.'],
    ['Interior painting (whole house)', 'Skim coat and paint for a 2-storey, 4-bedroom home.'],
    ['Roof deck waterproofing', 'Membrane waterproofing and protective coating for a 60 sqm roof deck.'],
    ['Office repaint', 'Weekend repaint of a 200 sqm office with low-odour paint.'],
  ],
  landscape: [
    ['Tropical front garden', 'Planting, pathway stones and garden lighting for a residential front yard.'],
    ['Resort garden', 'Landscaping around a pool and cabanas for a small resort.'],
    ['Backyard lawn and patio', 'Carabao grass lawn, paved patio and a small herb garden.'],
    ['Pocket garden for a townhouse', 'Vertical planters and pebble wash flooring for a 12 sqm garden.'],
  ],
  solar: [
    ['6 kW rooftop solar', 'Grid-tied rooftop system with net metering application.'],
    ['Off-grid solar for farm', 'Solar with battery storage for a farmhouse and water pump.'],
    ['10 kW solar for a small business', 'Rooftop system for a bakery, cutting the daytime electric bill by more than half.'],
    ['Hybrid solar with battery backup', '5 kW hybrid system that keeps lights and the refrigerator on during brownouts.'],
  ],
  glass: [
    ['Glass storefront', 'Tempered glass storefront and automatic door for a pharmacy.'],
    ['Aluminum windows (whole house)', 'Powder-coated aluminum sliding windows and doors for a new home.'],
    ['Shower enclosures', 'Frameless tempered glass shower enclosures for three bathrooms.'],
    ['Glass railings', 'Tempered glass balcony and stair railings with stainless fittings.'],
  ],
  aircon: [
    ['Split-type installation (6 units)', 'Supply and installation of inverter split-type aircons for a family home.'],
    ['Office aircon upgrade', 'Replaced window units with ceiling-mounted units for a 120 sqm office.'],
    ['Restaurant ventilation and aircon', 'Kitchen exhaust, fresh-air supply and floor-mounted aircons for a 60-seat restaurant.'],
    ['Aircon cleaning and repair contract', 'Quarterly cleaning and repair for 24 units in a dormitory.'],
  ],
  masonry: [
    ['Perimeter wall', 'CHB perimeter wall with plaster finish and pillars, 85 linear metres.'],
    ['Stone feature wall', 'Natural stone cladding for a living-room feature wall and gate posts.'],
    ['Ground-floor CHB walls', 'Block laying and plastering for the ground floor of a new house.'],
    ['Concrete driveway', 'Reinforced concrete driveway with broom finish and drainage canal.'],
  ],
  carpentry: [
    ['Kitchen cabinets', 'Custom kitchen cabinets with quartz countertop and soft-close hardware.'],
    ['Wooden staircase and railings', 'Narra staircase treads and railings for a two-storey home.'],
    ['Built-in closets', 'Floor-to-ceiling closets for three bedrooms with laminate finish.'],
    ['Ceiling and partition works', 'Gypsum ceiling and drywall partitions for a 90 sqm office.'],
  ],
  tiles: [
    ['Floor tiling (whole house)', '60x60 porcelain floor tiles for a 120 sqm home, fully leveled.'],
    ['Pool and deck tiles', 'Pool mosaic tiles and anti-slip deck tiles.'],
    ['Kitchen backsplash and countertop', 'Subway tile backsplash and granite countertop installation.'],
    ['Garage and terrace tiles', 'Outdoor anti-slip tiles for a garage and front terrace.'],
  ],
};

const UPDATES = [
  ['Site clearing and layout', 'Lot cleared and staked. Batter boards set and layout checked with the owner.'],
  ['Footings poured', 'Excavation done and footings poured. Curing for 7 days before columns.'],
  ['Columns and beams', 'Ground-floor columns and beams finished. Formworks removed after curing.'],
  ['Walls up', 'CHB walls completed on the ground floor. Plumbing and electrical conduits embedded.'],
  ['Roofing installed', 'Trusses and roofing sheets installed — the house is now weather-tight.'],
  ['Finishing works started', 'Plastering, ceiling framing and tiling in progress.'],
];

// Sample reviews in English, Tagalog and Bisaya.
const REVIEW_TEXT = {
  5: [
    'Very professional from start to finish. The team arrived on time every day and cleaned up after work. Our house was turned over two weeks early.',
    'Highly recommended! Clear quotation, no hidden charges, and they explained every stage of the build.',
    'Sulit ang bayad. Maayos ang gawa at mabilis kausap. We will hire them again for our second floor.',
    'Excellent workmanship. They suggested materials that cost less but still look great — we saved around ₱40,000.',
    'Honest and reliable. They sent photo updates every week while we were working abroad.',
    'Ang linis ng finishing! Walang sablay. Salamat sa buong team.',
    'They fixed a problem another contractor left behind, quickly and at a fair price. Very satisfied.',
    'Napakabait at napakasipag ng mga tao nila. Natapos ang trabaho bago pa ang deadline. Maraming salamat po!',
    'Maayos kausap, malinaw ang presyo, at walang dagdag na singil. Siguradong babalik kami sa susunod na project.',
    'Hindi kami nagsisi na sila ang kinuha namin. Pulido ang gawa at matibay ang materyales.',
    'OFW ako kaya sa video call lang kami nag-uusap, pero araw-araw may update at litrato. Panalo ang serbisyo!',
    'Ang galing! Sinunod talaga ang design na gusto namin at pasok pa sa budget.',
    'Mabilis sumagot sa chat, dumating sa tamang oras, at malinis mag-iwan ng site. Lubos na inirerekomenda.',
    'Nindot kaayo ang ilang trabaho! Limpyo ug paspas. Salamat kaayo sa tibuok team.',
    'Maayo kaayo sila mo-trabaho. Klaro ang presyo ug walay tinago nga bayranan. Balikan gyud namo.',
    'Kusog mo-reply ug moabot sa saktong oras. Lig-on ug nindot ang resulta. Daghang salamat!',
    'Sulit kaayo ang bayad. Hapsay ang finishing ug buotan ang mga trabahante.',
    'Wala mi nagmahay nga sila among gikuha. Nahuman sa saktong panahon ug nindot kaayo tan-awon.',
    'Great communication from the first site visit to turnover. They treated our home like their own.',
    'Fair price, skilled workers and a very neat job. Our neighbours have already asked for their contact.',
    'They finished ahead of schedule and the quality is better than we expected. Five stars!',
    'Detailed quotation and they stuck to it. No surprise costs at the end. Thank you!',
    'Third time we have hired them and they are consistent every time. Trustworthy team.',
    'They gave practical advice that saved us money and the result looks beautiful.',
    'Friendly crew, careful work and they cleaned everything before leaving. Will definitely recommend.',
  ],
  4: [
    'Good quality work. A few days of delay because of the rain, but they kept us informed the whole time.',
    'Maayos ang finishing. Minor touch-ups were needed after turnover but they came back the next day to fix them.',
    'Fair price and friendly crew. Replies could be a bit faster, but overall we are happy with the result.',
    'Solid work and good advice on materials. Would hire again.',
    'Maganda ang kinalabasan. Medyo natagalan lang nang ilang araw dahil sa ulan, pero sulit naman.',
    'Okay ang trabaho at mababait ang mga tao. May kaunting inayos pagkatapos pero binalikan agad nila.',
    'Maayos ang gawa at tapat sa presyo. Sana lang mas mabilis ang sagot sa mga mensahe.',
    'Nindot ang resulta. Nalangan lang og gamay tungod sa ulan, pero okay ra kaayo.',
    'Maayo ang trabaho ug barato ra. Naa lay gamay nga gi-ayo human sa turnover pero gibalikan dayon nila.',
    'Good workmanship overall. Scheduling was a little tight but they delivered.',
    'Happy with the result. Materials arrived late once, otherwise a smooth project.',
    'Quality is very good for the price. Communication could be a little better.',
  ],
  3: [
    'The result is okay but the project took a month longer than promised. Workmanship is decent.',
    'Quality is good but we had to follow up a lot on the schedule.',
    'Ayos naman ang gawa pero natagalan nang husto. Kailangan pang i-follow up palagi.',
    'Okay ra ang trabaho pero dugay kaayo nahuman. Kinahanglan pa permi i-follow up.',
    'Decent work, but the final cost was higher than the first estimate.',
  ],
};
const OWNER_REPLIES = [
  'Salamat po sa tiwala! It was a pleasure working on your home.',
  'Thank you for the kind words. See you on the next project!',
  'Thank you for the honest feedback. We now assign an extra crew during the rainy season so this will not happen again.',
  'Maraming salamat po! Enjoy your new home.',
  'Salamat kaayo sa inyong pagsalig! Hangtod sa sunod nga project.',
  'Maraming salamat po sa magandang review. Nandito lang kami kung may kailangan pa kayo.',
  'Daghang salamat! Nalipay mi nga nakatabang mi sa inyong balay.',
  'Thank you! It was a pleasure working with you and your family.',
];

const POSTS = {
  update: [
    'Day 45 on site: second-floor slab poured this morning. Salamat sa crew for the 5 AM start! 💪',
    'Roof framing done for our project in {city}. Next week: roofing sheets and gutters.',
    'Rebar inspection passed today. Concrete pouring scheduled for Saturday.',
    'Tiling the master bathroom today — 60x120 large-format tiles, fully leveled.',
    'Rainy week but we kept moving: interior plastering on the ground floor is about 80% done.',
    'Turnover inspection with the owners tomorrow. Final cleaning today!',
    'Footing excavation finished in {city}. Rebar cages go in tomorrow morning.',
    'Ground-floor columns stripped today. Straight and clean — good job sa mga karpintero.',
    'Electrical rough-in complete. Waiting for inspection before we close the ceiling.',
    'Materials delivered: 600 bags of cement and 12 tons of rebar. Busy week ahead in {city}.',
    'Waterproofing the roof deck today. Flood test for 48 hours starts tonight.',
    'Windows installed on the second floor. The house finally looks like a home.',
    'Septic tank and drainage lines done. Backfilling tomorrow.',
    'Ceiling framing in progress. Lights and aircon lines already in place.',
    'First coat of primer on the exterior walls. Colour goes on next week, weather permitting.',
    'Site visit with the owners this morning in {city}. Everything on schedule.',
  ],
  showcase: [
    'Finished! Two-storey home in {city}, turned over to a very happy family last week. 🏡',
    'Before-and-after of a project we completed this month. Swipe through the photos!',
    'Completed and turned over. Thank you to the owners for trusting our team.',
    'Another one done in {province}. Clean lines, durable materials, on budget.',
    'Proud of this one. Four months from groundbreaking to turnover in {city}.',
    'Small lot, big result. Sharing photos of our latest project in {province}.',
    'Tapos na! Thank you to the whole crew for the hard work on this project.',
    'Final photos from a renovation in {city}. The owners moved back in last weekend.',
    'From bare lot to finished home. One of our favourite projects this year.',
    'Just completed in {city}. Simple design, solid workmanship.',
    'Turnover day! Sharing a few photos with the owners’ permission.',
    'A project we finished recently in {province}. Message us if you are planning something similar.',
  ],
  looking_for_work: [
    'Mason with 8 years experience, available starting next week in {province}. CHB laying, plastering, tiles. Message me po.',
    'Certified welder (SMAW NC II) looking for project-based work in {province}. Can travel nearby.',
    'Carpenter available for cabinetry and finishing work. May sariling tools. 10+ years experience.',
    'Licensed electrician, available for house wiring and panel installation around {city}.',
    'Tile setter available this month in {city}. Floor, wall and large-format tiles.',
    'Painter with own equipment, available for interior and exterior jobs in {province}.',
    'Plumber available for repairs and new installations around {city}. Same-day visits for leaks.',
    'Foreman with 12 years in residential projects, open for a new project in {province}.',
    'Aircon technician available for installation and cleaning in {city}. Inverter and window type.',
    'Roofer available for roof repair, gutters and new roofing in {province}.',
    'Backhoe operator with TESDA NC II, available for excavation and hauling work near {city}.',
    'Available po for finishing carpentry and ceiling works in {city}, starting any day.',
  ],
  hiring: [
    'HIRING: 3 masons and 2 helpers for a residential project in {city}. 3-month project, daily rate + meals. Send a message!',
    'We are looking for a licensed electrician for a 4-storey building in {city}. PRC license required.',
    'Need 2 tile setters for a condo fit-out starting Monday in {city}. Experience with large tiles preferred.',
    'HIRING: 4 carpenters for formworks in {city}. Six-month project with stay-in option.',
    'Looking for a site foreman for a townhouse project in {province}. At least 5 years experience.',
    'Need welders for steel truss fabrication in {city}. Two-month contract, start ASAP.',
    'Hiring painters for a 40-unit housing project in {province}. Team applications welcome.',
    'Looking for a plumber and 2 helpers for a 3-storey apartment in {city}.',
    'HIRING: steelmen and masons for a warehouse project in {province}. Free lodging on site.',
    'We need a safety officer (COSH) for a mid-rise project in {city}.',
  ],
  looking_for_contractor: [
    'Looking for a contractor to build a 2-bedroom bungalow (about 80 sqm) in {city}. Lot is ready, budget around ₱2.5M. Please share your portfolio!',
    'Need a reliable plumber in {city} — leaking pipes under the kitchen sink and low water pressure upstairs.',
    'Planning a second-floor addition next year. Looking for an architect for plans and the building permit.',
    'Looking for someone to repaint our 2-storey house exterior in {city} before the holidays. Recommendations welcome!',
    'Any recommended roofer in {city}? Our roof leaks every time it rains hard.',
    'We want to renovate our kitchen and one bathroom in {city}. Looking for quotations.',
    'Looking for a contractor for a perimeter fence, about 60 linear metres, in {province}.',
    'Need an electrician in {city} to check our panel board. Breakers keep tripping.',
    'Planning to install solar at home in {province}. Who can do a site assessment?',
    'Looking for an interior designer for a 36 sqm condo in {city}. Small budget, simple design.',
    'Need a steel gate and window grills made for a new house in {city}.',
    'Who can build a small 4-door apartment in {province}? Lot is 150 sqm.',
  ],
};
const COMMENTS = [
  'Ganda! 👏', 'How long did this take?', 'Interested po. Sent you a request.', 'Nice work, very clean finishing.', 'Available po ako, message sent.',
  'What brand of tiles did you use?', 'Congrats sa team!', 'Pwede po makahingi ng quotation?', 'Galing! Keep it up.', 'Saan po location nito?', 'Following this project 👀', 'Solid! 🔥',
  'Magkano po inabot lahat?', 'Linis ng gawa. 👍', 'Do you accept projects outside the city?', 'Ilang buwan po ang project na ito?', 'Sent you a message po.', 'Great progress!',
  'Ang ganda ng finish.', 'Nice! What paint did you use?', 'Ingat sa site, team!', 'Pa-share po ng floor plan idea.', 'Maganda ang pagkakagawa.', 'Good luck sa project!',
];
const INQUIRIES = [
  'Good day! We are planning to build a 2-storey house on a 150 sqm lot. Can you send us a quotation and your available schedule?',
  'Hi po, magkano po ang estimate for a bathroom renovation (2x3 m)? Thank you.',
  'We need a quotation for a 60 sqm second-floor addition. Plans are ready.',
  'Hello! Are you available next month? We need repairs on our roof and gutters.',
  'Can you visit our site this weekend for an ocular inspection? We are in the city proper.',
];
const PRO_REPLIES = ['Hello po! Thank you for reaching out. Can we schedule a site visit this Saturday at 9 AM?', 'Good day! Yes, we are available. Could you send photos of the area and the lot size?'];
const CLIENT_REPLIES = ['Saturday works. Thank you!', 'Sent the photos to your Messenger po. Thanks!'];

/* ------------------------------------------------------------------ */
/* New demo members                                                    */
/* ------------------------------------------------------------------ */
// 40 professionals + 10 hiring companies + 20 workers + 30 homeowners = 100 members, generated from the pools below.
const MEMBER_COUNTS = { pros: 40, premiumPros: 12, hirers: 10, workers: 20, homeowners: 30 };

/** Province / city pairs, checked against src/data/ph-locations.json before anything is written. */
const LOCATIONS = [
  ['Metro Manila', 'Quezon City'], ['Metro Manila', 'City of Pasig'], ['Metro Manila', 'City of Makati'], ['Metro Manila', 'City of Taguig'], ['Metro Manila', 'City of Manila'], ['Metro Manila', 'City of Parañaque'],
  ['Cebu', 'City of Cebu'], ['Cebu', 'City of Mandaue'], ['Cebu', 'City of Lapu-Lapu'], ['Cebu', 'City of Talisay'],
  ['Davao Del Sur', 'City of Davao'], ['Davao Del Sur', 'City of Davao'], ['Davao Del Sur', 'City of Digos'],
  ['Pampanga', 'City of San Fernando'], ['Pampanga', 'City of Angeles'], ['Laguna', 'City of Santa Rosa'], ['Laguna', 'City of Calamba'], ['Laguna', 'City of San Pedro'],
  ['Cavite', 'City of Dasmariñas'], ['Cavite', 'City of Bacoor'], ['Cavite', 'City of Imus'], ['Batangas', 'Batangas City'], ['Batangas', 'City of Lipa'],
  ['Iloilo', 'City of Iloilo'], ['Bulacan', 'City of Malolos'], ['Bulacan', 'City of Meycauayan'], ['Rizal', 'City of Antipolo'], ['Negros Occidental', 'City of Bacolod'],
  ['Misamis Oriental', 'City of Cagayan De Oro'], ['Benguet', 'City of Baguio'], ['Zamboanga Del Sur', 'City of Zamboanga'], ['South Cotabato', 'City of General Santos'],
  ['Pangasinan', 'City of Dagupan'], ['Albay', 'City of Legazpi'], ['Leyte', 'City of Tacloban'], ['Bohol', 'City of Tagbilaran'], ['Palawan', 'City of Puerto Princesa'],
];

/** Per profession: business-name endings, services, and specializations (the latter must exist in src/lib/professions.ts). */
const TRADE_INFO = {
  'general-contractor': { names: ['Builders', 'Construction', 'Design & Build', 'Construction Services'], services: ['House construction', 'Design & build', 'Renovation'], specs: ['Residential', 'Design & Build', 'Renovation'] },
  architect: { names: ['Architects', 'Design Studio', 'Architecture'], services: ['Architectural plans', '3D perspectives', 'Permit plans'], specs: ['Residential Design', '3D Rendering', 'Permit Plans'] },
  'civil-engineer': { names: ['Engineering', 'Structural Engineers', 'Engineering Services'], services: ['Structural design', 'Estimates (BOQ)', 'Site supervision'], specs: ['Structural Design', 'Estimates (BOQ)', 'Site Supervision'] },
  'electrical-engineer': { names: ['Solar & Electrical', 'Power Solutions', 'Electrical Engineering'], services: ['Solar installation', 'Electrical plans', 'Net metering'], specs: ['Solar PV', 'Electrical Plans'] },
  'mechanical-engineer': { names: ['Mechanical Works', 'HVAC Engineering'], services: ['HVAC design', 'Fire protection', 'Mechanical plans'], specs: ['HVAC', 'Fire Protection'] },
  'sanitary-engineer': { names: ['Plumbing & Sanitary', 'Sanitary Engineering'], services: ['Plumbing plans', 'Septic and drainage', 'Water supply'], specs: ['Plumbing Plans', 'Septic & Drainage'] },
  'interior-designer': { names: ['Interiors', 'Interior Design', 'Design Studio'], services: ['Interior design', 'Modular cabinets', 'Fit-out'], specs: ['Residential Interiors', 'Modular Cabinets'] },
  foreman: { names: ['Construction Team', 'Builders Team'], services: ['Labor contracting', 'Site management', 'House construction'], specs: ['Residential', 'Site Management'] },
  mason: { names: ['Masonry Works', 'Concrete Works'], services: ['CHB laying', 'Plastering', 'Concrete works'], specs: ['CHB Laying', 'Plastering', 'Concrete Works'] },
  carpenter: { names: ['Woodworks', 'Carpentry', 'Cabinet Makers'], services: ['Kitchen cabinets', 'Built-in closets', 'Ceiling works'], specs: ['Cabinetry', 'Finishing Carpentry'] },
  electrician: { names: ['Electrical Works', 'Electrical Services'], services: ['House wiring', 'Panel boards', 'Lighting'], specs: ['House Wiring', 'Panel Boards', 'Lighting'] },
  plumber: { names: ['Plumbing', 'Plumbing Services'], services: ['Leak repair', 'Water lines', 'Septic tanks'], specs: ['Leak Repair', 'Water Lines', 'Drainage'] },
  painter: { names: ['Painting Services', 'Paint & Waterproofing'], services: ['Interior painting', 'Exterior painting', 'Waterproofing'], specs: ['Interior', 'Exterior', 'Waterproofing'] },
  welder: { names: ['Steel Works', 'Metal Fabrication', 'Ironworks'], services: ['Gates and grills', 'Steel trusses', 'Railings'], specs: ['Gates & Grills', 'Steel Trusses', 'Railings'] },
  'tile-setter': { names: ['Tile Works', 'Tile & Stone'], services: ['Floor tiles', 'Wall tiles', 'Countertops'], specs: ['Floor Tiles', 'Wall Tiles'] },
  roofer: { names: ['Roofing', 'Roofing Services'], services: ['Metal roofing', 'Gutters', 'Roof repair'], specs: ['Metal Roofing', 'Gutters', 'Roof Repair'] },
  'glass-aluminum': { names: ['Glass & Aluminum', 'Glassworks'], services: ['Windows and doors', 'Storefronts', 'Shower enclosures'], specs: ['Windows', 'Sliding Doors', 'Shower Enclosures'] },
  'hvac-technician': { names: ['Aircon Services', 'Cooling Solutions'], services: ['Aircon installation', 'Cleaning', 'Repair'], specs: ['Installation', 'Cleaning', 'Repair'] },
  landscaper: { names: ['Landscaping', 'Gardens'], services: ['Garden design', 'Hardscape', 'Maintenance'], specs: ['Garden Design', 'Hardscape'] },
  'heavy-equipment': { names: ['Equipment Rental', 'Earthworks'], services: ['Excavation', 'Hauling', 'Equipment rental'], specs: ['Excavation', 'Hauling', 'Equipment Rental'] },
  supplier: { names: ['Construction Supply', 'Builders Depot', 'Hardware & Supply'], services: ['Cement and aggregates', 'Steel bars', 'Delivery'], specs: ['Aggregates', 'Steel', 'Hardware'] },
};
// General contractors, architects and engineers appear more often than the single trades.
const PRO_TRADES = [...Object.keys(TRADE_INFO), 'general-contractor', 'general-contractor', 'general-contractor', 'architect', 'civil-engineer', 'interior-designer', 'electrician', 'plumber', 'painter', 'welder', 'carpenter', 'roofer', 'tile-setter', 'mason', 'glass-aluminum', 'hvac-technician', 'landscaper', 'electrical-engineer', 'foreman'];
const WORKER_TRADES = {
  mason: 'Mason with {n} years experience in residential projects. CHB laying, plastering and tiles.',
  welder: 'SMAW NC II certified welder, {n} years. Gates, grills, trusses and staircases.',
  carpenter: 'Finishing carpenter, {n} years. Cabinets, ceilings, doors and built-ins. Own tools.',
  electrician: 'Electrician with {n} years experience, available for house wiring and panel installation.',
  plumber: 'Plumber, {n} years. Water lines, fixtures, leak repair and drainage.',
  painter: 'Painter with {n} years experience. Interior, exterior and waterproofing. Own equipment.',
  'tile-setter': 'Tile setter, {n} years. Floor and wall tiles, including large-format.',
  roofer: 'Roofer with {n} years experience. Metal roofing, gutters and roof repair.',
  'hvac-technician': 'Aircon technician, {n} years. Installation, cleaning and repair of split and window units.',
  foreman: 'Foreman with {n} years in residential and small commercial projects.',
  'heavy-equipment': 'Backhoe and loader operator, {n} years, TESDA NC II.',
};
const BRAND_WORDS = [
  'Dakila', 'Haligi', 'Sinag', 'Bayanihan', 'Matatag', 'Kalasag', 'Bantayog', 'Lakan', 'Amihan', 'Habagat', 'Silangan', 'Tala', 'Bituin', 'Luntian', 'Pagasa', 'Agila', 'Malaya', 'Likha', 'Yaman', 'Dangal',
  'Giting', 'Kislap', 'Liwanag', 'Punla', 'Sandigan', 'Pundasyon', 'Tanglaw', 'Hiraya', 'Kawayan', 'Narra', 'Molave', 'Tahanan', 'Balay', 'Bukang-Liwayway', 'Kanlungan', 'Bahaghari', 'Marilag', 'Masigasig', 'Tindig', 'Sulong',
  'Hinirang', 'Dalisay', 'Buklod', 'Pamana', 'Layag', 'Tuktok', 'Batong-Buhay', 'Silungan', 'Mabini Street', 'Katipunan', 'Perlas', 'Sampaguita', 'Kapitbahay', 'Ginto', 'Alon', 'Bundok',
];
const HIRER_ENDINGS = ['Construction Corp.', 'Builders Inc.', 'Development Corp.', 'Homes Inc.', 'Realty & Construction', 'Property Builders'];
const HIRER_BIOS = [
  'Mid-rise and commercial builder. We regularly hire skilled workers for projects around {province}.',
  'Housing developer in {city} hiring masons, carpenters and electricians for our subdivisions.',
  'General contractor for warehouses and commercial buildings. Always looking for good foremen and steelmen.',
  'We build townhouses and low-rise apartments in {province} and hire project-based crews all year.',
];
const PRO_BIOS = [
  '{name} — trusted {service} and more in {city}, {province}. Free ocular inspection and clear quotations.',
  '{name} serves homeowners and businesses around {city}. {Service}, done on schedule and within budget.',
  'Family-run team based in {city}, {province}. We specialise in {service} and stand by our workmanship.',
  '{Service} for homes and small businesses in {province}. Message us for a free site visit and quotation.',
  'Licensed and experienced team in {city}. From {service} to full turnover — honest pricing, no hidden charges.',
];
const FIRST_NAMES = [
  'Ramon', 'Joel', 'Arnel', 'Rodel', 'Lia', 'Carlo', 'Grace', 'Mark', 'Ana', 'Paolo', 'Joy', 'Ben', 'Maricel', 'Jun', 'Liza', 'Noel', 'Rhea', 'Dennis', 'Cristina', 'Jerome', 'Aileen', 'Ronald', 'Sheila', 'Edgar', 'Rowena',
  'Allan', 'Jocelyn', 'Reynaldo', 'Marites', 'Jayson', 'Lorna', 'Erwin', 'Divina', 'Nestor', 'Katrina', 'Rommel', 'Imelda', 'Gilbert', 'Analyn', 'Vincent', 'Teresita', 'Ariel', 'Janet', 'Rolando', 'Michelle',
  'Efren', 'Rosalie', 'Danilo', 'Camille', 'Wilfredo', 'Hazel', 'Jomar', 'Bernadette', 'Ricky', 'Charmaine',
];
const LAST_NAMES = [
  'Villanueva', 'Bautista', 'Garcia', 'Mendoza', 'Cruz', 'Reyes', 'Tan', 'Aquino', 'Lopez', 'Ramos', 'Santiago', 'Castillo', 'Dela Cruz', 'Santos', 'Flores', 'Gonzales', 'Torres', 'Rivera', 'Navarro', 'Domingo',
  'Salazar', 'Mercado', 'Pascual', 'Aguilar', 'Valdez', 'Soriano', 'Marquez', 'Lim', 'Francisco', 'Hernandez', 'Manalo', 'Ocampo', 'De Guzman', 'Dizon', 'Magno', 'Abad', 'Javier', 'Sison', 'Cabrera', 'Tolentino',
];
const HOMEOWNER_BIOS = [
  'Planning our first house in {city}.', 'Renovating our family home in {city}.', 'Condo owner looking for good interior and repair people.', 'Building a small rental property.',
  'Second-floor addition planned for next year.', 'Looking for a reliable team for our farmhouse.', 'New homeowner, lots of small projects ahead!', 'Building a beach house.',
  'OFW planning a house for my parents in {province}.', 'Fixing up an old family house, one room at a time.', 'Looking for a contractor for our dream home in {city}.', 'Just bought a lot in {province}. Collecting ideas and quotations.',
  'Small business owner renovating our shop.', 'Need trusted people for repairs around the house.', 'Planning a kitchen and bathroom renovation.',
];

const slug = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/* ------------------------------------------------------------------ */
/* Main                                                                */
/* ------------------------------------------------------------------ */
let proxyOptions = { configPath: 'wrangler.jsonc', persist: true };
if (PROD) {
  // Same database and bucket as the "production" environment in wrangler.jsonc, reached remotely.
  const text = readFileSync('wrangler.jsonc', 'utf8');
  const databaseId = text.slice(text.indexOf('"production"')).match(/"database_id":\s*"([0-9a-f-]{36})"/)?.[1];
  if (!databaseId) throw new Error('No production database_id in wrangler.jsonc');
  mkdirSync('.wrangler', { recursive: true });
  writeFileSync('.wrangler/seed-production.json', JSON.stringify({
    name: 'tibay-seed', compatibility_date: '2026-11-01',
    d1_databases: [{ binding: 'DB', database_name: 'tibay', database_id: databaseId, remote: true }],
    r2_buckets: [{ binding: 'BUCKET', bucket_name: 'tibay-media', remote: true }],
  }));
  proxyOptions = { configPath: '.wrangler/seed-production.json', persist: false };
  console.log('PRODUCTION mode: writing to the deployed database and bucket.');
}
const { env, dispose } = await getPlatformProxy(proxyOptions);
const DB = env.DB;
const all = async (sql, ...params) => (await DB.prepare(sql).bind(...params).all()).results;

async function flush() {
  for (let i = 0; i < statements.length; i += 50) await DB.batch(statements.slice(i, i + 50).map(([sql, params]) => DB.prepare(sql).bind(...params)));
  statements.length = 0;
}

async function removeDemo() {
  const tables = ['reviews', 'notifications', 'post_comments', 'post_photos', 'posts', 'inquiry_messages', 'inquiries', 'project_updates', 'project_photos', 'projects', 'subscriptions'];
  for (const t of tables) run(`DELETE FROM ${t} WHERE id LIKE 'demo\\_%' ESCAPE '\\'`);
  run(`DELETE FROM user WHERE id LIKE 'demo\\_%' ESCAPE '\\'`); // cascades to their profiles, posts, hearts, reviews…
  for (const col of ['avatar_key', 'cover_key', 'logo_key']) run(`UPDATE profiles SET ${col} = NULL WHERE ${col} LIKE ?`, `%/${KEY_MARK}%`);
  await flush();
  let removed = 0;
  let cursorToken;
  do {
    const list = await env.BUCKET.list({ cursor: cursorToken, limit: 1000 });
    const keys = list.objects.map((o) => o.key).filter((k) => k.includes(`/${KEY_MARK}`));
    if (keys.length) await env.BUCKET.delete(keys);
    removed += keys.length;
    cursorToken = list.truncated ? list.cursor : undefined;
  } while (cursorToken);
  return removed;
}

try {
  const removedImages = await removeDemo();
  if (REMOVE) {
    console.log(`Removed all demo data (${removedImages} images).`);
    process.exit(0);
  }

  console.log('Downloading demo photos (first run only)…');
  await ensureImages();

  const passwordHash = hashPassword(PROD ? randomBytes(32).toString('hex') : DEV_PASSWORD); // production: nobody knows it
  const usedNames = new Set();
  const members = []; // { userId, profileId, name, intent, province, city, professions, premium, username }

  function addMember({ name, intent, province, city, profession, bio, services = [], specs = [], premium = false, logoSet = 'logo', daysAgo }) {
    let base = slug(name).slice(0, 30).replace(/-$/, '');
    for (let n = 2; usedNames.has(base); n++) base = `${slug(name).slice(0, 27).replace(/-$/, '')}-${n}`;
    usedNames.add(base);
    const userId = `demo_u_${base.replace(/-/g, '_')}`;
    const profileId = `demo_p_${base.replace(/-/g, '_')}`;
    const username = base;
    const created = now - daysAgo * DAY;
    insert('user', { id: userId, name, email: `${base}@demo.tibay.test`, email_verified: 1, role: 'user', banned: 0, two_factor_enabled: 0, created_at: created, updated_at: created });
    insert('account', { id: `demo_a_${base.replace(/-/g, '_')}`, account_id: userId, provider_id: 'credential', user_id: userId, password: passwordHash, created_at: created, updated_at: created });
    const avatar = intent === 'seeking_contractor' ? null : image('avatar', userId, logoSet);
    const cover = intent === 'seeking_contractor' ? null : image('cover', userId, 'cover');
    insert('profiles', {
      id: profileId, user_id: userId, username, business_name: name, bio, services: JSON.stringify(services), years_experience: intent === 'seeking_contractor' ? null : between(3, 20), province, city,
      service_areas: JSON.stringify([province]), phone: PROD ? '' : `0917 ${between(100, 999)} ${between(1000, 9999)}`, // never publish made-up numbers: they may belong to someone contact_email: '', facebook_url: '', messenger_url: '',
      avatar_key: avatar?.key ?? null, cover_key: cover?.key ?? null, intent, is_published: 1, status: 'active', created_at: created, updated_at: created,
    });
    if (profession) insert('profile_professions', { profile_id: profileId, profession });
    for (const s of specs) insert('profile_specializations', { profile_id: profileId, specialization: s });
    if (premium) insert('subscriptions', { id: `demo_s_${base.replace(/-/g, '_')}`, user_id: userId, interval: 'monthly', status: 'active', price_amount: 0, current_period_start: now - 5 * DAY, current_period_end: now + 25 * DAY, cancel_at_period_end: 0, created_at: now - 5 * DAY, updated_at: now - 5 * DAY });
    const member = { userId, profileId, name, intent, province, city, professions: profession ? [profession] : [], premium, username, demo: true };
    members.push(member);
    return member;
  }

  // Refuse to write a location the site does not know: the directory filters would never find it.
  const knownLocations = JSON.parse(readFileSync(new URL('../src/data/ph-locations.json', import.meta.url), 'utf8'));
  for (const [province, city] of LOCATIONS) if (!knownLocations[province]?.includes(city)) throw new Error(`Unknown location in LOCATIONS: ${city}, ${province}`);

  const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, key) => values[key] ?? '');
  const shortCity = (city) => city.replace(/^City of /, '').replace(/ City$/, '');
  const brands = shuffle(BRAND_WORDS);
  const people = shuffle(FIRST_NAMES.flatMap((first) => LAST_NAMES.map((last) => `${first} ${last}`)));
  const places = () => shuffle(LOCATIONS);
  let placeQueue = [];
  const nextPlace = () => {
    if (!placeQueue.length) placeQueue = places();
    const [province, city] = placeQueue.pop();
    return { province, city };
  };

  const proTrades = shuffle(PRO_TRADES).slice(0, MEMBER_COUNTS.pros);
  proTrades.forEach((profession, i) => {
    const info = TRADE_INFO[profession];
    const place = nextPlace();
    const name = `${brands.pop()} ${pick(info.names)}`;
    const service = info.services[0].toLowerCase();
    addMember({
      name, profession, ...place, intent: 'seeking_clients', premium: i < MEMBER_COUNTS.premiumPros, services: info.services, specs: info.specs.slice(0, between(1, info.specs.length)),
      bio: fill(pick(PRO_BIOS), { name, service, Service: info.services[0], city: shortCity(place.city), province: place.province }),
      daysAgo: between(20, 240),
    });
  });
  for (let i = 0; i < MEMBER_COUNTS.hirers; i++) {
    const place = nextPlace();
    addMember({ name: `${brands.pop()} ${pick(HIRER_ENDINGS)}`, profession: 'general-contractor', ...place, intent: 'hiring', bio: fill(pick(HIRER_BIOS), { city: shortCity(place.city), province: place.province }), daysAgo: between(30, 240) });
  }
  const workerTrades = Object.keys(WORKER_TRADES);
  for (let i = 0; i < MEMBER_COUNTS.workers; i++) {
    const profession = workerTrades[i % workerTrades.length];
    addMember({ name: people.pop(), profession, ...nextPlace(), intent: 'seeking_work', services: [], bio: fill(WORKER_TRADES[profession], { n: between(4, 18) }), daysAgo: between(3, 120) });
  }
  for (let i = 0; i < MEMBER_COUNTS.homeowners; i++) {
    const place = nextPlace();
    addMember({ name: people.pop(), ...place, intent: 'seeking_contractor', bio: fill(pick(HOMEOWNER_BIOS), { city: shortCity(place.city), province: place.province }), daysAgo: between(2, 90) });
  }

  // Existing profiles (from `pnpm db:seed` and your own accounts).
  const existing = PROD ? [] : await all(`
    SELECT p.id, p.user_id AS userId, p.username, p.business_name AS name, p.intent, p.province, p.city, p.avatar_key AS avatarKey, p.cover_key AS coverKey,
           (SELECT group_concat(profession) FROM profile_professions pp WHERE pp.profile_id = p.id) AS professions,
           EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id = p.user_id AND s.status = 'active' AND s.current_period_end > ?) AS premium
    FROM profiles p WHERE p.id NOT LIKE 'demo\\_%' ESCAPE '\\'`, now);
  for (const p of existing) {
    const professions = (p.professions ?? '').split(',').filter(Boolean);
    const set = TRADE_SET[professions[0]]?.[0] ?? 'construction';
    if (!p.avatarKey) {
      const img = image('avatar', p.userId, 'logo');
      if (img) run('UPDATE profiles SET avatar_key = ? WHERE id = ?', img.key, p.id);
    }
    if (!p.coverKey && p.intent !== 'seeking_contractor') {
      const img = image('cover', p.userId, 'cover');
      if (img) run('UPDATE profiles SET cover_key = ? WHERE id = ?', img.key, p.id);
    }
    members.push({ userId: p.userId, profileId: p.id, name: p.name, intent: p.intent, province: p.province, city: p.city, professions, premium: !!p.premium, username: p.username, demo: false, set, seeded: p.userId.startsWith('seed_') });
  }

  /* ---------------- Projects, photos and timelines ---------------- */
  const pros = members.filter((m) => m.intent === 'seeking_clients' || m.intent === 'hiring');
  const projectsByProfile = new Map();
  const existingProjects = await all(`SELECT pr.id, pr.profile_id AS profileId, pr.title, (SELECT COUNT(*) FROM project_photos ph WHERE ph.project_id = pr.id) AS photos FROM projects pr ORDER BY pr.created_at`);

  function addPhotos(projectId, member, set, count) {
    const photos = [];
    for (let i = 0; i < count; i++) {
      const img = image('project', member.userId, i % 3 === 2 ? (TRADE_SET[member.professions[0]]?.[1] ?? set) : set);
      if (!img) break;
      const id = demoId('ph');
      insert('project_photos', { id, project_id: projectId, profile_id: member.profileId, key: img.key, size_bytes: img.size, sort_order: i, created_at: now });
      photos.push(id);
    }
    return photos;
  }

  function addTimeline(projectId, member, startMsAgo, photos, count) {
    for (let i = 0; i < count; i++) {
      const [title, body] = UPDATES[i];
      insert('project_updates', { id: demoId('upd'), project_id: projectId, profile_id: member.profileId, date: day(startMsAgo - i * 12 * DAY), title, body, photo_id: photos[i] ?? null, created_at: now, updated_at: now });
    }
  }

  for (const member of pros) {
    const set = member.set ?? TRADE_SET[member.professions[0]]?.[0] ?? 'construction';
    const templates = shuffle(PROJECTS[set] ?? PROJECTS.construction);
    const photoCount = member.premium ? 4 : 2;
    const mine = existingProjects.filter((p) => p.profileId === member.profileId);

    if (member.seeded) {
      // Earlier seed data: give its projects real titles, a status, dates and photos.
      mine.forEach((p, i) => {
        const [title, description] = p.title === 'Recent project' || p.title === 'Two-storey residence' ? templates[i % templates.length] : [p.title, null];
        const ongoing = i === 0 && rand() < 0.5;
        const start = (ongoing ? between(40, 90) : between(200, 700)) * DAY;
        run(
          `UPDATE projects SET title = ?, description = COALESCE(?, description), location = ?, status = ?, start_date = ?, end_date = ?, year = ? WHERE id = ?`,
          title, description, `${member.city}, ${member.province}`, ongoing ? 'ongoing' : 'completed', day(start), ongoing ? null : day(start - between(60, 150) * DAY), Number(day(start).slice(0, 4)), p.id,
        );
        if (!p.photos) {
          const photos = addPhotos(p.id, member, set, photoCount);
          if (ongoing) addTimeline(p.id, member, start, photos, 4);
        }
      });
    }
    // Add projects to profiles that have none (yours included) and top up the earlier seed profiles.
    const wanted = member.demo ? 2 : member.premium ? 4 : 2; // 50 sample owners x 2 = 100 projects
    const add = member.seeded || member.demo ? Math.max(0, wanted - mine.length) : mine.length === 0 ? wanted : 0;
    const list = [];
    for (let i = 0; i < add; i++) {
      const [title, description] = templates[(i + mine.length) % templates.length];
      const ongoing = i === 0 && rand() < 0.6;
      const start = (ongoing ? between(30, 80) : between(150, 900)) * DAY;
      const id = demoId('prj');
      insert('projects', {
        id, profile_id: member.profileId, title, description, location: `${member.city}, ${member.province}`, year: Number(day(start).slice(0, 4)), status: ongoing ? 'ongoing' : 'completed',
        start_date: day(start), end_date: ongoing ? null : day(start - between(60, 150) * DAY), created_at: now - start, updated_at: now - start,
      });
      const photos = addPhotos(id, member, set, photoCount);
      if (ongoing) addTimeline(id, member, start, photos, between(3, 5));
      list.push({ id, title });
    }
    projectsByProfile.set(member.profileId, [...mine.map((p) => ({ id: p.id, title: p.title })), ...list]);
  }

  /* ---------------- Requests (inbox + private conversations) ---------------- */
  const homeowners = members.filter((m) => m.intent === 'seeking_contractor');
  const professionals = members.filter((m) => m.intent === 'seeking_clients');
  const contacted = new Set(); // `${proProfileId}|${userId}`
  for (const pro of PROD ? [] : professionals) {
    const senders = shuffle(homeowners).slice(0, pro.demo || pro.seeded ? between(1, 2) : 3);
    senders.forEach((client, i) => {
      const id = demoId('inq');
      const created = now - between(1, 20) * DAY - between(0, 20) * 3600_000;
      const conversation = i === 0;
      insert('inquiries', {
        id, profile_id: pro.profileId, name: client.name, contact: `${slug(client.name)}@demo.tibay.test`, message: pick(INQUIRIES), status: conversation ? 'new' : pick(['new', 'read']), email_sent: 1,
        thread_token: randomBytes(32).toString('base64url'), sender_user_id: client.userId, last_message_at: conversation ? created + 2 * 3600_000 : created, client_read_at: conversation ? created + 2 * 3600_000 : null, created_at: created,
      });
      if (conversation) {
        insert('inquiry_messages', { id: demoId('msg'), inquiry_id: id, sender: 'pro', body: pick(PRO_REPLIES), created_at: created + 3600_000 });
        insert('inquiry_messages', { id: demoId('msg'), inquiry_id: id, sender: 'client', body: pick(CLIENT_REPLIES), created_at: created + 2 * 3600_000 });
      }
      contacted.add(`${pro.profileId}|${client.userId}`);
    });
  }

  /* ---------------- Reviews ---------------- */
  // Sample reviews are written on the deployed site too (the owner's decision). Homeowners review first, then other
  // members; one profile never shows the same text twice. On the deployed site none is marked "verified".
  const reviewers = members.filter((m) => m.demo);
  for (const pro of professionals) {
    const others = reviewers.filter((r) => r.userId !== pro.userId);
    const pool = [...shuffle(others.filter((r) => r.intent === 'seeking_contractor')), ...shuffle(others.filter((r) => r.intent !== 'seeking_contractor'))];
    const n = pro.premium ? between(9, 22) : between(4, 13);
    const texts = { 5: shuffle(REVIEW_TEXT[5]), 4: shuffle(REVIEW_TEXT[4]), 3: shuffle(REVIEW_TEXT[3]) };
    pool.slice(0, n).forEach((author) => {
      const r = rand();
      let rating = r < 0.62 ? 5 : r < 0.92 ? 4 : 3;
      if (!texts[rating].length) rating = texts[5].length ? 5 : texts[4].length ? 4 : 3;
      if (!texts[rating].length) return;
      const created = now - between(2, 150) * DAY;
      insert('reviews', {
        id: demoId('rev'), profile_id: pro.profileId, author_user_id: author.userId, rating, body: texts[rating].pop(), verified: !PROD && (contacted.has(`${pro.profileId}|${author.userId}`) || rand() < 0.3) ? 1 : 0,
        owner_reply: pro.demo && rand() < 0.45 ? pick(OWNER_REPLIES) : null, owner_reply_at: null, status: 'active', created_at: created, updated_at: created,
      });
    });
  }
  run(`UPDATE reviews SET owner_reply_at = created_at + 86400000 WHERE owner_reply IS NOT NULL AND id LIKE 'demo\\_%' ESCAPE '\\'`);

  /* ---------------- Community posts, hearts, comments ---------------- */
  const POST_COUNT = 100;
  const authors = members.filter((m) => m.demo || m.seeded);
  const kindFor = { seeking_clients: ['update', 'showcase', 'showcase', 'hiring'], seeking_work: ['looking_for_work'], hiring: ['hiring', 'update'], seeking_contractor: ['looking_for_contractor'] };
  const posts = [];
  for (let i = 0; i < POST_COUNT; i++) {
    const author = i < 4 ? authors.filter((a) => a.premium && a.intent === 'seeking_clients')[i % 3] ?? pick(authors) : pick(authors);
    const kind = pick(kindFor[author.intent]);
    const created = i < 4 ? now - between(1, 40) * 3600_000 : now - between(1, 60) * DAY - between(0, 23) * 3600_000;
    const project = kind === 'showcase' ? pick(projectsByProfile.get(author.profileId) ?? [null]) : null;
    const body = pick(POSTS[kind]).replace('{city}', author.city.replace('City of ', '')).replace('{province}', author.province);
    const id = demoId('post');
    posts.push({ id, author, created });
    insert('posts', { id, profile_id: author.profileId, kind, body, project_id: project?.id ?? null, province: author.province, city: author.city, heart_count: 0, comment_count: 0, status: 'active', created_at: created, updated_at: created });
    const photoSet = { update: author.set ?? TRADE_SET[author.professions[0]]?.[0] ?? 'construction', showcase: author.set ?? TRADE_SET[author.professions[0]]?.[0] ?? 'house', hiring: 'construction', looking_for_work: TRADE_SET[author.professions[0]]?.[0] ?? 'construction', looking_for_contractor: 'house' }[kind];
    const photoCount = kind === 'showcase' ? between(2, 4) : kind === 'update' ? between(1, 2) : rand() < 0.3 ? 1 : 0;
    for (let p = 0; p < photoCount; p++) {
      const img = image('post', author.userId, photoSet);
      if (img) insert('post_photos', { id: demoId('pph'), post_id: id, profile_id: author.profileId, key: img.key, size_bytes: img.size, sort_order: p, created_at: created });
    }
    const fans = shuffle(members.filter((m) => m.demo && m.userId !== author.userId)).slice(0, between(0, 14));
    for (const fan of fans) insert('post_hearts', { post_id: id, user_id: fan.userId, created_at: created + between(1, 48) * 3600_000 }, 'INSERT OR IGNORE');
    const commenters = shuffle(members.filter((m) => m.demo && m.userId !== author.userId)).slice(0, between(0, 4));
    commenters.forEach((c, k) => insert('post_comments', { id: demoId('cmt'), post_id: id, profile_id: c.profileId, body: pick(COMMENTS), status: 'active', created_at: created + (k + 1) * between(1, 6) * 3600_000 }));
  }
  run(`UPDATE posts SET heart_count = (SELECT COUNT(*) FROM post_hearts h WHERE h.post_id = posts.id), comment_count = (SELECT COUNT(*) FROM post_comments c WHERE c.post_id = posts.id AND c.status = 'active') WHERE id LIKE 'demo\\_%' ESCAPE '\\'`);

  /* ---------------- Write everything ---------------- */
  console.log(`Uploading ${uploads.length} images to the ${PROD ? 'production' : 'local'} bucket…`);
  for (let i = 0; i < uploads.length; i += 10) await Promise.all(uploads.slice(i, i + 10).map(([key, bytes]) => env.BUCKET.put(key, bytes, { httpMetadata: { contentType: 'image/jpeg' } })));
  const count = statements.length;
  await flush();

  const totals = (await all(`SELECT (SELECT COUNT(*) FROM user WHERE id LIKE 'demo\\_%' ESCAPE '\\') AS members, (SELECT COUNT(*) FROM projects) AS projects, (SELECT COUNT(*) FROM project_photos) AS photos,
    (SELECT COUNT(*) FROM posts) AS posts, (SELECT COUNT(*) FROM reviews) AS reviews, (SELECT COUNT(*) FROM inquiries) AS requests`))[0];
  console.log(`\nDemo data ready (${count} rows written).`);
  console.log(`  ${uploads.length} images uploaded, ${new Set(uploads.map(([, bytes]) => bytes)).size} different files; project/post photos used more than once: ${repeats.work}; avatars/covers reused: ${repeats.other}`);
  console.log(`  ${totals.members} demo members · ${totals.projects} projects · ${totals.photos} project photos · ${totals.posts} posts · ${totals.reviews} reviews · ${totals.requests} requests`);
  if (!PROD) console.log(`  Demo logins use the password "${DEV_PASSWORD}", e.g. lia-cruz@demo.tibay.test (homeowner), dakila-design-build@demo.tibay.test (Premium contractor).`);
  console.log(`  Remove it all with: ${PROD ? 'node scripts/seed-demo.mjs --production --remove' : 'pnpm db:seed:demo --remove'}`);
} finally {
  await dispose();
}
