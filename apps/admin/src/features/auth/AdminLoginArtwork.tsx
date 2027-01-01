import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { useRef, type PointerEvent as ReactPointerEvent } from "react";
import "./admin-login.css";

gsap.registerPlugin(useGSAP);

type LoginArtworkProps = {
  activeField?: "account" | "password" | "code";
  emphasis?: "code" | "submit";
};

function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function AdminLoginArtwork({
  activeField,
  emphasis
}: LoginArtworkProps) {
  const scope = useRef<HTMLDivElement>(null);
  const backFloat = useRef<HTMLDivElement>(null);
  const middleFloat = useRef<HTMLDivElement>(null);
  const frontFloat = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLDivElement>(null);
  const middle = useRef<HTMLDivElement>(null);
  const front = useRef<HTMLDivElement>(null);
  const dot = useRef<HTMLSpanElement>(null);
  const bookmark = useRef<HTMLDivElement>(null);

  const { contextSafe } = useGSAP(
    () => {
      if (
        !back.current ||
        !middle.current ||
        !front.current ||
        !dot.current ||
        !bookmark.current ||
        !backFloat.current ||
        !middleFloat.current ||
        !frontFloat.current
      ) {
        return;
      }

      gsap.set([backFloat.current, middleFloat.current, frontFloat.current], {
        x: 0,
        y: 0,
        rotation: 0,
        transformOrigin: "50% 80%"
      });
      gsap.set(back.current, {
        x: 0,
        y: 0,
        rotation: 11,
        rotationY: 0,
        transformOrigin: "50% 80%"
      });
      gsap.set(middle.current, {
        x: 0,
        y: 0,
        rotation: 3,
        rotationY: 0,
        transformOrigin: "50% 80%"
      });
      gsap.set(front.current, {
        x: 0,
        y: activeField ? -3 : 0,
        rotation: activeField ? -8.5 : -9,
        rotationY: 0,
        scale: activeField ? 1.012 : 1,
        transformOrigin: "50% 80%"
      });
      gsap.set(dot.current, { scale: 1, opacity: 1 });
      gsap.set(bookmark.current, {
        rotation: 0,
        scaleY: 1,
        transformOrigin: "50% 0%"
      });

      const media = gsap.matchMedia();
      media.add(
        { reduceMotion: "(prefers-reduced-motion: reduce)" },
        ({ conditions }) => {
          if (conditions?.reduceMotion) return;

          if (emphasis === "code") {
            gsap
              .timeline({ defaults: { ease: "power2.out" } })
              .to(dot.current, { scale: 1.18, duration: 0.18 })
              .to(dot.current, { scale: 1, duration: 0.42 });
            gsap
              .timeline({ defaults: { ease: "power2.out" } })
              .to(bookmark.current, { scaleY: 1.08, duration: 0.2 })
              .to(bookmark.current, { scaleY: 1, duration: 0.4 });
          }

          if (emphasis === "submit") {
            gsap
              .timeline({ defaults: { ease: "power3.out" } })
              .to(front.current, { scale: 1.018, duration: 0.22 })
              .to(front.current, { scale: 1, duration: 0.5 });
            gsap
              .timeline({ defaults: { ease: "power2.out" } })
              .to(dot.current, { scale: 1.12, duration: 0.18 })
              .to(dot.current, { scale: 1, duration: 0.42 });
          }
        }
      );

      return () => media.revert();
    },
    { dependencies: [activeField, emphasis], revertOnUpdate: true, scope }
  );

  const handlePointerEnter = contextSafe(
    (_event: ReactPointerEvent<HTMLDivElement>) => {
      if (
        prefersReducedMotion() ||
        !backFloat.current ||
        !middleFloat.current ||
        !frontFloat.current ||
        !bookmark.current
      ) {
        return;
      }

      gsap
        .timeline({ defaults: { ease: "power3.out" } })
        .to(backFloat.current, { y: -5, rotation: -0.6, duration: 0.62 }, 0)
        .to(middleFloat.current, { y: 7, rotation: 0.8, duration: 0.56 }, 0.04)
        .to(frontFloat.current, { y: -6, rotation: 0.5, duration: 0.68 }, 0.1)
        .to(bookmark.current, { rotation: -6, duration: 0.22 }, 0.2)
        .to(bookmark.current, { rotation: 2, duration: 0.22 })
        .to(bookmark.current, { rotation: 0, duration: 0.3 });
    }
  );

  const handlePointerLeave = contextSafe(() => {
    if (
      !backFloat.current ||
      !middleFloat.current ||
      !frontFloat.current ||
      !bookmark.current
    ) {
      return;
    }

    gsap
      .timeline({ defaults: { ease: "power3.out" } })
      .to(
        [backFloat.current, middleFloat.current, frontFloat.current],
        { y: 0, rotation: 0, duration: 0.62 },
        0
      )
      .to(bookmark.current, { rotation: 0, duration: 0.45 }, 0);
  });

  return (
    <div
      ref={scope}
      className="admin-login__artwork"
      aria-hidden
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
    >
      <div ref={backFloat} className="admin-login__paper-float">
        <div
          ref={back}
          className="admin-login__paper admin-login__paper--back"
        />
      </div>
      <div ref={middleFloat} className="admin-login__paper-float">
        <div
          ref={middle}
          className="admin-login__paper admin-login__paper--middle"
        />
      </div>
      <div ref={frontFloat} className="admin-login__paper-float">
        <div
          ref={front}
          className="admin-login__paper admin-login__paper--front"
        >
          <div className="admin-login__letterform">
            Aa
            <span ref={dot} className="admin-login__letter-dot" />
          </div>
          <div className="admin-login__paper-word">
            possibility<span>/ˌpɒsəˈbɪləti/</span>
          </div>
          <div className="admin-login__paper-definition">
            <span>n.</span> 可能性；可能发生的事
          </div>
          <div ref={bookmark} className="admin-login__bookmark" />
        </div>
      </div>
    </div>
  );
}
