# Stock sm.conf / sm_WCP.conf service blocks. Insert or remove an owned <service> block safely.
function fail(text) { print "LoaderService: " text; bad=1; exit 1 }
function attr(line,name,   tail,q,pattern) {
    pattern="(^|[[:space:]])" name "=\""
    if(!match(line,pattern))return ""
    tail=substr(line,RSTART+RLENGTH); q=index(tail,"\"")
    if(!q)fail("Unterminated attribute.")
    if(match(substr(tail,q+1),pattern))fail("Duplicate attribute.")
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

BEGIN {
    marker=" <!-- mzd-service:" service " -->"
    snip_done=0
    snip_n=0; snip_open=0; snip_close=0; snip_in=0; comment=0
    target_n=0; inService=0; ours=0; blocks=0; owned=0; closing_n=0
}

NR==FNR && FILENAME==ARGV[1] {
    sub(/\r$/, "")
    if(index($0, "<!-- mzd-service:"))fail("Snippet must not include ownership marker.")
    snip_n++
    snip_raw[snip_n]=$0
    vis=xmlVisible($0)
    if(index(vis, "</services>"))fail("Snippet must not contain </services>.")
    if(index(vis, "<service ")) {
        if(snip_in || snip_open)fail("Snippet must contain exactly one service block.")
        if(attr(vis, "name")!=service)fail("Snippet service name mismatch.")
        snip_open=snip_n; snip_in=1
        if(vis ~ /\/>[ \t]*$/) { snip_close=snip_n; snip_in=0 }
    }
    if(index(vis, "</service>")) {
        if(!snip_in)fail("Unexpected </service> in snippet.")
        snip_close=snip_n; snip_in=0
    }
    next
}

!snip_done {
    snip_done=1
    if(bad)exit 1
    if(snip_n==0 || snip_open!=1 || snip_close!=snip_n || snip_in || comment)fail("Invalid service snippet.")
    for(i=1;i<=snip_n;i++) {
        if(i==snip_open) expected[i]=snip_raw[i] marker
        else expected[i]=snip_raw[i]
    }
    comment=0
}

{
    target_n++
    lines[target_n]=$0
    visible=xmlVisible($0)
    if(index(visible, "</services>")) {
        closing_n++
        closing_line=target_n
    }
    if(index(visible, "<service ")) {
        if(inService)fail("Nested or ambiguous service block.")
        inService=1
        ours=(attr(visible, "name")==service)
        if(ours) {
            blocks++
            start=target_n
            if(length($0)>=length(marker) && substr($0, length($0)-length(marker)+1)==marker) owned=1
        }
        if(visible ~ /\/>[ \t]*$/) {
            if(ours) end=target_n
            inService=0; ours=0
        }
    }
    if(index(visible, "</service>")) {
        if(ours) end=target_n
        inService=0; ours=0
    }
}

END {
    if(bad)exit 1
    if(target_n==0 || closing_n!=1 || inService || comment)fail("Loader XML structure is invalid.")
    if(blocks>1)fail("Duplicate service block: " service)
    present=0
    if(blocks==1) {
        if(!owned)fail("Foreign service block already exists: " service)
        if(!end || end-start+1!=snip_n)fail("Owned service block differs from snippet: " service)
        for(i=1;i<=snip_n;i++) {
            if(lines[start+i-1]!=expected[i])fail("Owned service block differs from snippet: " service)
        }
        present=1
    }
    if(mode=="status") {
        print present ? "installed" : "uninstalled"
        exit 0
    }
    if(mode!="install" && mode!="uninstall")fail("Invalid loader service action.")
    for(i=1;i<=target_n;i++) {
        if(mode=="uninstall" && present && i>=start && i<=end) continue
        if(mode=="install" && !present && i==closing_line) {
            for(j=1;j<=snip_n;j++) print expected[j]
        }
        print lines[i]
    }
}
