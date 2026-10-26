import 'server-only';
import type {HistoryDirection} from './drawing-history';
import type {createClient} from '@/utils/supabase/server';
export function commitDrawingHistory(client:Awaited<ReturnType<typeof createClient>>,writer:'native'|'imported'|'selected'|'page'|'copy',input:Record<string,unknown>,direction:HistoryDirection='commit'){
 return client.rpc('commit_drawing_history',{p_writer:writer,p_input:input,p_direction:direction});
}
