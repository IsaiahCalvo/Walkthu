"""MIT. Candidate builder guards; environment/argv helpers reused byte-exactly from tested API runner."""
import math,pathlib

JAVA_ENV_FLAGS=('JAVA_TOOL_OPTIONS','_JAVA_OPTIONS','JDK_JAVA_OPTIONS','JDK_JAVAC_OPTIONS','JAVAC_OPTS','JAVA_OPTS','JVM_OPTS','GRADLE_OPTS','CLASSPATH','KOTLIN_OPTS')

def child_environment(inherited,temporary):
 env={k:v for k,v in inherited.items()if k not in JAVA_ENV_FLAGS}
 env.update(TMPDIR=str(temporary),TMP=str(temporary),TEMP=str(temporary),PYTHONDONTWRITEBYTECODE='1')
 return env,sorted(k for k in JAVA_ENV_FLAGS if k in inherited)

def temporary_argv(argv,temporary):
 argv=list(argv);name=pathlib.Path(argv[0]).name
 if any('java.io.tmpdir' in value for value in argv):raise ValueError('conflicting-JVM-temporary-argument')
 if name=='java':argv.insert(1,'-Djava.io.tmpdir='+str(temporary))
 elif name=='javac':argv.insert(1,'-J-Djava.io.tmpdir='+str(temporary))
 return argv

def finish_observed(phase,code,wall,cap):
    phase.update(exit_code=code,wall_s=wall)
    if not math.isfinite(wall)or wall<0 or wall>=cap:
        phase['status']='failed';raise RuntimeError('child-cap:'+phase['label'])
    phase['status']='passed'if code==0 else'failed'
    if code!=0:raise RuntimeError('child-failed:'+phase['label'])
