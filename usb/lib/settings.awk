# Shared literal schema/value validator for the factory BusyBox awk.
function fail(message) { print "Settings: " message; bad=1; exit 1 }
function integer(v) { return v ~ /^(0|[1-9][0-9]*)$/ && length(v)<=10 && v+0<=2147483647 }
function valid(key,v,   t) {
    t=field[key,"type"]
    if(t=="number") return integer(v) && v+0>=field[key,"min"]+0 && v+0<=field[key,"max"]+0 && ((v-field[key,"min"]) % field[key,"step"]==0)
    if(t=="boolean") return v=="true" || v=="false"
    return index(" " field[key,"options"] " "," " v " ") && v ~ /^[a-z0-9][a-z0-9_-]*$/
}
function allowed(key,v,parentValue,   a,b,j,n) {
    if(!present[key,"parent"])return 1
    n=split(field[key,"options"],a," "); split(field[key,"parent_options"],b," ")
    for(j=1;j<=n;j++)if(a[j]==v "")return b[j]=="*" || b[j]==parentValue ""
    return 0
}
function common(key,   a,b,j,n) {
    n=split(field[key,"options"],a," "); split(field[key,"parent_options"],b," ")
    for(j=1;j<=n;j++)if(b[j]=="*")return a[j]
    return ""
}
# A setting with an unmet condition is not shown and keeps its schema default.
function applies(key,   a,b) {
    if(!present[key,"when"])return 1
    split(field[key,"when"],a,":"); b=effective[a[1]]
    return index("," a[2] ",","," b ",")>0
}
function schema(   i,j,k,p,n,a,b,o,parent,seenKeys,seenOptions,seenAssets) {
    n=split(list,keys," "); if(n>16)fail("At most 16 settings are supported.")
    for(i=1;i<=n;i++) {
        k=keys[i]
        if(k !~ /^[a-z][a-z0-9_]*$/ || length(k)>32 || declared[k]++)fail("Invalid or duplicate setting name: " k)
    }
    for(p in field) { split(p,a,SUBSEP); if(!declared[a[1]])fail("Undeclared setting: " a[1]) }
    for(i=1;i<=n;i++) {
        k=keys[i]; p=field[k,"type"]
        if(p!="number" && p!="boolean" && p!="choice")fail("Invalid type: " k)
        if(field[k,"label"]=="" || !present[k,"default"])fail("Label and default are required: " k)
        if(p=="number") {
            if(!integer(field[k,"min"]) || !integer(field[k,"max"]) || !integer(field[k,"step"]) || field[k,"step"]+0==0 || field[k,"min"]+0>field[k,"max"]+0)fail("Invalid numeric bounds: " k)
        } else if(present[k,"min"] || present[k,"max"] || present[k,"step"] || present[k,"unit"])fail("Numeric fields on non-number setting: " k)
        if(p=="choice") {
            o=field[k,"options"]; if(o=="" || o !~ /^[a-z0-9_-]+( [a-z0-9_-]+)*$/)fail("Invalid choices: " k)
            j=split(o,a," "); if(j>64)fail("Too many choices: " k)
            for(j in a)if(a[j] !~ /^[a-z0-9][a-z0-9_-]*$/ || length(a[j])>32 || seenOptions[k,a[j]]++)fail("Invalid or duplicate choice: " k)
            if(present[k,"labels"]) {
                j=split(o,a," ")
                if(split(field[k,"labels"],b,"|")!=j)fail("Labels must match the choices: " k)
                for(j in b)if(b[j]=="")fail("Empty choice label: " k)
            }
            if(present[k,"parent"] || present[k,"parent_options"]) {
                parent=field[k,"parent"]
                if(!seenKeys[parent] || field[parent,"type"]!="choice" || present[parent,"parent"])fail("Parent must be an earlier independent choice: " k)
                if(split(field[k,"parent_options"],b," ")!=split(o,a," "))fail("Parent options must match the choices: " k)
                for(j in b)if(b[j]!="*" && !valid(parent,b[j]))fail("Invalid parent option: " k)
                if(common(k)=="")fail("One choice must be available for every parent option: " k)
            }
        } else if(present[k,"options"] || present[k,"labels"] || present[k,"parent"] || present[k,"parent_options"])fail("Options on non-choice setting: " k)
        if(present[k,"when"]) {
            n=split(field[k,"when"],a,":"); parent=a[1]
            if(n!=2 || !seenKeys[parent] || field[parent,"type"]!="choice")fail("Condition must name an earlier choice: " k)
            n=split(a[2],b,","); for(j=1;j<=n;j++)if(!valid(parent,b[j]))fail("Invalid condition: " k)
            n=split(list,keys," ")
        }
        seenKeys[k]=1
        if(present[k,"asset"] || present[k,"asset_source"] || present[k,"asset_when"]) {
            if(p!="choice" || !present[k,"asset"] || !present[k,"asset_source"] || !present[k,"asset_when"] ||
               field[k,"asset"] !~ /^[A-Za-z0-9][A-Za-z0-9_.-]*[.](conf|key)$/ ||
               field[k,"asset_source"] !~ /^[A-Za-z0-9][A-Za-z0-9_.-]*[.](conf|key)$/ ||
               !valid(k,field[k,"asset_when"]) || seenAssets[field[k,"asset"]]++)fail("Invalid conditional asset: " k)
        }
        if(!valid(k,field[k,"default"]))fail("Invalid default: " k)
    }
    return n
}
NR==FNR {
    sub(/\r$/, "")
    if($0 ~ /[[:cntrl:]]/)fail("Control characters are not allowed.")
    if($0 ~ /^[[:space:]]*$/ || substr($0,1,1)=="#")next
    at=index($0,"="); key=substr($0,1,at-1); value=substr($0,at+1)
    if(key=="settings") {
        if(listSeen++)fail("Duplicate settings list.")
        list=value
        if(list!="" && list !~ /^[a-z][a-z0-9_]*( [a-z][a-z0-9_]*)*$/)fail("Invalid settings list.")
    } else if(key ~ /^setting\./) {
        if(split(key,parts,"[.]")!=3 || parts[3] !~ /^(type|label|default|min|max|step|unit|help|options|labels|parent|parent_options|when|asset|asset_source|asset_when)$/)fail("Unknown setting field: " key)
        if(length(value)>(parts[3]=="options" || parts[3]=="labels" || parts[3]=="parent_options"?4096:256) || present[parts[2],parts[3]]++)fail("Duplicate or oversized setting field: " key)
        field[parts[2],parts[3]]=value
    }
    next
}
defaults != "" && FILENAME == defaults {
    sub(/\r$/, "")
    if($0 ~ /[[:cntrl:]]/) {
        user_warning[++user_warn_count]="Control characters in user settings"
        next
    }
    if($0 ~ /^[[:space:]]*$/ || substr($0,1,1)=="#")next
    at=index($0,"="); key=substr($0,1,at-1); value=substr($0,at+1)
    if(!at || length($0)>128) {
        user_warning[++user_warn_count]="Malformed user setting: " (at ? key : substr($0,1,32))
        next
    }
    if(user_def_seen[key]++) {
        user_warning[++user_warn_count]="Duplicate user setting: " key
        next
    }
    user_def_order[++user_def_count]=key
    user_def[key]=value
    next
}
live != "" && FILENAME == live {
    sub(/\r$/, "")
    if($0 ~ /[[:cntrl:]]/)fail("Control characters in live settings.")
    if($0 ~ /^[[:space:]]*$/ || substr($0,1,1)=="#")next
    at=index($0,"=")
    if(!at)fail("Invalid live setting line.")
    key=substr($0,1,at-1); value=substr($0,at+1)
    if(key ~ /^setting\./) {
        if(split(key,parts,"[.]")!=3 || parts[3] !~ /^(options|labels|parent_options|when|default)$/)fail("Unsupported live setting field: " key)
        if(length(value)>(parts[3]=="default" || parts[3]=="when"?256:4096) || live_present[parts[2],parts[3]]++)fail("Duplicate or oversized live setting field: " key)
        live_field[parts[2],parts[3]]=value
        next
    }
    if(mode=="info") {
        if(length($0)>128 || supplied[key]++)fail("Invalid or duplicate value: " key)
        input[key]=value
    }
    next
}
{
    sub(/\r$/, "")
    if($0 ~ /[[:cntrl:]]/)fail("Control characters in supplied value.")
    if($0 ~ /^[[:space:]]*$/ || substr($0,1,1)=="#")next
    at=index($0,"="); key=substr($0,1,at-1); value=substr($0,at+1)
    if(!at || length($0)>128 || supplied[key]++)fail("Invalid or duplicate value: " key)
    input[key]=value
}
END {
    if(bad)exit 1
    for(p in live_present) {
        split(p,a,SUBSEP)
        if(field[a[1],"type"]!="choice")fail("Live override requires a declared choice setting: " a[1])
        field[a[1],a[2]]=live_field[p]
        present[a[1],a[2]]=1
    }
    for(p in live_present) {
        split(p,a,SUBSEP)
        if(a[2]=="options" && !((a[1] SUBSEP "labels") in live_present)) {
            delete field[a[1],"labels"]
            delete present[a[1],"labels"]
        }
    }
    count=schema()
    for(u=1; u<=user_def_count; u++) {
        key=user_def_order[u]
        if(!declared[key]) {
            user_warning[++user_warn_count]="Unknown default: " key
            continue
        }
        if(!valid(key,user_def[key])) {
            user_warning[++user_warn_count]="Invalid default for " key ": " user_def[key]
            continue
        }
        chosen[key]=user_def[key]
    }
    for(w=1; w<=user_warn_count; w++) {
        print "::warning::" user_warning[w]
        if(mode=="info") print "warning." w "=" user_warning[w]
    }
    for(key in input)if(!declared[key] && mode!="upgrade")fail("Unknown value: " key)
    if(mode=="validate")exit 0
    if(mode=="info") {
        print "settings=" list
        for(i=1;i<=count;i++)for(p in field) { split(p,a,SUBSEP); if(a[1]==keys[i])print "setting." a[1] "." a[2] "=" field[p] }
    }
    for(i=1;i<=count;i++) {
        key=keys[i]
        if(strict && !supplied[key])fail("Saved value missing: " key)
        value=supplied[key] ? input[key] : (key in chosen) ? chosen[key] : field[key,"default"]
        if(mode=="upgrade" && !valid(key,value))value=(key in chosen) ? chosen[key] : field[key,"default"]
        if(!valid(key,value)) {
            if((key SUBSEP "options") in live_present)fail("The selected " tolower(field[key,"label"]) " is no longer listed. Go back, open the details again and choose another one.")
            fail("Invalid value for " key ": " value)
        }
        if(!applies(key)) {
            effective[key]=field[key,"default"]
            if(supplied[key] && value!=effective[key] "" && mode!="upgrade")fail("Value for " key " does not apply here: " value)
            if(mode!="info")value=effective[key]
        } else if(!allowed(key,value,effective[field[key,"parent"]])) {
            if(supplied[key] && mode!="upgrade")fail("Value for " key " does not belong to the selected " field[key,"parent"] ": " value)
            value=common(key)
        }
        if(applies(key))effective[key]=value
        if(mode!="check")print (mode=="info" ? "value." : "") key "=" value
    }
}
