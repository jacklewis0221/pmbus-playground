// Where each chip's data sheet lives. Three are one-page sheets written for this
// site. The fourth is TI's own PDF, so its links open at the page that matters.

import { tiPage } from '../engine/tps546d24a.ts';
import type { ChipId } from '../engine/world.ts';

export interface Sheet {
  chip: ChipId;
  part: string;
  href: string;
  /** What the link says. */
  label: string;
}

/** Table 7-6, the list of commands. */
export const TI_LIST = 36;
/** Table 7-14, the list of addresses. */
export const TI_ADDRESSES = 43;

const PARTS: Readonly<Record<ChipId, string>> = { fan: 'FAN1', reg: 'REG2', light: 'LITE1', ti: 'TPS546D24A' };

/** `page` only matters for TI's sheet. The others have just the one. */
export function sheetOf(chip: ChipId, page = TI_LIST): Sheet {
  const part = PARTS[chip];
  if (chip === 'ti') return { chip, part, href: tiPage(page), label: `TI data sheet, page ${page}` };
  return { chip, part, href: `./print/${part.toLowerCase()}-data-sheet.pdf`, label: `${part} data sheet` };
}
