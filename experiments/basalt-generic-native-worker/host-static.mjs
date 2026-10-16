var WalkthuBasaltReactor = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // experiments/basalt-incremental-support/host.ts
  var host_exports = {};
  __export(host_exports, {
    ReactorDirectory: () => ReactorDirectory,
    create: () => create
  });

  // ../basalt-vio-browser-external/source/src/wasi_defs.ts
  var CLOCKID_REALTIME = 0;
  var CLOCKID_MONOTONIC = 1;
  var ERRNO_SUCCESS = 0;
  var ERRNO_BADF = 8;
  var ERRNO_EXIST = 20;
  var ERRNO_INVAL = 28;
  var ERRNO_ISDIR = 31;
  var ERRNO_NAMETOOLONG = 37;
  var ERRNO_NOENT = 44;
  var ERRNO_NOSYS = 52;
  var ERRNO_NOTDIR = 54;
  var ERRNO_NOTEMPTY = 55;
  var ERRNO_NOTSUP = 58;
  var ERRNO_PERM = 63;
  var ERRNO_NOTCAPABLE = 76;
  var RIGHTS_FD_DATASYNC = 1 << 0;
  var RIGHTS_FD_READ = 1 << 1;
  var RIGHTS_FD_SEEK = 1 << 2;
  var RIGHTS_FD_FDSTAT_SET_FLAGS = 1 << 3;
  var RIGHTS_FD_SYNC = 1 << 4;
  var RIGHTS_FD_TELL = 1 << 5;
  var RIGHTS_FD_WRITE = 1 << 6;
  var RIGHTS_FD_ADVISE = 1 << 7;
  var RIGHTS_FD_ALLOCATE = 1 << 8;
  var RIGHTS_PATH_CREATE_DIRECTORY = 1 << 9;
  var RIGHTS_PATH_CREATE_FILE = 1 << 10;
  var RIGHTS_PATH_LINK_SOURCE = 1 << 11;
  var RIGHTS_PATH_LINK_TARGET = 1 << 12;
  var RIGHTS_PATH_OPEN = 1 << 13;
  var RIGHTS_FD_READDIR = 1 << 14;
  var RIGHTS_PATH_READLINK = 1 << 15;
  var RIGHTS_PATH_RENAME_SOURCE = 1 << 16;
  var RIGHTS_PATH_RENAME_TARGET = 1 << 17;
  var RIGHTS_PATH_FILESTAT_GET = 1 << 18;
  var RIGHTS_PATH_FILESTAT_SET_SIZE = 1 << 19;
  var RIGHTS_PATH_FILESTAT_SET_TIMES = 1 << 20;
  var RIGHTS_FD_FILESTAT_GET = 1 << 21;
  var RIGHTS_FD_FILESTAT_SET_SIZE = 1 << 22;
  var RIGHTS_FD_FILESTAT_SET_TIMES = 1 << 23;
  var RIGHTS_PATH_SYMLINK = 1 << 24;
  var RIGHTS_PATH_REMOVE_DIRECTORY = 1 << 25;
  var RIGHTS_PATH_UNLINK_FILE = 1 << 26;
  var RIGHTS_POLL_FD_READWRITE = 1 << 27;
  var RIGHTS_SOCK_SHUTDOWN = 1 << 28;
  var Iovec = class _Iovec {
    //@ts-ignore strictPropertyInitialization
    buf;
    //@ts-ignore strictPropertyInitialization
    buf_len;
    static read_bytes(view, ptr) {
      const iovec = new _Iovec();
      iovec.buf = view.getUint32(ptr, true);
      iovec.buf_len = view.getUint32(ptr + 4, true);
      return iovec;
    }
    static read_bytes_array(view, ptr, len) {
      const iovecs = [];
      for (let i = 0; i < len; i++) {
        iovecs.push(_Iovec.read_bytes(view, ptr + 8 * i));
      }
      return iovecs;
    }
  };
  var Ciovec = class _Ciovec {
    //@ts-ignore strictPropertyInitialization
    buf;
    //@ts-ignore strictPropertyInitialization
    buf_len;
    static read_bytes(view, ptr) {
      const iovec = new _Ciovec();
      iovec.buf = view.getUint32(ptr, true);
      iovec.buf_len = view.getUint32(ptr + 4, true);
      return iovec;
    }
    static read_bytes_array(view, ptr, len) {
      const iovecs = [];
      for (let i = 0; i < len; i++) {
        iovecs.push(_Ciovec.read_bytes(view, ptr + 8 * i));
      }
      return iovecs;
    }
  };
  var WHENCE_SET = 0;
  var WHENCE_CUR = 1;
  var WHENCE_END = 2;
  var FILETYPE_DIRECTORY = 3;
  var FILETYPE_REGULAR_FILE = 4;
  var Dirent = class {
    d_next;
    d_ino;
    d_namlen;
    d_type;
    dir_name;
    constructor(next_cookie, d_ino, name, type) {
      const encoded_name = new TextEncoder().encode(name);
      this.d_next = next_cookie;
      this.d_ino = d_ino;
      this.d_namlen = encoded_name.byteLength;
      this.d_type = type;
      this.dir_name = encoded_name;
    }
    head_length() {
      return 24;
    }
    name_length() {
      return this.dir_name.byteLength;
    }
    write_head_bytes(view, ptr) {
      view.setBigUint64(ptr, this.d_next, true);
      view.setBigUint64(ptr + 8, this.d_ino, true);
      view.setUint32(ptr + 16, this.dir_name.length, true);
      view.setUint8(ptr + 20, this.d_type);
    }
    write_name_bytes(view8, ptr, buf_len) {
      view8.set(
        this.dir_name.slice(0, Math.min(this.dir_name.byteLength, buf_len)),
        ptr
      );
    }
  };
  var FDFLAGS_APPEND = 1 << 0;
  var FDFLAGS_DSYNC = 1 << 1;
  var FDFLAGS_NONBLOCK = 1 << 2;
  var FDFLAGS_RSYNC = 1 << 3;
  var FDFLAGS_SYNC = 1 << 4;
  var Fdstat = class {
    fs_filetype;
    fs_flags;
    fs_rights_base = 0n;
    fs_rights_inherited = 0n;
    constructor(filetype, flags) {
      this.fs_filetype = filetype;
      this.fs_flags = flags;
    }
    write_bytes(view, ptr) {
      view.setUint8(ptr, this.fs_filetype);
      view.setUint16(ptr + 2, this.fs_flags, true);
      view.setBigUint64(ptr + 8, this.fs_rights_base, true);
      view.setBigUint64(ptr + 16, this.fs_rights_inherited, true);
    }
  };
  var FSTFLAGS_ATIM = 1 << 0;
  var FSTFLAGS_ATIM_NOW = 1 << 1;
  var FSTFLAGS_MTIM = 1 << 2;
  var FSTFLAGS_MTIM_NOW = 1 << 3;
  var OFLAGS_CREAT = 1 << 0;
  var OFLAGS_DIRECTORY = 1 << 1;
  var OFLAGS_EXCL = 1 << 2;
  var OFLAGS_TRUNC = 1 << 3;
  var Filestat = class {
    dev = 0n;
    ino;
    filetype;
    nlink = 0n;
    size;
    atim = 0n;
    mtim = 0n;
    ctim = 0n;
    constructor(ino, filetype, size) {
      this.ino = ino;
      this.filetype = filetype;
      this.size = size;
    }
    write_bytes(view, ptr) {
      view.setBigUint64(ptr, this.dev, true);
      view.setBigUint64(ptr + 8, this.ino, true);
      view.setUint8(ptr + 16, this.filetype);
      view.setBigUint64(ptr + 24, this.nlink, true);
      view.setBigUint64(ptr + 32, this.size, true);
      view.setBigUint64(ptr + 40, this.atim, true);
      view.setBigUint64(ptr + 48, this.mtim, true);
      view.setBigUint64(ptr + 56, this.ctim, true);
    }
  };
  var EVENTTYPE_CLOCK = 0;
  var EVENTRWFLAGS_FD_READWRITE_HANGUP = 1 << 0;
  var SUBCLOCKFLAGS_SUBSCRIPTION_CLOCK_ABSTIME = 1 << 0;
  var Subscription = class _Subscription {
    constructor(userdata, eventtype, clockid, timeout, flags) {
      this.userdata = userdata;
      this.eventtype = eventtype;
      this.clockid = clockid;
      this.timeout = timeout;
      this.flags = flags;
    }
    userdata;
    eventtype;
    clockid;
    timeout;
    flags;
    static read_bytes(view, ptr) {
      return new _Subscription(
        view.getBigUint64(ptr, true),
        view.getUint8(ptr + 8),
        view.getUint32(ptr + 16, true),
        view.getBigUint64(ptr + 24, true),
        view.getUint16(ptr + 36, true)
      );
    }
  };
  var Event = class {
    constructor(userdata, error, eventtype) {
      this.userdata = userdata;
      this.error = error;
      this.eventtype = eventtype;
    }
    userdata;
    error;
    eventtype;
    write_bytes(view, ptr) {
      view.setBigUint64(ptr, this.userdata, true);
      view.setUint16(ptr + 8, this.error, true);
      view.setUint8(ptr + 10, this.eventtype);
    }
  };
  var RIFLAGS_RECV_PEEK = 1 << 0;
  var RIFLAGS_RECV_WAITALL = 1 << 1;
  var ROFLAGS_RECV_DATA_TRUNCATED = 1 << 0;
  var SDFLAGS_RD = 1 << 0;
  var SDFLAGS_WR = 1 << 1;
  var PREOPENTYPE_DIR = 0;
  var PrestatDir = class {
    pr_name;
    constructor(name) {
      this.pr_name = new TextEncoder().encode(name);
    }
    write_bytes(view, ptr) {
      view.setUint32(ptr, this.pr_name.byteLength, true);
    }
  };
  var Prestat = class _Prestat {
    //@ts-ignore strictPropertyInitialization
    tag;
    //@ts-ignore strictPropertyInitialization
    inner;
    static dir(name) {
      const prestat = new _Prestat();
      prestat.tag = PREOPENTYPE_DIR;
      prestat.inner = new PrestatDir(name);
      return prestat;
    }
    write_bytes(view, ptr) {
      view.setUint32(ptr, this.tag, true);
      this.inner.write_bytes(view, ptr + 4);
    }
  };

  // ../basalt-vio-browser-external/source/src/debug.ts
  var Debug = class {
    constructor(isEnabled) {
      this.isEnabled = isEnabled;
      this.enable(isEnabled);
    }
    isEnabled;
    prefix = "wasi:";
    log;
    // Recreate the logger function with the new enabled state.
    enable(enabled) {
      this.log = createLogger(
        enabled === void 0 ? true : enabled,
        this.prefix
      );
    }
    // Getter for the private isEnabled property.
    get enabled() {
      return this.isEnabled;
    }
  };
  function createLogger(enabled, prefix) {
    if (enabled) {
      const a = console.log.bind(console, "%c%s", "color: #265BA0", prefix);
      return a;
    } else {
      return () => {
      };
    }
  }
  var debug = new Debug(false);

  // ../basalt-vio-browser-external/source/src/wasi.ts
  var WASIProcExit = class extends Error {
    constructor(code) {
      super("exit with exit code " + code);
      this.code = code;
    }
    code;
  };
  var WASI = class {
    #freeFds = [];
    args = [];
    env = [];
    fds = [];
    inst;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    wasiImport;
    /// Start a WASI command
    start(instance) {
      this.inst = instance;
      try {
        instance.exports._start();
        return 0;
      } catch (e) {
        if (e instanceof WASIProcExit) {
          return e.code;
        } else {
          throw e;
        }
      }
    }
    /// Initialize a WASI reactor
    initialize(instance) {
      this.inst = instance;
      if (instance.exports._initialize) {
        instance.exports._initialize();
      }
    }
    constructor(args, env, fds, options = {}) {
      debug.enable(options.debug);
      this.args = args;
      this.env = env;
      this.fds = fds;
      const self = this;
      this.wasiImport = {
        args_sizes_get(argc, argv_buf_size) {
          const buffer = new DataView(self.inst.exports.memory.buffer);
          buffer.setUint32(argc, self.args.length, true);
          let buf_size = 0;
          for (const arg of self.args) {
            buf_size += arg.length + 1;
          }
          buffer.setUint32(argv_buf_size, buf_size, true);
          debug.log(
            buffer.getUint32(argc, true),
            buffer.getUint32(argv_buf_size, true)
          );
          return 0;
        },
        args_get(argv, argv_buf) {
          const buffer = new DataView(self.inst.exports.memory.buffer);
          const buffer8 = new Uint8Array(self.inst.exports.memory.buffer);
          const orig_argv_buf = argv_buf;
          for (let i = 0; i < self.args.length; i++) {
            buffer.setUint32(argv, argv_buf, true);
            argv += 4;
            const arg = new TextEncoder().encode(self.args[i]);
            buffer8.set(arg, argv_buf);
            buffer.setUint8(argv_buf + arg.length, 0);
            argv_buf += arg.length + 1;
          }
          if (debug.enabled) {
            debug.log(
              new TextDecoder("utf-8").decode(
                buffer8.slice(orig_argv_buf, argv_buf)
              )
            );
          }
          return 0;
        },
        environ_sizes_get(environ_count, environ_size) {
          const buffer = new DataView(self.inst.exports.memory.buffer);
          buffer.setUint32(environ_count, self.env.length, true);
          let buf_size = 0;
          for (const environ of self.env) {
            buf_size += new TextEncoder().encode(environ).length + 1;
          }
          buffer.setUint32(environ_size, buf_size, true);
          debug.log(
            buffer.getUint32(environ_count, true),
            buffer.getUint32(environ_size, true)
          );
          return 0;
        },
        environ_get(environ, environ_buf) {
          const buffer = new DataView(self.inst.exports.memory.buffer);
          const buffer8 = new Uint8Array(self.inst.exports.memory.buffer);
          const orig_environ_buf = environ_buf;
          for (let i = 0; i < self.env.length; i++) {
            buffer.setUint32(environ, environ_buf, true);
            environ += 4;
            const e = new TextEncoder().encode(self.env[i]);
            buffer8.set(e, environ_buf);
            buffer.setUint8(environ_buf + e.length, 0);
            environ_buf += e.length + 1;
          }
          if (debug.enabled) {
            debug.log(
              new TextDecoder("utf-8").decode(
                buffer8.slice(orig_environ_buf, environ_buf)
              )
            );
          }
          return 0;
        },
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        clock_res_get(id, res_ptr) {
          let resolutionValue;
          switch (id) {
            case CLOCKID_MONOTONIC: {
              resolutionValue = 5000n;
              break;
            }
            case CLOCKID_REALTIME: {
              resolutionValue = 1000000n;
              break;
            }
            default:
              return ERRNO_NOSYS;
          }
          const view = new DataView(self.inst.exports.memory.buffer);
          view.setBigUint64(res_ptr, resolutionValue, true);
          return ERRNO_SUCCESS;
        },
        clock_time_get(id, precision, time) {
          const buffer = new DataView(self.inst.exports.memory.buffer);
          if (id === CLOCKID_REALTIME) {
            buffer.setBigUint64(
              time,
              BigInt((/* @__PURE__ */ new Date()).getTime()) * 1000000n,
              true
            );
          } else if (id == CLOCKID_MONOTONIC) {
            let monotonic_time;
            try {
              monotonic_time = BigInt(Math.round(performance.now() * 1e6));
            } catch {
              monotonic_time = 0n;
            }
            buffer.setBigUint64(time, monotonic_time, true);
          } else {
            buffer.setBigUint64(time, 0n, true);
          }
          return 0;
        },
        fd_advise(fd, offset, len, advice) {
          if (self.fds[fd] != void 0) {
            return ERRNO_SUCCESS;
          } else {
            return ERRNO_BADF;
          }
        },
        fd_allocate(fd, offset, len) {
          if (self.fds[fd] != void 0) {
            return self.fds[fd].fd_allocate(offset, len);
          } else {
            return ERRNO_BADF;
          }
        },
        fd_close(fd) {
          if (self.fds[fd] != void 0) {
            const ret = self.fds[fd].fd_close();
            self.fds[fd] = void 0;
            self.#freeFds.push(fd);
            return ret;
          } else {
            return ERRNO_BADF;
          }
        },
        fd_datasync(fd) {
          if (self.fds[fd] != void 0) {
            return self.fds[fd].fd_sync();
          } else {
            return ERRNO_BADF;
          }
        },
        fd_fdstat_get(fd, fdstat_ptr) {
          if (self.fds[fd] != void 0) {
            const { ret, fdstat } = self.fds[fd].fd_fdstat_get();
            if (fdstat != null) {
              fdstat.write_bytes(
                new DataView(self.inst.exports.memory.buffer),
                fdstat_ptr
              );
            }
            return ret;
          } else {
            return ERRNO_BADF;
          }
        },
        fd_fdstat_set_flags(fd, flags) {
          if (self.fds[fd] != void 0) {
            return self.fds[fd].fd_fdstat_set_flags(flags);
          } else {
            return ERRNO_BADF;
          }
        },
        fd_fdstat_set_rights(fd, fs_rights_base, fs_rights_inheriting) {
          if (self.fds[fd] != void 0) {
            return self.fds[fd].fd_fdstat_set_rights(
              fs_rights_base,
              fs_rights_inheriting
            );
          } else {
            return ERRNO_BADF;
          }
        },
        fd_filestat_get(fd, filestat_ptr) {
          if (self.fds[fd] != void 0) {
            const { ret, filestat } = self.fds[fd].fd_filestat_get();
            if (filestat != null) {
              filestat.write_bytes(
                new DataView(self.inst.exports.memory.buffer),
                filestat_ptr
              );
            }
            return ret;
          } else {
            return ERRNO_BADF;
          }
        },
        fd_filestat_set_size(fd, size) {
          if (self.fds[fd] != void 0) {
            return self.fds[fd].fd_filestat_set_size(size);
          } else {
            return ERRNO_BADF;
          }
        },
        fd_filestat_set_times(fd, atim, mtim, fst_flags) {
          if (self.fds[fd] != void 0) {
            return self.fds[fd].fd_filestat_set_times(atim, mtim, fst_flags);
          } else {
            return ERRNO_BADF;
          }
        },
        fd_pread(fd, iovs_ptr, iovs_len, offset, nread_ptr) {
          const buffer = new DataView(self.inst.exports.memory.buffer);
          const buffer8 = new Uint8Array(self.inst.exports.memory.buffer);
          if (self.fds[fd] != void 0) {
            const iovecs = Iovec.read_bytes_array(
              buffer,
              iovs_ptr,
              iovs_len
            );
            let nread = 0;
            for (const iovec of iovecs) {
              const { ret, data } = self.fds[fd].fd_pread(iovec.buf_len, offset);
              if (ret != ERRNO_SUCCESS) {
                buffer.setUint32(nread_ptr, nread, true);
                return ret;
              }
              buffer8.set(data, iovec.buf);
              nread += data.length;
              offset += BigInt(data.length);
              if (data.length != iovec.buf_len) {
                break;
              }
            }
            buffer.setUint32(nread_ptr, nread, true);
            return ERRNO_SUCCESS;
          } else {
            return ERRNO_BADF;
          }
        },
        fd_prestat_get(fd, buf_ptr) {
          const buffer = new DataView(self.inst.exports.memory.buffer);
          if (self.fds[fd] != void 0) {
            const { ret, prestat } = self.fds[fd].fd_prestat_get();
            if (prestat != null) {
              prestat.write_bytes(buffer, buf_ptr);
            }
            return ret;
          } else {
            return ERRNO_BADF;
          }
        },
        fd_prestat_dir_name(fd, path_ptr, path_len) {
          if (self.fds[fd] != void 0) {
            const { ret, prestat } = self.fds[fd].fd_prestat_get();
            if (prestat == null) {
              return ret;
            }
            const prestat_dir_name = prestat.inner.pr_name;
            const buffer8 = new Uint8Array(self.inst.exports.memory.buffer);
            buffer8.set(prestat_dir_name.slice(0, path_len), path_ptr);
            return prestat_dir_name.byteLength > path_len ? ERRNO_NAMETOOLONG : ERRNO_SUCCESS;
          } else {
            return ERRNO_BADF;
          }
        },
        fd_pwrite(fd, iovs_ptr, iovs_len, offset, nwritten_ptr) {
          const buffer = new DataView(self.inst.exports.memory.buffer);
          const buffer8 = new Uint8Array(self.inst.exports.memory.buffer);
          if (self.fds[fd] != void 0) {
            const iovecs = Ciovec.read_bytes_array(
              buffer,
              iovs_ptr,
              iovs_len
            );
            let nwritten = 0;
            for (const iovec of iovecs) {
              const data = buffer8.slice(iovec.buf, iovec.buf + iovec.buf_len);
              const { ret, nwritten: nwritten_part } = self.fds[fd].fd_pwrite(
                data,
                offset
              );
              if (ret != ERRNO_SUCCESS) {
                buffer.setUint32(nwritten_ptr, nwritten, true);
                return ret;
              }
              nwritten += nwritten_part;
              offset += BigInt(nwritten_part);
              if (nwritten_part != data.byteLength) {
                break;
              }
            }
            buffer.setUint32(nwritten_ptr, nwritten, true);
            return ERRNO_SUCCESS;
          } else {
            return ERRNO_BADF;
          }
        },
        fd_read(fd, iovs_ptr, iovs_len, nread_ptr) {
          const buffer = new DataView(self.inst.exports.memory.buffer);
          const buffer8 = new Uint8Array(self.inst.exports.memory.buffer);
          if (self.fds[fd] != void 0) {
            const iovecs = Iovec.read_bytes_array(
              buffer,
              iovs_ptr,
              iovs_len
            );
            let nread = 0;
            for (const iovec of iovecs) {
              const { ret, data } = self.fds[fd].fd_read(iovec.buf_len);
              if (ret != ERRNO_SUCCESS) {
                buffer.setUint32(nread_ptr, nread, true);
                return ret;
              }
              buffer8.set(data, iovec.buf);
              nread += data.length;
              if (data.length != iovec.buf_len) {
                break;
              }
            }
            buffer.setUint32(nread_ptr, nread, true);
            return ERRNO_SUCCESS;
          } else {
            return ERRNO_BADF;
          }
        },
        fd_readdir(fd, buf, buf_len, cookie, bufused_ptr) {
          const buffer = new DataView(self.inst.exports.memory.buffer);
          const buffer8 = new Uint8Array(self.inst.exports.memory.buffer);
          if (self.fds[fd] != void 0) {
            let bufused = 0;
            while (true) {
              const { ret, dirent } = self.fds[fd].fd_readdir_single(cookie);
              if (ret != 0) {
                buffer.setUint32(bufused_ptr, bufused, true);
                return ret;
              }
              if (dirent == null) {
                break;
              }
              if (buf_len - bufused < dirent.head_length()) {
                bufused = buf_len;
                break;
              }
              const head_bytes = new ArrayBuffer(dirent.head_length());
              dirent.write_head_bytes(new DataView(head_bytes), 0);
              buffer8.set(
                new Uint8Array(head_bytes).slice(
                  0,
                  Math.min(head_bytes.byteLength, buf_len - bufused)
                ),
                buf
              );
              buf += dirent.head_length();
              bufused += dirent.head_length();
              if (buf_len - bufused < dirent.name_length()) {
                bufused = buf_len;
                break;
              }
              dirent.write_name_bytes(buffer8, buf, buf_len - bufused);
              buf += dirent.name_length();
              bufused += dirent.name_length();
              cookie = dirent.d_next;
            }
            buffer.setUint32(bufused_ptr, bufused, true);
            return 0;
          } else {
            return ERRNO_BADF;
          }
        },
        fd_renumber(fd, to) {
          if (self.fds[fd] != void 0 && self.fds[to] != void 0) {
            const ret = self.fds[to].fd_close();
            if (ret != 0) {
              return ret;
            }
            self.fds[to] = self.fds[fd];
            self.fds[fd] = void 0;
            self.#freeFds.push(fd);
            return 0;
          } else {
            return ERRNO_BADF;
          }
        },
        fd_seek(fd, offset, whence, offset_out_ptr) {
          const buffer = new DataView(self.inst.exports.memory.buffer);
          if (self.fds[fd] != void 0) {
            const { ret, offset: offset_out } = self.fds[fd].fd_seek(
              offset,
              whence
            );
            buffer.setBigInt64(offset_out_ptr, offset_out, true);
            return ret;
          } else {
            return ERRNO_BADF;
          }
        },
        fd_sync(fd) {
          if (self.fds[fd] != void 0) {
            return self.fds[fd].fd_sync();
          } else {
            return ERRNO_BADF;
          }
        },
        fd_tell(fd, offset_ptr) {
          const buffer = new DataView(self.inst.exports.memory.buffer);
          if (self.fds[fd] != void 0) {
            const { ret, offset } = self.fds[fd].fd_tell();
            buffer.setBigUint64(offset_ptr, offset, true);
            return ret;
          } else {
            return ERRNO_BADF;
          }
        },
        fd_write(fd, iovs_ptr, iovs_len, nwritten_ptr) {
          const buffer = new DataView(self.inst.exports.memory.buffer);
          const buffer8 = new Uint8Array(self.inst.exports.memory.buffer);
          if (self.fds[fd] != void 0) {
            const iovecs = Ciovec.read_bytes_array(
              buffer,
              iovs_ptr,
              iovs_len
            );
            let nwritten = 0;
            for (const iovec of iovecs) {
              const data = buffer8.slice(iovec.buf, iovec.buf + iovec.buf_len);
              const { ret, nwritten: nwritten_part } = self.fds[fd].fd_write(data);
              if (ret != ERRNO_SUCCESS) {
                buffer.setUint32(nwritten_ptr, nwritten, true);
                return ret;
              }
              nwritten += nwritten_part;
              if (nwritten_part != data.byteLength) {
                break;
              }
            }
            buffer.setUint32(nwritten_ptr, nwritten, true);
            return ERRNO_SUCCESS;
          } else {
            return ERRNO_BADF;
          }
        },
        path_create_directory(fd, path_ptr, path_len) {
          const buffer8 = new Uint8Array(self.inst.exports.memory.buffer);
          if (self.fds[fd] != void 0) {
            const path = new TextDecoder("utf-8").decode(
              buffer8.slice(path_ptr, path_ptr + path_len)
            );
            return self.fds[fd].path_create_directory(path);
          } else {
            return ERRNO_BADF;
          }
        },
        path_filestat_get(fd, flags, path_ptr, path_len, filestat_ptr) {
          const buffer = new DataView(self.inst.exports.memory.buffer);
          const buffer8 = new Uint8Array(self.inst.exports.memory.buffer);
          if (self.fds[fd] != void 0) {
            const path = new TextDecoder("utf-8").decode(
              buffer8.slice(path_ptr, path_ptr + path_len)
            );
            const { ret, filestat } = self.fds[fd].path_filestat_get(flags, path);
            if (filestat != null) {
              filestat.write_bytes(buffer, filestat_ptr);
            }
            return ret;
          } else {
            return ERRNO_BADF;
          }
        },
        path_filestat_set_times(fd, flags, path_ptr, path_len, atim, mtim, fst_flags) {
          const buffer8 = new Uint8Array(self.inst.exports.memory.buffer);
          if (self.fds[fd] != void 0) {
            const path = new TextDecoder("utf-8").decode(
              buffer8.slice(path_ptr, path_ptr + path_len)
            );
            return self.fds[fd].path_filestat_set_times(
              flags,
              path,
              atim,
              mtim,
              fst_flags
            );
          } else {
            return ERRNO_BADF;
          }
        },
        path_link(old_fd, old_flags, old_path_ptr, old_path_len, new_fd, new_path_ptr, new_path_len) {
          const buffer8 = new Uint8Array(self.inst.exports.memory.buffer);
          if (self.fds[old_fd] != void 0 && self.fds[new_fd] != void 0) {
            const old_path = new TextDecoder("utf-8").decode(
              buffer8.slice(old_path_ptr, old_path_ptr + old_path_len)
            );
            const new_path = new TextDecoder("utf-8").decode(
              buffer8.slice(new_path_ptr, new_path_ptr + new_path_len)
            );
            const { ret, inode_obj } = self.fds[old_fd].path_lookup(
              old_path,
              old_flags
            );
            if (inode_obj == null) {
              return ret;
            }
            return self.fds[new_fd].path_link(new_path, inode_obj, false);
          } else {
            return ERRNO_BADF;
          }
        },
        path_open(fd, dirflags, path_ptr, path_len, oflags, fs_rights_base, fs_rights_inheriting, fd_flags, opened_fd_ptr) {
          const buffer = new DataView(self.inst.exports.memory.buffer);
          const buffer8 = new Uint8Array(self.inst.exports.memory.buffer);
          if (self.fds[fd] != void 0) {
            const path = new TextDecoder("utf-8").decode(
              buffer8.slice(path_ptr, path_ptr + path_len)
            );
            debug.log(path);
            const { ret, fd_obj } = self.fds[fd].path_open(
              dirflags,
              path,
              oflags,
              fs_rights_base,
              fs_rights_inheriting,
              fd_flags
            );
            if (ret != 0) {
              return ret;
            }
            const opened_fd = (() => {
              if (self.#freeFds.length > 0) {
                const fd2 = self.#freeFds.pop();
                self.fds[fd2] = fd_obj;
                return fd2;
              }
              self.fds.push(fd_obj);
              return self.fds.length - 1;
            })();
            buffer.setUint32(opened_fd_ptr, opened_fd, true);
            return 0;
          } else {
            return ERRNO_BADF;
          }
        },
        path_readlink(fd, path_ptr, path_len, buf_ptr, buf_len, nread_ptr) {
          const buffer = new DataView(self.inst.exports.memory.buffer);
          const buffer8 = new Uint8Array(self.inst.exports.memory.buffer);
          if (self.fds[fd] != void 0) {
            const path = new TextDecoder("utf-8").decode(
              buffer8.slice(path_ptr, path_ptr + path_len)
            );
            debug.log(path);
            const { ret, data } = self.fds[fd].path_readlink(path);
            if (data != null) {
              const data_buf = new TextEncoder().encode(data);
              if (data_buf.length > buf_len) {
                buffer.setUint32(nread_ptr, 0, true);
                return ERRNO_BADF;
              }
              buffer8.set(data_buf, buf_ptr);
              buffer.setUint32(nread_ptr, data_buf.length, true);
            }
            return ret;
          } else {
            return ERRNO_BADF;
          }
        },
        path_remove_directory(fd, path_ptr, path_len) {
          const buffer8 = new Uint8Array(self.inst.exports.memory.buffer);
          if (self.fds[fd] != void 0) {
            const path = new TextDecoder("utf-8").decode(
              buffer8.slice(path_ptr, path_ptr + path_len)
            );
            return self.fds[fd].path_remove_directory(path);
          } else {
            return ERRNO_BADF;
          }
        },
        path_rename(fd, old_path_ptr, old_path_len, new_fd, new_path_ptr, new_path_len) {
          const buffer8 = new Uint8Array(self.inst.exports.memory.buffer);
          if (self.fds[fd] != void 0 && self.fds[new_fd] != void 0) {
            const old_path = new TextDecoder("utf-8").decode(
              buffer8.slice(old_path_ptr, old_path_ptr + old_path_len)
            );
            const new_path = new TextDecoder("utf-8").decode(
              buffer8.slice(new_path_ptr, new_path_ptr + new_path_len)
            );
            let { ret, inode_obj } = self.fds[fd].path_unlink(old_path);
            if (inode_obj == null) {
              return ret;
            }
            ret = self.fds[new_fd].path_link(new_path, inode_obj, true);
            if (ret != ERRNO_SUCCESS) {
              if (self.fds[fd].path_link(old_path, inode_obj, true) != ERRNO_SUCCESS) {
                throw "path_link should always return success when relinking an inode back to the original place";
              }
            }
            return ret;
          } else {
            return ERRNO_BADF;
          }
        },
        path_symlink(old_path_ptr, old_path_len, fd, new_path_ptr, new_path_len) {
          const buffer8 = new Uint8Array(self.inst.exports.memory.buffer);
          if (self.fds[fd] != void 0) {
            const old_path = new TextDecoder("utf-8").decode(
              buffer8.slice(old_path_ptr, old_path_ptr + old_path_len)
            );
            const new_path = new TextDecoder("utf-8").decode(
              buffer8.slice(new_path_ptr, new_path_ptr + new_path_len)
            );
            return ERRNO_NOTSUP;
          } else {
            return ERRNO_BADF;
          }
        },
        path_unlink_file(fd, path_ptr, path_len) {
          const buffer8 = new Uint8Array(self.inst.exports.memory.buffer);
          if (self.fds[fd] != void 0) {
            const path = new TextDecoder("utf-8").decode(
              buffer8.slice(path_ptr, path_ptr + path_len)
            );
            return self.fds[fd].path_unlink_file(path);
          } else {
            return ERRNO_BADF;
          }
        },
        poll_oneoff(in_ptr, out_ptr, nsubscriptions) {
          if (nsubscriptions === 0) {
            return ERRNO_INVAL;
          }
          if (nsubscriptions > 1) {
            debug.log("poll_oneoff: only a single subscription is supported");
            return ERRNO_NOTSUP;
          }
          const buffer = new DataView(self.inst.exports.memory.buffer);
          const s = Subscription.read_bytes(buffer, in_ptr);
          const eventtype = s.eventtype;
          const clockid = s.clockid;
          const timeout = s.timeout;
          if (eventtype !== EVENTTYPE_CLOCK) {
            debug.log("poll_oneoff: only clock subscriptions are supported");
            return ERRNO_NOTSUP;
          }
          let getNow = void 0;
          if (clockid === CLOCKID_MONOTONIC) {
            getNow = () => BigInt(Math.round(performance.now() * 1e6));
          } else if (clockid === CLOCKID_REALTIME) {
            getNow = () => BigInt((/* @__PURE__ */ new Date()).getTime()) * 1000000n;
          } else {
            return ERRNO_INVAL;
          }
          const endTime = (s.flags & SUBCLOCKFLAGS_SUBSCRIPTION_CLOCK_ABSTIME) !== 0 ? timeout : getNow() + timeout;
          while (endTime > getNow()) {
          }
          const event = new Event(s.userdata, ERRNO_SUCCESS, eventtype);
          event.write_bytes(buffer, out_ptr);
          return ERRNO_SUCCESS;
        },
        proc_exit(exit_code) {
          throw new WASIProcExit(exit_code);
        },
        proc_raise(sig) {
          throw "raised signal " + sig;
        },
        sched_yield() {
        },
        random_get(buf, buf_len) {
          const buffer8 = new Uint8Array(
            self.inst.exports.memory.buffer
          ).subarray(buf, buf + buf_len);
          const tmp = new Uint8Array(buf_len);
          for (let i = 0; i < buf_len + 65536; i += 65536) {
            crypto.getRandomValues(tmp.subarray(i, i + 65536));
          }
          buffer8.set(tmp, 0);
        },
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        sock_recv(fd, ri_data, ri_flags) {
          throw "sockets not supported";
        },
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        sock_send(fd, si_data, si_flags) {
          throw "sockets not supported";
        },
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        sock_shutdown(fd, how) {
          throw "sockets not supported";
        },
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        sock_accept(fd, flags) {
          throw "sockets not supported";
        }
      };
    }
  };

  // ../basalt-vio-browser-external/source/src/fd.ts
  var Fd = class {
    fd_allocate(offset, len) {
      return ERRNO_NOTSUP;
    }
    fd_close() {
      return 0;
    }
    fd_fdstat_get() {
      return { ret: ERRNO_NOTSUP, fdstat: null };
    }
    fd_fdstat_set_flags(flags) {
      return ERRNO_NOTSUP;
    }
    fd_fdstat_set_rights(fs_rights_base, fs_rights_inheriting) {
      return ERRNO_NOTSUP;
    }
    fd_filestat_get() {
      return { ret: ERRNO_NOTSUP, filestat: null };
    }
    fd_filestat_set_size(size) {
      return ERRNO_NOTSUP;
    }
    fd_filestat_set_times(atim, mtim, fst_flags) {
      return ERRNO_NOTSUP;
    }
    fd_pread(size, offset) {
      return { ret: ERRNO_NOTSUP, data: new Uint8Array() };
    }
    fd_prestat_get() {
      return { ret: ERRNO_NOTSUP, prestat: null };
    }
    fd_pwrite(data, offset) {
      return { ret: ERRNO_NOTSUP, nwritten: 0 };
    }
    fd_read(size) {
      return { ret: ERRNO_NOTSUP, data: new Uint8Array() };
    }
    fd_readdir_single(cookie) {
      return { ret: ERRNO_NOTSUP, dirent: null };
    }
    fd_seek(offset, whence) {
      return { ret: ERRNO_NOTSUP, offset: 0n };
    }
    fd_sync() {
      return 0;
    }
    fd_tell() {
      return { ret: ERRNO_NOTSUP, offset: 0n };
    }
    fd_write(data) {
      return { ret: ERRNO_NOTSUP, nwritten: 0 };
    }
    path_create_directory(path) {
      return ERRNO_NOTSUP;
    }
    path_filestat_get(flags, path) {
      return { ret: ERRNO_NOTSUP, filestat: null };
    }
    path_filestat_set_times(flags, path, atim, mtim, fst_flags) {
      return ERRNO_NOTSUP;
    }
    path_link(path, inode, allow_dir) {
      return ERRNO_NOTSUP;
    }
    path_unlink(path) {
      return { ret: ERRNO_NOTSUP, inode_obj: null };
    }
    path_lookup(path, dirflags) {
      return { ret: ERRNO_NOTSUP, inode_obj: null };
    }
    path_open(dirflags, path, oflags, fs_rights_base, fs_rights_inheriting, fd_flags) {
      return { ret: ERRNO_NOTDIR, fd_obj: null };
    }
    path_readlink(path) {
      return { ret: ERRNO_NOTSUP, data: null };
    }
    path_remove_directory(path) {
      return ERRNO_NOTSUP;
    }
    path_rename(old_path, new_fd, new_path) {
      return ERRNO_NOTSUP;
    }
    path_unlink_file(path) {
      return ERRNO_NOTSUP;
    }
  };
  var Inode = class _Inode {
    ino;
    constructor() {
      this.ino = _Inode.issue_ino();
    }
    // NOTE: ino 0 is reserved for the root directory
    static next_ino = 1n;
    static issue_ino() {
      return _Inode.next_ino++;
    }
    static root_ino() {
      return 0n;
    }
  };

  // ../basalt-vio-browser-external/source/src/fs_mem.ts
  function dataResize(data, newDataSize) {
    if (data.byteLength === newDataSize) {
      return data;
    }
    if (data.buffer instanceof ArrayBuffer && data.buffer.resizable && newDataSize <= data.buffer.maxByteLength) {
      data.buffer.resize(newDataSize);
      return data;
    }
    if (data.byteLength > newDataSize) {
      const newBuffer2 = new ArrayBuffer(newDataSize, {
        maxByteLength: newDataSize
      });
      const newData2 = new Uint8Array(newBuffer2);
      newData2.set(new Uint8Array(data.buffer, 0, newDataSize));
      return newData2;
    }
    const newBuffer = new ArrayBuffer(newDataSize, {
      maxByteLength: Math.max(newDataSize, data.buffer.maxByteLength * 2)
    });
    const newData = new Uint8Array(newBuffer);
    newData.set(data);
    return newData;
  }
  var OpenFile = class extends Fd {
    file;
    file_pos = 0n;
    constructor(file) {
      super();
      this.file = file;
    }
    fd_allocate(offset, len) {
      if (this.file.size >= offset + len) {
      } else {
        this.file.data = dataResize(this.file.data, Number(offset + len));
      }
      return ERRNO_SUCCESS;
    }
    fd_close() {
      if (this.file.data.buffer instanceof ArrayBuffer && this.file.data.buffer.resizable) {
        this.file.data = new Uint8Array(this.file.data);
      }
      return ERRNO_SUCCESS;
    }
    fd_fdstat_get() {
      return { ret: 0, fdstat: new Fdstat(FILETYPE_REGULAR_FILE, 0) };
    }
    fd_filestat_set_size(size) {
      this.file.data = dataResize(this.file.data, Number(size));
      return ERRNO_SUCCESS;
    }
    fd_read(size) {
      const slice = this.file.data.slice(
        Number(this.file_pos),
        Number(this.file_pos + BigInt(size))
      );
      this.file_pos += BigInt(slice.length);
      return { ret: 0, data: slice };
    }
    fd_pread(size, offset) {
      const slice = this.file.data.slice(
        Number(offset),
        Number(offset + BigInt(size))
      );
      return { ret: 0, data: slice };
    }
    fd_seek(offset, whence) {
      let calculated_offset;
      switch (whence) {
        case WHENCE_SET:
          calculated_offset = offset;
          break;
        case WHENCE_CUR:
          calculated_offset = this.file_pos + offset;
          break;
        case WHENCE_END:
          calculated_offset = BigInt(this.file.data.byteLength) + offset;
          break;
        default:
          return { ret: ERRNO_INVAL, offset: 0n };
      }
      if (calculated_offset < 0) {
        return { ret: ERRNO_INVAL, offset: 0n };
      }
      this.file_pos = calculated_offset;
      return { ret: 0, offset: this.file_pos };
    }
    fd_tell() {
      return { ret: 0, offset: this.file_pos };
    }
    fd_write(data) {
      if (this.file.readonly) return { ret: ERRNO_BADF, nwritten: 0 };
      if (this.file_pos + BigInt(data.byteLength) > this.file.size) {
        this.file.data = dataResize(
          this.file.data,
          Number(this.file_pos + BigInt(data.byteLength))
        );
      }
      this.file.data.set(data, Number(this.file_pos));
      this.file_pos += BigInt(data.byteLength);
      return { ret: 0, nwritten: data.byteLength };
    }
    fd_pwrite(data, offset) {
      if (this.file.readonly) return { ret: ERRNO_BADF, nwritten: 0 };
      if (offset + BigInt(data.byteLength) > this.file.size) {
        this.file.data = dataResize(
          this.file.data,
          Number(offset + BigInt(data.byteLength))
        );
      }
      this.file.data.set(data, Number(offset));
      return { ret: 0, nwritten: data.byteLength };
    }
    fd_filestat_get() {
      return { ret: 0, filestat: this.file.stat() };
    }
  };
  var OpenDirectory = class extends Fd {
    dir;
    constructor(dir) {
      super();
      this.dir = dir;
    }
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    fd_seek(offset, whence) {
      return { ret: ERRNO_BADF, offset: 0n };
    }
    fd_tell() {
      return { ret: ERRNO_BADF, offset: 0n };
    }
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    fd_allocate(offset, len) {
      return ERRNO_BADF;
    }
    fd_fdstat_get() {
      return { ret: 0, fdstat: new Fdstat(FILETYPE_DIRECTORY, 0) };
    }
    fd_readdir_single(cookie) {
      if (debug.enabled) {
        debug.log("readdir_single", cookie);
        debug.log(cookie, this.dir.contents.keys());
      }
      if (cookie == 0n) {
        return {
          ret: ERRNO_SUCCESS,
          dirent: new Dirent(1n, this.dir.ino, ".", FILETYPE_DIRECTORY)
        };
      } else if (cookie == 1n) {
        return {
          ret: ERRNO_SUCCESS,
          dirent: new Dirent(
            2n,
            this.dir.parent_ino(),
            "..",
            FILETYPE_DIRECTORY
          )
        };
      }
      if (cookie >= BigInt(this.dir.contents.size) + 2n) {
        return { ret: 0, dirent: null };
      }
      const [name, entry] = Array.from(this.dir.contents.entries())[Number(cookie - 2n)];
      return {
        ret: 0,
        dirent: new Dirent(
          cookie + 1n,
          entry.ino,
          name,
          entry.stat().filetype
        )
      };
    }
    path_filestat_get(flags, path_str) {
      const { ret: path_err, path } = Path.from(path_str);
      if (path == null) {
        return { ret: path_err, filestat: null };
      }
      const { ret, entry } = this.dir.get_entry_for_path(path);
      if (entry == null) {
        return { ret, filestat: null };
      }
      return { ret: 0, filestat: entry.stat() };
    }
    path_lookup(path_str, dirflags) {
      const { ret: path_ret, path } = Path.from(path_str);
      if (path == null) {
        return { ret: path_ret, inode_obj: null };
      }
      const { ret, entry } = this.dir.get_entry_for_path(path);
      if (entry == null) {
        return { ret, inode_obj: null };
      }
      return { ret: ERRNO_SUCCESS, inode_obj: entry };
    }
    path_open(dirflags, path_str, oflags, fs_rights_base, fs_rights_inheriting, fd_flags) {
      const { ret: path_ret, path } = Path.from(path_str);
      if (path == null) {
        return { ret: path_ret, fd_obj: null };
      }
      let { ret, entry } = this.dir.get_entry_for_path(path);
      if (entry == null) {
        if (ret != ERRNO_NOENT) {
          return { ret, fd_obj: null };
        }
        if ((oflags & OFLAGS_CREAT) == OFLAGS_CREAT) {
          const { ret: ret2, entry: new_entry } = this.dir.create_entry_for_path(
            path_str,
            (oflags & OFLAGS_DIRECTORY) == OFLAGS_DIRECTORY
          );
          if (new_entry == null) {
            return { ret: ret2, fd_obj: null };
          }
          entry = new_entry;
        } else {
          return { ret: ERRNO_NOENT, fd_obj: null };
        }
      } else if ((oflags & OFLAGS_EXCL) == OFLAGS_EXCL) {
        return { ret: ERRNO_EXIST, fd_obj: null };
      }
      if ((oflags & OFLAGS_DIRECTORY) == OFLAGS_DIRECTORY && entry.stat().filetype !== FILETYPE_DIRECTORY) {
        return { ret: ERRNO_NOTDIR, fd_obj: null };
      }
      return entry.path_open(oflags, fs_rights_base, fd_flags);
    }
    path_create_directory(path) {
      return this.path_open(
        0,
        path,
        OFLAGS_CREAT | OFLAGS_DIRECTORY,
        0n,
        0n,
        0
      ).ret;
    }
    path_link(path_str, inode, allow_dir) {
      const { ret: path_ret, path } = Path.from(path_str);
      if (path == null) {
        return path_ret;
      }
      if (path.is_dir) {
        return ERRNO_NOENT;
      }
      const {
        ret: parent_ret,
        parent_entry,
        filename,
        entry
      } = this.dir.get_parent_dir_and_entry_for_path(path, true);
      if (parent_entry == null || filename == null) {
        return parent_ret;
      }
      if (entry != null) {
        const source_is_dir = inode.stat().filetype == FILETYPE_DIRECTORY;
        const target_is_dir = entry.stat().filetype == FILETYPE_DIRECTORY;
        if (source_is_dir && target_is_dir) {
          if (allow_dir && entry instanceof Directory) {
            if (entry.contents.size == 0) {
            } else {
              return ERRNO_NOTEMPTY;
            }
          } else {
            return ERRNO_EXIST;
          }
        } else if (source_is_dir && !target_is_dir) {
          return ERRNO_NOTDIR;
        } else if (!source_is_dir && target_is_dir) {
          return ERRNO_ISDIR;
        } else if (inode.stat().filetype == FILETYPE_REGULAR_FILE && entry.stat().filetype == FILETYPE_REGULAR_FILE) {
        } else {
          return ERRNO_EXIST;
        }
      }
      if (!allow_dir && inode.stat().filetype == FILETYPE_DIRECTORY) {
        return ERRNO_PERM;
      }
      if (inode instanceof Directory) {
        inode.parent = parent_entry;
      }
      parent_entry.contents.set(filename, inode);
      return ERRNO_SUCCESS;
    }
    path_unlink(path_str) {
      const { ret: path_ret, path } = Path.from(path_str);
      if (path == null) {
        return { ret: path_ret, inode_obj: null };
      }
      const {
        ret: parent_ret,
        parent_entry,
        filename,
        entry
      } = this.dir.get_parent_dir_and_entry_for_path(path, true);
      if (parent_entry == null || filename == null) {
        return { ret: parent_ret, inode_obj: null };
      }
      if (entry == null) {
        return { ret: ERRNO_NOENT, inode_obj: null };
      }
      parent_entry.contents.delete(filename);
      return { ret: ERRNO_SUCCESS, inode_obj: entry };
    }
    path_unlink_file(path_str) {
      const { ret: path_ret, path } = Path.from(path_str);
      if (path == null) {
        return path_ret;
      }
      const {
        ret: parent_ret,
        parent_entry,
        filename,
        entry
      } = this.dir.get_parent_dir_and_entry_for_path(path, false);
      if (parent_entry == null || filename == null || entry == null) {
        return parent_ret;
      }
      if (entry.stat().filetype === FILETYPE_DIRECTORY) {
        return ERRNO_ISDIR;
      }
      parent_entry.contents.delete(filename);
      return ERRNO_SUCCESS;
    }
    path_remove_directory(path_str) {
      const { ret: path_ret, path } = Path.from(path_str);
      if (path == null) {
        return path_ret;
      }
      const {
        ret: parent_ret,
        parent_entry,
        filename,
        entry
      } = this.dir.get_parent_dir_and_entry_for_path(path, false);
      if (parent_entry == null || filename == null || entry == null) {
        return parent_ret;
      }
      if (!(entry instanceof Directory) || entry.stat().filetype !== FILETYPE_DIRECTORY) {
        return ERRNO_NOTDIR;
      }
      if (entry.contents.size !== 0) {
        return ERRNO_NOTEMPTY;
      }
      if (!parent_entry.contents.delete(filename)) {
        return ERRNO_NOENT;
      }
      return ERRNO_SUCCESS;
    }
    fd_filestat_get() {
      return { ret: 0, filestat: this.dir.stat() };
    }
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    fd_filestat_set_size(size) {
      return ERRNO_BADF;
    }
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    fd_read(size) {
      return { ret: ERRNO_BADF, data: new Uint8Array() };
    }
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    fd_pread(size, offset) {
      return { ret: ERRNO_BADF, data: new Uint8Array() };
    }
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    fd_write(data) {
      return { ret: ERRNO_BADF, nwritten: 0 };
    }
    fd_pwrite(data, offset) {
      return { ret: ERRNO_BADF, nwritten: 0 };
    }
  };
  var PreopenDirectory = class extends OpenDirectory {
    prestat_name;
    constructor(name, contents) {
      super(new Directory(contents));
      this.prestat_name = name;
    }
    fd_prestat_get() {
      return {
        ret: 0,
        prestat: Prestat.dir(this.prestat_name)
      };
    }
  };
  var File = class extends Inode {
    data;
    readonly;
    constructor(data, options) {
      super();
      this.data = new Uint8Array(data);
      this.readonly = !!options?.readonly;
    }
    path_open(oflags, fs_rights_base, fd_flags) {
      if (this.readonly && (fs_rights_base & BigInt(RIGHTS_FD_WRITE)) == BigInt(RIGHTS_FD_WRITE)) {
        return { ret: ERRNO_PERM, fd_obj: null };
      }
      if ((oflags & OFLAGS_TRUNC) == OFLAGS_TRUNC) {
        if (this.readonly) return { ret: ERRNO_PERM, fd_obj: null };
        this.data = new Uint8Array([]);
      }
      const file = new OpenFile(this);
      if (fd_flags & FDFLAGS_APPEND) file.fd_seek(0n, WHENCE_END);
      return { ret: ERRNO_SUCCESS, fd_obj: file };
    }
    get size() {
      return BigInt(this.data.byteLength);
    }
    stat() {
      return new Filestat(this.ino, FILETYPE_REGULAR_FILE, this.size);
    }
  };
  var Path = class _Path {
    parts = [];
    is_dir = false;
    static from(path) {
      const self = new _Path();
      self.is_dir = path.endsWith("/");
      if (path.startsWith("/")) {
        return { ret: ERRNO_NOTCAPABLE, path: null };
      }
      if (path.includes("\0")) {
        return { ret: ERRNO_INVAL, path: null };
      }
      for (const component of path.split("/")) {
        if (component === "" || component === ".") {
          continue;
        }
        if (component === "..") {
          if (self.parts.pop() == void 0) {
            return { ret: ERRNO_NOTCAPABLE, path: null };
          }
          continue;
        }
        self.parts.push(component);
      }
      return { ret: ERRNO_SUCCESS, path: self };
    }
    to_path_string() {
      let s = this.parts.join("/");
      if (this.is_dir) {
        s += "/";
      }
      return s;
    }
  };
  var Directory = class _Directory extends Inode {
    contents;
    parent = null;
    constructor(contents) {
      super();
      if (contents instanceof Array) {
        this.contents = new Map(contents);
      } else {
        this.contents = contents;
      }
      for (const entry of this.contents.values()) {
        if (entry instanceof _Directory) {
          entry.parent = this;
        }
      }
    }
    parent_ino() {
      if (this.parent == null) {
        return Inode.root_ino();
      }
      return this.parent.ino;
    }
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    path_open(oflags, fs_rights_base, fd_flags) {
      return { ret: ERRNO_SUCCESS, fd_obj: new OpenDirectory(this) };
    }
    stat() {
      return new Filestat(this.ino, FILETYPE_DIRECTORY, 0n);
    }
    get_entry_for_path(path) {
      let entry = this;
      for (const component of path.parts) {
        if (!(entry instanceof _Directory)) {
          return { ret: ERRNO_NOTDIR, entry: null };
        }
        const child = entry.contents.get(component);
        if (child !== void 0) {
          entry = child;
        } else {
          debug.log(component);
          return { ret: ERRNO_NOENT, entry: null };
        }
      }
      if (path.is_dir) {
        if (entry.stat().filetype != FILETYPE_DIRECTORY) {
          return { ret: ERRNO_NOTDIR, entry: null };
        }
      }
      return { ret: ERRNO_SUCCESS, entry };
    }
    get_parent_dir_and_entry_for_path(path, allow_undefined) {
      const filename = path.parts.pop();
      if (filename === void 0) {
        return {
          ret: ERRNO_INVAL,
          parent_entry: null,
          filename: null,
          entry: null
        };
      }
      const { ret: entry_ret, entry: parent_entry } = this.get_entry_for_path(path);
      if (parent_entry == null) {
        return {
          ret: entry_ret,
          parent_entry: null,
          filename: null,
          entry: null
        };
      }
      if (!(parent_entry instanceof _Directory)) {
        return {
          ret: ERRNO_NOTDIR,
          parent_entry: null,
          filename: null,
          entry: null
        };
      }
      const entry = parent_entry.contents.get(filename);
      if (entry === void 0) {
        if (!allow_undefined) {
          return {
            ret: ERRNO_NOENT,
            parent_entry: null,
            filename: null,
            entry: null
          };
        } else {
          return { ret: ERRNO_SUCCESS, parent_entry, filename, entry: null };
        }
      }
      if (path.is_dir) {
        if (entry.stat().filetype != FILETYPE_DIRECTORY) {
          return {
            ret: ERRNO_NOTDIR,
            parent_entry: null,
            filename: null,
            entry: null
          };
        }
      }
      return { ret: ERRNO_SUCCESS, parent_entry, filename, entry };
    }
    create_entry_for_path(path_str, is_dir) {
      const { ret: path_ret, path } = Path.from(path_str);
      if (path == null) {
        return { ret: path_ret, entry: null };
      }
      let {
        // eslint-disable-next-line prefer-const
        ret: parent_ret,
        // eslint-disable-next-line prefer-const
        parent_entry,
        // eslint-disable-next-line prefer-const
        filename,
        entry
      } = this.get_parent_dir_and_entry_for_path(path, true);
      if (parent_entry == null || filename == null) {
        return { ret: parent_ret, entry: null };
      }
      if (entry != null) {
        return { ret: ERRNO_EXIST, entry: null };
      }
      debug.log("create", path);
      let new_child;
      if (!is_dir) {
        new_child = new File(new ArrayBuffer(0));
      } else {
        new_child = new _Directory(/* @__PURE__ */ new Map());
        new_child.parent = parent_entry;
      }
      parent_entry.contents.set(filename, new_child);
      entry = new_child;
      return { ret: ERRNO_SUCCESS, entry };
    }
  };

  // experiments/basalt-vio-browser/host.ts
  var FILE_CAP = 16 * 1024 * 1024;
  var INPUT_CAP = 32 * 1024 * 1024;
  var EXCEPTIONS = /* @__PURE__ */ new Set([
    "__cxa_allocate_exception",
    "__cxa_throw",
    "__cxa_free_exception",
    "__cxa_begin_catch",
    "__cxa_end_catch",
    "__cxa_rethrow"
  ]);
  var WASI_NAMES = /* @__PURE__ */ new Set([
    "args_get",
    "args_sizes_get",
    "environ_get",
    "environ_sizes_get",
    "clock_time_get",
    "fd_close",
    "fd_fdstat_get",
    "fd_fdstat_set_flags",
    "fd_prestat_get",
    "fd_prestat_dir_name",
    "fd_read",
    "fd_seek",
    "fd_write",
    "path_open",
    "proc_exit"
  ]);
  function checkedSize(value, cap = FILE_CAP) {
    if (typeof value === "number" && !Number.isSafeInteger(value)) throw Error("unsafe-file-size");
    if (BigInt(value) < 0n || BigInt(value) > BigInt(cap)) throw Error("file-size-cap");
  }
  var BoundedOpenFile = class extends OpenFile {
    fd_allocate(offset, length) {
      checkedSize(offset);
      checkedSize(length);
      checkedSize(offset + length);
      return super.fd_allocate(offset, length);
    }
    fd_filestat_set_size(size) {
      checkedSize(size);
      return super.fd_filestat_set_size(size);
    }
    fd_write(bytes) {
      checkedSize(this.file_pos);
      checkedSize(this.file_pos + BigInt(bytes.byteLength));
      return super.fd_write(bytes);
    }
    fd_pwrite(bytes, offset) {
      checkedSize(offset);
      checkedSize(offset + BigInt(bytes.byteLength));
      return super.fd_pwrite(bytes, offset);
    }
  };
  var BoundedFile = class extends File {
    path_open(flags, rights, fdFlags) {
      const result = super.path_open(flags, rights, fdFlags);
      if (!result.fd_obj) return result;
      const bounded = new BoundedOpenFile(this);
      bounded.file_pos = result.fd_obj.file_pos;
      return { ...result, fd_obj: bounded };
    }
  };
  function checkImports(module, wasi) {
    const env = {};
    for (const item of WebAssembly.Module.imports(module)) {
      if (item.kind !== "function") throw Error("unsupported-import-kind");
      if (item.module === "wasi_snapshot_preview1" && WASI_NAMES.has(item.name) && typeof wasi[item.name] === "function") continue;
      if (item.module !== "env" || !EXCEPTIONS.has(item.name)) throw Error(`unsupported-import:${item.module}:${item.name}`);
      env[item.name] = () => {
        throw Error(`unsupported-cxx-exception-path:${item.name}`);
      };
    }
    return env;
  }

  // experiments/basalt-vio-reactor/client.mjs
  var CAP = 1024 * 1024;
  var canonicalNs = (value) => typeof value === "string" && /^(0|[1-9][0-9]{0,18})$/.test(value) && BigInt(value) <= 9223372036854775807n;
  var freeze = (value) => {
    if (value && typeof value === "object") {
      for (const child of Object.values(value)) freeze(child);
      Object.freeze(value);
    }
    return value;
  };
  var codes = /* @__PURE__ */ new Map([
    ["created", 0],
    ["accepted-camera", 0],
    ["accepted-imu", 0],
    ["emitted", 0],
    ["finished", 0],
    ["destroyed", 0],
    ["waiting-camera", 1],
    ["waiting-imu", 1],
    ["duplicate", 2],
    ["duplicate-pending", 2],
    ["closed", 3],
    ["backpressure", 4],
    ["invalid", -1],
    ["failed-reset-required", -1]
  ]);
  function require2(condition, reason) {
    if (!condition) throw Error(reason);
  }
  function clocks(value) {
    for (const [key, item] of Object.entries(value)) {
      if (key.endsWith("_ns")) require2(item === null || canonicalNs(item), "noncanonical-ABI-source-clock:" + key);
      if (item && typeof item === "object") clocks(item);
    }
  }
  var IncrementalClient = class {
    #exports;
    #memory;
    #sequence = 0n;
    #failed = null;
    #handle = null;
    #scope = null;
    #pendingTarget = null;
    #lastTarget = null;
    constructor(exports) {
      for (const key of ["walkthu_alloc", "walkthu_free", "walkthu_call", "walkthu_result_ptr", "walkthu_result_len"])
        require2(typeof exports[key] === "function", "missing-real-ABI-export:" + key);
      require2(exports.memory instanceof WebAssembly.Memory, "missing-real-ABI-memory");
      this.#exports = exports;
      this.#memory = exports.memory;
    }
    get failed() {
      return this.#failed;
    }
    get handle() {
      return this.#handle;
    }
    call(input) {
      if (this.#failed) throw Error("poisoned-worker-requires-fresh-instance:" + this.#failed);
      let pointer = null;
      try {
        require2(input && typeof input === "object" && !Array.isArray(input), "command-object");
        require2(["create", "destroy", "imu", "camera", "pump", "finish"].includes(input.action), "unsupported-action");
        require2(!Object.hasOwn(input, "request_id"), "request-identity-is-caller-owned");
        if (Object.hasOwn(input, "source_ns")) require2(canonicalNs(input.source_ns), "source-clock-must-be-exact-string");
        const request = (this.#sequence++).toString();
        const command = { ...input, request_id: request };
        const text = JSON.stringify(command);
        require2(text.length * 3 <= CAP, "input-pessimistic-UTF8-reservation");
        const bytes = new TextEncoder().encode(text);
        require2(bytes.length > 0 && bytes.length <= CAP, "input-cap");
        pointer = this.#exports.walkthu_alloc(bytes.length);
        require2(Number.isSafeInteger(pointer) && pointer > 0 && pointer + bytes.length <= this.#memory.buffer.byteLength, "input-pointer-range");
        new Uint8Array(this.#memory.buffer, pointer, bytes.length).set(bytes);
        const code = this.#exports.walkthu_call(pointer, bytes.length);
        const start = this.#exports.walkthu_result_ptr(), length = this.#exports.walkthu_result_len();
        require2(Number.isSafeInteger(start) && start > 0 && Number.isSafeInteger(length) && length > 0 && length <= CAP && start + length <= this.#memory.buffer.byteLength, "output-pointer-range");
        const owned = new Uint8Array(this.#memory.buffer, start, length).slice();
        const value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(owned));
        require2(value.request_id === request && codes.has(value.status) && codes.get(value.status) === code, "stale-or-unknown-ABI-response");
        require2(value.native_qualified_position === false && value.metric_pose === null && value.walking_heading === null && value.physical_floor === null, "unqualified-ABI-cannot-promote-physical-position");
        clocks(value);
        require2(Object.hasOwn(value, "ingested_imu_ns") && Object.hasOwn(value, "consumed_imu_ns"), "missing-consumption-provenance");
        if (value.consumed_imu_ns !== null)
          require2(canonicalNs(value.ingested_imu_ns) && BigInt(value.consumed_imu_ns) <= BigInt(value.ingested_imu_ns), "consumption-exceeds-ingestion");
        if (value.status === "created") {
          require2(input.action === "create", "unexpected-create-response");
          require2(this.#handle === null && Number.isSafeInteger(value.handle) && value.handle > 0 && value.handle <= 2147483647, "create-handle-contract");
          this.#handle = value.handle;
          this.#scope = Object.fromEntries(["source_clock", "clock_epoch", "frame_epoch"].map((key) => [key, input[key]]));
        } else if (value.status === "destroyed") {
          require2(input.action === "destroy", "unexpected-destroy-response");
          this.#handle = null;
          this.#scope = null;
          this.#pendingTarget = null;
          this.#lastTarget = null;
        }
        if (this.#scope) for (const [key, expected] of Object.entries(this.#scope)) require2(value[key] === expected, "response-source-scope-change");
        if (value.status === "accepted-camera") {
          require2(input.action === "camera" && this.#pendingTarget === null && canonicalNs(input.source_ns), "pending-camera-contract");
          this.#pendingTarget = input.source_ns;
        }
        if (value.status === "accepted-imu") require2(input.action === "imu" && value.ingested_imu_ns === input.source_ns, "imu-ingestion-acknowledgement");
        if (value.status.startsWith("waiting-")) require2(input.action === "pump" && !value.diagnostic_output, "waiting-is-not-emission");
        require2(value.status === "emitted" === Object.hasOwn(value, "diagnostic_output"), "emission-payload-discriminator");
        if (value.diagnostic_output) {
          const row = value.diagnostic_output;
          require2(input.action === "pump" && row.target_ns === this.#pendingTarget && (this.#lastTarget === null || BigInt(row.target_ns) > BigInt(this.#lastTarget)), "emission-target-or-revision");
          require2(row.revision === 0 && typeof row.finite === "boolean" && typeof row.synthetic_support_eligible === "boolean", "emission-revision-and-flags");
          for (const key of ["target_ns", "consumed_imu_ns", "emission_steady_ns", "receipt_steady_ns", "maximum_consumed_imu_gap_ns"])
            require2(canonicalNs(row[key]), "missing-emission-clock:" + key);
          require2(row.consumed_imu_ns === value.consumed_imu_ns && canonicalNs(value.ingested_imu_ns) && BigInt(row.consumed_imu_ns) >= BigInt(row.target_ns) && BigInt(row.receipt_steady_ns) >= BigInt(row.emission_steady_ns), "emission-clock-order");
          if (row.synthetic_support_eligible) require2(
            row.finite && row.source_valid === true && row.support_lost === false && BigInt(row.consumed_imu_ns) - BigInt(row.target_ns) <= 10000000n && BigInt(row.maximum_consumed_imu_gap_ns) <= 20000000n && Number.isSafeInteger(row.support_count) && row.support_count >= 30 && Number.isSafeInteger(row.persistent_ids) && row.persistent_ids >= 30 && Number.isFinite(row.pixel_bbox_area_ratio) && row.pixel_bbox_area_ratio >= 0.05 && row.pixel_bbox_area_ratio <= 1,
            "unsupported-synthetic-eligibility"
          );
          for (const [key, expected] of Object.entries(this.#scope)) require2(row[key] === expected, "emitted-source-scope-change");
          require2(value.status === "emitted" && row.native_qualified_position === false && row.sensor_to_host_mapping === null && row.native_build === null && row.physical_up_qualification === null && row.graph_health === null && row.optimizer_health === null, "diagnostic-output-provenance");
          if (row.finite === true) {
            require2(Array.isArray(row.position) && row.position.length === 3 && row.position.every(Number.isFinite) && Array.isArray(row.quaternion_wxyz) && row.quaternion_wxyz.length === 4 && row.quaternion_wxyz.every(Number.isFinite), "finite-pose-shape");
          } else require2(row.position === null && row.quaternion_wxyz === null, "nonfinite-pose-must-be-null");
          this.#lastTarget = row.target_ns;
          this.#pendingTarget = null;
        }
        if (code < 0) this.#failed = value.reason || value.status;
        return freeze(value);
      } catch (error) {
        this.#failed = String(error.message || error);
        throw error;
      } finally {
        if (pointer !== null && !this.#failed) {
          try {
            require2(this.#exports.walkthu_free(pointer) === 0, "buffer-free-failed");
          } catch (error) {
            this.#failed = String(error.message || error);
            throw error;
          }
        }
      }
    }
    command(action, detail = {}) {
      require2(this.#handle !== null && this.#scope, "create-required-before-input");
      return this.call({ ...detail, action, handle: this.#handle, ...this.#scope });
    }
  };

  // experiments/basalt-incremental-support/client.mjs
  var ns = (value) => typeof value === "string" && /^(0|[1-9][0-9]{0,18})$/.test(value) && BigInt(value) <= 9223372036854775807n;
  var epoch = (value) => typeof value === "string" && /^[1-9][0-9]{0,19}$/.test(value) && BigInt(value) <= 18446744073709551615n;
  var count = (value) => Number.isSafeInteger(value) && value >= 0;
  var require3 = (condition, reason) => {
    if (!condition) throw Error("observer-contract:" + reason);
  };
  function validatePacket(packet, row, handle) {
    require3(packet && typeof packet === "object" && !Array.isArray(packet), "packet-object");
    require3(typeof packet.available === "boolean" && typeof packet.metadata_complete === "boolean", "explicit-availability");
    require3(packet.reactor_handle === handle, "owner-handle");
    for (const key of ["source_clock", "clock_epoch", "frame_epoch"]) require3(packet[key] === row[key], "source-scope");
    for (const key of ["geometric_inlier_verification", "visual_observability", "same_world_recovery_qualification"]) require3(packet[key] === null, "no-physical-qualification");
    require3(packet.native_qualified_position === false && packet.qualification === "diagnostic-only", "diagnostic-only");
    require3(Array.isArray(packet.unavailable_clock_fields) && packet.unavailable_clock_fields.length <= 8192 && packet.unavailable_clock_fields.every((value) => typeof value === "string" && value.length <= 128), "explicit-missing-clocks");
    if (!packet.available) {
      require3(packet.metadata_complete === false && packet.local_instance_epoch === null, "unavailable-is-not-complete");
      return null;
    }
    require3(packet.abi_version === 1 && epoch(packet.local_instance_epoch), "actual-instance-epoch");
    require3(packet.target_ns === row.target_ns && ns(packet.target_ns), "actual-target");
    for (const key of ["consumed_raw_imu_ns", "maximum_consumed_raw_gap_ns", "emission_steady_ns"])
      require3(packet[key] === null || ns(packet[key]), "exact-clock");
    if (packet.consumed_raw_imu_ns !== null) require3(packet.consumed_raw_imu_ns === row.consumed_imu_ns, "actual-consumed-watermark");
    if (packet.maximum_consumed_raw_gap_ns !== null) require3(packet.maximum_consumed_raw_gap_ns === row.maximum_consumed_imu_gap_ns, "actual-raw-gap");
    if (packet.emission_steady_ns !== null) require3(BigInt(packet.emission_steady_ns) >= BigInt(row.emission_steady_ns) && BigInt(packet.emission_steady_ns) <= BigInt(row.receipt_steady_ns), "actual-host-emission-order");
    require3(packet.source_emission_revision === null || count(packet.source_emission_revision), "explicit-revision");
    for (const key of ["duplicate_events", "dropped_events", "linearization_order_failures", "callback_faults_before_emit", "invalid_raw_clock_events", "dropped_frames"]) require3(count(packet[key]), "exact-counters");
    require3(typeof packet.invalid_event === "boolean", "explicit-invalid-state");
    for (const [key, phase] of [["graph_before", "existing-before-triangulation-and-optimization"], ["graph_after", "after-optimize-and-marginalize"]]) {
      const graph = packet[key];
      if (graph === null) {
        require3(!packet.metadata_complete, "missing-graph");
        continue;
      }
      require3(graph && graph.phase === phase && graph.geometric_inlier_verification === null, "actual-graph-phase");
      for (const field of ["source_observation_keys", "associated_observation_keys", "invalid_keys", "dropped_associated_keys", "source_retained_keys", "retained_keys", "collector_rejected_keys", "unique_associated_ids", "active_landmarks", "active_observations"]) require3(count(graph[field]), "graph-counters");
      require3(Array.isArray(graph.observation_keys) && graph.observation_keys.length <= 4096 && graph.retained_keys === graph.observation_keys.length, "bounded-owned-keys");
      require3(graph.associated_observation_keys + graph.invalid_keys <= graph.source_observation_keys && graph.associated_observation_keys - graph.dropped_associated_keys === graph.source_retained_keys && graph.source_retained_keys - graph.retained_keys === graph.collector_rejected_keys, "graph-accounting");
      const keys = /* @__PURE__ */ new Set(), ids = /* @__PURE__ */ new Set();
      for (const observation of graph.observation_keys) {
        require3([0, 1].includes(observation.camera) && [0, 1].includes(observation.host_camera) && count(observation.internal_lmdb_id) && observation.internal_lmdb_id <= 2147483647, "actual-software-id");
        require3(ns(observation.host_source_ns) && BigInt(observation.host_source_ns) <= BigInt(packet.target_ns), "exact-host-source");
        const key2 = observation.camera + ":" + observation.internal_lmdb_id;
        require3(!keys.has(key2), "duplicate-graph-key");
        keys.add(key2);
        ids.add(observation.internal_lmdb_id);
      }
      require3(ids.size === graph.unique_associated_ids, "unique-id-accounting");
    }
    require3(Array.isArray(packet.linearizations) && packet.linearizations.length <= 128, "bounded-linearizations");
    const begin = packet.optimizer_begin, finish = packet.optimizer_finish;
    if (begin !== null) require3(begin && typeof begin.attempted === "boolean" && count(begin.active_states), "explicit-attempt");
    if (finish !== null) require3(finish && typeof finish.converged === "boolean" && typeof finish.terminated === "boolean" && count(finish.iterations) && count(finish.rejected_iterations) && finish.rejected_iterations <= finish.iterations && typeof finish.source_reason === "string" && count(finish.reason_bytes) && typeof finish.reason_truncated === "boolean", "explicit-solver-outcome");
    for (const item of packet.linearizations) require3(count(item.iteration) && typeof item.numerically_valid === "boolean" && (item.linearization_error === null || Number.isFinite(item.linearization_error)), "actual-linearization");
    if (packet.metadata_complete) {
      require3(packet.source_emission_revision === 0 && packet.unavailable_clock_fields.length === 0 && !packet.invalid_event, "complete-packet-state");
      require3(["target_ns", "consumed_raw_imu_ns", "maximum_consumed_raw_gap_ns", "emission_steady_ns"].every((key) => ns(packet[key])), "complete-known-clocks");
      require3(["duplicate_events", "dropped_events", "linearization_order_failures", "callback_faults_before_emit", "invalid_raw_clock_events", "dropped_frames"].every((key) => packet[key] === 0), "complete-packet-counters");
      require3(["graph_before", "graph_after"].every((key) => ["invalid_keys", "dropped_associated_keys", "collector_rejected_keys"].every((field) => packet[key][field] === 0)), "complete-graph-accounting");
      require3(begin !== null && BigInt(packet.consumed_raw_imu_ns) >= BigInt(packet.target_ns), "complete-source-contract");
      require3(begin.attempted ? finish !== null && packet.linearizations.length > 0 : finish === null && packet.linearizations.length === 0, "known-warmup-or-solver-result");
      for (let index = 0; index < packet.linearizations.length; index++) require3(index === 0 ? packet.linearizations[index].iteration === 0 : packet.linearizations[index].iteration > packet.linearizations[index - 1].iteration, "complete-iteration-order");
      if (finish) require3(finish.iterations > packet.linearizations.at(-1).iteration && (!finish.converged || finish.terminated && finish.iterations > finish.rejected_iterations), "complete-solver-consistency");
    }
    return packet.local_instance_epoch;
  }
  var IncrementalClient2 = class extends IncrementalClient {
    #observerFailure = null;
    #epoch = null;
    #lastEpoch = null;
    get failed() {
      return this.#observerFailure ?? super.failed;
    }
    call(input) {
      if (this.#observerFailure) throw Error("poisoned-observer-client:" + this.#observerFailure);
      try {
        const value = super.call(input);
        if (value.diagnostic_output) {
          const actual = validatePacket(value.diagnostic_output.source_support_observer, value.diagnostic_output, this.handle);
          if (actual !== null) {
            if (this.#epoch === null) require3(this.#lastEpoch === null || BigInt(actual) > BigInt(this.#lastEpoch), "fresh-owner-epoch");
            else require3(actual === this.#epoch, "owner-epoch-changed");
            this.#epoch = actual;
            this.#lastEpoch = actual;
          }
        }
        if (value.status === "destroyed") this.#epoch = null;
        return value;
      } catch (error) {
        this.#observerFailure = String(error.message || error);
        throw error;
      }
    }
  };

  // experiments/basalt-incremental-support/host.ts
  var MODULE_CAP = 64 * 1024 * 1024;
  var INITIAL_MEMORY = 64 * 1024 * 1024;
  var MEMORY_CAP = 512 * 1024 * 1024;
  var INPUT_CAP2 = 32 * 1024 * 1024;
  var ALLOWED = ["calibration.json", "config.json", "generic-context.json"];
  var activeReservation = null;
  var immutable = (value) => {
    if (value && typeof value === "object") {
      for (const child of Object.values(value)) immutable(child);
      Object.freeze(value);
    }
    return value;
  };
  var ReactorDirectory = class extends PreopenDirectory {
    path_open(...args) {
      if (!ALLOWED.includes(args[1])) throw Error("forbidden-reactor-path");
      return super.path_open(...args);
    }
  };
  function open(file) {
    const result = file.path_open(0, 0n, 0);
    if (!result.fd_obj || result.ret !== 0) throw Error("reactor-fd-open-failed");
    return result.fd_obj;
  }
  function encodeFiles(files) {
    if (!files || typeof files !== "object" || Array.isArray(files) || Object.keys(files).length !== 3 || ALLOWED.some((name) => !Object.hasOwn(files, name)) || Object.keys(files).some((name) => !ALLOWED.includes(name))) throw Error("exact-calibration-and-config-files-required");
    const contents = /* @__PURE__ */ new Map();
    let total = 0;
    for (const name of ALLOWED) {
      const text = files[name];
      if (typeof text !== "string") throw Error("input-files-must-be-text");
      checkedSize(text.length * 3, INPUT_CAP2);
      const bytes = new TextEncoder().encode(text);
      checkedSize(bytes.byteLength);
      if (name === "generic-context.json") checkedSize(bytes.byteLength, 8192);
      total += bytes.byteLength;
      checkedSize(total, INPUT_CAP2);
      contents.set(name, new BoundedFile(bytes, { readonly: true }));
    }
    return { contents, total };
  }
  function decodeModule(bytes) {
    if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0) throw Error("module-must-be-owned-binary");
    checkedSize(bytes.byteLength, MODULE_CAP);
    return bytes;
  }
  async function create(payload, phase = () => {}) {
    if (activeReservation !== null) throw Error("reactor-session-already-active-or-starting");
    const token = /* @__PURE__ */ Symbol("reactor-host-reservation");
    activeReservation = token;
    const release = () => {
      if (activeReservation === token) activeReservation = null;
    };
    let instance = null;
    let wasi = null;
    let client = null;
    let contents = null;
    try {
      if (!payload || typeof payload !== "object" || Array.isArray(payload) || Object.keys(payload).some((key) => !["module", "files"].includes(key))) throw Error("invalid-reactor-payload");
      phase("encode-files-begin");
      const encoded = encodeFiles(payload.files);
      phase("encode-files-end");
      contents = encoded.contents;
      phase("binary-ingress-begin");
      const moduleBytes = decodeModule(payload.module);
      phase("binary-ingress-end");
      const stdout = new BoundedFile([]), stderr = new BoundedFile([]);
      wasi = new WASI(["basalt-vio-reactor"], [], [
        open(new BoundedFile([], { readonly: true })),
        open(stdout),
        open(stderr),
        new ReactorDirectory("/run", contents)
      ]);
      const clock = wasi.wasiImport.clock_time_get;
      wasi.wasiImport.clock_time_get = (id, precision, pointer) => {
        if (id !== 0 && id !== 1) throw Error("unsupported-host-clock");
        return clock(id, precision, pointer);
      };
      phase("compile-begin");
      const module = await WebAssembly.compile(moduleBytes);
      phase("compile-end");
      phase("instantiate-begin");
      instance = await WebAssembly.instantiate(module, {
        wasi_snapshot_preview1: wasi.wasiImport,
        env: checkImports(module, wasi.wasiImport)
      });
      phase("instantiate-end");
      let memory = instance.exports.memory;
      if (!(memory instanceof WebAssembly.Memory) || typeof instance.exports._initialize !== "function" || typeof instance.exports._start === "function") throw Error("reactor-initialization-exports-required");
      const initialMemoryBytes = memory.buffer.byteLength;
      if (initialMemoryBytes !== INITIAL_MEMORY) throw Error("reactor-initial-memory-contract");
      const started = performance.now();
      phase("wasi-initialize-begin");
      wasi.initialize(instance);
      phase("wasi-initialize-end");
      const initializeDurationMs = performance.now() - started;
      if (memory.buffer.byteLength > MEMORY_CAP) throw Error("reactor-memory-cap");
      client = new IncrementalClient2(instance.exports);
      phase("client-ready");
      let state = "active";
      let reason = null, busy = false;
      let observedMemoryBytes = memory.buffer.byteLength;
      const retire = (failure) => {
        if (state !== "active") return;
        observedMemoryBytes = memory.buffer.byteLength;
        state = failure === null ? "disposed" : "poisoned";
        reason = failure;
        client = null;
        instance = null;
        wasi = null;
        memory = null;
        contents?.clear();
        contents = null;
        release();
      };
      const snapshot = () => {
        try {
          return immutable({
            state,
            reason,
            initialMemoryBytes,
            observedMemoryBytes,
            initializeDurationMs,
            selectedInputBytes: encoded.total,
            stdout: new TextDecoder("utf-8", { fatal: true }).decode(stdout.data),
            stderr: new TextDecoder("utf-8", { fatal: true }).decode(stderr.data),
            qualification: false,
            sourceToHostMapping: null
          });
        } catch (error) {
          retire(error instanceof Error ? error.message : "invalid-reactor-diagnostic-text");
          throw error;
        }
      };
      const invoke = (command, destroy = false) => {
        if (state !== "active" || !client) throw Error("retired-reactor-requires-fresh-instance");
        if (busy) {
          retire("reentrant-reactor-call");
          throw Error("reentrant-reactor-call");
        }
        busy = true;
        try {
          if (memory.buffer.byteLength > MEMORY_CAP) throw Error("reactor-memory-cap");
          const result = destroy ? client.command("destroy") : client.call(command);
          observedMemoryBytes = memory.buffer.byteLength;
          if (observedMemoryBytes > MEMORY_CAP) throw Error("reactor-memory-cap");
          if (client.failed) retire(client.failed);
          return result;
        } catch (error) {
          retire(error instanceof Error ? error.message : "reactor-call-failed");
          throw error;
        } finally {
          busy = false;
        }
      };
      const call = (command) => invoke(command);
      const dispose = () => {
        if (state !== "active" || !client) return immutable({ disposed: true, response: null, ...snapshot() });
        if (busy) {
          retire("reentrant-reactor-dispose");
          throw Error("reentrant-reactor-dispose");
        }
        let response = null;
        try {
          if (client.handle !== null) response = invoke(null, true);
        } finally {
          retire(client?.failed ?? null);
        }
        return immutable({ disposed: true, response, ...snapshot() });
      };
      return Object.freeze({ call, dispose, snapshot });
    } catch (error) {
      client = null;
      instance = null;
      wasi = null;
      contents?.clear();
      contents = null;
      release();
      throw error;
    }
  }
  return __toCommonJS(host_exports);
})();

// Trusted static bootstrap. Exact preceding pinned host bytes; no JS eval/CSP change.
export function instantiatePinnedGenericHost({module,files}) { return WalkthuBasaltReactor.create({module,files}); }
