// The error of the design rules: a code, its parameters and the message shown today (behavior of 0.1.x, plan DT-19 D7).
export class DesignError extends Error {
  /**
   * @param {string} code a stable kebab-case code
   * @param {string} message the exact text shown to the user
   * @param {Record<string, unknown>} [params]
   */
  constructor(code, message, params = {}) {
    super(message);
    this.name = 'DesignError';
    this.code = code;
    this.params = params;
  }
}
