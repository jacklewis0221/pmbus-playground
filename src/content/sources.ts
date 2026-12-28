export interface Source {
  name: string;
  url: string;
  used: string;
}

export const SOURCES: readonly Source[] = [
  { name: 'PMBus 1.3.1, Part II', url: 'https://pmbus.org/wp-content/uploads/2022/01/PMBus-Specification-Rev-1-3-1-Part-II-20150313.pdf', used: 'commands, number formats, faults and Table 31' },
  { name: 'PMBus 1.3.1, Part I', url: 'https://pmbus.org/wp-content/uploads/2022/01/PMBus-Specification-Rev-1-3-1-Part-I-20150313.pdf', used: 'transport, addresses and the alert line' },
  { name: 'Current PMBus specifications', url: 'https://pmbus.org/current-specifications/', used: 'version check: this site follows 1.3.1, and newer revisions exist' },
  { name: 'SMBus 3.3.1', url: 'https://smbus.org/specs/SMBus_3_3_1_20241020.pdf', used: 'framing, PEC and the Alert Response Address' },
  { name: 'NXP UM10204, the I²C manual', url: 'https://www.nxp.com/docs/en/user-guide/UM10204.pdf', used: 'START, STOP, the ninth beat and open-drain wires' },
  { name: 'Analog Devices LTC3880', url: 'https://www.analog.com/media/en/technical-documentation/data-sheets/ltc3880-3880-1.pdf', used: 'what a read returns when PAGE is FF' },
  { name: 'Maxim MAX34440', url: 'https://www.farnell.com/datasheets/2095322.pdf', used: 'how a locked setting behaves' },
  { name: 'TI TPS546D24A', url: 'https://www.ti.com/lit/ds/symlink/tps546d24a.pdf', used: 'everything about the fourth chip, and the flag for writing to a read-only command' },
  { name: 'smbus2', url: 'https://smbus2.readthedocs.io/en/latest/operations.html', used: 'the Python code' },
  { name: 'Linux i2c-dev', url: 'https://docs.kernel.org/i2c/dev-interface.html', used: 'the C and C++ code' },
  { name: '.NET System.Device.I2c', url: 'https://learn.microsoft.com/en-us/dotnet/api/system.device.i2c.i2cdevice', used: 'the C# code' },
  { name: 'Raspberry Pi 5 bus driver', url: 'https://github.com/raspberrypi/linux/issues/5769', used: 'which library calls the code steers around' },
];

export const STANDARDS: readonly Source[] = [
  {
    name: 'NGSS HS-PS4-2',
    url: 'https://www.nextgenscience.org/pe/hs-ps4-2-waves-and-their-applications-technologies-information-transfer',
    used: 'Evaluate questions about the advantages of using digital transmission and storage of information. Missions 1, 6 and 12 give students something concrete to argue about: noise, error checking and proof of delivery.',
  },
  {
    name: 'CSTA 3A-DA-09 (2017)',
    url: 'https://csteachers.org/wp-content/uploads/2025/03/csta-k-12-standards-revised-2017-spreadsheet.xlsx',
    used: 'Translate between different bit representations of real-world phenomena. Missions 4, 7 and 8 do this with volts, amps and degrees.',
  },
  {
    name: 'CSTA 2026',
    url: 'https://csteachers.org/wp-content/uploads/2026/07/2026-CSTA-PK%E2%80%9312-Computer-Science-Standards.pdf',
    used: 'The 2026 edition replaces the 2017 one. This site builds toward S2-PHY-CI-05, on networked embedded devices and protocol trade-offs, but does not cover all of it.',
  },
];
