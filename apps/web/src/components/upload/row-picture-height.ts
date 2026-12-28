import { createContext } from "react";

/** A row picture's height for Home's list size (KAL-907 round 4, Survey's
 * DENSITY_ROW): 46px in the large list, 30px in the medium, 18px in the
 * compact; its width goes up to the height plus 16px. Its own module, so a
 * test that stands in for the picture still gets it. */
export const RowPictureHeight = createContext(30);

/** A phone row's picture (Survey's .mobile-doc-thumbnail): the page fits a
 * box 52px wide and 54px tall, whatever the list size. */
export const PHONE_ROW_PICTURE = { width: 52, height: 54 } as const;

/** A phone row's height with one line of details, held for rows not drawn yet. */
export const PHONE_ROW_HEIGHT = 66;

/** The widest a row picture may be, where that is not its height plus 16px. */
export const RowPictureMaxWidth = createContext<number | null>(null);
