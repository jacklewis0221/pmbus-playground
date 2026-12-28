# PMBus Playground

Flip the bits of a PMBus message, send it down the line, and watch what the chip answers.

**[Open the playground](https://jacklewis0221.github.io/pmbus-playground/)**

[![A train whose wagons are the bytes of a PMBus message, with an arrivals board that reads 1.25 V](docs/playground.jpg)](https://jacklewis0221.github.io/pmbus-playground/)

A free, hands-on lesson in PMBus, SMBus and I²C for high school and college. It runs in the browser, with no accounts and nothing to install. All four chips are simulated, so no hardware is needed. Three are made up. The fourth follows the data sheet of a real one.

## What you can do

- **Toggle every part of a message.** Address, read or write, command and data are rows of levers, one lever per bit. The train, the arrivals board and the town change as you flip them.
- **Break things on purpose.** Add static, send too many bytes, call an address where nobody lives, overheat a chip or jam the fan.
- **Predict from a data sheet.** Every chip has one. Look up its address, its commands and what they start at, type the bytes you expect, then send and see if you were right.
- **Follow eighteen missions.** Six need no experience, six go further, and six start from a data sheet.
- **See how it works.** Every byte explains itself. Further down the page are the step-by-step decoding, the clock and data lines, all 256 command codes, and the same message in Python, C, C++ and C#.

## For teachers

| Printable | What is in it |
| --- | --- |
| [Student worksheet](public/print/student-worksheet.pdf) | Two pages: bits, hex, volts and static, first with the levers and then by hand |
| [Answer key](public/print/answer-key.pdf) | Every answer with its working, and what common wrong answers mean |
| [Lesson plan](public/print/lesson-plan.pdf) | A 45-minute class, a 75-minute college lab, and what to listen for |
| Data sheets for [FAN1](public/print/fan1-data-sheet.pdf), [REG2](public/print/reg2-data-sheet.pdf) and [LITE1](public/print/lite1-data-sheet.pdf) | One page for each made-up chip: address, commands, formats and start values |

You can link straight to a mission or to a message:

| Link ends with | What opens |
| --- | --- |
| `#mission=catch-the-static` | Mission 6 |
| `#to=5A&ask=8C` | Ask the regulator for its current |
| `#to=5A&tell=21&v=02B3&pec=1` | Set 1.35 V, with a check byte |
| `#to=5A&ask=8D&trouble=hot&predict=1` | A hot chip, with the answer hidden until you send |
| `#sheets` | The data sheets |

## What is real and what is made up

FAN1, REG2 and LITE1 are invented for teaching, and so are their addresses. The rules they follow come from the [PMBus 1.3.1 specification](https://pmbus.org/wp-content/uploads/2022/01/PMBus-Specification-Rev-1-3-1-Part-II-20150313.pdf). Where the specification leaves a choice to the maker, they copy a real part, and the foot of the page says which one.

The chip at 0x24 follows the [TI TPS546D24A data sheet](https://www.ti.com/lit/ds/symlink/tps546d24a.pdf): its commands, start values, formats and limits, and how it switches on. Its readings are made up, because those depend on the board. It leaves out phases, switching frequency, timing, compensation and calibration. You can still write and read those commands, and the page says so when nothing acts on one.

It does not simulate arbitration between hosts, clock stretching, timeouts, group commands, zones or electrical effects. The Python, C, C++ and C# examples were tested against a software stand-in for the Linux I²C driver, not on real hardware. Before you touch a real board, read its data sheet.

## Run it yourself

```sh
npm install
npm run dev      # http://localhost:5173
npm test
npm run build    # static files in dist/
```

| Folder | What is in it |
| --- | --- |
| `src/engine` | The simulator: chips, transactions, number formats and explanations. It has no interface code, so you can reuse it. |
| `src/content` | Missions, data sheet links, code examples and sources |
| `src/components` | The page |
| `scripts/print` | Templates for the six PDFs. The data sheets read their numbers from the simulator. `npm run print` rebuilds them and needs Playwright. |
| `tests` | Protocol rules, a worked solution for every mission, and checks of the answer key, the printed data sheets, and the simulated TI chip against TI’s own table |

Every push to `main` runs the tests and publishes the site with GitHub Pages.

---

PMBus and SMBus are marks of SMIF, Inc., the System Management Interface Forum. This free, non-commercial project is not affiliated with it, or with Texas Instruments.
