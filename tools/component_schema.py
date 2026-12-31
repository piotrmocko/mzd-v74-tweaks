"""Developer-side validation of the literal component table and config maps."""
import re


def read(manifest, values):
    folder = manifest.parent
    table = folder / values['components']
    if not table.is_file() or table.is_symlink():
        raise ValueError('Missing or linked component table.')
    rows = []
    seen, checks, seen_env, seen_attr, seen_svc = set(), set(), set(), set(), set()
    primary = targets = payload = loaders = shims = loader_envs = loader_attrs = loader_services = 0
    if values.get('payload_dir'):
        prefix = values['payload_dir'] + '/'
    else:
        prefix = '/tmp/mnt/data_persist/mzd-tweaks/shims/' + values['id'] + '/'

    def safe(path, absolute=True):
        return bool(re.fullmatch(r'/[A-Za-z0-9_./-]+' if absolute else r'assets/[A-Za-z0-9_./-]+', path)) and not any(p in ('.', '..') for p in path.split('/')) and '//' not in path

    def hash_list(value):
        parts = value.split(',')
        return (1 <= len(parts) <= 16
                and all(re.fullmatch('[0-9a-f]{32}', part) for part in parts)
                and len(set(parts)) == len(parts))

    for line in table.read_bytes().decode('utf-8').split('\n'):
        line = line.removesuffix('\r')
        if not line or line.startswith('#'):
            continue
        fields = line.split('\t')
        if len(fields) != 5 or '\r' in line or len(rows) >= 64:
            raise ValueError('Expected at most 64 five-column component records.')
        kind, target, source, service, md5 = (f.strip() for f in fields)
        if kind == 'loader_env':
            if '=' not in target:
                raise ValueError('Invalid loader environment variable.')
            env_name, env_val = target.split('=', 1)
            if (not re.fullmatch(r'[A-Za-z_][A-Za-z0-9_]*', env_name) or
                    not env_val or
                    any(c in env_val for c in ('"', '\r', '\n', '\\', '<', '>', '&')) or
                    source != '-' or service == '-' or not re.fullmatch(r'[A-Za-z0-9_.-]+', service) or
                    md5 != '-'):
                raise ValueError('Invalid loader environment variable.')
            key = f'{service}:{env_name}'
            if key in seen_env:
                raise ValueError('Duplicate service environment variable.')
            seen_env.add(key)
            loader_envs += 1
            if loader_envs > 16:
                raise ValueError('Too many loader environment variables.')
            rows.append(fields)
            continue
        if kind == 'loader_attr':
            if md5 not in ('set', 'remove_val', 'remove_attr'):
                raise ValueError('Invalid loader attribute options.')
            if '=' not in target:
                raise ValueError('Invalid loader attribute.')
            attr_name, attr_val = target.split('=', 1)
            if attr_val.startswith('"') and attr_val.endswith('"'):
                attr_val = attr_val[1:-1]
            if not re.fullmatch(r'[A-Za-z_][A-Za-z0-9_]*', attr_name):
                raise ValueError('Invalid loader attribute name.')
            if any(c in attr_val for c in ('"', '\r', '\n', '\\', '<', '>', '&')):
                raise ValueError('Invalid loader attribute value.')
            if md5 in ('remove_val', 'remove_attr') and not attr_val:
                raise ValueError('Invalid loader attribute target for removal.')
            if source != '-' or service == '-' or not re.fullmatch(r'[A-Za-z0-9_.-]+', service):
                raise ValueError('Invalid loader attribute record.')
            key = f'{service}:{attr_name}'
            if key in seen_attr:
                raise ValueError('Duplicate service attribute modification.')
            seen_attr.add(key)
            loader_attrs += 1
            if loader_attrs > 16:
                raise ValueError('Too many loader attributes.')
            rows.append(fields)
            continue
        if kind == 'loader_service':
            if target != '-' or not safe(source, False) or service == '-' or not re.fullmatch(r'[A-Za-z0-9_.-]+', service) or md5 != '-':
                raise ValueError('Invalid loader service record.')
            if service in seen_svc:
                raise ValueError('Duplicate loader service.')
            seen_svc.add(service)
            loader_services += 1
            if loader_services > 8:
                raise ValueError('Too many loader services.')
            rows.append(fields)
            continue
        if not safe(target):
            raise ValueError('Invalid component target.')
        if kind == 'check':
            if source != '-' or service != '-' or not hash_list(md5) or target in checks:
                raise ValueError('Invalid native module check.')
            checks.add(target)
        else:
            if target in seen:
                raise ValueError('Duplicate component target.')
            seen.add(target)
            if kind in ('loader', 'patch'):
                if not hash_list(md5) or service != '-':
                    raise ValueError('Missing OEM fingerprint.')
                targets += 1
                if target == values.get('target') and md5 == values.get('oem_backup_md5'):
                    primary += 1
                if kind == 'loader':
                    loaders += 1
                    if source != '-' or loaders > 8:
                        raise ValueError('Invalid loader record.')
                elif not safe(source, False):
                    raise ValueError('Invalid patch source.')
            elif kind in ('shim', 'file', 'config', 'executable', 'dir'):
                payload += 1
                leaf = target[len(prefix):]
                if not target.startswith(prefix) or not leaf or '/' in leaf or leaf.startswith('.') or not safe(source, False):
                    raise ValueError('Payload must be a direct file in its private persistent folder.')
                if kind == 'shim':
                    shims += 1
                    if md5 != '-':
                        raise ValueError('Invalid shim options.')
                    if service == '-' or not re.fullmatch('[A-Za-z0-9_.-]+', service) or not target.endswith('.so') or not source.endswith('.so') or shims > 16:
                        raise ValueError('Invalid shim record.')
                else:
                    if md5 != '-':
                        raise ValueError('Unexpected options field.')
                    if service != '-':
                        raise ValueError('Unexpected component service.')
                if kind == 'config':
                    mapping = folder / source
                    if not mapping.is_file() or mapping.is_symlink():
                        raise ValueError('Missing configuration map.')
                    keys = set()
                    for record in mapping.read_bytes().decode('utf-8').split('\n'):
                        record = record.removesuffix('\r')
                        if not record or record.startswith('#'):
                            continue
                        pair = record.split('\t')
                        if len(pair) != 2 or not re.fullmatch('[A-Za-z][A-Za-z0-9_.-]*', pair[0]) or pair[0] in keys or pair[1] not in values['setting_definitions']:
                            raise ValueError('Invalid configuration mapping or unknown setting.')
                        keys.add(pair[0])
                    if not keys:
                        raise ValueError('Empty configuration map.')
            else:
                raise ValueError('Unknown component kind.')
        rows.append(fields)
    if not values.get('target') and (targets or not payload):
        raise ValueError('Without a target, declare only this tweak\'s own files.')
    if (values.get('target') and primary != 1) or not rows or ((shims or loader_envs or loader_attrs or loader_services) and not loaders):
        raise ValueError('Missing primary target or shim loader.')
    return rows
