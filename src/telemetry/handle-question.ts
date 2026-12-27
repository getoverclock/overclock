/**
 * The second question, "Share usage with your handle?", is off in version 1.0 by the owner's decision (D257). While
 * this is false nobody is asked, a stored yes counts for nothing and no handle and no random number is sent, except by
 * "Delete my data". Raise `CONSENT_VERSION` when it comes back, or a yes from before would count again unasked.
 * The code reads it as `import.meta.env.OC_HANDLE_QUESTION`.
 */
export const HANDLE_QUESTION_ON = false as boolean;
