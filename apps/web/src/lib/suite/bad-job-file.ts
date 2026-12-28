/** A job file or its link that will never import, however often it is tried: no Try again. */
export class BadJobFile extends Error {
  name = "BadJobFile";
}

export const DAMAGED_JOB_FILE = "This job file is damaged or incomplete. Ask for it to be sent again.";
