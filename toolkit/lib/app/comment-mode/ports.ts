// The question the Comment mode asks the person.

export interface CommentModeQuestions {
  confirmDelete(id: string): Promise<boolean>;
}
