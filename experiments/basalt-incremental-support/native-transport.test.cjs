// Authored pipe/signal fixtures only; these do not execute the Basalt candidate.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {nativeTransport,expectedNativeRejection}=require('./native-transport.cjs');
test('exit before ACK, unrelated crashes and unexpected reasons cannot pass malformed rejection',async()=>{
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'walkthu-native-terminal-'));
  const script=path.join(folder,'authored-terminal.py');
  fs.writeFileSync(script,`import os,resource,signal,sys
resource.setrlimit(resource.RLIMIT_CORE,(0,0))
sys.stdin.readline()
mode=sys.argv[1]
if mode=='exit-zero':sys.exit(0)
if mode=='exit-seven':sys.exit(7)
reason='exact-int32-id' if mode=='abort-id' else 'unrelated-failure' if mode=='abort-other' else 'vector-shape'
sys.stderr.write("terminate called after throwing an instance of 'std::runtime_error'\\n  what():  "+reason+"\\n");sys.stderr.flush()
os.kill(os.getpid(),signal.SIGSEGV if mode=='segv' else signal.SIGABRT)
`);
  try {
    for(const mode of ['exit-zero','exit-seven','segv','abort-other','abort-vector','abort-id']) {
      const transport=await nativeTransport('/workspace/scratch/rgbd-odometry-venv/bin/python',{calibration:script,config:mode},path.join(folder,mode+'.log'),5000);
      try {
        let actual;
        await assert.rejects(transport.send({action:'authored-pipe-probe'}),error=>{actual=error;return true;});
        assert.equal(expectedNativeRejection(actual,'invalid-gyro-shape'),mode==='abort-vector');
        assert.equal(expectedNativeRejection(actual,'fractional-feature-id'),mode==='abort-id');
        assert.equal(expectedNativeRejection(actual,'invalid-source-valid'),false);
      } finally { await transport.close(); }
    }
  } finally { fs.rmSync(folder,{recursive:true,force:true}); }
});
