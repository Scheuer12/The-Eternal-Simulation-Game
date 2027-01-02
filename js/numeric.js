import Decimal from "break_eternity.js";
import { isPtBr, t, translateCopy } from "./i18n.js";

export const BigNum = Decimal;
if (typeof globalThis !== "undefined") {
  globalThis.__TES_NUMERIC__ = { big, BigNum: Decimal };
}

export function big(value = 0) {
  if (value instanceof Decimal) return value;
  if (value === null || value === undefined || value === "") {
    return new Decimal(0);
  }

  try {
    const parsed = new Decimal(value);
    return parsed.isFinite() ? parsed : new Decimal(0);
  } catch {
    return new Decimal(0);
  }
}

export function isValidBig(value, { positive = false } = {}) {
  if (value === null || value === undefined || value === "") return false;
  try {
    const parsed = new Decimal(value);
    return (
      parsed.isFinite() &&
      (positive ? parsed.gt(0) : parsed.gte(0))
    );
  } catch {
    return false;
  }
}

export function bigMax(left, right) {
  const a = big(left);
  const b = big(right);
  return a.gte(b) ? a : b;
}

export function bigMin(left, right) {
  const a = big(left);
  const b = big(right);
  return a.lte(b) ? a : b;
}

export function bigClamp(value, minimum, maximum) {
  return bigMax(minimum, bigMin(value, maximum));
}

export function bigFloor(value) {
  const d = big(value);
  if (d.layer === 0 && d.mag < 1e15) {
    const r = Math.round(d.toNumber());
    if (Math.abs(d.toNumber() - r) < 1e-11) return big(r);
  }
  return d.floor();
}

export function bigCeil(value) {
  const d = big(value);
  if (d.layer === 0 && d.mag < 1e15) {
    const r = Math.round(d.toNumber());
    if (Math.abs(d.toNumber() - r) < 1e-11) return big(r);
  }
  return d.ceil();
}

export function bigRound(value) {
  const d = big(value);
  return d.round();
}

export function bigFloorDiv(numerator, denominator) {
  const num = big(numerator);
  const den = big(denominator);
  if (den.eq(0)) return big(0);
  return bigFloor(num.div(den));
}

export function bigPow(base, exponent) {
  return big(base).pow(exponent);
}

export function bigLog10(value) {
  return big(value).log10();
}

export function bigLn(value) {
  return big(value).ln();
}

export function bigExp(value) {
  return big(value).exp();
}

export function toFiniteNumber(value, fallback = 0) {
  const result = big(value).toNumber();
  return Number.isFinite(result) ? result : fallback;
}

export function serializeBig(value) {
  return big(value).toString();
}

export const NOTATION_MODES = {
  ENGINEERING: "engineering",
  ENGINEERING_NUM: "engineering_num",
  ALPHA: "alpha",
};

let currentNotation = "engineering_num";

export function setGlobalNotation(notation) {
  if (["engineering", "engineering_num", "alpha"].includes(notation)) {
    currentNotation = notation;
  }
}

export function getGlobalNotation() {
  return currentNotation;
}

if (typeof globalThis !== "undefined") {
  globalThis.__TES_NUMERIC__ = {
    big,
    BigNum: Decimal,
    formatInteger,
    formatNumber,
    formatEnergy,
    formatRate,
    formatDuration,
    formatStudyDuration,
    formatEngineering,
    getEnergyEquivalenceText,
    setGlobalNotation,
    getGlobalNotation,
  };
}

const SI_PREFIXES = {
  "-24": "y",
  "-21": "z",
  "-18": "a",
  "-15": "f",
  "-12": "p",
  "-9": "n",
  "-6": "u",
  "-3": "m",
  "0": "",
  "3": "K",
  "6": "M",
  "9": "G",
  "12": "T",
  "15": "P",
  "18": "E",
  "21": "Z",
  "24": "Y",
};

export function getAlphaSubUnit(k) {
  if (k <= 0) return "";
  let s = "";
  let n = k;
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(97 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

export function getAlphaSuperUnit(k) {
  if (k <= 0) return "";
  let s = "";
  let n = k;
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function trimFixed(value, digits = 3) {
  return Number(value.toFixed(digits)).toString();
}

function formatExponent(exponent) {
  const absolute = Math.abs(exponent);
  if (absolute < 1e9) return Math.trunc(exponent).toString();

  const group = Math.floor(Math.log10(absolute) / 3) * 3;
  const mantissa = exponent / 10 ** group;
  return `${trimFixed(mantissa)}e${group}`;
}

export function formatEngineering(value, suffix = "", notation = currentNotation, fixedDecimals = null) {
  const amount = big(value);
  if (!amount.isFinite()) return "SIGNAL ERROR";
  if (amount.eq(0)) return `0${suffix}`;

  const sign = amount.lt(0) ? "-" : "";
  const absolute = amount.abs();

  if (absolute.gte(1) && absolute.lte(999)) {
    const native = absolute.toNumber();
    const digits = native < 10 ? 3 : native < 100 ? 2 : 1;
    return `${sign}${fixedDecimals != null ? native.toFixed(fixedDecimals) : trimFixed(native, digits)}${suffix}`;
  }

  const logarithm = absolute.log10();
  if (logarithm.layer > 0 || Math.abs(logarithm.toNumber()) > 1e15) {
    return `${sign}e${formatEngineering(logarithm, "", notation, fixedDecimals)}${suffix}`;
  }

  if (Math.abs(logarithm.toNumber()) >= 1e9) {
    return `${sign}e${formatExponent(logarithm.toNumber())}${suffix}`;
  }

  let exponent = Math.floor(logarithm.toNumber() / 3) * 3;
  let mantissa = absolute.div(Decimal.pow(10, exponent)).toNumber();
  const roundDigits = fixedDecimals != null ? fixedDecimals : 3;
  if (Number(mantissa.toFixed(roundDigits)) >= 1000) {
    mantissa /= 1000;
    exponent += 3;
  }
  const mantissaStr = fixedDecimals != null ? mantissa.toFixed(fixedDecimals) : trimFixed(mantissa);

  if (notation === "alpha") {
    if (exponent === 0) return `${sign}${mantissaStr}${suffix}`;
    if (exponent < 0) {
      const letter = getAlphaSubUnit(-exponent / 3);
      return `${sign}${mantissaStr} ${letter}${suffix}`;
    }
    const letter = getAlphaSuperUnit(exponent / 3);
    return `${sign}${mantissaStr} ${letter}${suffix}`;
  }

  if (notation === "engineering") {
    if (exponent === 0) return `${sign}${mantissaStr}${suffix}`;
    const prefix = SI_PREFIXES[String(exponent)];
    if (prefix !== undefined) {
      return `${sign}${mantissaStr} ${prefix}${suffix}`;
    }
  }

  return `${sign}${mantissaStr}e${formatExponent(exponent)}${suffix}`;
}

export function formatEnergy(value, precision = 2, notation = currentNotation) {
  const d = big(value);
  if (!d.isFinite()) return "SIGNAL ERROR";
  if (d.eq(0)) {
    if (notation === "alpha") return `0.${"0".repeat(precision)} dJ`;
    if (notation === "engineering_num") return `0.${"0".repeat(precision)}e-12 J`;
    return `0.${"0".repeat(precision)} pJ`;
  }

  const sign = d.lt(0) ? "-" : "";
  const absolute = d.abs();

  const log10 = absolute.log10();
  if (log10.layer > 0 || Math.abs(log10.toNumber()) > 1e15) {
    return `${sign}e${formatEngineering(log10, "", notation)} J`;
  }

  const logNum = log10.toNumber();
  let exponent = Math.floor(logNum / 3) * 3;
  let mantissa = absolute.div(Decimal.pow(10, exponent)).toNumber();
  if (Number(mantissa.toFixed(precision)) >= 1000) {
    mantissa /= 1000;
    exponent += 3;
  }
  const mantissaStr = mantissa.toFixed(precision);

  if (notation === "engineering_num") {
    if (exponent === 0) {
      return `${sign}${mantissaStr} J`;
    }
    return `${sign}${mantissaStr}e${exponent} J`;
  }

  if (notation === "alpha") {
    if (exponent === 0) {
      return `${sign}${mantissaStr} J`;
    }
    if (exponent < 0) {
      const k = Math.abs(exponent) / 3;
      const letter = getAlphaSubUnit(k);
      return `${sign}${mantissaStr} ${letter}J`;
    }
    const k = exponent / 3;
    const letter = getAlphaSuperUnit(k);
    return `${sign}${mantissaStr} ${letter}J`;
  }

  // Default: "engineering" (m, u, n, p, K, M, G, T)
  if (exponent === 0) {
    return `${sign}${mantissaStr} J`;
  }
  const prefix = SI_PREFIXES[String(exponent)];
  if (prefix !== undefined) {
    return `${sign}${mantissaStr} ${prefix}J`;
  }

  return `${sign}${mantissaStr}e${formatExponent(exponent)} J`;
}

export function formatRate(value, precision = 2, notation = currentNotation) {
  const d = big(value);
  const prefix = d.gte(0) ? "+" : "";
  return `${prefix}${formatEnergy(d, precision, notation)}/s`;
}

export function formatInteger(value, notation = currentNotation, fixedDecimals = null) {
  const d = big(value);
  if (!d.isFinite()) return "SIGNAL ERROR";
  if (d.abs().lte(99999)) {
    return Math.trunc(d.toNumber()).toLocaleString("en-US");
  }
  return formatEngineering(d, "", notation, fixedDecimals);
}

export function formatNumber(value, decimals = 1, notation = currentNotation) {
  const d = big(value);
  if (!d.isFinite()) return "SIGNAL ERROR";
  const dec =
    typeof decimals === "object" && decimals !== null
      ? (decimals.maxDecimals ?? decimals.maximumFractionDigits ?? decimals.decimals ?? 1)
      : (typeof decimals === "number" ? decimals : Number(decimals) || 0);
  const clampedDec = Math.max(0, Math.min(20, Math.floor(dec)));
  if (d.abs().lte(99999)) {
    return d.toNumber().toLocaleString("en-US", {
      minimumFractionDigits: clampedDec,
      maximumFractionDigits: clampedDec,
    });
  }
  return formatEngineering(d, "", notation);
}

export function formatDuration(seconds) {
  const s = Math.max(0, Number(seconds ?? 0));
  if (s < 60) return `${s.toFixed(1)}s`;
  if (s < 3600) {
    const mins = Math.floor(s / 60);
    const secs = Math.floor(s % 60);
    return `${mins}m ${secs}s`;
  }
  const hours = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  return `${hours}h ${mins}m`;
}

export function formatStudyDuration(seconds, notation = currentNotation) {
  const s = Math.max(0, Number(seconds ?? 0));
  if (s < 0.05) {
    if (s <= 0) return "∞/s";
    const rate = 1 / s;
    if (rate > 99999) {
      return `${formatEngineering(rate, "", notation)}/s`;
    }
    if (rate >= 1000) {
      return `${(rate / 1000).toFixed(1)}k/s`;
    }
    return `${rate.toFixed(1)}/s`;
  }
  return `${s.toFixed(2)}s`;
}

// The Eternal Simulation | Statistics • Energy equivalents
// Source anchors: NIST SP 330 (SI), NASA Sun/Earth energy budgets, USGS
// log10(E/J) ~ 1.5 M + 4.8 (seismic waves). All other comparisons are
// illustrative models with stated inputs. Not actionable conversion efficiencies.
const tesEnergyRefs = (() => {
  const a = [], g=9.81, c2=299792458**2, sun=3.828e26, earth=1.74e17, yr=31557600;
  const ref=(j,phrase)=>a.push([Math.log10(j),phrase]);
  const power=(w,what)=>{for(const [d,u] of [[1,'seconds'],[60,'minutes'],[3600,'hours'],[86400,'days'],[yr,'years']])ref(w*d,'Run '+what+' for # '+u+'.')};
  const mass=(kg,what)=>ref(kg*c2,'The energy in the mass of '+what+', by E = mc².');
  ref(6.62607015e-25,'The energy of # photons from a 1 GHz radio signal.');
  ref(6.62607015e-22,'The energy of # infrared photons at 1 terahertz.');
  ref(1.602176634e-19,'Move # electrons across a one-volt difference.');
  ref(6.62607015e-34*299792458/530e-9,'The energy of # photons of green light at 530 nm.');
  ref(13.6*1.602176634e-19,'Strip the electron from # hydrogen atoms in their lowest energy state.');
  ref(1.602176634e-16,'The energy of # X-ray photons at 1,000 electron volts each.');
  ref(9.10938e-31*c2,'The energy in the mass of # electrons.');
  ref(1e-12,'Keep a one-watt light on for # trillionths of a second.');
  ref(1.67262e-27*c2,'The energy in the mass of # protons.');
  ref(1e-9,'Run a one-watt light for # nanoseconds. Blink and you’ll miss it.');
  ref(1e-6*g*.001,'Lift a 1 mg grain of sand # millimeters.');
  ref(2.25e-7,'Launch a flea # times. No countdown required.');
  ref(1e-6*g,'Lift a 1 mg speck of dust # meters.');
  ref(.00005*g,'Lift a tiny 50 mg raindrop # meters.');
  ref(.001*g,'Lift a 1 g paper clip # meters.');
  ref(.0027*9/2,'Serve # ping-pong balls at 3 m/s.');
  ref(.005*g*2,'Lift # five-gram dice to the top of a 2 m shelf.');
  ref(.1*g,'Lift # small 100 g apples one meter.');
  ref(4.184,'Warm # grams of water by 1°C.');
  ref(.057*20**2/2,'Hit # tennis balls at 72 km/h.');
  ref(.43*20**2/2,'Kick # soccer balls at 72 km/h.');
  ref(.145*40**2/2,'Throw # baseballs at 144 km/h.');
  ref(75*g*.5,'Give a 75 kg player # half-meter jumps. Landing sold separately.');
  ref(.25*4184,'Warm # mugs of water by 1°C. Each holds 250 mL.');
  ref(4184,'About # food Calories. Your reactor has a nutrition label now.');
  ref(75*g*30,'Lift # people weighing 75 kg each up ten 3 m floors.');
  ref(15*3600,'Fill # phone batteries rated at 15 Wh.');
  ref(.25*4184*80,'Heat # mugs of water from 20°C to 100°C. Tea is back on.');
  ref(1500*(100/3.6)**2/2,'The motion of # family cars at 100 km/h, at 1.5 tonnes each.');
  ref(3.6e6,'About # kilowatt-hours. Finally a unit the electric company recognizes.');
  ref(1000*g*1000,'Lift # metric tons one kilometer above the ground.');
  ref(60*3.6e6,'Fill # electric car batteries rated at 60 kWh.');
  ref(.5*400000*80**2,'The motion of # loaded 400-tonne trains at 288 km/h.');
  ref(2.5e6*4184,'Warm # Olympic-size pools by 1°C, assuming 2.5 million liters each.');
  ref(1e11,'Run # billion 100-watt light bulbs for one second. Anyone got a dimmer?');
  ref(1e6*3600*24,'Run # one-megawatt data centers for a full day.');
  ref(1e9*3600,'One hour of output from # one-gigawatt power stations.');
  ref(1e9*86400,'A full day of output from # one-gigawatt power stations.');
  for(let m=6;m<=9;m++)ref(10**(1.5*m+4.8),'Roughly the seismic waves from # magnitude '+m+' earthquakes.');
  ref(1e9*yr,'A year of output from # one-gigawatt power stations.');
  for(const [w,t] of [[10,'a 10 W LED'],[350,'a 350 W gaming PC'],[1500,'a 1,500 W kettle'],[1e6,'a 1 MW server farm'],[1e9,'a 1 GW city grid']])power(w,t);
  for(const [seconds,unit] of [[1,'seconds'],[60,'minutes'],[3600,'hours'],[86400,'days'],[yr,'years']]){
    ref(earth*seconds,'All the sunlight that hits Earth in # '+unit+'.');
    ref(sun*seconds,'The Sun’s entire light output for # '+unit+'. Every direction included.');
  }
  ref(1.4e21*4184,'About # times the heat needed to warm 1.4 billion cubic kilometers of water by 1°C.');
  ref(earth*yr*1000,'About # millennia of sunlight falling on Earth at today’s rate.');
  ref(earth*yr*1e6,'About # million years of sunlight reaching Earth at today’s rate.');
  ref(sun*yr*1e3,'About # thousand years of sunshine from the entire Sun.');
  ref(sun*yr*1e6,'About # million years of the Sun’s total output at today’s rate.');
  ref(sun*yr*1e9,'About # billion years of the Sun’s output at today’s rate.');
  ref(3.84e28,'About # times the energy in the Moon’s motion around Earth.');
  ref(2.14e29,'About # times the energy in Earth’s daily spin.');
  ref(2.65e33,'About # times the energy in Earth’s motion around the Sun.');
  ref(1.62e35,'About # times the energy in Jupiter’s motion around the Sun.');
  ref(1e44,'About # typical supernova blasts, counting the motion of the ejected gas.');
  for(const [kg,thing] of [[.001,'# grams of matter'],[1,'# kilograms of matter'],[1500,'# family cars of 1.5 tonnes each'],[4e8,'# skyscrapers weighing 400,000 tonnes each'],[1e12,'# trillion kilograms of rock'],[1e15,'# quadrillion kilograms of ice'],[1.4e21,'# sets of Earth’s oceans'],[7.342e22,'# Moons'],[5.972e24,'# Earths'],[1.898e27,'# Jupiters'],[1.989e30,'# Suns']])mass(kg,thing);
  ref(3*1.989e30*c2,'About # times the energy radiated as gravitational waves in the first black hole merger LIGO detected.');
  ref(4e6*1.989e30*c2,'The mass-energy of # copies of the black hole at the center of our galaxy.');
  for(const [mult,thing] of [[1e3,'a cluster of 1,000 Suns'],[1e5,'100,000 Suns'],[1e8,'100 million Suns'],[1e11,'100 billion Suns'],[1e14,'a thousand galaxies of 100 billion Suns each'],[1e17,'a million galaxies of 100 billion Suns each'],[1e20,'a billion galaxies of 100 billion Suns each'],[1e22,'a hundred billion galaxies of 100 billion Suns each']])ref(mult*1.989e30*c2,'About # times the mass-energy of '+thing+'.');
  ref(6.62607015e-23,'The energy of # photons at 100 GHz, in the microwave band.');
  ref(6.62607015e-21,'The energy of # infrared photons at 10 terahertz.');
  ref(1.602176634e-14,'The energy of # X-ray photons at 100,000 electron volts each.');
  ref(1e-11,'Keep a ten-watt LED on for # trillionths of a second.');
  ref(earth*86400*30,'Earth catches this much sunshine in about # months of 30 days.');
  ref(1.74e17*86400*365.25*100,'About # centuries of sunlight falling on Earth.');
  ref(1.989e30*c2/10,'The energy in the mass of # small stars, each a tenth of the Sun’s mass.');
  ref(30*1.989e30*c2,'The energy in the mass of # giant stars, each as massive as 30 Suns.');
  const deck=8.065817517094388e67;
  ref(deck*1e-9,'Give every possible shuffle of a 52-card deck its own 1 W light for # nanoseconds.');
  ref(deck*1e-6,'Every possible order of a 52-card deck gets a one-watt light for # microseconds.');
  ref(deck*1e-3,'Give each possible shuffle of a 52-card deck its own tiny LED at 1 mW for # seconds.');
  ref(deck*.981,'Lift a 100 g apple about # meters for every possible order of a 52-card deck.');
  ref(deck*1e-8,'Run a 10 W LED for # nanoseconds for every possible shuffle of 52 cards.');
  ref(deck*1e-5,'Run a 10 W LED for # microseconds for every possible shuffle of 52 cards.');
  ref(deck*.01,'Give each possible order of a 52-card deck a 10 mW light for # seconds.');
  ref(deck*100,'Power a 100 W lamp for # seconds for each possible shuffle of a 52-card deck.');
  ref(1e21*1.989e30*c2,'About # times the mass-energy of ten billion galaxies of 100 billion Suns each.');
  return a.sort((x,y)=>x[0]-y[0]);
})();

function tesDefaultEnergyView(L){
  if(L<70)return 0;
  return Math.floor(L)===33335?1:Math.floor(L)%3;
}

function tesScaleAtLog(L,view=0) {
  if(!Number.isFinite(L))return L===-Infinity?translateCopy('The flea is on the starting line.'):translateCopy('Energy reading unavailable.');
  if(L < tesEnergyRefs[0][0])return translateCopy('Less energy than one photon from a 1 GHz radio signal.');
  const digits=Math.floor(L)+1;
  const fmt=v=>v.toLocaleString('en-US',{maximumFractionDigits:2});
  if(L>=70 && view===1){
    if(digits===33336)return translateCopy('33,336 digits. Print the whole joules at 3 mm per digit and you’ll need 100.008 meters of paper. Bring a second roll.');
    const alternatives=[
      translateCopy`At 3 mm per digit, the whole joules would stretch ${fmt(digits*.003)} m in print.`,
      translateCopy`Read one digit per second and the whole joules would take ${fmt(digits/3600)} hours to read.`,
      translateCopy`At 80 digits per line, the whole joules would fill ${fmt(Math.ceil(digits/80))} lines, counting the last partial line.`,
      translateCopy`Give each digit a 10 cm tile and the whole joules would cover ${fmt(digits/10)} m of floor.`,
      translateCopy`One key per digit at 5 keys a second. Typing the whole joules would take ${fmt(digits/300)} minutes.`
    ];
    return translateCopy`${fmt(digits)} digits.`+' '+alternatives[Math.floor(L/7)%5];
  }
  // A fictional thought experiment: each level splits the total into 10^80 equal shares.
  // Endgame 333e33333 = 3.33e33335 J -> 416 levels -> 3.33e55 J per share.
  const depth=L>=70?Math.floor((L+10)/80):0;
  const r=L-depth*80;
  let lo=0,hi=tesEnergyRefs.length;
  while(lo<hi){const mid=(lo+hi)>>1;if(tesEnergyRefs[mid][0]<=r+1e-12)lo=mid+1;else hi=mid}
  let i=Math.max(0,lo-1);
  if(view===1 && i>0 && r-tesEnergyRefs[i-1][0]<2)i--;
  const [p,pattern]=tesEnergyRefs[i];
  const ratio=10**(r-p);
  let n=Number(ratio.toPrecision(3));
  if(pattern.startsWith('Launch a flea'))n=Math.max(1,Math.floor(ratio+1e-10));
  let sentence=pattern.replace('#',fmt(n));
  if(n===1){
    sentence=sentence.replace('1 times the','the').replace('1 centuries','one century').replace('1 months','one month').replace('1 small stars, each','one small star,').replace('1 giant stars, each','one giant star,').replace('1 microseconds','one microsecond').replace('1 times.','once.').replace('1 times,','once,')
    .replace('1 small 100 g apples','one small 100 g apple').replace('1 five-gram dice','one five-gram die')
    .replace('1 people weighing 75 kg each','one 75 kg person').replace('1 family cars','one family car')
    .replace('1 loaded 400-tonne trains','one loaded 400-tonne train').replace('1 Olympic-size pools','one Olympic-size pool')
    .replace('1 food Calories','one food Calorie').replace('1 infrared photons','one infrared photon').replace('1 X-ray photons','one X-ray photon')
    .replace('1 hydrogen atoms in their lowest energy state','one hydrogen atom in its lowest energy state')
    .replace('1 phone batteries','one phone battery').replace('1 electric car batteries','one electric car battery')
    .replace('1 tennis balls','one tennis ball').replace('1 soccer balls','one soccer ball').replace('1 baseballs','one baseball')
    .replace('1 half-meter jumps','one half-meter jump').replace('1 magnitude ','one magnitude ').replace(' earthquakes.',' earthquake.')
    .replace('1 one-megawatt data centers','one 1 MW data center').replace('1 one-gigawatt power stations','one 1 GW power station')
    .replace('1 copies','one copy').replace('1 sets','one set').replace('1 millennia','one millennium')
    .replace('1 metric tons','one metric ton').replace('1 trillion kilograms','one trillion kilograms').replace('1 quadrillion kilograms','one quadrillion kilograms')
    .replace('1 skyscrapers weighing 400,000 tonnes each','one 400,000-tonne skyscraper').replace('one family car of 1.5 tonnes each','one 1.5-tonne family car')
    .replace(/\b1 (seconds|hours|days|years|minutes|kilowatt-hours|meters|millimeters|electrons|photons|protons|grams|kilograms|mugs|Moons|Earths|Jupiters|Suns|nanoseconds|trillionths)\b/g,(_,u)=>'one '+u.slice(0,-1));
  }
  if(n===1)sentence=sentence.replace('1 typical supernova blasts','one typical supernova blast').replace(' each.','.');
  if (isPtBr()) {
    const key = pattern.replace("#", "{0}");
    sentence = t(key, { 0: fmt(n) });
    if (n === 1) {
      sentence = sentence.replace(/\b1 vezes\b/g, "uma vez")
        .replace(/\b1 (segundos|minutos|dias|anos|microssegundos|nanossegundos|metros|milímetros|elétrons|fótons|prótons|gramas|quilogramas)\b/g, (_, unit) => "1 " + unit.slice(0, -1))
        .replace(/\b1 (horas|toneladas|xícaras|piscinas|estrelas|cópias|bolas|canecas)\b/g, (_, unit) => "1 " + unit.slice(0, -1));
    }
  }
  if(depth && view===2){
    const doubles=Math.floor(L/Math.log10(2));
    return translateCopy`Start with 1 joule. Double it every second. You’d pass this total after ${fmt(doubles+1)} seconds (${fmt((doubles+1)/3600)} hours).`;
  }
  if(depth) {
    return depth === 1
      ? translateCopy`Thought experiment: split the energy into 10⁸⁰ equal shares. Each final share: ${sentence}`
      : translateCopy`Thought experiment: split the energy into 10⁸⁰ equal shares, ${depth} levels deep. Each final share: ${sentence}`;
  }
  return sentence;
}

export function getEnergyEquivalenceText(value, notation = currentNotation, view = null) {
  const e = typeof big === "function" ? big(value ?? 0) : value;
  if (!e.isFinite() || e.lt(0)) return translateCopy("Energy reading unavailable.");
  const L = e.eq(0) ? -Infinity : e.log10().toNumber();
  return tesScaleAtLog(L, view ?? tesDefaultEnergyView(L));
}

