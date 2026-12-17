#!/usr/bin/env python3
"""Minimal self-contained Java class disassembler for the transforms we need."""
import struct
import sys

LOAD_OPS = {0x12: 'ldc', 0x13: 'ldc_w', 0x14: 'ldc2_w'}
INVOKE_OPS = {0xb6: 'invokevirtual', 0xb7: 'invokespecial', 0xb8: 'invokestatic',
              0xb9: 'invokeinterface', 0xba: 'invokedynamic'}
FIELD_OPS = {0xb4: 'getfield', 0xb5: 'putfield', 0xb2: 'getstatic', 0xb3: 'putstatic'}
SIMPLE = {0x00: 'nop', 0x01: 'aconst_null', 0x2a: 'aload_0', 0x2b: 'aload_1', 0x2c: 'aload_2',
          0x2d: 'aload_3', 0x4b: 'astore_0', 0x4c: 'astore_1', 0x4d: 'astore_2', 0x4e: 'astore_3',
          0x57: 'pop', 0x59: 'swap', 0xb0: 'areturn', 0xb1: 'return', 0xac: 'ireturn', 0xad: 'lreturn',
          0xae: 'freturn', 0xaf: 'dreturn', 0x1a: 'lconst_0', 0x0e: 'dconst_0', 0x0f: 'dconst_1',
          0x10: 'bipush', 0x11: 'sipush', 0x08: 'lconst_1', 0x3a: 'astore', 0x19: 'dup',
          0xc0: 'checkcast', 0xc6: 'ifnonnull', 0xc7: 'ifnull'}


def parse(path):
    data = open(path, 'rb').read()
    assert data[:4] == b'\xca\xfe\xba\xbe'
    count = struct.unpack('>H', data[8:10])[0]
    pos = 10
    cp = {}
    i = 1
    while i < count:
        tag = data[pos]
        if tag == 1:
            ln = struct.unpack('>H', data[pos+1:pos+3])[0]
            cp[i] = ('utf8', data[pos+3:pos+3+ln].decode('utf8', 'replace')); pos += 3 + ln
        elif tag in (3, 4):
            v = struct.unpack('>f' if tag == 4 else '>i', data[pos+1:pos+5])[0]
            cp[i] = ('int' if tag == 3 else 'float', v); pos += 5
        elif tag in (5, 6):
            v = struct.unpack('>d' if tag == 6 else '>q', data[pos+1:pos+9])[0]
            cp[i] = ('long' if tag == 5 else 'double', v); pos += 9; i += 1
        elif tag in (7, 8, 16, 19, 20):
            cp[i] = ('cls', struct.unpack('>H', data[pos+1:pos+3])[0]); pos += 3
        elif tag == 15:
            cp[i] = ('mh', None); pos += 4
        elif tag in (9, 10, 11, 12, 17, 18):
            cp[i] = ('ref', struct.unpack('>HH', data[pos+1:pos+5])); pos += 5
        else:
            raise Exception(f'tag {tag} at {pos}')
        i += 1
    p = pos
    p += 6  # access, this, super
    nifc = struct.unpack('>H', data[p:p+2])[0]; p += 2 + nifc * 2
    nf = struct.unpack('>H', data[p:p+2])[0]; p += 2
    for _ in range(nf):
        p += 6
        na = struct.unpack('>H', data[p:p+2])[0]; p += 2
        for _ in range(na):
            p += 2
            ln = struct.unpack('>I', data[p:p+4])[0]; p += 4 + ln
    nm = struct.unpack('>H', data[p:p+2])[0]; p += 2
    methods = []
    for _ in range(nm):
        acc, nidx, didx = struct.unpack('>HHH', data[p:p+6]); p += 6
        mname = cp[nidx][1]; mdesc = cp[didx][1]
        attrs = []
        na = struct.unpack('>H', data[p:p+2])[0]; p += 2
        for _ in range(na):
            anidx = struct.unpack('>H', data[p:p+2])[0]
            ln = struct.unpack('>I', data[p+2:p+6])[0]
            aname = cp[anidx][1]
            body = data[p+6:p+6+ln]
            attrs.append((aname, body))
            p += 6 + ln
        methods.append((mname, mdesc, attrs))
    return cp, methods


def utf(cp, i):
    return cp[i][1]


def show(cp, idx):
    e = cp[idx]
    if e[0] == 'float':
        return f'{e[1]}f'
    if e[0] == 'double':
        return f'{e[1]}d'
    if e[0] in ('int', 'long'):
        return str(e[1])
    if e[0] == 'utf8':
        return repr(e[1])
    if e[0] == 'cls':
        return utf(cp, e[1])
    if e[0] == 'ref':
        a, b = e[1]
        if a in cp and cp[a][0] == 'cls':
            cls = utf(cp, cp[a][1])
            nat = cp[b]
            if nat[0] == 'ref':
                na, nd = nat[1]
                return f'{cls}.{utf(cp, na)}:{utf(cp, nd)}'
        return f'ref{idx}'
    return str(e)


def dis_method(cp, body):
    max_stack, max_locals, clen = struct.unpack('>HHI', body[:8])
    code = body[8:8+clen]
    out = []
    pc = 0
    while pc < len(code):
        op = code[pc]
        if op in LOAD_OPS:
            if op == 0x12:
                idx = code[pc+1]; pc += 2
            else:
                idx = struct.unpack('>H', code[pc+1:pc+3])[0]; pc += 3
            out.append(f'{LOAD_OPS[op]} {show(cp, idx)}')
        elif op in INVOKE_OPS or op in FIELD_OPS:
            idx = struct.unpack('>H', code[pc+1:pc+3])[0]; pc += 3
            name = INVOKE_OPS.get(op) or FIELD_OPS[op]
            out.append(f'{name} {show(cp, idx)}')
        elif op == 0xbb:  # new
            idx = struct.unpack('>H', code[pc+1:pc+3])[0]; pc += 3
            out.append(f'new {show(cp, idx)}')
        elif op == 0xc0:  # checkcast
            idx = struct.unpack('>H', code[pc+1:pc+3])[0]; pc += 3
            out.append(f'checkcast {show(cp, idx)}')
        elif op in (0x99, 0x9a, 0x9b, 0x9c, 0x9d, 0x9e, 0x9f, 0xa0, 0xa1, 0xa2, 0xa3, 0xa4, 0xa5, 0xa6, 0xc6, 0xc7):
            off = struct.unpack('>H', code[pc+1:pc+3])[0]; pc += 3
            out.append(f'branch_{op:x} -> {pc+off-3}')
        elif op == 0xa7:  # goto
            off = struct.unpack('>H', code[pc+1:pc+3])[0]; pc += 3
            out.append(f'goto {pc+off-3}')
        elif op == 0x10:
            out.append(f'bipush {struct.unpack(">b", code[pc+1:pc+2])[0]}'); pc += 2
        elif op == 0x11:
            out.append(f'sipush {struct.unpack(">h", code[pc+1:pc+3])[0]}'); pc += 3
        elif op == 0x3a:
            out.append(f'astore {code[pc+1]}'); pc += 2
        elif op == 0x19:
            out.append('dup'); pc += 1
        elif op == 0x84:
            out.append(f'iinc {code[pc+1]} {struct.unpack(">b", code[pc+2:pc+3])[0]}'); pc += 3
        else:
            if op in SIMPLE:
                out.append(SIMPLE[op]); pc += 1
            else:
                out.append(f'op_{op:02x}'); pc += 1
    return out



EXTRA_OPS = {0x1b: 'iload_2', 0x1c: 'iload_3', 0x35: 'fload_1', 0x36: 'fload_2', 0x37: 'fload_3',
             0x45: 'fstore_1', 0x46: 'fstore_2', 0x47: 'fstore_3', 0x4a: 'astore_2', 0x76: 'fneg',
             0x4f: 'dstore_2', 0x39: 'dstore', 0x1f: 'lload_2', 0x43: 'lstore_0', 0x27: 'dload_1',
             0x0b: 'fconst_0', 0x0c: 'fconst_1', 0x0d: 'fconst_2', 0x09: 'lconst_0', 0x0a: 'lconst_1',
             0x0e: 'dconst_0', 0x0f: 'dconst_1', 0x02: 'iconst_m1', 0x03: 'iconst_0', 0x04: 'iconst_1',
             0x05: 'iconst_2', 0x06: 'iconst_3', 0x07: 'iconst_4', 0x08: 'iconst_5', 0x19: 'dup',
             0x61: 'iadd', 0x62: 'ladd', 0x63: 'fadd', 0x64: 'dadd', 0x66: 'isub', 0x67: 'lsub',
             0x68: 'fsub', 0x6a: 'fmul', 0x6b: 'dmul', 0x6c: 'idiv', 0x6e: 'ldiv', 0x6f: 'fdiv',
             0x70: 'ddiv', 0x85: 'i2f', 0x86: 'l2i', 0x87: 'i2l', 0x8b: 'f2d', 0x8c: 'd2f', 0x8e: 'd2i',
             0x90: 'l2f', 0x2f: 'lcmp', 0x26: 'dload_0', 0x48: 'fstore_0'}
SIMPLE.update(EXTRA_OPS)

if __name__ == '__main__':
    path = sys.argv[1] if len(sys.argv) > 1 else '/tmp/jaro/iao.class'
    want = sys.argv[2] if len(sys.argv) > 2 else None
    cp, methods = parse(path)
    for mname, mdesc, attrs in methods:
        if want and want not in mdesc:
            continue
        for aname, body in attrs:
            if aname == 'Code':
                print(f'\n=== {mname} {mdesc}')
                for line in dis_method(cp, body):
                    print('  ', line)
