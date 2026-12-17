#!/usr/bin/env python3
"""Disassemble CustomHeadLayer methods with resolved constants."""
from jawa.cf import ClassFile

with open('/tmp/jaro/iao.class', 'rb') as f:
    cf = ClassFile(f)
pool = cf.constants

NAMES = {
    '(DDD)V': 'translate(ddd)',
    '(FFF)V': 'scale(fff)',
    '(Lorg/joml/Quaternionfc;)V': 'mulPose',
    '(F)Lorg/joml/Quaternionf;': 'rotationDegrees',
    '()V': 'pop/ctor',
}

def cp_info(idx):
    try:
        c = pool.get(idx)
    except Exception:
        return f'?{idx}'
    t = c.__class__.__name__
    if t == 'ConstantFloat':
        return f'FLOAT {c.value.value}'
    if t == 'ConstantDouble':
        return f'DOUBLE {c.value.value}'
    if t == 'ConstantInteger':
        return f'INT {c.value.value}'
    if t == 'ConstantString':
        return f'STR "{c.value.value}"'
    if t == 'ConstantUtf8':
        return f'UTF8 {c.value.value}'
    if t == 'ConstantMethodRef' or t == 'ConstantInterfaceMethodRef':
        try:
            cls = c.method_class.value
            nat = c.name_and_type.value
            return f'METHOD {cls}.{nat.name.value} : {nat.descriptor.value}'
        except Exception:
            return f'MREF {idx}'
    if t == 'ConstantFieldRef':
        try:
            cls = c.field_class.value
            nat = c.name_and_type.value
            return f'FIELD {cls}.{nat.name.value}'
        except Exception:
            return f'FREF {idx}'
    if t == 'ConstantClass':
        return f'CLASS {c.name.value}'
    return f'{t} {idx}'

for m in cf.methods:
    if not m.code:
        continue
    d = m.descriptor.value
    n = m.name.value
    if 'PoseStack' in d:
        print(f"\n=== METHOD {n} {d}")
        for ins in m.code.disassemble():
            ops = []
            for o in ins.operands:
                # jawa operands: constant pool index or number
                try:
                    v = o.value
                except Exception:
                    v = o
                ops.append(cp_info(v) if isinstance(v, int) and ins.mnemonic in
                           ('ldc', 'ldc_w', 'ldc2_w', 'getstatic', 'putstatic', 'invokevirtual',
                            'invokespecial', 'invokestatic', 'invokeinterface', 'getfield', 'putfield', 'new', 'anewarray') else str(v))
            print(f"  {ins.mnemonic:<20} {' | '.join(ops)}")
