"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";

/** Alfred watches the pointer inside this distance, and gradually loses interest towards the edge of it. */
const WATCH_RADIUS = 420;
const EYE_OFFSET = 28;

type Pose = { lookX: number; lookY: number; joy: number; blink: number };
const REST: Pose = { lookX: 0, lookY: 0, joy: 0, blink: 0 };

const mix = (from: number, to: number, amount: number) => from + (to - from) * amount;
const n = (value: number) => value.toFixed(2);

/** The face as SVG values, in the 320 x 268 space of the head image. `joy` runs from calm (0) to delighted (1). */
function draw({ lookX, lookY, joy, blink }: Pose) {
  const mouth = mix(8.2, 16.9, joy);
  return {
    // The whole face slides, as if the head turned, and the eyes travel further than the face.
    face: `translate(${n(160.5 + lookX * 9)} ${n(136 + lookY * 6)})`,
    eyes: `translate(${n(lookX * 8)} ${n(lookY * 6)})`,
    eyeRx: n(mix(5.4, 7, joy)),
    eyeRy: n(Math.max(1.3, mix(10.5, 14, joy) * (1 - blink))),
    brows: `translate(${n(lookX * 3)} ${n(mix(-27.5, -31.5, joy) + lookY * 3)})`,
    mouth: `M${n(-mouth)} 17Q0 ${n(mix(22.2, 42, joy))} ${n(mouth)} 17Q0 ${n(mix(22, 25, joy))} ${n(-mouth)} 17Z`,
  };
}

const still = draw(REST);

/** Alfred, the Harness mascot. His eyes follow the pointer, and he smiles while the link around him is hovered or focused. */
export function HarnessFace() {
  const root = useRef<HTMLSpanElement>(null);
  const face = useRef<SVGGElement>(null);
  const eyes = useRef<SVGGElement>(null);
  const brows = useRef<SVGGElement>(null);
  const mouth = useRef<SVGPathElement>(null);

  useEffect(() => {
    const box = root.current;
    const link = box?.closest("a");
    if (!box || !link) return;

    const events = new AbortController();
    const options = { signal: events.signal, passive: true };
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const now: Pose = { ...REST };
    const goal: Pose = { ...REST };
    let frame = 0;
    let last = 0;
    let blinkTimer = 0;

    function paint() {
      const next = draw(now);
      face.current?.setAttribute("transform", next.face);
      eyes.current?.setAttribute("transform", next.eyes);
      eyes.current?.querySelectorAll("ellipse").forEach((eye) => {
        eye.setAttribute("rx", next.eyeRx);
        eye.setAttribute("ry", next.eyeRy);
      });
      brows.current?.setAttribute("transform", next.brows);
      mouth.current?.setAttribute("d", next.mouth);
    }

    // Runs only until the face reaches its goal, so an idle page does no work.
    function step(time: number) {
      const elapsed = Math.min(50, time - last) / 1000;
      last = time;
      let moving = false;
      for (const key of ["lookX", "lookY", "joy", "blink"] as const) {
        const speed = key === "blink" ? 38 : 11;
        now[key] = reduced.matches ? goal[key] : mix(now[key], goal[key], 1 - Math.exp(-elapsed * speed));
        if (Math.abs(goal[key] - now[key]) < 0.004) now[key] = goal[key];
        else moving = true;
      }
      paint();
      frame = moving ? requestAnimationFrame(step) : 0;
    }

    function wake() {
      if (frame) return;
      last = performance.now();
      frame = requestAnimationFrame(step);
    }

    function react() {
      goal.joy = link!.matches(":hover, :focus-visible") ? 1 : 0;
      wake();
    }

    function rest() {
      goal.lookX = goal.lookY = goal.joy = 0;
      wake();
    }

    function blinkLater() {
      blinkTimer = window.setTimeout(() => {
        if (!reduced.matches && !document.hidden) {
          goal.blink = 1;
          wake();
          window.setTimeout(() => { goal.blink = 0; if (!events.signal.aborted) wake(); }, 110);
        }
        blinkLater();
      }, 2600 + Math.random() * 3200);
    }

    window.addEventListener("pointermove", (event) => {
      if (event.pointerType === "touch" || reduced.matches) return;
      const area = box.getBoundingClientRect();
      const dx = event.clientX - (area.left + area.width / 2);
      const dy = event.clientY - (area.top + area.height / 2);
      const distance = Math.hypot(dx, dy);
      const interest = Math.max(0, Math.min(1, (WATCH_RADIUS - distance) / 140));
      // Full gaze from 34 px out; closer than that the eyes ease back to the middle.
      const reach = interest / Math.max(34, distance);
      const lookX = dx * reach;
      const lookY = dy * reach;
      if (lookX === goal.lookX && lookY === goal.lookY) return;
      goal.lookX = lookX;
      goal.lookY = lookY;
      wake();
    }, options);
    document.documentElement.addEventListener("pointerleave", rest, options);
    for (const type of ["pointerenter", "pointerleave", "focus", "blur"]) link.addEventListener(type, react, options);
    blinkLater();

    return () => {
      events.abort();
      cancelAnimationFrame(frame);
      window.clearTimeout(blinkTimer);
    };
  }, []);

  return (
    <span className="harness-face" aria-hidden="true" ref={root}>
      <Image src="/images/harness/alfred-head.webp" alt="" width={160} height={134} priority />
      <svg viewBox="0 0 320 268" fill="#fff9ed" stroke="#fff9ed" strokeLinecap="round" strokeLinejoin="round">
        <g ref={face} transform={still.face}>
          <g ref={brows} transform={still.brows} fill="none" strokeWidth="2.6">
            <path d={`M${-EYE_OFFSET - 8.5} 0q8.5 -6.2 17 0`} />
            <path d={`M${EYE_OFFSET - 8.5} 0q8.5 -6.2 17 0`} />
          </g>
          <g ref={eyes} transform={still.eyes} stroke="none">
            <ellipse cx={-EYE_OFFSET} cy={-4.5} rx={still.eyeRx} ry={still.eyeRy} />
            <ellipse cx={EYE_OFFSET} cy={-4.5} rx={still.eyeRx} ry={still.eyeRy} />
          </g>
          <path ref={mouth} d={still.mouth} strokeWidth="2.8" />
        </g>
      </svg>
    </span>
  );
}
