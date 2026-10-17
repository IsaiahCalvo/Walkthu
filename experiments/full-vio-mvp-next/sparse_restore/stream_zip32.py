"""MIT. Forward-only ZIP32 adapter: no archive cache, network or SDK execution.

Uses stdlib zlib/struct/hashlib; unsupported ZIP64/encryption/multidisk fails
closed. Outputs remain provisional until full compressed SHA/size, local/central
metadata, CRC and every expected logical member agree at actual EOF.
"""
import binascii,hashlib,stat,struct,zlib
from sparse_sdk import CHUNK,relative

LOC=b'PK\x03\x04';CEN=b'PK\x01\x02';END=b'PK\x05\x06';DESC=b'PK\x07\x08'

class Reader:
    def __init__(self,source,size,guard):
        if type(size)is not int or not 0<size<2**32:raise ValueError('bounded-ZIP32-archive-size')
        self.source,self.size,self.guard=source,size,guard;self.h=hashlib.sha256();self.publisher=hashlib.sha1();self.received=0;self.pos=0;self.pending=b''
    def read(self,n):
        self.guard()
        if not 0<n<=CHUNK:raise ValueError('bounded-read')
        if self.pending:
            out=self.pending[:n];self.pending=self.pending[n:]
        else:
            out=self.source.read(n)
            self.guard()
            if type(out)is not bytes or len(out)>n:raise ValueError('binary-bounded-stream-required')
            self.received+=len(out)
            if self.received>self.size:raise ValueError('compressed-byte-cap')
            self.h.update(out);self.publisher.update(out)
        self.pos+=len(out);return out
    def exact(self,n):
        if not 0<=n<=CHUNK:raise ValueError('bounded-header-field')
        result=bytearray()
        while len(result)<n:
            b=self.read(n-len(result))
            if not b:raise ValueError('truncated-archive')
            result.extend(b)
        return bytes(result)
    def unread(self,b):
        if len(b)+len(self.pending)>CHUNK:raise ValueError('bounded-inflate-lookahead')
        self.pending=b+self.pending;self.pos-=len(b)

def name(raw,flags):
    if len(raw)>4096:raise ValueError('bounded-member-name')
    value=raw.decode('utf-8'if flags&0x800 else'cp437','strict');relative(value);return value

def extra(data):
    while data:
        if len(data)<4:raise ValueError('malformed-extra')
        key,n=struct.unpack('<HH',data[:4]);data=data[4:]
        if n>len(data)or key==1:raise ValueError('unsupported-ZIP64-or-truncated-extra')
        data=data[n:]

def extract(source,restore,key,spec):
    writer=None
    try:
        if key not in restore.packages:raise ValueError('declared-package-only')
        declared=restore.packages[key]
        reader=Reader(source,declared['bytes'],restore.guard);locals_={};files=set();signature=reader.exact(4)
        while signature==LOC:
            offset=reader.pos-4
            version,flags,method,mtime,mdate,crc,compressed,logical,nlen,xlen=struct.unpack('<5H3I2H',reader.exact(26))
            if version>=45 or flags&~0x80e or method not in(0,8)or compressed==0xffffffff or logical==0xffffffff:raise ValueError('unsupported-ZIP32-method-flags-version')
            path=name(reader.exact(nlen),flags);extra(reader.exact(xlen));directory=path.endswith('/')
            if path in locals_ or path.rstrip('/')in {x.rstrip('/')for x in locals_}:raise ValueError('duplicate-archive-path')
            if directory:
                if path.rstrip('/')not in spec['directories']:raise ValueError('foreign-directory')
                expected=0
            else:
                if path not in spec['members']:raise ValueError('foreign-member')
                destination=spec['members'][path];expected=restore.expected[destination]['bytes'];writer=restore.writer(destination);files.add(path)
            if not flags&8 and logical!=expected:raise ValueError('local-size-mismatch')
            start=reader.pos;count=0;actual_crc=0
            def output(block):
                nonlocal count,actual_crc
                count+=len(block)
                if count>expected:raise ValueError('decompressed-size-cap')
                actual_crc=binascii.crc32(block,actual_crc)&0xffffffff
                if writer is not None:writer.write(block)
            if method==0:
                length=expected if flags&8 else compressed
                if length!=expected:raise ValueError('stored-size-mismatch')
                remaining=length
                while remaining:
                    block=reader.exact(min(CHUNK,remaining));output(block);remaining-=len(block)
            else:
                inflater=zlib.decompressobj(-15);remaining=None if flags&8 else compressed
                while not inflater.eof:
                    n=CHUNK if remaining is None else min(CHUNK,remaining)
                    if not n:raise ValueError('incomplete-deflate-stream')
                    block=reader.read(n)
                    if not block:raise ValueError('truncated-deflate-stream')
                    if remaining is not None:remaining-=len(block)
                    while True:
                        out=inflater.decompress(block,CHUNK);output(out)
                        if inflater.eof:
                            if inflater.unused_data:
                                if remaining is not None:raise ValueError('unexpected-compressed-tail')
                                reader.unread(inflater.unused_data)
                            break
                        block=inflater.unconsumed_tail
                        if not block:break
                if remaining not in(None,0):raise ValueError('compressed-size-mismatch')
            actual_compressed=reader.pos-start
            if count!=expected:raise ValueError('decoded-length-mismatch')
            if flags&8:
                first=reader.exact(4)
                observed_crc=struct.unpack('<I',reader.exact(4)if first==DESC else first)[0]
                observed_compressed,observed_logical=struct.unpack('<II',reader.exact(8))
            else:observed_crc,observed_compressed,observed_logical=crc,compressed,logical
            if(observed_crc,observed_compressed,observed_logical)!=(actual_crc,actual_compressed,count):raise ValueError('CRC-or-descriptor-size-mismatch')
            if writer is not None:writer.close();writer=None
            locals_[path]={'offset':offset,'flags':flags,'method':method,'crc':actual_crc,'compressed':actual_compressed,'logical':count,'directory':directory}
            signature=reader.exact(4)
        central_start=reader.pos-4;central=set()
        while signature==CEN:
            made,version,flags,method,mtime,mdate,crc,compressed,logical,nlen,xlen,clen,disk,internal,external,offset=struct.unpack('<6H3I5H2I',reader.exact(42))
            path=name(reader.exact(nlen),flags);extra(reader.exact(xlen));reader.exact(clen)
            if path not in locals_ or path in central or disk or version>=45:raise ValueError('central-closure-or-ZIP64')
            observed=locals_[path]
            if(offset,flags,method,crc,compressed,logical)!=(observed['offset'],observed['flags'],observed['method'],observed['crc'],observed['compressed'],observed['logical']):raise ValueError('central-local-disagreement')
            mode=external>>16;kind=stat.S_IFMT(mode)
            if kind not in(0,stat.S_IFDIR if observed['directory']else stat.S_IFREG)or mode&0o7000:raise ValueError('symlink-special-or-privileged-mode')
            if not observed['directory']and((mode&0o777)or 0o644)!=restore.expected[spec['members'][path]]['mode']:raise ValueError('central-rights-mismatch')
            central.add(path);signature=reader.exact(4)
        central_size=reader.pos-4-central_start
        if signature!=END:raise ValueError('exact-ZIP32-EOCD-required')
        disk,cdisk,entries_disk,entries,csize,coffset,comment=struct.unpack('<4H2IH',reader.exact(18));reader.exact(comment)
        if disk or cdisk or entries_disk!=entries or entries!=len(central)or central!=set(locals_)or csize!=central_size or coffset!=central_start:raise ValueError('exact-central-directory-closure')
        if files!=set(spec['members'])or reader.read(1)or reader.received!=declared['bytes']or reader.h.hexdigest()!=declared['sha256']or('sha1'in declared and reader.publisher.hexdigest()!=declared['sha1']):raise ValueError('whole-compressed-hash-length-EOF-or-member-closure')
        restore.finish_archive(key,declared)
        return {'archive_sha256':reader.h.hexdigest(),'compressed_bytes':reader.received,'regular_members':len(files),'full_archive_retained':False}
    except BaseException as error:
        if writer is not None:writer.abort()
        restore.fail(error);raise
