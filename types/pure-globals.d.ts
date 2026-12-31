// The only platform globals the cores and the app use (they exist in Node and in the browser). Included by tsconfig.pure.json
// only: with no DOM and no Node types there, any other global is a compile error.
declare class URL {
  constructor(url: string, base?: string);
  readonly href: string;
  readonly origin: string;
  readonly protocol: string;
  readonly hostname: string;
  readonly pathname: string;
  readonly search: string;
  readonly password: string;
  readonly searchParams: { set(name: string, value: string): void; delete(name: string): void };
}

declare class TextDecoder {
  constructor(label?: string, options?: { ignoreBOM?: boolean });
  decode(input?: Uint8Array): string;
}

declare class TextEncoder {
  encode(input?: string): Uint8Array;
}

declare function btoa(data: string): string;
