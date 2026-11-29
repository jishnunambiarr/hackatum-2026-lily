import React, { useEffect, useRef, useState } from "react";
import { Badge, Button, TextField, Tooltip } from "@radix-ui/themes";
import {
  Search,
  BookOpen,
  CalendarDays,
  Upload,
  Settings,
  ChevronLeft,
  Play,
  Library,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { CourseWorkspace } from "./CourseWorkspace.jsx";
import { Account } from "./Account.jsx";
import { useAccount, IconControl, Status } from "./ui.jsx";
import { identity, can } from "../store.js";
import {
  loadCatalog,
  loadTimeline,
  openRemoteLecture,
} from "../data/lectures.js";
import { LecturePlayer } from "./LecturePlayer.jsx";
import { Professor, Admin } from "./Management.jsx";
import { Insights } from "./Insights.jsx";
import { Chat } from "./Chat.jsx";
import { SampleSlide } from "./SampleSlide.jsx";
import { Landing, Login, NotFound } from "./PublicPages.jsx";
// Anything else is a mistyped address.
const knownRoute =
  /^(welcome|login|library|courses|course|professor|admin|sample-slide|(course|assignment|lecture|teach|insights)\/.*)$/;
const locationRoute = () => {
  const hash = location.hash.replace(/^#\/?/, "");
  if (!hash) return "welcome";
  return hash === "studio" || hash === "main-content" ? "library" : hash;
};
export function App() {
  const account = useAccount(),
    accountId = identity(account);
  const [route, setRoute] = useState(locationRoute),
    [catalog, setCatalog] = useState({ owner: null, items: [] }),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [reload, setReload] = useState(0);
  const [search, setSearch] = useState(""),
    [semester, setSemester] = useState("all"),
    [course, setCourse] = useState("all"),
    [stage, setStage] = useState(null),
    [sidebar, setSidebar] = useState(true);
  const items =
    catalog.owner === accountId
      ? catalog.items
      : catalog.items.filter((i) => !i.remote);
  const returnTo = useRef(null);
  const refresh = () => setReload((v) => v + 1);
  useEffect(() => {
    const change = () => {
      if (location.hash !== "#main-content") setRoute(locationRoute());
    };
    addEventListener("hashchange", change);
    return () => removeEventListener("hashchange", change);
  }, []);
  useEffect(() => {
    if (account.phase === "loading") return;
    const allowed = (name) =>
      name.startsWith("teach/") ||
      name === "professor" ||
      name === "course" ||
      name.startsWith("insights/")
        ? can.upload(account)
        : name === "admin"
          ? can.admin(account)
          : true;
    // Signed-in people skip the landing and sign-in pages.
    const entry = route === "welcome" || route === "login";
    if (entry && account.phase === "onboarding") {
      location.hash = "#/login";
      return;
    }
    if (entry && account.phase === "ready" && account.user) {
      location.hash = "#/" + (returnTo.current ?? "courses");
      returnTo.current = null;
      return;
    }
    if (
      returnTo.current &&
      account.phase === "ready" &&
      allowed(returnTo.current)
    ) {
      location.hash = "#/" + returnTo.current;
      returnTo.current = null;
      return;
    }
    if (!allowed(route)) {
      if (account.phase !== "ready") returnTo.current = route;
      location.hash = "#/library";
    }
  }, [route, accountId]);
  useEffect(() => {
    if (account.mode === "loading" || account.phase === "loading") return;
    let active = true;
    setLoading(true);
    setError("");
    setCatalog((old) => ({
      owner: accountId,
      items: old.items.filter((i) => !i.remote),
    }));
    loadCatalog(account).then(
      (result) => {
        if (active) {
          setCatalog({ owner: accountId, items: result.items });
          setError(result.status);
          setLoading(false);
        }
      },
      () => {
        if (active) {
          setError("Could not load lectures.");
          setLoading(false);
        }
      },
    );
    return () => {
      active = false;
    };
  }, [accountId, reload]);
  const semesters = [...new Set(items.map((i) => i.semester))];
  const effectiveSemester = semesters.includes(semester) ? semester : "all";
  const courses = [
    ...new Set(
      items
        .filter(
          (i) =>
            effectiveSemester === "all" || i.semester === effectiveSemester,
        )
        .map((i) => i.course),
    ),
  ];
  const effectiveCourse = courses.includes(course) ? course : "all";
  useEffect(() => {
    if (!loading) {
      if (semester !== effectiveSemester) setSemester(effectiveSemester);
      if (course !== effectiveCourse) setCourse(effectiveCourse);
    }
  }, [loading, effectiveSemester, effectiveCourse, semester, course]);
  const filtered = items.filter(
    (i) =>
      (effectiveSemester === "all" || i.semester === effectiveSemester) &&
      (effectiveCourse === "all" || i.course === effectiveCourse) &&
      (i.title + " " + i.course)
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  function filter(action) {
    action();
    if (route !== "library") location.hash = "#/library";
  }
  let id;
  try {
    id = route.startsWith("lecture/")
      ? decodeURIComponent(route.slice(8))
      : null;
  } catch {
    id = null;
  }
  const lecture = items.find((i) => i.id === id);
  const insightsRoute = route === "course" || route.startsWith("insights/");
  const coursework =
    route === "courses" ||
    route.startsWith("course/") ||
    route.startsWith("assignment/") ||
    (can.upload(account) &&
      ["teach/courses", "teach/assignments"].includes(route));
  const page =
    route === "sample-slide"
      ? "sample-slide"
      : coursework
        ? "coursework"
        : insightsRoute && can.upload(account)
          ? "insights"
          : route === "professor" && can.upload(account)
            ? "professor"
            : route === "admin" && can.admin(account)
              ? "admin"
              : lecture
                ? "lecture"
                : "library";
  const aiLecture = items.find(
    (item) => item.remote && item.title === "AI 101",
  );
  const sampleLecture =
    aiLecture ?? items.find((item) => item.remote || item.source);
  const publicPage = !knownRoute.test(route)
    ? "missing"
    : route === "welcome" || route === "login"
      ? route
      : null;
  useEffect(() => {
    const name = {
      welcome: "A tutor for recorded lectures",
      login: "Sign in",
      missing: "Page not found",
      coursework: "Courses",
      "sample-slide": "Sample slide",
      library: "Lecture library",
      insights: "Insights",
      professor: "Uploads",
      admin: "Users",
    }[publicPage ?? page];
    document.title = (name ?? lecture.title) + " · Lily";
  }, [lecture, page, publicPage]);
  if (publicPage === "missing") return <NotFound />;
  if (publicPage) {
    // Wait for the session so signed-in people don't see these pages flash by.
    if (account.phase === "loading") return null;
    return publicPage === "login" ? <Login /> : <Landing />;
  }
  return (
    <>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <header className="topbar">
        <a href="#/courses" className="brand" aria-label="Lily home">
          <img src="/images/lily.png" alt="" />
          <span>
            lily<span className="brand-dot">.</span>
          </span>
        </a>
        <TextField.Root
          id="search"
          className="global-search"
          type="search"
          aria-label="Search lectures and courses"
          placeholder="Search lectures and courses"
          value={search}
          onChange={(e) => filter(() => setSearch(e.target.value))}
        >
          <TextField.Slot>
            <Search size={17} />
          </TextField.Slot>
        </TextField.Root>
        <div className="top-actions">
          {coursework && (
            <Tooltip content="Lecture library">
              <a
                href="#/library"
                aria-label="Lecture library"
                className="icon-link"
              >
                <Library size={19} />
              </a>
            </Tooltip>
          )}
          <Tooltip content="Courses">
            <a className="icon-link" href="#/courses" aria-label="Courses">
              <BookOpen size={19} />
            </a>
          </Tooltip>
          {can.upload(account) && (
            <a
              className="icon-link"
              href="#/teach/assignments"
              aria-label="Teaching"
              title="Teaching"
            >
              <CalendarDays size={19} />
            </a>
          )}
          {can.upload(account) && (
            <Tooltip content="Upload lectures">
              <a
                className="icon-link"
                href="#/professor"
                aria-label="Professor uploads"
                aria-current={page === "professor" ? "page" : undefined}
              >
                <Upload size={19} />
              </a>
            </Tooltip>
          )}
          {can.admin(account) && (
            <Tooltip content="Admin settings">
              <a
                className="icon-link"
                href="#/admin"
                aria-label="Admin settings"
                aria-current={page === "admin" ? "page" : undefined}
              >
                <Settings size={19} />
              </a>
            </Tooltip>
          )}
          <Account />
        </div>
      </header>
      <div
        className={`workspace ${coursework || page === "sample-slide" ? "course-shell" : ""} ${sidebar ? "" : "sidebar-collapsed"}`}
      >
        <aside
          className={`sidebar ${page !== "library" ? "secondary-sidebar" : ""}`}
          aria-label="Library filters"
        >
          <div className="sidebar-top">
            <a href="#/library" className="library-link">
              <Library size={18} />
              <span>Lecture library</span>
            </a>
            <IconControl
              label={sidebar ? "Collapse navigation" : "Expand navigation"}
              onClick={() => setSidebar((v) => !v)}
            >
              {sidebar ? (
                <PanelLeftClose size={17} />
              ) : (
                <PanelLeftOpen size={17} />
              )}
            </IconControl>
          </div>
          {sidebar && (
            <div className="filters">
              <label className="eyebrow" htmlFor="semester">
                <CalendarDays size={14} />
                Semester
              </label>
              <select
                id="semester"
                value={effectiveSemester}
                onChange={(e) => filter(() => setSemester(e.target.value))}
              >
                <option value="all">All semesters</option>
                {semesters.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
              <nav aria-label="Courses">
                <h2 className="eyebrow">
                  <BookOpen size={14} />
                  Courses
                </h2>
                <div id="courses">
                  {["all", ...courses].map((c) => (
                    <button
                      key={c}
                      aria-pressed={effectiveCourse === c}
                      onClick={() => filter(() => setCourse(c))}
                    >
                      <span>{c === "all" ? "All courses" : c}</span>
                      <span className="course-count">
                        {
                          items.filter(
                            (i) =>
                              (effectiveSemester === "all" ||
                                i.semester === effectiveSemester) &&
                              (c === "all" || i.course === c),
                          ).length
                        }
                      </span>
                    </button>
                  ))}
                </div>
              </nav>
            </div>
          )}
        </aside>
        <main id="main-content" tabIndex={-1}>
          {page === "sample-slide" ? (
            <SampleSlide
              lecture={sampleLecture}
              target={account.target}
              setStage={setStage}
            />
          ) : page === "coursework" ? (
            <CourseWorkspace
              key={accountId + route}
              route={route}
              account={account}
              setStage={setStage}
            />
          ) : page === "insights" ? (
            <Insights key={accountId} account={account} route={route} />
          ) : page === "professor" ? (
            <Professor
              key={accountId}
              account={account}
              onChanged={refresh}
              demoRecording={aiLecture}
            />
          ) : page === "admin" ? (
            <Admin key={accountId} account={account} />
          ) : page === "lecture" ? (
            <Lecture
              key={lecture.id + accountId}
              lecture={lecture}
              account={account}
              setStage={setStage}
            />
          ) : (
            <section id="library-page" aria-labelledby="library-heading">
              <div className="page-heading">
                <div>
                  <span className="eyebrow">Your learning space</span>
                  <h1 id="library-heading">Recent lectures</h1>
                </div>
                <div className="sample-slide-actions">
                  <Badge variant="soft" color="gray">
                    {filtered.length} lectures
                  </Badge>
                  <Button asChild variant="soft">
                    <a href="#/sample-slide">Try a sample slide</a>
                  </Button>
                </div>
              </div>
              {error && (
                <div className="error-row">
                  <Status id="library-status">{error}</Status>
                  <Button variant="soft" size="1" onClick={refresh}>
                    Retry
                  </Button>
                </div>
              )}
              {id && !loading && !lecture && (
                <Status>
                  This lecture is not available. Choose another recording.
                </Status>
              )}
              {loading ? (
                <div
                  className="catalog-loading"
                  role="status"
                  aria-label="Loading lectures"
                >
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <div key={n} className="skeleton-card" />
                  ))}
                </div>
              ) : (
                <div id="recording-grid">
                  {filtered.map((item) => (
                    <a
                      className="recording"
                      key={item.id}
                      href={"#/lecture/" + encodeURIComponent(item.id)}
                    >
                      <div className="thumbnail">
                        <img src={item.poster} alt="" loading="lazy" />
                        <span className="play-hover">
                          <Play size={22} fill="currentColor" />
                        </span>
                        {item.demo && (
                          <Badge
                            className="demo-badge"
                            color="gray"
                            variant="solid"
                          >
                            Demo
                          </Badge>
                        )}
                        {item.duration && (
                          <span className="duration">{item.duration}</span>
                        )}
                      </div>
                      <div className="recording-copy">
                        <p className="recording-course">{item.course}</p>
                        <h2>{item.title}</h2>
                        <p className="recording-date">
                          {item.recorded
                            ? new Date(item.recorded).toLocaleDateString(
                                undefined,
                                {
                                  month: "short",
                                  day: "numeric",
                                  year: "numeric",
                                },
                              )
                            : "Published lecture"}
                        </p>
                      </div>
                    </a>
                  ))}
                </div>
              )}
              {!loading && !filtered.length && (
                <div className="empty-state" id="no-results">
                  <Search size={32} />
                  <h2>No lectures found</h2>
                  <Button
                    variant="soft"
                    onClick={() => {
                      setSearch("");
                      setCourse("all");
                      setSemester("all");
                    }}
                  >
                    Clear filters
                  </Button>
                </div>
              )}
            </section>
          )}
        </main>
      </div>
      <Chat
        stage={stage}
        sessionKey={route + "|" + accountId}
        target={account.target}
      />
    </>
  );
}
function Lecture({ lecture, account, setStage }) {
  const video = useRef(null),
    ink = useRef(null);
  const [status, setStatus] = useState(""),
    [contents, setContents] = useState(null);
  useEffect(() => {
    let active = true;
    setContents(null);
    // The recording plays even when the timeline is missing or still processing.
    if (lecture.remote)
      loadTimeline(account, lecture.id).then(
        (loaded) => active && setContents(loaded),
        () => {},
      );
    return () => {
      active = false;
    };
  }, [lecture.id, account.user?.id]);
  useEffect(() => {
    let active = true,
      captionUrl;
    const player = video.current,
      stage = {
        video: player,
        ink: ink.current,
        // Only hosted lectures have a transcript and slide timeline.
        lectureId: lecture.remote ? lecture.id : null,
      };
    setStage(stage);
    setStatus("");
    async function open() {
      try {
        const opened = lecture.remote
          ? await openRemoteLecture(account, lecture)
          : { source: lecture.source };
        if (!active) return;
        if (lecture.remote) player.crossOrigin = "anonymous";
        if (opened.captions) {
          captionUrl = URL.createObjectURL(opened.captions);
          const track = document.createElement("track");
          track.kind = "captions";
          track.label = "Transcript";
          track.srclang = "en";
          track.default = true;
          track.src = captionUrl;
          player.append(track);
        }
        if (opened.source) player.src = opened.source;
      } catch {
        if (active)
          setStatus(
            "Could not open this recording. Return to the library and try again.",
          );
      }
    }
    open();
    return () => {
      active = false;
      setStage((current) => (current === stage ? null : current));
      player.pause();
      player.removeAttribute("src");
      player.querySelectorAll("track").forEach((t) => t.remove());
      player.load();
      if (captionUrl) URL.revokeObjectURL(captionUrl);
    };
  }, [lecture.id, account.user?.id]);
  return (
    <section id="lecture-page">
      <a
        className="back-link"
        href="#/library"
        aria-label="Back to lecture library"
      >
        <ChevronLeft size={16} />
        Library
      </a>
      <div className="lecture-heading">
        <p className="eyebrow" id="lecture-course">
          {lecture.course}
        </p>
        <h1 id="title">{lecture.title}</h1>
        <p className="muted">
          {lecture.semester}
          {lecture.duration ? " · " + lecture.duration : ""}
        </p>
      </div>
      <LecturePlayer
        videoRef={video}
        inkRef={ink}
        lecture={lecture}
        timeline={contents?.timeline}
        slides={contents?.slides}
        onError={() =>
          setStatus(
            "This recording could not be played. Try another browser or recording.",
          )
        }
      />
      <Status id="media-status">{status}</Status>
    </section>
  );
}
