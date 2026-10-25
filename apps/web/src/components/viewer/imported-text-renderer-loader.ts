let pending:Promise<typeof import('./imported-free-text-raster')>|undefined;
/** A failed chunk load may be retried; successful module loads are shared. */
export function loadImportedTextRenderer(){
 return pending??=import('./imported-free-text-raster').catch(error=>{pending=undefined;throw error;});
}
