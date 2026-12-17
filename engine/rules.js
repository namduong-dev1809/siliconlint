// Named rules over resolved pin uses. Each finding: rule id, severity, pin, plain-English impact, source.
// Severities: critical = will not boot / silently wrong on this chip; warning = depends on the circuit; info = advisory.

const DRIVES = new Set(['out', 'pwm', 'io', 'dac']);
const PULLS = new Set(['in_pullup', 'in_pulldown']);
const FAMILY = r => ({ adc: 'analog input', dac: 'DAC', touch: 'touch' }[r] || 'digital');

export const RULES = {
  NO_SUCH_GPIO: { severity: 'critical', title: 'GPIO does not exist on this chip',
    impact: 'The pin number is not a physical GPIO on this chip, so the code silently does nothing (or errors at runtime).' },
  FLASH_PIN: { severity: 'critical', title: 'Pin is wired to the SPI flash',
    impact: 'This GPIO is connected to the flash chip inside the module. Touching it corrupts instruction fetches and the board crashes or reboots.' },
  INPUT_ONLY_DRIVEN: { severity: 'critical', title: 'Output on an input-only pin',
    impact: 'This GPIO has no output driver. The LED / relay / bus line it should drive never changes.' },
  ADC2_WITH_WIFI: { severity: 'critical', title: 'ADC2 pin read while Wi-Fi is on',
    impact: 'ADC2 is shared with the Wi-Fi radio. Once Wi-Fi starts, analog reads on this pin fail or return garbage.' },
  NOT_ADC_PIN: { severity: 'critical', title: 'Analog read on a pin with no ADC',
    impact: 'This GPIO is not connected to any ADC channel, so analogRead cannot measure it.' },
  NOT_DAC_PIN: { severity: 'critical', title: 'DAC write on a non-DAC pin',
    impact: 'Only two GPIOs have a DAC on this chip; writing analog voltage to this one does nothing.' },
  NOT_TOUCH_PIN: { severity: 'critical', title: 'Touch read on a non-touch pin',
    impact: 'This GPIO has no capacitive-touch channel, so touchRead cannot sense it.' },
  INPUT_ONLY_PULL: { severity: 'warning', title: 'Internal pull resistor on an input-only pin',
    impact: 'This pin has no internal pull-up/pull-down. Unless the board has an external resistor, the input floats and reads random values.' },
  STRAP_PIN: { severity: 'warning', title: 'Boot strapping pin with boot-time risk',
    impact: 'The chip samples this pin at reset. If the attached circuit holds it at the wrong level during power-up, the module will not boot.' },
  UART0_REUSED: { severity: 'warning', title: 'Pin shared with the Serial console',
    impact: 'Serial.begin() drives this pin for the USB-serial console. Your device and the serial log fight over it, and flashing can fail.' },
  USB_JTAG_PIN: { severity: 'warning', title: 'Pin used by native USB',
    impact: 'Using this GPIO disables the chip’s built-in USB-JTAG/serial, so uploads and serial monitor over native USB stop working.' },
  PSRAM_PIN: { severity: 'warning', title: 'Pin used by PSRAM on some modules',
    impact: 'On modules with PSRAM (WROVER, S3 N8R8…) this GPIO is wired to the PSRAM chip; using it crashes those boards.' },
  PIN_CONFLICT: { severity: 'warning', title: 'One pin, two jobs',
    impact: 'The same GPIO is claimed by two different peripherals; one of them will not work.' },
  STRAP_PIN_INFO: { severity: 'info', title: 'Boot strapping pin',
    impact: 'Usually fine. The chip samples this pin at reset, so keep external pull-ups/pull-downs compatible with normal boot.' },
};

/**
 * @param {object[]} uses  from extract()
 * @param {object} features from extract()
 * @param {object} chip  CHIPS entry
 * @param {{psramBoard?:boolean}} opts
 */
export function applyRules(uses, features, chip, opts = {}) {
  const found = new Map();
  const add = (rule, u, detail, severity) => {
    const pin = u.resolved;
    const key = `${rule}|${pin}`;
    if (!found.has(key)) found.set(key, { rule, severity: severity || RULES[rule].severity, title: RULES[rule].title, impact: RULES[rule].impact, pin, detail, source: chip.src.gpio, occurrences: [] });
    const f = found.get(key);
    if (!f.occurrences.some(o => o.file === u.file && o.line === u.line && o.how === u.how)) {
      f.occurrences.push({ file: u.file, line: u.line, how: u.how, expr: u.expr, role: u.role, trace: u.trace });
    }
  };
  const resolved = uses.filter(u => Number.isInteger(u.resolved) && u.resolved >= 0);
  const adcPins = new Set([...chip.adc1, ...chip.adc2]);
  for (const u of resolved) {
    const p = u.resolved;
    if (!chip.gpios.includes(p)) { add('NO_SUCH_GPIO', u, `${chip.name} has no GPIO${p}.`); continue; }
    if (chip.flash.includes(p)) {
      // code that names the pin as a flash signal (GPIO_SPIWP, FLASH_CS…) is handling flash on purpose, e.g. before deep sleep
      const deliberate = [u.expr, ...u.trace.map(t => t.name)].some(n => /SPI_?(WP|HD|CS0?|CLK|D|Q)\b|FLASH/i.test(n));
      add('FLASH_PIN', u, deliberate ? `GPIO${p} is a flash line; the name suggests this is deliberate flash handling.` : `GPIO${p} is reserved for SPI flash on ${chip.name}.`, deliberate ? 'info' : undefined);
    }
    if (chip.psram.includes(p) && u.bus !== 'uart') add('PSRAM_PIN', u, `GPIO${p} is a PSRAM line on PSRAM modules.`, opts.psramBoard ? 'warning' : 'info');
    if (chip.inputOnly.includes(p) && DRIVES.has(u.role)) add('INPUT_ONLY_DRIVEN', u, `GPIO${p} is input-only (${u.how}).`);
    if (chip.inputOnly.includes(p) && PULLS.has(u.role)) add('INPUT_ONLY_PULL', u, `GPIO${p} has no internal ${u.role === 'in_pullup' ? 'pull-up' : 'pull-down'}.`);
    if (u.role === 'adc' && !adcPins.has(p)) add('NOT_ADC_PIN', u, u.seed ? `GPIO${p} has no ADC channel; it only feeds randomSeed(), so the seed gets no noise.` : `GPIO${p} has no ADC channel on ${chip.name}.`, u.seed ? 'info' : undefined);
    if (u.role === 'adc' && chip.adc2WifiConflict && chip.adc2.includes(p) && features.wifi.length) {
      const w = features.wifi[0];
      add('ADC2_WITH_WIFI', u, `GPIO${p} is on ADC2; Wi-Fi is started at ${w.file}:${w.line}.`, u.seed ? 'info' : undefined);
    }
    if (u.role === 'dac' && chip.dac.length && !chip.dac.includes(p)) add('NOT_DAC_PIN', u, `DAC pins on ${chip.name}: GPIO${chip.dac.join(', GPIO')}.`);
    if (u.role === 'touch' && chip.touch.length && !chip.touch.includes(p)) add('NOT_TOUCH_PIN', u, `GPIO${p} has no touch channel.`);
    const strap = chip.strapping[p];
    if (strap) add(strap.risk === 'warning' ? 'STRAP_PIN' : 'STRAP_PIN_INFO', u, strap.what);
    if ((p === chip.uart0.tx || p === chip.uart0.rx) && u.bus !== 'uart' && features.serial0.length) {
      add('UART0_REUSED', u, `GPIO${p} is UART0 ${p === chip.uart0.tx ? 'TX' : 'RX'}; Serial.begin() at ${features.serial0[0].file}:${features.serial0[0].line}.`, chip.name === 'ESP32' ? 'warning' : 'info');
    }
    if (chip.usbJtag.includes(p)) add('USB_JTAG_PIN', u, `GPIO${p} is a native USB D${p === chip.usbJtag[0] ? '-' : '+'} line.`);
  }
  // PIN_CONFLICT: two different peripheral families on one pin, or two different buses
  const byPin = new Map();
  for (const u of resolved) { if (!byPin.has(u.resolved)) byPin.set(u.resolved, []); byPin.get(u.resolved).push(u); }
  for (const [p, list] of byPin) {
    const jobs = new Map();
    for (const u of list) {
      if (u.role === 'gpio') continue;
      const job = u.bus ? `${u.bus} bus` : FAMILY(u.role);
      if (!jobs.has(job)) jobs.set(job, u);
    }
    const names = [...jobs.keys()];
    // analog/touch reads plus a plain pinMode(INPUT) on the same pin is normal; ignore that pair
    const digitalOnlyInput = list.filter(u => !u.bus && FAMILY(u.role) === 'digital').every(u => u.role === 'in');
    const meaningful = names.filter(n => !(n === 'digital' && digitalOnlyInput && names.length === 2 && names.some(m => m === 'analog input' || m === 'touch')));
    if (meaningful.length > 1) {
      for (const n of meaningful) add('PIN_CONFLICT', jobs.get(n), `GPIO${p} is used as ${meaningful.join(' and ')}.`);
    }
  }
  const order = { critical: 0, warning: 1, info: 2 };
  return [...found.values()].sort((a, b) => order[a.severity] - order[b.severity] || a.pin - b.pin);
}
