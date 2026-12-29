// What the contracts of the HTTP adapters of the front-end share: clients of the server a test starts. The addresses are
// given as functions, because they are only known once it listens.
import { HttpClient, type Fetch } from '../../../dist/toolkit/lib/details/http/http-client.js';

// what a page does: the address is relative, and a write carries the origin of the page
export const fetchFrom = (origin: () => string): Fetch => (url, init) => fetch(origin() + url, { ...init, headers: { ...(init?.headers as Record<string, string>), origin: origin() } });

/**
 * @param base the address of the server
 * @param nowhere an address where nothing listens
 */
export function clientsOf(base: () => string, nowhere: () => string) {
  const real = () => new HttpClient(fetchFrom(base));
  const unreachable = () => new HttpClient(fetchFrom(nowhere));
  const unreadable = () => new HttpClient(async () => new Response('<html>'));
  const each = <Port,>(Adapter: new (client: HttpClient) => Port) => ({ repository: new Adapter(real()), unreachable: new Adapter(unreachable()), unreadable: new Adapter(unreadable()) });
  return { real, unreachable, unreadable, each };
}
