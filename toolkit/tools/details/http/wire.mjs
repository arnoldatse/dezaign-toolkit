// How the server reads a request and writes an answer (the frozen HTTP API, docs/ARCHITECTURE.md): the URL asked, JSON and plain
// text answers, the same-origin guard of the writes and the body of a write.

/** The most characters of a body; one more closes the connection with no answer. */
export const MAX_BODY = 20000;

export const NOT_ALLOWED = 'Method not allowed';

/** The URL of a request (its path and its query; the host is not read). */
export const urlOf = (request) => new URL(request.url, 'http://localhost');

export function json(response, status, value) {
  const body = JSON.stringify(value);
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  response.end(body);
}

/** The answer of a write: what the use case gives, as JSON. */
export const done = async (response, result, status = 200) => json(response, status, await result);

export function send(response, status, text) {
  response.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' });
  response.end(text);
}

/**
 * Writes are accepted only from the design's own pages (same origin), so another site cannot write through the browser.
 * An Origin that is not a URL throws (500).
 */
export function sameOrigin(request) {
  const origin = request.headers.origin;
  return Boolean(origin && new URL(origin).host === request.headers.host && request.headers['content-type']?.startsWith('application/json'));
}

/** The body parsed, or null when it is not JSON or never ends (too long, or the client stopped). */
export function readJson(request) {
  return new Promise((done) => {
    let data = '';
    // decoded by the stream: a character cut between two chunks stays one character
    request.setEncoding('utf8');
    request.on('data', (chunk) => {
      data += chunk;
      if (data.length > MAX_BODY) request.destroy();
    });
    request.on('end', () => {
      try {
        done(JSON.parse(data));
      } catch {
        done(null);
      }
    });
    request.on('error', () => done(null));
    // a destroyed request has no end and no error; after an end this changes nothing
    request.on('close', () => done(null));
  });
}
