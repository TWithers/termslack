import type { FileThumbnail } from "../session/events";
import type { PixelSize } from "../pixelSize";

/**
 * Where an image's bytes come from. An uploaded Slack file has Slack's own
 * thumbnails and original. An outside image (an app's Block Kit image, a link
 * preview's image) has only its address, fetched as it is given and never
 * with the user's token.
 */
export type ImageSource =
  | {
      kind: "slackFile";
      /** Smallest first. */
      thumbnails: FileThumbnail[];
      /** The original, behind Slack's login. */
      originalUrl?: string;
      mimeType?: string;
      /** The original's size in bytes. */
      size?: number;
    }
  | { kind: "outside"; url: string };

/** The most an image may weigh, in bytes, to be downloaded. */
export const maxImageBytes = 20 * 1024 * 1024;

const decodableTypes = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/gif",
  "image/bmp",
  "image/x-ms-bmp",
  "image/tiff",
]);

/** Whether `thumbnail` can fill `covering` without being stretched: it is at least as wide, or at least as tall (the image is fitted, so one side is enough). */
function covers(thumbnail: FileThumbnail, covering: PixelSize): boolean {
  return thumbnail.width >= covering.width || thumbnail.height >= covering.height;
}

/**
 * The address to download for `source` to be shown in `covering` pixels: the
 * smallest thumbnail that covers it; when none does, the original if jimp can
 * decode its type and it is within `maxImageBytes`, else the largest
 * thumbnail. Undefined when the source has nothing to download.
 */
export function chooseDownload(
  source: ImageSource,
  covering: PixelSize,
): string | undefined {
  if (source.kind === "outside") {
    return source.url;
  }

  const fitting = source.thumbnails.find((thumbnail) =>
    covers(thumbnail, covering),
  );

  if (fitting) {
    return fitting.url;
  }

  const originalFits =
    source.originalUrl !== undefined &&
    decodableTypes.has(source.mimeType?.toLowerCase() ?? "") &&
    (source.size === undefined || source.size <= maxImageBytes);

  return originalFits
    ? source.originalUrl
    : source.thumbnails.at(-1)?.url ?? source.originalUrl;
}

/**
 * Whether Slack's token may be sent to `url`: Slack's own hosts over https,
 * and the configured API address's host over its own scheme. Never to a Web
 * API path (`/api/…`), on any host: an image address must not be able to make
 * a call as the user.
 */
export function tokenGoesTo(url: URL, apiUrl?: string): boolean {
  if (url.pathname.startsWith("/api/")) {
    return false;
  }

  if (apiUrl !== undefined) {
    const api = new URL(apiUrl);

    if (url.protocol === api.protocol && url.host === api.host) {
      return true;
    }
  }

  return (
    url.protocol === "https:" &&
    (url.hostname === "slack.com" || url.hostname.endsWith(".slack.com"))
  );
}

export type ImageFetcher = {
  /** The bytes of `source` for showing in `covering` pixels. Rejects when they can't be had. */
  fetch(source: ImageSource, covering: PixelSize): Promise<Uint8Array>;
};

const maxRedirects = 5;
const keptImages = 20;
const defaultTimeoutMs = 15000;

/** Reads a response's body, giving up when it passes `maxImageBytes`. */
async function readLimited(response: Response): Promise<Uint8Array> {
  const declared = Number(response.headers.get("content-length"));

  if (declared > maxImageBytes) {
    throw new Error("The image is too big.");
  }

  const reader = response.body?.getReader();

  if (!reader) {
    return new Uint8Array();
  }

  const chunks: Uint8Array[] = [];
  let length = 0;

  for (;;) {
    const { done, value } = await reader.read();

    if (done) {
      break;
    }

    length += value.length;

    if (length > maxImageBytes) {
      await reader.cancel();
      throw new Error("The image is too big.");
    }

    chunks.push(value);
  }

  const bytes = new Uint8Array(length);
  let at = 0;

  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.length;
  }

  return bytes;
}

/**
 * Downloads images for the viewer. The user's `token` goes only to the hosts
 * `tokenGoesTo` allows, and only for Slack files: redirects are followed by
 * hand and the token is left off any hop to another host, and off every hop
 * after that, even one back to Slack. An outside image never gets the token,
 * on any hop, even one that leads to a Slack host. The
 * last 20 images opened are kept in memory (by address), and two requests for
 * one address share a download.
 */
export function createImageFetcher({
  token,
  apiUrl,
  timeoutMs = defaultTimeoutMs,
  fetchImpl = fetch,
}: {
  token: string;
  /** The Slack API address when it isn't Slack's own (the fake Slack in tests). */
  apiUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): ImageFetcher {
  const kept = new Map<string, Promise<Uint8Array>>();

  async function download(
    address: string,
    mayCarryToken: boolean,
  ): Promise<Uint8Array> {
    let url = new URL(address);
    let carriesToken = mayCarryToken;

    for (let hops = 0; hops <= maxRedirects; hops++) {
      if (url.protocol !== "https:" && url.protocol !== "http:") {
        throw new Error("Only web addresses can be fetched.");
      }

      carriesToken = carriesToken && tokenGoesTo(url, apiUrl);

      const response = await fetchImpl(url, {
        redirect: "manual",
        signal: AbortSignal.timeout(timeoutMs),
        headers: carriesToken ? { Authorization: `Bearer ${token}` } : {},
      });
      const location = response.headers.get("location");

      if (response.status >= 300 && response.status < 400 && location) {
        await response.body?.cancel();
        url = new URL(location, url);
        continue;
      }

      if (!response.ok) {
        await response.body?.cancel();
        throw new Error(`The download failed (${response.status}).`);
      }

      return readLimited(response);
    }

    throw new Error("Too many redirects.");
  }

  return {
    fetch(source, covering) {
      const address = chooseDownload(source, covering);

      if (address === undefined) {
        return Promise.reject(new Error("There is nothing to download."));
      }

      const key = `${source.kind}:${address}`;
      const held = kept.get(key);

      if (held) {
        kept.delete(key);
        kept.set(key, held);
        return held;
      }

      const started = download(address, source.kind === "slackFile");

      kept.set(key, started);
      started.catch(() => kept.delete(key));

      if (kept.size > keptImages) {
        kept.delete(kept.keys().next().value!);
      }

      return started;
    },
  };
}
