import { Fragment } from 'react';

/** Plain strings with "2^−9" in them, shown with a real superscript. */
export function Rich({ children }: { children: string }) {
  return children.split(/\^([−-]?\d+)/).map((part, i) => (i % 2 ? <sup key={i}>{part}</sup> : <Fragment key={i}>{part}</Fragment>));
}
