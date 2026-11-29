// Slide PDFs in the browser with PDF.js, loaded only when needed.
async function openDocument(file) {
  const [pdfjs, worker] = await Promise.all([
    import("pdfjs-dist"),
    import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  return pdfjs.getDocument({ data: await file.arrayBuffer() });
}

// Renders slides onto a canvas for the player.
export async function openSlideDeck(file) {
  const task = await openDocument(file);
  const document = await task.promise;
  let drawing = null;
  return {
    async render(number, canvas) {
      const page = await document.getPage(
        Math.max(1, Math.min(number, document.numPages)),
      );
      // One render at a time on a canvas.
      drawing?.cancel();
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: 1000 / base.width });
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      drawing = page.render({
        canvas,
        canvasContext: canvas.getContext("2d"),
        viewport,
      });
      await drawing.promise;
    },
    destroy: () => task.destroy(),
  };
}

// The text of each slide.
export async function readSlides(file) {
  const task = await openDocument(file);
  try {
    const document = await task.promise;
    const slides = [];
    for (let page = 1; page <= Math.min(document.numPages, 500); page++) {
      const content = await (await document.getPage(page)).getTextContent();
      const body = content.items
        .map((item) => item.str ?? "")
        .join(" ")
        // Control characters are rejected by the database.
        .replace(/[\u0000-\u001f]+/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 4000);
      slides.push({ page, body });
    }
    return slides;
  } finally {
    await task.destroy();
  }
}
