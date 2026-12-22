// The CSS value that the Edit mode and the themes page accept: one to 300 characters, none of ; { } < > \ (it could not close a
// declaration, open a rule or a tag, or escape). Each rule keeps its own error code. No I/O.

/** An acceptable CSS value (already trimmed). */
export const CSS_VALUE = /^[^;{}<>\\]{1,300}$/;
