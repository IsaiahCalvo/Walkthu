#!/usr/bin/env python3
"""Makes out/sdkconfig.h from ../sdkconfig.defaults with ESP-IDF's own config tool (kconfgen),
the same way `idf.py build` does, so the syntax check sees the real CONFIG_ values.
Usage: gen_sdkconfig.py <IDF_PATH> <sdkconfig.defaults> <out dir>"""
import glob, json, os, subprocess, sys

idf, defaults, out = os.path.abspath(sys.argv[1]), os.path.abspath(sys.argv[2]), os.path.abspath(sys.argv[3])
os.makedirs(out, exist_ok=True)
comp = sorted(glob.glob(idf + "/components/*/"))
kconfigs = [c + "Kconfig" for c in comp if os.path.exists(c + "Kconfig")]
projbuild = [c + "Kconfig.projbuild" for c in comp if os.path.exists(c + "Kconfig.projbuild")]
renames = [c + "sdkconfig.rename" for c in comp if os.path.exists(c + "sdkconfig.rename")]
renames += [c + "sdkconfig.rename.esp32s3" for c in comp if os.path.exists(c + "sdkconfig.rename.esp32s3")]
def source_file(name, paths):
    p = os.path.join(out, name)
    open(p, "w").write("".join('source "%s"\n' % k for k in paths))
    return p
env = {
    "COMPONENT_KCONFIGS": " ".join(kconfigs), "COMPONENT_KCONFIGS_PROJBUILD": " ".join(projbuild),
    "COMPONENT_SDKCONFIG_RENAMES": " ".join(renames),
    "COMPONENT_KCONFIGS_SOURCE_FILE": source_file("kconfigs.in", kconfigs),
    "COMPONENT_KCONFIGS_PROJBUILD_SOURCE_FILE": source_file("kconfigs_projbuild.in", projbuild),
    "IDF_TARGET": "esp32s3", "IDF_TOOLCHAIN": "gcc", "IDF_ENV_FPGA": "", "IDF_CI_BUILD": "",
    "IDF_PATH": idf, "IDF_VERSION": "5.3.1", "IDF_INIT_VERSION": "5.3.1",
}
env_file = os.path.join(out, "config.env")
json.dump(env, open(env_file, "w"))
cmd = [sys.executable, "-m", "kconfgen", "--kconfig", idf + "/Kconfig", "--sdkconfig-rename", idf + "/sdkconfig.rename",
       "--config", os.path.join(out, "sdkconfig"), "--defaults", defaults, "--env-file", env_file,
       "--output", "header", os.path.join(out, "sdkconfig.h"), "--output", "config", os.path.join(out, "sdkconfig")]
r = subprocess.run(cmd, env=dict(os.environ, IDF_PATH=idf), capture_output=True, text=True)
sys.stderr.write("".join(l + "\n" for l in r.stderr.splitlines() if "warning" not in l.lower() or "sdkconfig.defaults" in l))
sys.exit(r.returncode)
