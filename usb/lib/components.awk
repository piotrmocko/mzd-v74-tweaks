# Data-only component table. All five columns are mandatory, '-' means unused.
function fail(s) { print "Components: " s; bad=1; exit 1 }
function path(s) { return s ~ /^\/[A-Za-z0-9_.\/-]+$/ && s !~ /\/\.\.?($|\/)/ && s !~ /\/\// }
function asset(s) { return s ~ /^assets\/[A-Za-z0-9_.\/-]+$/ && s !~ /\/\.\.?($|\/)/ && s !~ /\/\// }
function hash(s) { return s ~ /^[0-9a-f]+$/ && length(s)==32 }
function hash_list(s,    n, i, j, parts) {
    n = split(s, parts, ",")
    if (n < 1 || n > 16) return 0
    for (i = 1; i <= n; i++) {
        if (!hash(parts[i])) return 0
        for (j = 1; j < i; j++) if (parts[j] == parts[i]) return 0
    }
    return 1
}
BEGIN {
    FS="\t"
    if(payload_dir!="") {
        if(substr(payload_dir,1,length(storage)+1)!=storage "/" || payload_dir ~ /\/\.\.?($|\/)/ || payload_dir ~ /\/\//)fail("Invalid payload directory.")
        prefix=payload_dir "/"
    } else {
        prefix=storage "/mzd-tweaks/shims/" id "/"
    }
}
{ sub(/\r$/, "") }
/^#/ || /^$/ {next}
{
    if(NF!=5 || ++count>64 || $0 ~ /\r/)fail("Expected at most 64 five-column records.")
    kind=$1; dest=$2; source=$3; service=$4; md5=$5
    gsub(/^[ \t]+|[ \t]+$/, "", kind)
    gsub(/^[ \t]+|[ \t]+$/, "", dest)
    gsub(/^[ \t]+|[ \t]+$/, "", source)
    gsub(/^[ \t]+|[ \t]+$/, "", service)
    gsub(/^[ \t]+|[ \t]+$/, "", md5)
    if(kind=="loader_env") {
        eq=index(dest,"=")
        env_name=substr(dest,1,eq-1)
        env_val=substr(dest,eq+1)
        if(!eq || env_name!~/^[A-Za-z_][A-Za-z0-9_]*$/ || env_val=="" || env_val ~ /["\r\n\\<>&]/ || source!="-" || service=="-" || service!~/^[A-Za-z0-9_.-]+$/ || md5!="-" || ++loader_envs>16)fail("Invalid loader environment variable.")
        key=service ":" env_name
        if(seen_env[key]++)fail("Duplicate service environment variable.")
        if(mode=="records")print kind "\t" dest "\t" source "\t" service "\t" md5
        next
    }
    if(kind=="loader_attr") {
        eq=index(dest,"=")
        if(!eq)fail("Invalid loader attribute record.")
        attr_n=substr(dest,1,eq-1)
        attr_v=substr(dest,eq+1)
        if(attr_v ~ /^".*"$/)attr_v=substr(attr_v,2,length(attr_v)-2)
        if(attr_n!~/^[A-Za-z_][A-Za-z0-9_]*$/ || attr_v ~ /["\r\n\\<>&]/)fail("Invalid loader attribute value.")
        if(md5!="set" && md5!="remove_val" && md5!="remove_attr")fail("Invalid loader attribute options.")
        if((md5=="remove_val" || md5=="remove_attr") && attr_v=="")fail("Invalid loader attribute target for removal.")
        if(service=="-" || service!~/^[A-Za-z0-9_.-]+$/ || source!="-" || ++loader_attrs>16)fail("Invalid loader attribute record.")
        key=service ":" attr_n
        if(seen_attr[key]++)fail("Duplicate service attribute modification.")
        if(mode=="records")print kind "\t" dest "\t" source "\t" service "\t" md5
        next
    }
    if(kind=="loader_service") {
        if(dest!="-" || !asset(source) || service=="-" || service!~/^[A-Za-z0-9_.-]+$/ || md5!="-" || ++loader_services>8)fail("Invalid loader service record.")
        if(seen_svc[service]++)fail("Duplicate loader service.")
        if(mode=="records")print kind "\t" dest "\t" source "\t" service "\t" md5
        next
    }
    if(!path(dest))fail("Invalid target path.")
    if(kind=="check") {
        if(source!="-" || service!="-" || !hash_list(md5) || checks[dest]++)fail("Invalid module check.")
        if(mode=="records")print kind "\t" dest "\t" source "\t" service "\t" md5
        next
    }
    if(seen[dest]++)fail("Duplicate component target.")
    if(kind=="loader" || kind=="patch") {
        targets++
        if(!hash_list(md5) || service!="-")fail("Expected OEM fingerprint.")
        if(dest==primary && md5==original)main++
        if(kind=="loader") {if(source!="-" || ++loaders>8)fail("Invalid loader record.")}
        else if(!asset(source))fail("Invalid patch asset.")
        if(mode=="paths")print "patch\t" dest
        if(mode=="catalog") {
            n_h=split(md5, h_parts, ",")
            for(i_h=1; i_h<=n_h; i_h++) print dest "\t" h_parts[i_h] "\t" lock
        }
    } else if(kind=="shim" || kind=="file" || kind=="config" || kind=="executable" || kind=="dir") {
        leaf=substr(dest,length(prefix)+1)
        if(index(dest,prefix)!=1 || leaf=="" || leaf ~ /\// || leaf ~ /^\./ || !asset(source))fail("Payload must be a direct file in this tweak's persistent folder.")
        if(kind=="shim") {
            if(md5!="-")fail("Invalid shim options.")
            if(service=="-" || service!~/^[A-Za-z0-9_.-]+$/ || dest!~/\.so$/ || source!~/\.so$/ || ++shims>16)fail("Invalid shim service or asset.")
        } else {
            if(md5!="-")fail("Unexpected options field.")
            if(service!="-")fail("Unexpected service field.")
        }
        if(mode=="paths")print "shim\t" dest
        payload++
    } else fail("Unknown component kind.")
    if(mode=="records")print kind "\t" dest "\t" source "\t" service "\t" md5
}
END {
    if(bad)exit 1
    if(primary=="" && (targets || !payload))fail("Without a target, declare only this tweak's own files.")
    if((primary!="" && main!=1) || count==0 || ((shims || loader_envs || loader_attrs || loader_services) && !loaders))fail("Primary target or loader declaration is missing.")
    if(mode=="paths" && payload)print "create\t" substr(prefix,1,length(prefix)-1)
}
