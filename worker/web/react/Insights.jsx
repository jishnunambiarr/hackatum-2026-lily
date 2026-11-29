import React, { useLayoutEffect } from "react";
import { showInsights, leaveInsights } from "../insights.js";
import { showCourse, leaveCourse } from "../course-insights.js";
import { sampleInsightsId } from "../data/sample-insights.js";
import "./insights.css";
// Preserve the chart renderer behind a component-owned mount boundary.
// React owns the route and lifetime; the renderer owns chart descendants.
export function Insights({ account, route }) {
  const sample = route === "insights/" + sampleInsightsId;
  useLayoutEffect(() => {
    const course = route === "course";
    document.getElementById("course-view").hidden = !course;
    document.getElementById("insights-view").hidden = course;
    if (course) showCourse(account.client, account.user.id);
    else showInsights(account.client, route.slice("insights/".length));
    return () => {
      leaveInsights();
      leaveCourse();
    };
  }, [route, account.client, account.user.id]);
  return (
    <div className="insights-page">
      {" "}
      <section id="insights-view" aria-labelledby="insights-title" hidden>
        <p>
          <a href="#professor">← Your lectures</a> ·
          <a href="#course">Course overview</a>
        </p>
        {sample && <span className="eyebrow">Sample data</span>}
        <h1 id="insights-title">Question insights</h1>
        {sample && (
          <p className="insights-sample-notice">
            Explore a fictional class of 24 learners. The numbers and questions
            in this view are synthetic.
          </p>
        )}
        <p id="insights-status" role="status"></p>
        <p id="totals" className="note" hidden></p>
        <p id="headline" className="headline" hidden></p>
        <p id="fresh" className="fresh" hidden></p>
        <section
          id="categories-section"
          aria-labelledby="categories-heading"
          hidden
        >
          <h2 id="categories-heading">What kind of help learners asked for</h2>
          <div
            id="categories"
            className="categories"
            role="group"
            aria-labelledby="categories-heading"
          ></div>
          <p id="categories-note" className="note"></p>
        </section>
        <section
          id="timeline-section"
          aria-labelledby="timeline-heading"
          hidden
        >
          <h2 id="timeline-heading">When questions came up</h2>
          <p id="timeline-note" className="note"></p>
          <div id="insights-player"></div>
          <fieldset id="timeline-scale" className="scale" hidden>
            <legend>Bar height</legend>
            <label>
              <input
                type="radio"
                name="timeline-scale"
                value="share"
                defaultChecked
              />
              Share of viewers who asked
            </label>
            <label>
              <input type="radio" name="timeline-scale" value="count" />
              Number of questions
            </label>
          </fieldset>
          <div id="timeline-wrap">
            <div id="timeline" role="group"></div>
            <div id="playhead" aria-hidden="true" hidden></div>
            <div id="moment-preview" role="tooltip" hidden>
              <div id="preview-frame"></div>
              <p id="preview-text"></p>
            </div>
          </div>
          <svg
            id="retention"
            viewBox="0 0 100 20"
            preserveAspectRatio="none"
            aria-hidden="true"
            hidden
          ></svg>
          <div className="axis">
            <span id="axis-start"></span>
            <span id="axis-end"></span>
          </div>
          <p id="retention-note" className="note" hidden>
            The line under the bars shows how many learners were still watching.
          </p>
          <details>
            <summary>Show as table</summary>
            <table>
              <thead>
                <tr>
                  <th scope="col">Video time</th>
                  <th scope="col">Questions</th>
                  <th scope="col">Learners</th>
                  <th scope="col">Mostly</th>
                  <th scope="col" className="viewer-col" hidden>
                    Viewers
                  </th>
                  <th scope="col" className="viewer-col" hidden>
                    Share who asked
                  </th>
                </tr>
              </thead>
              <tbody id="timeline-table"></tbody>
            </table>
          </details>
        </section>
        <section id="left-section" aria-labelledby="left-heading" hidden>
          <h2 id="left-heading">Where students left</h2>
          <p id="left-note" className="note"></p>
          <ol id="left"></ol>
        </section>
        <section id="topics-section" aria-labelledby="topics-heading" hidden>
          <h2 id="topics-heading">Most asked to explain</h2>
          <p className="note">
            Ranked by the number of learners who asked. A follow-up is a further
            question about the same paused frame. Tags summarize what learners
            wanted to know, not their own wording.
          </p>
          <ol id="topics"></ol>
          <p id="hidden-topics" className="note" hidden></p>
        </section>
        <section id="asked-section" aria-labelledby="asked-heading" hidden>
          <h2 id="asked-heading">Questions asked most</h2>
          <p className="note">
            Generated summaries of what learners asked, ranked by the number of
            learners, never their own wording. Follow-ups are not counted.
          </p>
          <ol id="asked"></ol>
          <p id="hidden-asked" className="note" hidden></p>
        </section>
        <section id="landing-section" aria-labelledby="landing-heading" hidden>
          <h2 id="landing-heading">Which explanations didn't land</h2>
          <p className="note">
            Each dot is a concept. Further right, more learners asked about it.
            Higher up, more of them asked again about the same frame, so the
            explanation they got did not settle it. Concepts above the line are
            the first candidates to re-record or clarify.
          </p>
          <svg id="landing-chart" viewBox="0 0 640 300" role="img"></svg>
        </section>
        <section id="heatmap-section" aria-labelledby="heatmap-heading" hidden>
          <h2 id="heatmap-heading">Concepts across the lecture</h2>
          <p id="heatmap-note" className="note"></p>
          <div className="scroll">
            <table id="heatmap">
              <thead>
                <tr id="heatmap-head"></tr>
              </thead>
              <tbody id="heatmap-body"></tbody>
            </table>
          </div>
        </section>
        <section id="trend-section" aria-labelledby="trend-heading" hidden>
          <h2 id="trend-heading">Questions over time</h2>
          <p id="trend-note" className="note"></p>
          <svg id="trend-chart" viewBox="0 0 640 160" role="img"></svg>
          <h3 hidden={sample}>Changes you made</h3>
          <p className="note" hidden={sample}>
            Log a re-recording or a clarification to see whether fewer learners
            asked afterwards. With a video time, only questions within two
            minutes of it are compared.
          </p>
          <form id="change-form">
            <label>
              What changed
              <input
                id="change-note"
                name="note"
                maxLength="120"
                required
                placeholder="Re-recorded the relaxation example"
              />
            </label>
            <label>
              Video time (optional)
              <input
                id="change-time"
                name="at"
                inputMode="numeric"
                pattern="(\d+:)?\d{1,2}:\d{2}"
                placeholder="12:50"
                size="8"
              />
            </label>
            <button type="button" id="change-use-time">
              Use video time
            </button>
            <button type="submit">Log change</button>
          </form>
          <p id="change-status" role="status"></p>
          <ul id="changes"></ul>
        </section>
      </section>
      <section id="course-view" aria-labelledby="course-title" hidden>
        <p>
          <a href="#professor">← Your lectures</a>
        </p>
        <h1 id="course-title">Course overview</h1>
        <p id="course-status" role="status"></p>
        <section
          id="course-lectures-section"
          aria-labelledby="course-lectures-heading"
          hidden
        >
          <h2 id="course-lectures-heading">
            Which lectures raise the most questions
          </h2>
          <p id="course-note" className="note"></p>
          <table id="course-table">
            <thead>
              <tr>
                <th scope="col">Lecture</th>
                <th scope="col">Learners who asked</th>
                <th scope="col">Questions per learner</th>
                <th scope="col">Share of viewers who asked</th>
              </tr>
            </thead>
            <tbody id="course-rows"></tbody>
          </table>
        </section>
        <section
          id="recurring-section"
          aria-labelledby="recurring-heading"
          hidden
        >
          <h2 id="recurring-heading">Concepts that come back</h2>
          <p className="note">
            Concepts that at least three learners asked about in more than one
            lecture. A concept that keeps coming back often points to missing
            background rather than one unclear slide.
          </p>
          <ul id="recurring"></ul>
          <p id="recurring-empty" className="note" hidden>
            No concept has come up in more than one lecture yet.
          </p>
        </section>
      </section>
    </div>
  );
}
