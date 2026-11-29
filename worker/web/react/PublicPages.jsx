// Pages shown without the studio shell: landing, sign-in and not found.
import React from "react";
import { Button } from "@radix-ui/themes";
import {
  ArrowRight,
  ChevronLeft,
  Mic,
  PenLine,
  Presentation,
  ChartColumn,
  BookOpen,
  LogOut,
} from "lucide-react";
import { useAccount, Status } from "./ui.jsx";
import { signOut } from "../services/auth.js";
import { SignInForm, RoleForm, useAction } from "./SignIn.jsx";
import "./public.css";

function Header({ children }) {
  return (
    <header className="public-header">
      <a href="#/welcome" className="brand" aria-label="Lily home">
        <img src="/images/lily.png" alt="" />
        <span>
          lily<span className="brand-dot">.</span>
        </span>
      </a>
      <nav aria-label="Site">{children}</nav>
    </header>
  );
}

const features = [
  [
    PenLine,
    "Draws on the slide",
    "Pause anywhere and ask. Lily circles and underlines the part of the frame she is explaining.",
  ],
  [
    Presentation,
    "Opens a whiteboard",
    "When an idea needs its own diagram, Lily builds it step by step as she talks you through it.",
  ],
  [
    Mic,
    "Takes spoken questions",
    "Type or dictate your question, then follow each step on screen.",
  ],
  [
    BookOpen,
    "Follows your course",
    "Lectures, notes and assignment sheets sit together, week by week.",
  ],
  [
    ChartColumn,
    "Shows professors the hard parts",
    "See which concepts learners ask about, without seeing who asked.",
  ],
];

const steps = [
  ["Pause", "Stop the lecture at the moment that lost you."],
  ["Ask", "Say what is unclear, in your own words."],
  ["Follow", "Watch Lily explain it on the frame, then check you got it."],
];

const nodes = [
  [100, 172, "A", "0"],
  [250, 102, "B", "4"],
  [420, 172, "C", "9"],
];

function Preview() {
  return (
    <figure
      className="preview"
      role="img"
      aria-label="Illustration of Lily marking a lecture slide and explaining it"
    >
      <svg viewBox="0 0 520 260" aria-hidden="true">
        <text x="32" y="42" className="preview-title">
          Shortest paths · relaxing an edge
        </text>
        <path
          className="preview-edge"
          d="M100 172 L250 102 L420 172 L100 172"
        />
        {nodes.map(([x, y, name, cost]) => (
          <g key={name}>
            <circle cx={x} cy={y} r="24" className="preview-node" />
            <text x={x} y={y + 5} className="preview-label">
              {name}
            </text>
            <text x={x} y={y + 48} className="preview-cost">
              d = {cost}
            </text>
          </g>
        ))}
        <text x="162" y="126" className="preview-cost">
          4
        </text>
        <text x="342" y="126" className="preview-cost">
          3
        </text>
        <text x="260" y="164" className="preview-cost">
          9
        </text>
        <path
          className="preview-ink"
          pathLength="1"
          d="M122 148 L226 99 M274 99 L396 148"
        />
        <path
          className="preview-ink later"
          pathLength="1"
          d="M462 178 C470 232 408 246 378 218 C348 190 366 136 420 134 C458 133 476 154 466 186"
        />
      </svg>
      <figcaption>
        <img src="/images/lily.png" alt="" />
        <p>Going through B costs 4 + 3 = 7. That beats 9, so we update C.</p>
      </figcaption>
    </figure>
  );
}

export function Landing() {
  return (
    <div className="public-page">
      <Header>
        <a href="#/courses">Courses</a>
        <Button asChild variant="soft">
          <a href="#/login">Sign in</a>
        </Button>
      </Header>
      <main id="main-content" tabIndex={-1}>
        <section className="hero">
          <div>
            <span className="eyebrow">A tutor for recorded lectures</span>
            <h1>
              Ask the lecture. <em>Watch the answer being drawn.</em>
            </h1>
            <p>
              Lily looks at the frame you paused on, explains it step by step
              and draws right where you are looking.
            </p>
            <div className="hero-actions">
              <Button asChild size="3">
                <a href="#/login">
                  Get started <ArrowRight size={17} />
                </a>
              </Button>
              <Button asChild size="3" variant="soft" color="gray">
                <a href="#/courses">Browse courses</a>
              </Button>
            </div>
          </div>
          <Preview />
        </section>
        <section aria-labelledby="how-heading">
          <h2 id="how-heading">How it works</h2>
          <ol className="steps">
            {steps.map(([title, text]) => (
              <li key={title}>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ol>
        </section>
        <section aria-labelledby="features-heading">
          <h2 id="features-heading">What Lily does</h2>
          <ul className="features">
            {features.map(([Icon, title, text]) => (
              <li key={title}>
                <Icon size={20} aria-hidden="true" />
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}

export function Login() {
  const state = useAccount();
  const { busy, error, run } = useAction();
  const hosted = state.mode === "supabase";
  return (
    <div className="public-page">
      <Header>
        <a href="#/welcome">
          <ChevronLeft size={15} /> Back
        </a>
      </Header>
      <main id="main-content" tabIndex={-1} className="centered">
        <section className="auth-card" aria-labelledby="login-heading">
          <img src="/images/lily.png" alt="" />
          <h1 id="login-heading">
            {state.phase === "onboarding" ? "One last step" : "Welcome to Lily"}
          </h1>
          {hosted && !state.user && (
            <>
              <p className="muted">Sign in as a student, professor or admin.</p>
              <SignInForm busy={busy} run={run} />
            </>
          )}
          {state.phase === "onboarding" && <RoleForm busy={busy} run={run} />}
          {hosted && state.user && (
            <Button
              variant="ghost"
              color="gray"
              disabled={busy}
              onClick={() => run(signOut)}
            >
              <LogOut size={15} />
              Sign out
            </Button>
          )}
          <Status>
            {error ||
              state.message ||
              (hosted ? "" : "Sign-in is not set up for this studio.")}
          </Status>
          <a className="auth-skip" href="#/courses">
            Browse courses without signing in
          </a>
        </section>
      </main>
    </div>
  );
}

export function NotFound() {
  return (
    <div className="public-page">
      <Header />
      <main id="main-content" tabIndex={-1} className="centered">
        <section className="auth-card">
          <h1>Page not found</h1>
          <p className="muted">This address does not lead anywhere.</p>
          <Button asChild>
            <a href="#/courses">Go to courses</a>
          </Button>
        </section>
      </main>
    </div>
  );
}
