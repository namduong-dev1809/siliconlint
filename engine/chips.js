// Pin facts per chip. Every entry cites research/esp32-facts.md sources:
// GPIO-* = ESP-IDF GPIO reference page, DS-* = Espressif datasheet §3, VAR-* = arduino-esp32 3.3.12 variants/<chip>/pins_arduino.h.

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

export const SOURCES = {
  'GPIO-32': 'https://docs.espressif.com/projects/esp-idf/en/stable/esp32/api-reference/peripherals/gpio.html',
  'GPIO-S3': 'https://docs.espressif.com/projects/esp-idf/en/stable/esp32s3/api-reference/peripherals/gpio.html',
  'GPIO-C3': 'https://docs.espressif.com/projects/esp-idf/en/stable/esp32c3/api-reference/peripherals/gpio.html',
  'DS-32': 'ESP32 Series Datasheet v5.3, §3 Boot Configurations, Table 3-1; §2 pin list',
  'DS-S3': 'ESP32-S3 Series Datasheet v2.2, §3 Table 3-1; ADC note in §4',
  'DS-C3': 'ESP32-C3 Series Datasheet v2.5, §3 Table 3-1',
  'BOOT': 'https://docs.espressif.com/projects/esptool/en/latest/esp32/advanced-topics/boot-mode-selection.html',
  'VAR-32': 'arduino-esp32 3.3.12 variants/esp32/pins_arduino.h',
  'VAR-S3': 'arduino-esp32 3.3.12 variants/esp32s3/pins_arduino.h',
  'VAR-C3': 'arduino-esp32 3.3.12 variants/esp32c3/pins_arduino.h',
};

export const CHIPS = {
  esp32: {
    name: 'ESP32',
    gpios: [...range(0, 19), 21, 22, 23, 25, 26, 27, ...range(32, 39)], // GPIO-32
    flash: range(6, 11), // GPIO-32
    psram: [16, 17], // GPIO-32: "and GPIO16-17 … usually connected to … PSRAM"
    inputOnly: range(34, 39), // GPIO-32: input only, no pull-up/pull-down
    adc1: range(32, 39), // GPIO-32
    adc2: [0, 2, 4, 12, 13, 14, 15, 25, 26, 27], // GPIO-32
    adc2Channels: [4, 0, 2, 15, 13, 12, 14, 27, 25, 26], // ADC2_CHn → GPIO, GPIO-32 table
    adc2WifiConflict: true, // GPIO-32: "ADC2 pins cannot be used when Wi-Fi is used."
    dac: [25, 26], // DS-32
    touch: [4, 0, 2, 15, 13, 12, 14, 27, 33, 32], // DS-32, VAR-32
    uart0: { tx: 1, rx: 3 }, // GPIO-32
    usbJtag: [],
    strapping: {
      0: { pull: 'up', risk: 'info', what: 'Boot mode: held LOW at reset enters the serial bootloader instead of running your code.' },
      2: { pull: 'down', risk: 'info', what: 'Boot mode: must be floating or LOW at reset to enter the download mode for flashing.' },
      5: { pull: 'up', risk: 'info', what: 'SDIO slave timing strap; sampled at reset.' },
      12: { pull: 'down', risk: 'warning', what: 'Flash voltage (MTDI): HIGH at reset selects 1.8 V flash, which can stop a 3.3 V-flash module from booting or flashing.' },
      15: { pull: 'up', risk: 'info', what: 'MTDO: LOW at reset silences ROM boot messages (and sets SDIO timing).' },
    },
    src: { gpio: 'GPIO-32', strap: 'DS-32', alias: 'VAR-32', boot: 'BOOT' },
    aliases: { TX: 1, RX: 3, SDA: 21, SCL: 22, SS: 5, MOSI: 23, MISO: 19, SCK: 18,
      A0: 36, A3: 39, A4: 32, A5: 33, A6: 34, A7: 35, A10: 4, A11: 0, A12: 2, A13: 15, A14: 13,
      A15: 12, A16: 14, A17: 27, A18: 25, A19: 26, T0: 4, T1: 0, T2: 2, T3: 15, T4: 13, T5: 12,
      T6: 14, T7: 27, T8: 33, T9: 32, DAC1: 25, DAC2: 26 },
  },
  esp32s3: {
    name: 'ESP32-S3',
    gpios: [...range(0, 21), ...range(26, 48)], // GPIO-S3
    flash: range(26, 32), // GPIO-S3
    psram: range(33, 37), // GPIO-S3: octal flash/PSRAM (e.g. S3R8)
    inputOnly: [],
    adc1: range(1, 10), // GPIO-S3
    adc2: range(11, 20), // GPIO-S3
    adc2Channels: range(11, 20), // ADC2_CHn → GPIO11+n, GPIO-S3 table
    adc2WifiConflict: true, // DS-S3: "ADC2_CH… cannot be used with Wi-Fi simultaneously."
    dac: [],
    touch: range(1, 14), // VAR-S3
    uart0: { tx: 43, rx: 44 }, // VAR-S3
    usbJtag: [19, 20], // GPIO-S3
    strapping: {
      0: { pull: 'up', risk: 'info', what: 'Boot mode: held LOW at reset enters the serial bootloader.' },
      3: { pull: 'floating', risk: 'info', what: 'JTAG signal source strap; sampled at reset.' },
      45: { pull: 'down', risk: 'warning', what: 'VDD_SPI voltage strap: HIGH at reset changes the flash/PSRAM supply voltage and can stop the module from booting.' },
      46: { pull: 'down', risk: 'info', what: 'Boot mode / ROM message printing strap; sampled at reset.' },
    },
    src: { gpio: 'GPIO-S3', strap: 'DS-S3', alias: 'VAR-S3' },
    aliases: { TX: 43, RX: 44, SDA: 8, SCL: 9, SS: 10, MOSI: 11, MISO: 13, SCK: 12,
      ...Object.fromEntries(range(0, 19).map(i => [`A${i}`, i + 1])),
      ...Object.fromEntries(range(1, 14).map(i => [`T${i}`, i])) },
  },
  esp32c3: {
    name: 'ESP32-C3',
    gpios: range(0, 21), // GPIO-C3
    flash: range(12, 17), // GPIO-C3
    psram: [],
    inputOnly: [],
    adc1: range(0, 4), // GPIO-C3
    adc2: [5], // GPIO-C3
    adc2Channels: [5],
    adc2WifiConflict: false, // not verified for C3 → no rule
    dac: [],
    touch: [],
    uart0: { tx: 21, rx: 20 }, // VAR-C3
    usbJtag: [18, 19], // GPIO-C3
    strapping: {
      2: { pull: 'floating', risk: 'info', what: 'Boot mode strap; sampled at reset.' },
      8: { pull: 'floating', risk: 'info', what: 'Boot mode / ROM log strap; sampled at reset.' },
      9: { pull: 'up', risk: 'info', what: 'Boot mode: held LOW at reset enters the serial bootloader.' },
    },
    src: { gpio: 'GPIO-C3', strap: 'DS-C3', alias: 'VAR-C3' },
    aliases: { TX: 21, RX: 20, SDA: 8, SCL: 9, SS: 7, MOSI: 6, MISO: 5, SCK: 4, A0: 0, A1: 1, A2: 2, A3: 3, A4: 4, A5: 5 },
  },
};

// PlatformIO `board =` / Arduino FQBN fragment → chip. Unknown boards return null (we do not guess).
export function chipFromBoard(board) {
  if (!board) return null;
  const b = board.toLowerCase();
  if (/s3/.test(b)) return 'esp32s3';
  if (/c3/.test(b)) return 'esp32c3';
  if (/(^|[^a-z])(s2|c6|h2|c2|p4|c5|c61)([^a-z0-9]|$)|esp32-?(s2|c6|h2|c2|p4|c5)/.test(b)) return null;
  if (/esp32|wroom|wrover|lolin32|ttgo|heltec|m5stack-core|nodemcu-32|featheresp32|pico32|esp-wrover/.test(b)) return 'esp32';
  return null;
}
