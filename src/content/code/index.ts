// Every language the site can write the message in, in tab order.

import { c } from './c.ts';
import { cpp } from './cpp.ts';
import { csharp } from './csharp.ts';
import type { Job } from './job.ts';
import { python } from './python.ts';

export { shorthand } from './bytes.ts';
export { jobOf, type Job } from './job.ts';

export type Language = 'python' | 'c' | 'cpp' | 'csharp';

export const LANGUAGES: ReadonlyArray<{ id: Language; label: string; write: (job: Job) => string }> = [
  { id: 'python', label: 'Python', write: python },
  { id: 'c', label: 'C', write: c },
  { id: 'cpp', label: 'C++', write: cpp },
  { id: 'csharp', label: 'C#', write: csharp },
];
