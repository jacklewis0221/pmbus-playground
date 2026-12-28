// The trip in the shorthand used by data sheets and the posters.

import { hex } from '../../engine/bits.ts';
import { byteItems, type Trip } from '../../engine/simulate.ts';

export function shorthand(trip: Trip): string {
  const line = trip.items.map((i) => (i.kind === 'byte' ? `${hex(i.wire)} ${i.ack ? 'A' : 'N'}` : { start: 'S', restart: 'Sr', stop: 'P' }[i.kind])).join(' ');
  const bits = byteItems(trip)
    .map((b) => `${hex(b.wire)}  ${b.wire.toString(2).padStart(8, '0').replace(/(.{4})/, '$1 ')}  ${b.ack ? 'A' : 'N'}  ${b.driver === 'host' ? 'host' : 'chip'}`)
    .join('\n');
  return `${line}\n\nhex  bits       9th  sent by\n${bits.replaceAll('  A  ', '  A    ').replaceAll('  N  ', '  N    ')}\n\nS START   Sr repeated START   P STOP   A ACK   N NACK\n`;
}
