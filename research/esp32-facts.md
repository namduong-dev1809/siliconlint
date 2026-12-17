# ESP32 family pin facts (verified 17/12/2026 from official Espressif sources)

Sources:
- [GPIO-32] https://docs.espressif.com/projects/esp-idf/en/stable/esp32/api-reference/peripherals/gpio.html
- [GPIO-S3] https://docs.espressif.com/projects/esp-idf/en/stable/esp32s3/api-reference/peripherals/gpio.html
- [GPIO-C3] https://docs.espressif.com/projects/esp-idf/en/stable/esp32c3/api-reference/peripherals/gpio.html
- [DS-32] ESP32 Series Datasheet v5.3, §3 Boot Configurations, Table 3-1
- [DS-S3] ESP32-S3 Series Datasheet v2.2, §3 Table 3-1; ADC note in §4
- [DS-C3] ESP32-C3 Series Datasheet v2.5, §3 Table 3-1
- [BOOT] https://docs.espressif.com/projects/esptool/en/latest/esp32/advanced-topics/boot-mode-selection.html

## ESP32 (classic)
- GPIOs: 0-19, 21-23, 25-27, 32-39. No 20, 24, 28-31. [GPIO-32]
- GPIO6-11 (and 16-17 on modules with PSRAM) connected to SPI flash/PSRAM, "should not be used for other purposes". [GPIO-32]
- GPIO34-39: input only, no software pull-up/pull-down. [GPIO-32]
- ADC1: 32-39. ADC2: 0, 2, 4, 12, 13, 14, 15, 25, 26, 27. "ADC2 pins cannot be used when Wi-Fi is used." [GPIO-32]
- UART0 TXD GPIO1, RXD GPIO3, used for flashing/debug. JTAG GPIO12-15. [GPIO-32]
- Strapping [DS-32]: GPIO0 (pull-up; low at reset = download mode), GPIO2 (pull-down; must be floating/low to enter download mode), MTDI=GPIO12 (pull-down; high = VDD_SDIO 1.8 V → may prevent boot with 3.3 V flash [BOOT]), MTDO=GPIO15 (pull-up; low silences ROM log; SDIO timing), GPIO5 (pull-up; SDIO slave timing).
- Interrupt caveat: do not use GPIO36/39 interrupts when using ADC or Wi-Fi/BT with sleep mode. [GPIO-32]

## ESP32-S3
- GPIOs: 0-21, 26-48. No 22-25. [GPIO-S3]
- GPIO26-32 SPI flash/PSRAM, not recommended. GPIO33-37 also used with octal flash/PSRAM (e.g. S3R8/R8V). [GPIO-S3]
- ADC1: GPIO1-10. ADC2: GPIO11-20. "ADC2 … cannot be used with Wi-Fi simultaneously." [DS-S3]
- USB-JTAG on GPIO19/20 by default; reconfiguring disables USB-JTAG. [GPIO-S3]
- Strapping [DS-S3]: GPIO0 (weak pull-up; boot mode), GPIO3 (floating; JTAG source), GPIO45 (weak pull-down; VDD_SPI voltage), GPIO46 (weak pull-down; boot mode, ROM print).

## ESP32-C3
- GPIOs: 0-21. [GPIO-C3]
- GPIO12-17 SPI flash, not recommended. [GPIO-C3]
- ADC1: GPIO0-4. ADC2: GPIO5. [GPIO-C3] (ADC2/Wi-Fi note for C3 not verified → no rule.)
- USB-JTAG on GPIO18/19 by default. [GPIO-C3]
- Strapping [DS-C3]: GPIO2 (floating), GPIO8 (floating; ROM print), GPIO9 (weak pull-up; boot mode).

## Peripheral pins and Arduino aliases (checked 17/12/2026)
Sources:
- [DS-32] ESP32 Series Datasheet, peripheral pin table: DAC_1 = GPIO25, DAC_2 = GPIO26. TOUCH0-9 = GPIO4, 0, 2, MTDO(15), MTCK(13), MTDI(12), MTMS(14), 27, 32K_XN(33), 32K_XP(32).
- [DS-S3] ESP32-S3 Series Datasheet, RTC function table: TOUCH1-14 = GPIO1-14. IO MUX table: GPIO43 = U0TXD, GPIO44 = U0RXD ("GPIO43, GPIO44: UART0 interface"). No DAC.
- [DS-C3] ESP32-C3 Series Datasheet, IO MUX table: GPIO21 = U0TXD, GPIO20 = U0RXD ("GPIO20, GPIO21: UART0 interface"). No DAC, no touch.
- [VAR-32] / [VAR-S3] / [VAR-C3] arduino-esp32 tag 3.3.12, `variants/{esp32,esp32s3,esp32c3}/pins_arduino.h` (https://github.com/espressif/arduino-esp32/tree/3.3.12/variants):
  - ESP32: TX 1, RX 3, SDA 21, SCL 22, SS 5, MOSI 23, MISO 19, SCK 18; A0 36, A3 39, A4-A7 32-35, A10-A19 4, 0, 2, 15, 13, 12, 14, 27, 25, 26; T0-T9 = touch map above; DAC1 25, DAC2 26.
  - ESP32-S3: TX 43, RX 44, SDA 8, SCL 9, SS 10, MOSI 11, MISO 13, SCK 12; A0-A19 = GPIO1-20; T1-T14 = GPIO1-14.
  - ESP32-C3: TX 21, RX 20, SDA 8, SCL 9, SS 7, MOSI 6, MISO 5, SCK 4; A0-A5 = GPIO0-5.
- S3 PSRAM pins 33-37 are only used by octal PSRAM; quad-PSRAM modules leave them free. The rule is a warning only when the board is known to have PSRAM, otherwise info.
