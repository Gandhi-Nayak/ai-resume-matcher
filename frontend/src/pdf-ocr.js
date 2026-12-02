import {getDocument, GlobalWorkerOptions} from 'pdfjs-dist';
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import ocrWorker from 'tesseract.js/dist/worker.min.js?url';
import {createWorker} from 'tesseract.js';

GlobalWorkerOptions.workerSrc = pdfWorker;

export async function readScannedPdf(file, onProgress) {
  if (file.size > 8 * 1024 * 1024) throw new Error('Scanned PDFs must be 8 MB or smaller.');
  const loading = getDocument({data: await file.arrayBuffer(), isEvalSupported: false});
  let worker;
  try {
    const pdf = await loading.promise;
    if (pdf.numPages > 5) throw new Error('Scan up to five pages at a time.');
    let current = 1;
    worker = await createWorker('eng', 1, {
      workerPath: ocrWorker,
      logger: message => {
        if (message.status === 'recognizing text') {
          onProgress(`Reading page ${current} of ${pdf.numPages} · ${Math.round(message.progress * 100)}%`);
        }
      },
    });
    const output = [];
    for (current = 1; current <= pdf.numPages; current++) {
      const page = await pdf.getPage(current);
      const base = page.getViewport({scale: 1});
      const viewport = page.getViewport({scale: Math.min(2, 2200 / Math.max(base.width, base.height))});
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await page.render({canvasContext:canvas.getContext('2d'), viewport}).promise;
      const {data} = await worker.recognize(canvas);
      output.push(data.text.trim());
      canvas.width = canvas.height = 0;
      page.cleanup();
    }
    const text = output.join('\n\n').trim();
    if (!text) throw new Error('No readable text was found in this scan.');
    return text.slice(0, 120000);
  } finally {
    try {await worker?.terminate()} finally {await loading.destroy()}
  }
}
