import { useEffect, useMemo, useReducer, useRef } from 'react';
import { CodePanel } from './components/CodePanel.tsx';
import { CommandMap } from './components/CommandMap.tsx';
import { Console, Launch } from './components/Console.tsx';
import { Decoder } from './components/Decoder.tsx';
import { Header } from './components/Header.tsx';
import { MissionStrip } from './components/MissionStrip.tsx';
import { Missions } from './components/Missions.tsx';
import { Sheets } from './components/Sheets.tsx';
import { Stage } from './components/Stage.tsx';
import { Footer, Teachers } from './components/Teachers.tsx';
import { TripLog } from './components/TripLog.tsx';
import { Wires } from './components/Wires.tsx';
import { useNarrow, usePhone } from './components/hooks.ts';
import { missionById } from './content/missions.ts';
import { modeOf } from './engine/decode.ts';
import { simulate } from './engine/simulate.ts';
import { tellStory } from './engine/story.ts';
import { chipAt, type ChipId } from './engine/world.ts';
import { fromHash } from './link.ts';
import { initialState, isSealed, reducer } from './state.ts';
import './App.css';

const opening = () => initialState(fromHash(window.location.hash) ?? { missionId: 'first-reading' });

export function App() {
  const [state, dispatch] = useReducer(reducer, null, opening);
  const draft = useMemo(() => simulate(state.world, state.msg), [state.world, state.msg]);
  const trip = state.phase === 'draft' || !state.trip ? draft : state.trip;

  // A teacher's link pasted into an open tab should still work.
  useEffect(() => {
    const onHash = () => {
      const from = fromHash(window.location.hash);
      if (from) dispatch({ type: 'load', from });
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // The page is drawn after the browser looks for the place a link points at, so go there now.
  // The fonts arrive a moment later and change how tall everything is, so go once more then,
  // unless the reader has started moving.
  useEffect(() => {
    const id = window.location.hash.slice(1);
    const place = id && !id.includes('=') ? document.getElementById(id) : null;
    if (!place) return;
    const go = () => place.scrollIntoView({ behavior: 'instant' });
    const moved = new AbortController();
    for (const sign of ['wheel', 'touchmove', 'pointerdown', 'keydown']) window.addEventListener(sign, () => moved.abort(), { passive: true, signal: moved.signal });
    go();
    void document.fonts.ready.then(() => {
      if (!moved.signal.aborted) go();
      moved.abort();
    });
    return () => moved.abort();
  }, []);

  const hidden = useMemo(() => {
    const secret = new Set<ChipId>();
    if (!state.found) secret.add('ti');
    if (missionById(state.missionId)?.hideAddresses) for (const id of ['fan', 'light'] as const) if (!state.seen.includes(id)) secret.add(id);
    return secret;
  }, [state.missionId, state.seen, state.found]);

  const story = useMemo(() => tellStory(trip), [trip]);
  const target = chipAt(state.world, state.msg.addr);
  const sealed = isSealed(state);
  const guessing = (state.predict || sealed) && state.phase !== 'done';

  /** Lower sections change the levers, so bring the console back into view. */
  const toTop = () => document.getElementById('play')?.scrollIntoView({ block: 'start' });

  // On a phone the ticket may be off screen when a mission moves on, so go and look at it.
  const narrow = useNarrow();
  const phone = usePhone();
  const progress = `${state.missionId}:${state.seen.length}:${state.fresh ?? ''}`;
  const before = useRef(progress);
  useEffect(() => {
    if (before.current === progress) return;
    before.current = progress;
    if (narrow && state.phase === 'done') toTop();
  }, [narrow, progress, state.phase]);

  return (
    <>
      <Header state={state} />
      <main>
        <div className="play" id="play">
          {phone && <MissionStrip state={state} dispatch={dispatch} />}
          <Stage state={state} trip={trip} hidden={hidden} dispatch={dispatch} />
          {!phone && <MissionStrip state={state} dispatch={dispatch} />}
          <Console state={state} trip={trip} hidden={hidden} dispatch={dispatch} />
          {narrow && (
            <div className="sendbar">
              <Launch state={state} dispatch={dispatch} />
            </div>
          )}
        </div>
        <Missions
          state={state}
          onStart={(id) => {
            dispatch({ type: 'mission', id });
            toTop();
          }}
        />
        <Sheets
          world={state.world}
          found={state.found}
          onTry={() => {
            dispatch({ type: 'patch', patch: { addr: 0x5b, rw: 0, dir: 'ask', cmd: 0x51, pec: false, extra: 0, zap: null } });
            dispatch({ type: 'predict', on: true });
            dispatch({ type: 'guess', text: '54 F1' });
            toTop();
          }}
          onMission={(id) => {
            dispatch({ type: 'mission', id });
            toTop();
          }}
        />
        <Decoder
          trip={trip}
          decode={story.decode}
          sealed={sealed}
          guessing={guessing}
          onSuggest={(s) => {
            dispatch({ type: 'suggest', patch: s.patch, trouble: s.trouble });
          }}
        />
        <Wires trip={trip} covered={guessing} />
        <CommandMap
          world={state.world}
          current={state.msg.cmd}
          target={target}
          hidden={hidden}
          onLoad={(cmd, dir) => {
            dispatch({ type: 'patch', patch: { cmd, dir } });
            toTop();
          }}
        />
        <CodePanel trip={trip} mode={modeOf(target)} covered={guessing} />
        <TripLog
          log={state.log}
          onAgain={(msg) => {
            dispatch({ type: 'patch', patch: msg });
            toTop();
          }}
        />
        <Teachers />
      </main>
      <Footer />
    </>
  );
}
