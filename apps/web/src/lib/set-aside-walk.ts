/** A file that waits for someone who isn't signed in here now carries this before its walk's id. */
export const SET_ASIDE_WALK = "for:";

export const setAsideWalkId = (userId: string, walkthroughId: string) => `${SET_ASIDE_WALK}${userId}:${walkthroughId}`;

export const isSetAsideWalk = (walkthroughId: string) => walkthroughId.startsWith(SET_ASIDE_WALK);
