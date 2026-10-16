// Authored UNRUN parser/ownership tests, no /proc enumeration or process signals.
const test=require('node:test'),assert=require('node:assert/strict'),{stat,descendants,identity}=require('./browser-processes.cjs');
test('proc stat parser locates fields after a comm containing closing parentheses',()=>{const fields=['S','10','11',...Array(16).fill('0'),'12345'];const v=stat('99 (browser (worker)) '+fields.join(' '));assert.equal(v.ppid,10);assert.equal(v.start,'12345')});
test('case descendants exclude unrelated process families',()=>{const rows=new Map([[1,{pid:1,ppid:0,start:'a'}],[2,{pid:2,ppid:1,start:'b'}],[3,{pid:3,ppid:2,start:'c'}],[4,{pid:4,ppid:99,start:'d'}]]);assert.deepEqual(descendants(rows,1).map(x=>x.pid),[2,3])});
test('reused PID has a different ownership identity and cannot match saved starttime',()=>{assert.notEqual(identity({pid:10,start:'1'}),identity({pid:10,start:'2'}))});
