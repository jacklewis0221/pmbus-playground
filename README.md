# PMBus Playground

Flip the bits of a PMBus message, send it down the line, and watch what the chip answers.

**[Open the playground](https://jacklewis0221.github.io/pmbus-playground/)**

[![A train whose wagons are the bytes of a PMBus message, with an arrivals board that reads 1.25 V](docs/playground.jpg)](https://jacklewis0221.github.io/pmbus-playground/)

A free, hands-on lesson in PMBus, SMBus and I²C for high school and college. It runs in the browser, with no accounts and nothing to install. The three chips are simulated, so no hardware is needed.

## What you can do

- **Toggle every part of a message.** Address, read or write, command and data are rows of levers, one lever per bit. The train, the arrivals board and the town change as you flip them.
- **Break things on purpose.** Add static, send too many bytes, call an address where nobody lives, overheat a chip or jam the fan.
- **Follow twelve missions.** Six need no experience. Six are for college students, or anyone who wants more.
- **See how it works.** Every byte explains itself. Further down the page are the step-by-step decoding, the clock and data lines, all 256 command codes, and the same message in Python, C, C++ and C#.

## For teachers

| Printable | What is in it |
| --- | --- |
| [Student worksheet](public/print/student-worksheet.pdf) | Two pages: bits, hex, volts and static, first with the levers and then by hand |
| [Answer key](public/print/answer-key.pdf) | Every answer with its working, and what common wrong answers mean |
| [Lesson plan](public/print/lesson-plan.pdf) | A 45-minute class, a 75-minute college lab, and what to listen for |

You can link straight to a mission or to a message:

| Link ends with | What opens |
| --- | --- |
| `#mission=catch-the-static` | Mission 6 |
| `#to=5A&ask=8C` | Ask the regulator for its current |
| `#to=5A&tell=21&v=02B3&pec=1` | Set 1.35 V, with a check byte |
| `#to=5A&ask=8D&trouble=hot&predict=1` | A hot chip, with the answer hidden until you send |

## What is real and what is made up

The chips, their addresses and their readings are invented for teaching. The rules they follow come from the [PMBus 1.3.1 specification](https://pmbus.org/wp-content/uploads/2022/01/PMBus-Specification-Rev-1-3-1-Part-II-20150313.pdf). Where the specification leaves a choice to the maker, the simulator copies a real part, and the foot of the page says which one.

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
| `src/content` | Missions, code examples and sources |
| `src/components` | The page |
| `scripts/print` | Templates for the three PDFs. `npm run print` rebuilds them and needs Playwright. |
| `tests` | Protocol rules, a worked solution for every mission, and a check of the answer key |

Every push to `main` runs the tests and publishes the site with GitHub Pages.

---

PMBus and SMBus are marks of SMIF, Inc., the System Management Interface Forum. This free, non-commercial project is not affiliated with it.
