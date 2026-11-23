import { createContext } from "react";

/**
 * False while the walkthrough is still on its first, light load, which has
 * no notes yet. Note editors wait for the full load: typing into a blank
 * editor before the saved note arrived replaced that note on the server.
 */
export const NotesLoadedContext = createContext(true);
