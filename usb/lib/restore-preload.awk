# Extract active (non-commented) LD_PRELOAD library paths from sm.conf / sm_WCP.conf.
function attr(line,name,   tail,q,pattern) {
    pattern="(^|[[:space:]])" name "=\""
    if(!match(line,pattern))return ""
    tail=substr(line,RSTART+RLENGTH); q=index(tail,"\"")
    if(!q)return ""
    if(match(substr(tail,q+1),pattern))return ""
    return substr(tail,1,q-1)
}
function xmlVisible(s,   out,at) {
    out=""
    while(length(s)) {
        if(comment) {
            at=index(s,"-->"); if(!at)return out
            s=substr(s,at+3); comment=0
        } else {
            at=index(s,"<!--")
            if(!at)return out s
            out=out substr(s,1,at-1); s=substr(s,at+4); comment=1
        }
    }
    return out
}
{
    visible=xmlVisible($0)
    if(index(visible,"environ_var") && index(visible,"LD_PRELOAD")) {
        if(attr(visible,"env_name")=="LD_PRELOAD") {
            val=attr(visible,"env_value")
            if(val!="") {
                n=split(val,tokens,/[ :]+/)
                for(i=1;i<=n;i++) {
                    if(tokens[i]!="" && !seen[tokens[i]]++) print tokens[i]
                }
            }
        }
    }
}
