export class PdfAssetError extends Error {
  constructor(cause: unknown) {
    super("The PDF files could not load. Reload to retry.", { cause });
  }
}
export function isPdfAssetError(error: unknown) {
  return (
    error instanceof PdfAssetError ||
    (error instanceof Error &&
      /(?:chunk|dynamically imported module|setting up fake worker|loading worker|API version.*Worker version|Could not load the local invoice font)/i.test(
        error.message,
      ))
  );
}
export async function loadBillRenderer() {
  try {
    return (await import("./render-bill")).renderBill;
  } catch (error) {
    throw new PdfAssetError(error);
  }
}
export async function loadPdfReader() {
  try {
    const pdf = await import("pdfjs-dist/legacy/build/pdf.mjs");
    pdf.GlobalWorkerOptions.workerSrc =
      (process.env.NEXT_PUBLIC_BASE_PATH || "") + "/pdf-workers/" + pdf.version + ".mjs";
    return pdf;
  } catch (error) {
    throw new PdfAssetError(error);
  }
}
