import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { useRef, type PointerEvent as ReactPointerEvent } from "react";
import "./admin-login.css";

gsap.registerPlugin(useGSAP);

type LoginArtworkProps = {
  activeField?: "account" | "password" | "code";
  emphasis?: "code" | "submit";
};

type PointerSetter = ReturnType<typeof gsap.quickTo>;

type PointerSetters = Partial<
  Record<
    | "backX"
    | "backY"
    | "backYaw"
    | "middleX"
    | "middleY"
    | "middleYaw"
    | "frontX"
    | "frontY"
    | "frontYaw",
    PointerSetter
  >
>;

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
  const pointerSetters = useRef<PointerSetters>({});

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

      pointerSetters.current = {
        backX: gsap.quickTo(back.current, "x", {
          duration: 0.56,
          ease: "power3.out"
        }),
        backY: gsap.quickTo(back.current, "y", {
          duration: 0.56,
          ease: "power3.out"
        }),
        backYaw: gsap.quickTo(back.current, "rotationY", {
          duration: 0.56,
          ease: "power3.out"
        }),
        middleX: gsap.quickTo(middle.current, "x", {
          duration: 0.48,
          ease: "power3.out"
        }),
        middleY: gsap.quickTo(middle.current, "y", {
          duration: 0.48,
          ease: "power3.out"
        }),
        middleYaw: gsap.quickTo(middle.current, "rotationY", {
          duration: 0.48,
          ease: "power3.out"
        }),
        frontX: gsap.quickTo(front.current, "x", {
          duration: 0.4,
          ease: "power3.out"
        }),
        frontY: gsap.quickTo(front.current, "y", {
          duration: 0.4,
          ease: "power3.out"
        }),
        frontYaw: gsap.quickTo(front.current, "rotationY", {
          duration: 0.4,
          ease: "power3.out"
        })
      };

      const media = gsap.matchMedia();
      media.add(
        { reduceMotion: "(prefers-reduced-motion: reduce)" },
        ({ conditions }) => {
          if (conditions?.reduceMotion) return;

          gsap
            .timeline({
              defaults: { ease: "sine.inOut" },
              repeat: -1,
              yoyo: true
            })
            .to(backFloat.current, { y: -8, rotation: -0.8, duration: 5.8 }, 0)
            .to(
              middleFloat.current,
              { y: 10, rotation: 1.1, duration: 6.6 },
              0.25
            )
            .to(
              frontFloat.current,
              { y: -7, rotation: 0.7, duration: 7.4 },
              0.5
            );
          gsap.to(bookmark.current, {
            rotation: -6,
            duration: 2.8,
            ease: "sine.inOut",
            repeat: -1,
            yoyo: true
          });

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

  const handlePointerMove = contextSafe(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (
        prefersReducedMotion() ||
        !scope.current ||
        !back.current ||
        !middle.current ||
        !front.current
      ) {
        return;
      }

      const bounds = scope.current.getBoundingClientRect();
      const x = (event.clientX - bounds.left) / bounds.width - 0.5;
      const y = (event.clientY - bounds.top) / bounds.height - 0.5;
      const focusLift = activeField ? -3 : 0;

      pointerSetters.current.backX?.(x * 14);
      pointerSetters.current.backY?.(y * 8);
      pointerSetters.current.backYaw?.(x * 1.7);
      pointerSetters.current.middleX?.(x * 22);
      pointerSetters.current.middleY?.(y * 13);
      pointerSetters.current.middleYaw?.(x * 2.5);
      pointerSetters.current.frontX?.(x * 30);
      pointerSetters.current.frontY?.(focusLift + y * 18);
      pointerSetters.current.frontYaw?.(x * 3.4);
    }
  );

  const handlePointerLeave = contextSafe(() => {
    if (
      prefersReducedMotion() ||
      !back.current ||
      !middle.current ||
      !front.current
    ) {
      return;
    }

    const focusLift = activeField ? -3 : 0;
    pointerSetters.current.backX?.(0);
    pointerSetters.current.backY?.(0);
    pointerSetters.current.backYaw?.(0);
    pointerSetters.current.middleX?.(0);
    pointerSetters.current.middleY?.(0);
    pointerSetters.current.middleYaw?.(0);
    pointerSetters.current.frontX?.(0);
    pointerSetters.current.frontY?.(focusLift);
    pointerSetters.current.frontYaw?.(0);
  });

  return (
    <div
      ref={scope}
      className="admin-login__artwork"
      aria-hidden
      onPointerMove={handlePointerMove}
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
