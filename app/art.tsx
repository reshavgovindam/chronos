"use client";
import { useEffect, useRef, useState } from "react";
export function Seal({ variant = 0 }: { variant?: number }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 120 96"
      fill="none"
      stroke="currentColor"
    >
      {Array.from({ length: 15 }, (_, i) => (
        <ellipse
          key={i}
          cx={39 + i * 3}
          cy="48"
          rx={17 + (variant % 3) * 4}
          ry="40"
          transform={
            "rotate(" +
            (variant % 2 ? -1 : 1) * (i * (2 + variant) - 24) +
            " " +
            (39 + i * 3) +
            " 48)"
          }
        />
      ))}
    </svg>
  );
}
export function Sculpture() {
  const host = useRef<HTMLDivElement>(null),
    [turn, rotate] = useState(0),
    angle = useRef(0);
  useEffect(() => {
    angle.current = turn;
  }, [turn]);
  useEffect(() => {
    const el = host.current!;
    let disposed = false,
      cleanup = () => {};
    async function show() {
      const T = await import("three");
      if (disposed) return;
      const canvas = document.createElement("canvas");
      if (!canvas.getContext("webgl2")) return;
      const renderer = new T.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
      });
      renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
      const scene = new T.Scene(),
        camera = new T.PerspectiveCamera(40, 1, 0.1, 50);
      camera.position.z = 9;
      const group = new T.Group(),
        form = new T.TorusKnotGeometry(1.65, 0.53, 256, 24, 2, 3),
        paint = new T.MeshStandardMaterial({
          color: 0x950d30,
          roughness: 0.38,
          metalness: 0.22,
        });
      group.add(new T.Mesh(form, paint));
      const sphere = new T.SphereGeometry(0.3, 32, 20),
        blue = new T.MeshStandardMaterial({ color: 0x123ee0 });
      group.add(new T.Mesh(sphere, blue));
      const light = new T.DirectionalLight(0xffefe2, 4);
      light.position.set(-4, 5, 3);
      scene.add(group, light, new T.HemisphereLight(0xfff9e7, 0xc58e8c, 1.6));
      el.append(canvas);
      const reduce = matchMedia("(prefers-reduced-motion: reduce)");
      let frame = 0,
        last = -1;
      function draw() {
        const rect = el.getBoundingClientRect();
        if (rect.bottom > 0 && rect.top < innerHeight) {
          const next =
            angle.current / 57.3 +
            (reduce.matches ? 0 : (rect.top / innerHeight) * 2);
          if (next !== last) {
            group.rotation.set(0.45, next, 0.2);
            renderer.render(scene, camera);
            last = next;
          }
        }
        frame = requestAnimationFrame(draw);
      }
      const size = new ResizeObserver(() => {
        renderer.setSize(el.clientWidth, el.clientWidth);
        last = Infinity;
      });
      size.observe(el);
      draw();
      cleanup = () => {
        size.disconnect();
        cancelAnimationFrame(frame);
        canvas.remove();
        for (const item of [sphere, blue, paint, form, renderer])
          item.dispose();
      };
    }
    show().catch(() => cleanup());
    return () => {
      disposed = true;
      cleanup();
    };
  }, []);
  return (
    <div className="piece">
      <div
        ref={host}
        role="img"
        aria-label="A folded red loop surrounding a blue sphere"
      >
        <div style={{ transform: "rotate(" + turn + "deg)" }}>
          <Seal variant={5} />
        </div>
      </div>
      <label>
        Rotate sculpture
        <input
          type="range"
          min={-180}
          max={180}
          value={turn}
          onChange={(e) => rotate(+e.target.value)}
        />
        {turn}°
      </label>
    </div>
  );
}
export const rooms = [
  "Exhibition",
  "Studio",
  "Scheduler",
  "Observatory",
  "Archive",
  "Templates",
  "Developers",
];
export function Landing() {
  return (
    <>
      <div className="hero">
        <div className="title">
          <small>
            <b /> VARA NETWORK　 /　 EXHIBITION 01
          </small>
          <h1>
            An Exhibition
            <br />
            of <em>Programmable</em>
            <br />
            Time<span>.</span>
          </h1>
          <p>
            Compose, schedule and observe automated workflows on Vara Network.
          </p>
          <a className="primary" href="#studio">
            Enter Studio <span>↗</span>
          </a>
        </div>
        <figure>
          <div className="portal">
            <img
              src="/interval.png"
              alt="A ribbed burgundy knot suspends a cobalt sphere in a sunlit limestone gallery."
            />
          </div>
          <figcaption>
            Fig. 01　 <i>Continuum</i> <span>01 / 02</span>
          </figcaption>
        </figure>
      </div>
      <a className="down" href="#installation">
        ↓　 Scroll to explore
      </a>
      <div className="installation" id="installation">
        <Sculpture />
        <div>
          <small>FIG. 02　 /　 INTERACTIVE STUDY</small>
          <h2>
            The shape
            <br />
            of <em>recurrence.</em>
          </h2>
          <p>
            Each loop returns to its starting point. Each pass spends a finite
            budget. Follow a recurring pulse from its first block to its last.
          </p>
          <a href="#templates">Explore the collection ↗</a>
        </div>
      </div>
      <div className="directory">
        {rooms.slice(1).map((name, i) => (
          <a key={name} href={"#" + name.toLowerCase()}>
            <small>0{i + 1}</small>
            {name}
            <span>↗</span>
          </a>
        ))}
      </div>
    </>
  );
}
