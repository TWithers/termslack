export type OutsideHost = {
  /** The address the host serves `path` at. */
  url(path: string): string;
  /** Every request received, with the `Authorization` header it carried, if any. */
  requests: { path: string; authorization?: string }[];
  /** Serves `bytes` at `path`. */
  serve(path: string, bytes: Uint8Array): void;
  /** Answers `path` with a redirect to `location`. */
  redirect(path: string, location: string): void;
  stop(): Promise<void>;
};

/** A second small server, standing in for a host outside Slack: it records who sent it a token. */
export function startOutsideHost(): OutsideHost {
  const requests: OutsideHost["requests"] = [];
  const served = new Map<string, Uint8Array>();
  const redirects = new Map<string, string>();
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch(request) {
      const { pathname } = new URL(request.url);
      const bytes = served.get(pathname);

      requests.push({
        path: pathname,
        authorization: request.headers.get("authorization") ?? undefined,
      });

      const moved = redirects.get(pathname);

      if (moved) {
        return new Response(null, {
          status: 302,
          headers: { location: moved },
        });
      }

      return bytes
        ? new Response(Buffer.from(bytes))
        : new Response("Not found", { status: 404 });
    },
  });

  return {
    url: (path) => `http://127.0.0.1:${server.port}${path}`,
    requests,
    serve: (path, bytes) => served.set(path, bytes),
    redirect: (path, location) => redirects.set(path, location),
    stop: () => server.stop(true),
  };
}
