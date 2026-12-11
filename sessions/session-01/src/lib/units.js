// Multipliers convert to the first unit in each family.
export const units = {
  Length: { m: 1, km: 1000, cm: 0.01, mm: 0.001, in: 0.0254, ft: 0.3048, yd: 0.9144, mi: 1609.344 },
  Mass: { kg: 1, g: 0.001, mg: 0.000001, lb: 0.45359237, oz: 0.028349523125 },
  Temperature: { '°C': 1, '°F': 1, K: 1 },
  Area: { 'm²': 1, 'km²': 1e6, ha: 1e4, acre: 4046.8564224, 'ft²': 0.09290304 },
  Volume: { L: 1, mL: 0.001, 'm³': 1000, 'US gal': 3.785411784 },
  Speed: { 'm/s': 1, 'km/h': 1 / 3.6, mph: 0.44704, kn: 1852 / 3600 },
  Time: { s: 1, ms: 0.001, min: 60, h: 3600, day: 86400 },
  Data: { B: 1, bit: 0.125, KB: 1e3, MB: 1e6, GB: 1e9, KiB: 1024, MiB: 1024 ** 2, GiB: 1024 ** 3 },
  Pressure: { Pa: 1, kPa: 1000, bar: 1e5, atm: 101325, psi: 6894.757293168 },
  Energy: { J: 1, kJ: 1000, kcal: 4184, Wh: 3600, kWh: 36e5 },
  Angle: { deg: 1, rad: 180 / Math.PI, turn: 360 },
};
export function convertUnits(family, from, value) {
  const choices = units[family];
  if (!Object.hasOwn(choices, from) || !Number.isFinite(value))
    throw new Error('Enter a finite number and a valid unit.');
  if (family === 'Temperature') {
    const c = from === 'K' ? value - 273.15 : from === '°F' ? ((value - 32) * 5) / 9 : value;
    return { '°C': c, '°F': (c * 9) / 5 + 32, K: c + 273.15 };
  }
  return Object.fromEntries(Object.entries(choices).map(([key, scale]) => [key, (value * choices[from]) / scale]));
}
