"use client";
import { isPdfAssetError, loadPdfReader } from "@/lib/pdf-assets";
import { useEffect, useRef, useState } from "react";
import { base64, saveFile, sharePdf } from "@/lib/mobile/files";
import { device, native } from "@/lib/mobile/store";
import { Download, Maximize2, Minimize2, Printer, Share2 } from "lucide-react";
export function MobilePreview({
  file,
  url,
  edit,
  number,
  onAssetRetry,
}: {
  file: File;
  url: string;
  edit: () => void;
  number?: string;
  onAssetRetry: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null),
    [page, setPage] = useState(1),
    [count, setCount] = useState(0),
    [message, msg] = useState(""),
    [full, setFull] = useState(false);
  const [attempt, retry] = useState(0),
    [failed, setFailed] = useState<"asset" | "render" | null>(null);
  useEffect(() => {
    let cancelled = false;
    let doc: import("pdfjs-dist").PDFDocumentProxy | undefined;
    (async () => {
      const pdf = await loadPdfReader();
      doc = await pdf.getDocument({
        data: await file.arrayBuffer(),
        isEvalSupported: false,
      }).promise;
      if (cancelled) {
        await doc.destroy();
        return;
      }
      setCount(doc.numPages);
      const p = await doc.getPage(page),
        v = p.getViewport({ scale: 2 }),
        c = canvas.current;
      if (cancelled || !c) return;
      c.width = v.width;
      c.height = v.height;
      await p.render({ canvasContext: c.getContext("2d")!, viewport: v })
        .promise;
    })().catch((error) => {
      if (!cancelled) setFailed(isPdfAssetError(error) ? "asset" : "render");
    });
    return () => {
      cancelled = true;
      void doc?.destroy();
    };
  }, [file, page, attempt]);
  async function act(f: () => Promise<unknown>) {
    try {
      msg("");
      await f();
    } catch (e) {
      msg(
        e instanceof Error && e.name === "AbortError"
          ? ""
          : e instanceof Error
            ? e.message
            : "Action cancelled or unavailable.",
      );
    }
  }
  function share() {
    if (native()) return sharePdf(file);
    if (navigator.canShare?.({ files: [file] }))
      return navigator.share({ files: [file] });
    return Promise.reject(
      Error(
        "File sharing is unavailable here. Save the PDF and share it from Files.",
      ),
    );
  }
  const isNative = native();
  const hasPdf =
    file.type === "application/pdf" && file.size > 0 && Boolean(url);
  const saveError =
    "Could not download the PDF. Try generating the invoice again.";
  return (
    <section className={full ? "pdf-full" : "grid min-w-0 gap-3"}>
      <div className="mx-auto grid w-full min-w-0 max-w-[760px] gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button className="button secondary" onClick={edit}>
            ← {number ? "Bills" : "Edit"}
          </button>
          <h1>{number || "Invoice preview"}</h1>
          <button
            className="button secondary"
            aria-label={full ? "Exit fullscreen" : "Fullscreen preview"}
            onClick={() => setFull(!full)}
          >
            {full ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
          </button>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {isNative ? (
            <button
              className="button primary"
              onClick={() =>
                act(() =>
                  hasPdf ? saveFile(file) : Promise.reject(Error(saveError)),
                )
              }
            >
              <Download size={16} />
              Download PDF
            </button>
          ) : (
            <a
              className="button primary"
              href={url}
              download={file.name}
              target="_blank"
              rel="noopener"
              onClick={(event) => {
                msg("");
                if (!hasPdf) {
                  event.preventDefault();
                  msg(saveError);
                }
              }}
            >
              <Download size={16} />
              Download PDF
            </a>
          )}
          <button className="button secondary" onClick={() => act(share)}>
            <Share2 size={16} />
            Share
          </button>
          {isNative ? (
            <button
              className="button secondary"
              onClick={() =>
                act(async () => device.printPdf({ base64: await base64(file) }))
              }
            >
              <Printer size={16} />
              Print
            </button>
          ) : (
            <a
              className="button secondary"
              href={url}
              target="_blank"
              rel="noopener"
              onClick={() =>
                msg(
                  "In the PDF viewer, use Print or Share to save the PDF to Files.",
                )
              }
            >
              <Printer size={16} />
              Print
            </a>
          )}
        </div>
        {message && (
          <p className="muted" role="status">
            {message}
          </p>
        )}
        {failed && (
          <div className="grid gap-2">
            <p role="alert" className="notice-error">
              Could not display the preview. The PDF is available to save.
            </p>
            <button
              className="button secondary justify-self-start"
              onClick={() => {
                if (failed === "asset") {
                  onAssetRetry();
                  return;
                }
                setFailed(null);
                retry(attempt + 1);
              }}
            >
              {failed === "asset" ? "Reload to retry PDF" : "Retry preview"}
            </button>
          </div>
        )}
        <canvas
          ref={canvas}
          className="block h-auto w-full max-w-full bg-white"
          style={{ aspectRatio: "595.32 / 841.92" }}
          aria-label={"Invoice page " + page}
        />
        {count > 1 && (
          <div className="flex items-center justify-between">
            <button
              className="button secondary"
              disabled={page === 1}
              onClick={() => {
                setFailed(null);
                setPage(page - 1);
              }}
            >
              Previous
            </button>{" "}
            {page} / {count}{" "}
            <button
              className="button secondary"
              disabled={page === count}
              onClick={() => {
                setFailed(null);
                setPage(page + 1);
              }}
            >
              Next
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
