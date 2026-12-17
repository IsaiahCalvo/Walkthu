import { createContext } from "react";

/** A row picture's height for Home's list size (KAL-907 round 4, Survey's
 * DENSITY_ROW): 46px in the large list, 30px in the medium, 18px in the
 * compact; its width goes up to the height plus 16px. Its own module, so a
 * test that stands in for the picture still gets it. */
export const RowPictureHeight = createContext(30);
