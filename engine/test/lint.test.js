import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lint, autofix, chipFromBoard } from '../lint.js';
import { evaluate, sanitize } from '../source.js';

const run = (text, chip = 'esp32') => lint({ files: [{ path: 'main.cpp', text }], chip });
const rules = r => r.findings.map(f => `${f.rule}:${f.pin}`).sort();

test('evaluate handles casts, shifts and names', () => {
  assert.equal(evaluate('(gpio_num_t)12', () => null), 12);
  assert.equal(evaluate('1ULL << 40', () => null), 2 ** 40);
  assert.equal(evaluate('BASE + 2', n => (n === 'BASE' ? 30 : null)), 32);
  assert.equal(evaluate('foo(3)', () => null), null);
});

test('sanitize hides comments and strings but keeps lines', () => {
  const s = sanitize('a // pinMode(6, OUTPUT)\n"pinMode(7)" /* x\n y */ b');
  assert.ok(!s.includes('pinMode'));
  assert.equal(s.split('\n').length, 3);
});

test('constant propagation through #define, const and enum', () => {
  const r = run(`
    #define RELAY_BASE 30
    #define RELAY_PIN (RELAY_BASE + 4)
    const int LED = GPIO_NUM_35;
    enum { A_PIN = 36, B_PIN };
    void setup(){ pinMode(RELAY_PIN, OUTPUT); digitalWrite(LED, 1); pinMode(B_PIN, INPUT_PULLUP); }`);
  assert.deepEqual(rules(r), ['INPUT_ONLY_DRIVEN:34', 'INPUT_ONLY_DRIVEN:35', 'INPUT_ONLY_PULL:37']);
  const f = r.findings.find(x => x.pin === 34);
  assert.deepEqual(f.occurrences[0].trace.map(t => t.name), ['RELAY_PIN', 'RELAY_BASE']);
});

test('ADC2 only flagged when Wi-Fi starts', () => {
  const code = w => `#include <WiFi.h>\nvoid setup(){ ${w} }\nvoid loop(){ int v = analogRead(26); }`;
  assert.deepEqual(rules(run(code('WiFi.begin(ssid, pass);'))), ['ADC2_WITH_WIFI:26']);
  assert.deepEqual(rules(run(code('WiFi.mode(WIFI_OFF);'))), []);
});

test('flash pins, nonexistent pins, non-ADC pins', () => {
  assert.deepEqual(rules(run('void s(){ pinMode(7, OUTPUT); pinMode(20, OUTPUT); analogRead(23); }')),
    ['FLASH_PIN:7', 'NOT_ADC_PIN:23', 'NO_SUCH_GPIO:20']);
});

test('reassigned variables and ambiguous #ifdef defines are not guessed', () => {
  const r = run(`
    int pin = 34; void a(){ pin = 4; pinMode(pin, OUTPUT); }
    #ifdef BOARD_A
    #define LED 35
    #else
    #define LED 4
    #endif
    void b(){ pinMode(LED, OUTPUT); }`);
  assert.deepEqual(rules(r), []);
});

test('buses: Wire.begin, Serial2.begin, SPI.begin, struct fields', () => {
  const r = run(`void s(){ Wire.begin(34, 22); Serial2.begin(9600, SERIAL_8N1, 16, 39); SPI.begin(18, 19, 23, 5);
    i2c_config_t c = { .mode = I2C_MODE_MASTER, .sda_io_num = 36, .scl_io_num = 22 }; }`);
  assert.deepEqual(rules(r), ['INPUT_ONLY_DRIVEN:34', 'INPUT_ONLY_DRIVEN:36', 'INPUT_ONLY_DRIVEN:39', 'STRAP_PIN_INFO:5']);
});

test('GPIO2 LED is info only, GPIO12 is a warning', () => {
  const r = run('void s(){ pinMode(2, OUTPUT); pinMode(12, INPUT_PULLUP); }');
  assert.deepEqual(r.findings.map(f => `${f.rule}:${f.severity}`).sort(), ['STRAP_PIN:warning', 'STRAP_PIN_INFO:info']);
});

test('chip tables differ: S3 ADC2 and USB pins', () => {
  const r = run('#include <WiFi.h>\nvoid s(){ WiFi.begin(a,b); analogRead(15); pinMode(20, OUTPUT); pinMode(23, OUTPUT); }', 'esp32s3');
  assert.deepEqual(rules(r), ['ADC2_WITH_WIFI:15', 'NO_SUCH_GPIO:23', 'USB_JTAG_PIN:20']);
});

test('pin conflict between I2C bus and LED', () => {
  const r = run('void s(){ Wire.begin(21, 22); pinMode(21, OUTPUT); digitalWrite(21, HIGH); }');
  assert.deepEqual(rules(r), ['PIN_CONFLICT:21']);
});

test('autofix moves pins and the re-lint is clean', () => {
  const input = { chip: 'esp32', files: [{ path: 'main.cpp', text: '#include <WiFi.h>\n#define SOIL 26\n#define LED 34\nvoid s(){ WiFi.begin(a,b); analogRead(SOIL); pinMode(LED, OUTPUT); }' }] };
  const r = autofix(input);
  assert.equal(r.verified, true);
  assert.equal(r.changes.length, 2);
  const soil = r.moves.find(m => m.from === 26);
  assert.ok([32, 33, 34, 35, 36, 37, 38, 39].includes(soil.to), 'soil sensor moves to ADC1');
});

test('board → chip mapping', () => {
  assert.equal(chipFromBoard('esp32dev'), 'esp32');
  assert.equal(chipFromBoard('esp32-s3-devkitc-1'), 'esp32s3');
  assert.equal(chipFromBoard('esp32-c3-devkitm-1'), 'esp32c3');
  assert.equal(chipFromBoard('esp32-s2-saola-1'), null);
  assert.equal(chipFromBoard('uno'), null);
});

test('guards: big numbers are not pins, randomSeed noise, deliberate flash handling', () => {
  const r = run(`void a(){ tone(800, 20); randomSeed(analogRead(23)); }
    #define GPIO_SPIWP GPIO_NUM_10
    void sleep(){ gpio_set_direction(GPIO_SPIWP, GPIO_MODE_OUTPUT); }`);
  assert.deepEqual(r.findings.map(f => `${f.rule}:${f.pin}:${f.severity}`).sort(), ['FLASH_PIN:10:info', 'NOT_ADC_PIN:23:info']);
});

test('arrays, range-for and helper-function parameters are followed', () => {
  const r = run(`#include <WiFi.h>
    const uint8_t SOIL_PINS[] = {32, 26, 33};
    const int RELAYS[3] = {16, 34, 17};
    int readMv(int pin) { return analogReadMilliVolts(pin); }
    void drive(uint8_t p, bool on) { digitalWrite(p, on); }
    void setup(){ WiFi.begin(a,b); for (auto r : RELAYS) pinMode(r, OUTPUT); }
    void loop(){ for (int i=0;i<3;i++) analogRead(SOIL_PINS[i]); readMv(25); drive(35, true); }`);
  assert.deepEqual(rules(r), ['ADC2_WITH_WIFI:25', 'ADC2_WITH_WIFI:26', 'INPUT_ONLY_DRIVEN:34', 'INPUT_ONLY_DRIVEN:35', 'PSRAM_PIN:16', 'PSRAM_PIN:17']);
});

test('SPI chip-select toggled by digitalWrite is not a conflict', () => {
  const r = run('void s(){ pinMode(27, OUTPUT); digitalWrite(27, HIGH); SPI.begin(18, 19, 23, 27); }');
  assert.deepEqual(rules(r), []);
});

// regressions from the code review
const bad = t => run(t).findings.filter(f => f.severity !== 'info').map(f => `${f.rule}:${f.pin}`);
test('autofix rewrites each use site and never strings or comments', () => {
  const a = autofix({ files: [{ path: 'a.ino', text: 'void setup(){ Serial.println("pin 6"); pinMode(6,OUTPUT); digitalWrite(6,HIGH); } // 6' }], chip: 'esp32' });
  assert.equal(a.verified, true);
  assert.match(a.files[0].text, /"pin 6".*pinMode\((\d+),OUTPUT\); digitalWrite\(\1,HIGH\); } \/\/ 6$/);
});
test('parameter shadows a global of the same name', () => {
  assert.deepEqual(bad('int pin = 6; void blink(int pin){ digitalWrite(pin,HIGH);} void setup(){blink(4);}'), []);
});
test('loop variables and incremented variables are not constants', () => {
  assert.deepEqual(bad('void setup(){ for (int i = 6; i < 12; i++) pinMode(i, OUTPUT); }'), []);
  assert.deepEqual(bad('int pin = 6; void setup(){ pin++; pinMode(pin,OUTPUT);}'), []);
});
test('digit separator does not hide the rest of the line', () => {
  assert.deepEqual(bad("int x = 1'000; const int LED=12; void setup(){pinMode(LED,OUTPUT);}"), ['STRAP_PIN:12']);
});
test('literal array index picks one element', () => {
  assert.deepEqual(bad('const int p[]={2,4,34}; void setup(){pinMode(p[1],OUTPUT);}'), []);
  assert.deepEqual(bad('const int p[]={2,4,34}; void setup(){pinMode(p[2],OUTPUT);}'), ['INPUT_ONLY_DRIVEN:34']);
});
test('SPI CS struct field is not a bus line', () => {
  assert.deepEqual(bad('void f(){ spi_device_interface_config_t d; d.spics_io_num = 5; pinMode(5,OUTPUT);}'), []);
});
