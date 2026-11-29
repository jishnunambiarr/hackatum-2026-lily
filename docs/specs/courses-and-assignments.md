# Courses and assignments

[Issue #29](https://github.com/jishnunambiarr/hackatum-2026-lily/issues/29) takes a student from a course timetable to a weekly worksheet, a question for Lily, a submitted answer and feedback. The pages follow the [page blueprint](pages.md) and the [shared contracts](../contracts.md).

## Student workflow

Courses is the landing page. Signed-in students browse and subscribe to courses, open a weekly plan and continue an assignment. A week groups its lectures, available materials and sheets. The lecture library remains accessible directly. A synthetic course provides a worksheet and notes for a signed-out walkthrough.

Students can draw and clear marks on the worksheet. Lily receives those marks with the sheet snapshot and available lecture context when the student asks. The gateway checks the stored assignment kind before calling the model. Study mode offers a setup and guiding question. Exam mode asks for an attempt before giving feedback. Students submit a text answer, see their own help history and can read their grade and feedback. Grading locks the answer.

## Professor workflow

Open **Courses and assignments** in **Professor uploads** to create courses, link lectures, publish sheets, or grade submissions. Sheet images are private PNG or JPEG files up to 5 MiB. If the assignment insert fails after upload, the client requests removal of the uploaded image.

The grading queue shows named submissions. The separate help report shows category totals only when at least three distinct learners contributed to that category before submitting. Usage events omit question and answer text. Subscriptions manage a student's timetable. Signed-in users can read course sheets.

## Integration and verification

Apply both course and assignment migrations in order and deploy the updated teach function with the web app. The local studio can answer questions on the synthetic sample worksheet. Hosted guests can preview and mark that sample, and students sign in to ask about published worksheets. Material ingestion is a separate workstream. Browser tests cover the local question with student ink, the hosted guest preview, and the professor review queue. Edge tests cover mode selection and usage classification.
