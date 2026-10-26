import {describe,it,expect} from 'vitest';
import {createDrawingSyncStore} from './drawing-sync-store';
describe('drawing acknowledgements',()=>{
 it('waits for all writers and keeps failed writes across unrelated acknowledgements',async()=>{
  const store=createDrawingSyncStore();const scope=store.open('account','drawing');
  const a=scope.begin('native','one'),b=scope.begin('page','two');
  expect(scope.snapshot().state).toBe('pending');a.fail('Save failed');b.ack();
  expect(scope.snapshot()).toMatchObject({state:'error',pending:0,failed:1});
  const retry=scope.begin('native','one');expect(scope.snapshot().state).toBe('pending');retry.ack();
  expect(scope.snapshot()).toMatchObject({state:'synced',failed:0,pending:0});
 });
 it('keeps errors when online returns and rejects stale acknowledgements',()=>{
  const store=createDrawingSyncStore();const old=store.open('account','drawing');const write=old.begin('native','one');
  store.online(false);expect(old.snapshot().state).toBe('offline');write.fail('Offline');store.online(true);expect(old.snapshot().state).toBe('error');
  store.clear();const next=store.open('other-account','drawing');write.ack();expect(next.snapshot()).toMatchObject({state:'unverified',failed:0});
 });
 it('keeps a newly opened drawing offline until the real network state changes',()=>{
  const store=createDrawingSyncStore();store.online(false);const scope=store.open('a','w');expect(scope.snapshot().state).toBe('offline');store.online(true);expect(scope.snapshot().state).toBe('unverified');
 });
});
