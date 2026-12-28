// Everything that can change on the page, in one reducer. The engine stays pure:
// this file decides when a trip is only a draft and when it really happened.

import { MISSIONS, missionById, type Mission } from './content/missions.ts';
import { presetsFor } from './engine/commands.ts';
import { settingOf } from './engine/device.ts';
import { byteItems, simulate, type Message, type Trip } from './engine/simulate.ts';
import { tellStory, type Story } from './engine/story.ts';
import { chipAt, createWorld, setTrouble, type ChipId, type Trouble, type World } from './engine/world.ts';

/** draft: being built. running / stepping: on the line. done: arrived. */
export type Phase = 'draft' | 'running' | 'stepping' | 'done';

export interface LogEntry {
  id: number;
  trip: Trip;
  story: Story;
  /** Logged while a puzzle was still open, so the answer stays covered. */
  sealed: boolean;
}

export interface State {
  world: World;
  msg: Message;
  /** The chip the value levers were last set up for. */
  owner: ChipId | null;
  phase: Phase;
  trip: Trip | null;
  /** Position of the item on the move while running or stepping. */
  cursor: number;
  /** Item the student asked Pip about. */
  picked: number | null;
  predict: boolean;
  /** What the student expects to come back, as typed. */
  guess: string;
  /** Has the real chip answered yet? Its address is in its data sheet, so the page does not give it away. */
  found: boolean;
  log: LogEntry[];
  trips: number;
  missionId: string | null;
  seen: string[];
  solved: boolean;
  wrong: number;
  hints: number;
  stamped: string[];
  /** The mission that has just been completed, for the celebration. */
  fresh: string | null;
}

export const DEFAULT_MESSAGE: Message = { addr: 0x5a, rw: 0, dir: 'ask', cmd: 0x8b, value: 0, pec: false, extra: 0, zap: null };

export type Action =
  | { type: 'patch'; patch: Partial<Message> }
  | { type: 'suggest'; patch?: Partial<Message>; trouble?: Partial<Trouble> }
  | { type: 'send' }
  | { type: 'step' }
  | { type: 'cursor'; to: number }
  | { type: 'arrive' }
  | { type: 'pick'; id: number | null }
  | { type: 'predict'; on: boolean }
  | { type: 'guess'; text: string }
  | { type: 'trouble'; change: Partial<Trouble> }
  | { type: 'reset' }
  | { type: 'mission'; id: string | null }
  | { type: 'hint' }
  | { type: 'answer'; value: number }
  | { type: 'dismiss' }
  | { type: 'load'; from: Partial<Opening> };

export interface Opening {
  msg: Partial<Message>;
  trouble: Partial<Trouble>;
  missionId: string | null;
  predict: boolean;
}

/** Lever positions to start from when the command, direction or chip changes. */
function startingValue(w: World, msg: Message): number {
  if (msg.cmd === 0x1a) return 0x8b;
  if (msg.dir === 'ask') return msg.cmd === 0x1b ? 0x7a : 0;
  const chip = chipAt(w, msg.addr);
  const presets = presetsFor(msg.cmd, chip?.id === 'ti');
  if (presets?.length === 1) return presets[0].value; // "clear all eight"
  return chip ? settingOf(w, chip, msg.cmd) : 0;
}

/** Apply a change to the message and keep the rest of it sensible. */
export function amend(w: World, msg: Message, owner: ChipId | null, patch: Partial<Message>): { msg: Message; owner: ChipId | null } {
  const next: Message = { ...msg, ...patch };
  const chip = chipAt(w, next.addr);
  const moved = next.cmd !== msg.cmd || next.dir !== msg.dir || (chip !== null && chip.id !== owner);
  if (moved && patch.value === undefined) next.value = startingValue(w, next);
  if (next.zap) {
    const bytes = byteItems(simulate(w, { ...next, zap: null })).length;
    if (next.zap.byte >= bytes) next.zap = { ...next.zap, byte: bytes - 1 };
  }
  return { msg: next, owner: chip?.id ?? owner };
}

export function initialState(opening: Partial<Opening> = {}): State {
  const blank: State = {
    world: createWorld(),
    msg: DEFAULT_MESSAGE,
    owner: 'reg',
    phase: 'draft',
    trip: null,
    cursor: 0,
    picked: null,
    predict: false,
    guess: '',
    found: false,
    log: [],
    trips: 0,
    missionId: null,
    seen: [],
    solved: false,
    wrong: 0,
    hints: 0,
    stamped: [],
    fresh: null,
  };
  return open(blank, opening);
}

function open(s: State, from: Partial<Opening>): State {
  if (from.missionId) return startMission(s, from.missionId);
  const world = from.trouble ? setTrouble(createWorld(), from.trouble) : createWorld();
  const { msg, owner } = amend(world, DEFAULT_MESSAGE, 'reg', from.msg ?? {});
  return { ...s, ...settled, world, msg, owner, predict: from.predict ?? false, found: s.found || owner === 'ti', missionId: null, seen: [], solved: false };
}

const settled = { phase: 'draft', trip: null, cursor: 0, picked: null, guess: '', fresh: null, wrong: 0, hints: 0 } as const satisfies Partial<State>;

function startMission(s: State, id: string): State {
  const mission = missionById(id);
  if (!mission) return s;
  let world = createWorld();
  mission.start.prepare?.(world);
  if (mission.start.trouble) world = setTrouble(world, mission.start.trouble);
  const { msg, owner } = amend(world, DEFAULT_MESSAGE, 'reg', mission.start.msg ?? {});
  return { ...s, ...settled, world, msg, owner, predict: mission.start.predict ?? false, found: s.found || owner === 'ti', missionId: id, seen: [], solved: false };
}

/** Is the site keeping quiet about the answer? */
export function isSealed(s: State): boolean {
  const puzzle = missionById(s.missionId)?.puzzle;
  return puzzle?.cmd !== undefined && !s.solved && s.msg.dir === 'ask' && s.msg.cmd === puzzle.cmd;
}

/** The trip has arrived: make its consequences real and check the mission. */
function arrive(s: State): State {
  const { trip } = s;
  if (!trip || s.phase === 'done' || s.phase === 'draft') return s;
  const entry: LogEntry = { id: s.trips + 1, trip, story: tellStory(trip), sealed: isSealed(s) };
  const next: State = {
    ...s,
    world: trip.after,
    found: s.found || trip.chip === 'ti',
    phase: 'done',
    cursor: trip.items.length,
    log: [entry, ...s.log].slice(0, 40),
    trips: s.trips + 1,
  };
  return grade(next, trip);
}

function grade(s: State, trip: Trip): State {
  const mission = missionById(s.missionId);
  if (!mission || s.stamped.includes(mission.id) && complete(mission, s)) return s;
  const seen = new Set(s.seen);
  for (const step of mission.steps) {
    // One trip ticks one step, so "ask again" really means asking again. A few steps may share.
    if (seen.size > s.seen.length && !step.shares) break;
    if (!seen.has(step.id) && step.met(trip, seen, s.guess)) seen.add(step.id);
  }
  return stamp({ ...s, seen: [...seen] }, mission);
}

export const complete = (m: Mission, s: Pick<State, 'seen' | 'solved'>): boolean =>
  m.steps.every((step) => s.seen.includes(step.id)) && (!m.puzzle || s.solved);

function stamp(s: State, mission: Mission): State {
  if (!complete(mission, s)) return s;
  return { ...s, fresh: mission.id, stamped: s.stamped.includes(mission.id) ? s.stamped : [...s.stamped, mission.id] };
}

const toDraft = (s: State): State => ({ ...s, phase: 'draft', trip: null, cursor: 0, picked: null, fresh: null });
/** A new message needs a new guess. */
const newMessage = (s: State): State => ({ ...toDraft(arrive(s)), guess: '' });

export function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'patch': {
      const s = newMessage(state);
      return { ...s, ...amend(s.world, s.msg, s.owner, action.patch) };
    }
    case 'suggest': {
      const s = newMessage(state);
      const world = action.trouble ? setTrouble(s.world, action.trouble) : s.world;
      return { ...s, world, ...amend(world, s.msg, s.owner, action.patch ?? {}) };
    }
    case 'send': {
      // Pressing the button while a train is on the line brings it straight in.
      if (state.phase === 'running' || state.phase === 'stepping') return arrive(state);
      const s = state;
      return { ...s, phase: 'running', trip: simulate(s.world, s.msg), cursor: 0, picked: null, fresh: null };
    }
    case 'step': {
      if (state.phase === 'stepping') return reducer(state, { type: 'cursor', to: state.cursor + 1 });
      const s = arrive(state);
      return { ...s, phase: 'stepping', trip: simulate(s.world, s.msg), cursor: 0, picked: null, fresh: null };
    }
    case 'cursor':
      if (!state.trip || (state.phase !== 'running' && state.phase !== 'stepping')) return state;
      return action.to >= state.trip.items.length ? arrive(state) : { ...state, cursor: Math.max(0, action.to), picked: null };
    case 'arrive':
      return arrive(state);
    case 'pick':
      return { ...state, picked: state.picked === action.id ? null : action.id };
    case 'predict':
      return { ...newMessage(state), predict: action.on };
    case 'guess': {
      // Typing after the reply is in means another go, so the answer goes back under its cover.
      const s = state.phase === 'draft' ? state : toDraft(arrive(state));
      return { ...s, guess: action.text };
    }
    case 'trouble': {
      const s = newMessage(state);
      return { ...s, world: setTrouble(s.world, action.change) };
    }
    case 'reset':
      return state.missionId ? startMission(state, state.missionId) : { ...open(state, {}), predict: state.predict };
    case 'mission':
      return action.id ? startMission(state, action.id) : { ...toDraft(arrive(state)), missionId: null, seen: [], solved: false, hints: 0, wrong: 0 };
    case 'hint': {
      const mission = missionById(state.missionId);
      return { ...state, hints: Math.min(mission?.hints.length ?? 0, state.hints + 1) };
    }
    case 'answer': {
      const mission = missionById(state.missionId);
      if (!mission?.puzzle || state.solved) return state;
      if (Math.abs(action.value - mission.puzzle.answer) > (mission.puzzle.within ?? 0.005)) return { ...state, wrong: state.wrong + 1 };
      const log = state.log.map((e) => ({ ...e, sealed: false }));
      return stamp({ ...state, solved: true, log }, mission);
    }
    case 'dismiss':
      return { ...state, fresh: null };
    case 'load':
      return open(state, action.from);
  }
}

export const allStamped = (s: State): boolean => s.stamped.length === MISSIONS.length;
