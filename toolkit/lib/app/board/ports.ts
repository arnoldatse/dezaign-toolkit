// The question the board asks the person.

export interface BoardQuestions {
  /** the space a page or a component is to move to ('' for the shared one), asked with its own selected; null when the person cancels */
  askSpace(name: string, from: string): Promise<string | null>;
}
