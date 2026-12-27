interface ImportMetaEnv {
  /**
   * True in a build that leaves a picture pack out of its package. Read it only as `import.meta.env.OC_PICTURES_APART`
   * in a condition: then every other build drops the branch and every module that only the branch uses.
   */
  readonly OC_PICTURES_APART?: boolean;
  /** True in a build that holds its pictures and also saves them in the browser, for the next version without them. */
  readonly OC_PICTURES_SAVED?: boolean;
  /** The server of a lab build; absent in every other build. */
  readonly OC_PICTURES_ADDRESS?: string;
}
