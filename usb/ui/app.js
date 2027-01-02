/* CMU Opera 12-compatible UI. Manifests are data; only run.sh owns state. */
(function () {
    "use strict";
    var config = window.installerConfig, frame = document.getElementById("transport");
    var pending = {}, requestId = 0, connected = false, manager = null;
    var tweaks = [], selectedGroup = "", selected = null, scanning = false;
    var restartRequired = false, failedStatusName = "";
    var operating = false, closing = false, locked = false, dialogMode = "", returnFocusId = "", accepted = false;
    var detailView = 0, choicePicker = null, docModal = null, detailLoad = null;
    var systemCheck = null, systemCheckShown = "";
    var loadTimer = null, loadDots = 0, loadText = "";
    function clearLoadProgress() {
        if(loadTimer){window.clearInterval(loadTimer);loadTimer=null;}
        loadDots=0;loadText="";
    }
    function setLoadProgress(message) {
        loadText=message;
        if(!loadTimer) {
            loadTimer=window.setInterval(function(){
                if(closing || (!scanning && accepted)){clearLoadProgress();return;}
                loadDots=(loadDots%3)+1;
                var dotStr=new Array(loadDots+1).join(".");
                footer(loadText+dotStr);
                if(!tweaks.length)text("empty",loadText+dotStr);
            },350);
        }
        footer(loadText+new Array(loadDots+1).join("."));
        if(!tweaks.length)text("empty",loadText+new Array(loadDots+1).join("."));
    }
    function detailBusy() { return !!detailLoad && dialogMode==="details"; }
    function clearDetailLoad() {
        if(detailLoad)window.clearInterval(detailLoad.timer);
        detailLoad=null;show("detail-loading",false);el("dialog").setAttribute("aria-busy","false");
    }
    function finishDetailLoad(state) {
        if(detailLoad!==state || state.building || state.pending)return;
        clearDetailLoad();
        if(dialogMode==="details" && state.view===detailView){el("back").focus();updateDialogScrollbar();}
    }
    function beginDetailLoad(view) {
        clearDetailLoad();
        var state={view:view,pending:0,building:true,timer:null,dots:1};detailLoad=state;
        text("detail-loading-text","Reading tweak information.");show("detail-loading",true);el("dialog").setAttribute("aria-busy","true");
        el("detail-loading").focus();
        state.timer=window.setInterval(function(){
            if(detailLoad!==state)return;
            state.dots=state.dots%3+1;text("detail-loading-text","Reading tweak information"+new Array(state.dots+1).join("."));
        },350);
        return state;
    }
    function el(id) { return document.getElementById(id); }
    function revealSection(node) {
        var area=el("dialog-body"), top=0, current=node;
        while(current && current!==area){top+=current.offsetTop||0;current=current.offsetParent;}
        if(current!==area)return;
        if(top<area.scrollTop)area.scrollTop=top;
        else if(top+node.offsetHeight>area.scrollTop+area.clientHeight)area.scrollTop=top+node.offsetHeight-area.clientHeight;
        updateDialogScrollbar();
    }
    function section(node, heading) {
        node.className+=" dialog-section";
        node.setAttribute("data-heading",heading);
        node.onfocus=function(){revealSection(node);};
    }
    function descMessageType(val) {
        if (/^Info:\s/i.test(val)) return "info";
        if (/^(Note|Warning):\s/i.test(val) || /^(Use Tools > Restore System|Remove the saved installation|Restore backup resets)/i.test(val)) return "warning";
        if (/^(Cannot(\s|:)|Could not|Invalid compatibility|.+ unavailable)/i.test(val)) return "block";
        return "";
    }
    function parseDescription(value) {
        var raw = String(value || ""), paragraphs = raw.split("\n\n"), base = [], messages = [], inMessages = false, i, j, p, lines, firstType, currentMsg, line, t;
        for (i = 0; i < paragraphs.length; i++) {
            p = trim(paragraphs[i]);
            if (!p) continue;
            lines = p.split("\n");
            firstType = descMessageType(lines[0]);
            if (!inMessages && !firstType) {
                base.push(p);
                continue;
            }
            inMessages = true;
            currentMsg = null;
            for (j = 0; j < lines.length; j++) {
                line = lines[j];
                t = descMessageType(line);
                if (t) {
                    if (currentMsg) messages.push(currentMsg);
                    currentMsg = { type: t, text: line };
                } else if (currentMsg) {
                    currentMsg.text += "\n" + line;
                } else {
                    currentMsg = { type: firstType || "block", text: line };
                }
            }
            if (currentMsg) messages.push(currentMsg);
        }
        return { base: base.join("\n\n"), messages: messages };
    }
    function text(id, value) {
        var headings={"dialog-state":"DETAILS","dialog-description":"DESCRIPTION","dialog-output":"DETAILS","dialog-contributors":"CONTRIBUTORS"};
        if(dialogMode!=="details" || !headings[id]){el(id).textContent=value;return;}
        if(id==="dialog-description") {
            clear(el(id));
            if(trim(value)) {
                var description=document.createElement("div"), parsed=parseDescription(value), m, baseNode, msgNode;
                description.tabIndex=0;
                section(description,"DESCRIPTION");
                if(!parsed.messages.length) {
                    description.textContent=String(value);
                } else {
                    if(parsed.base) {
                        baseNode=document.createElement("div");
                        baseNode.className="dialog-description-text";
                        baseNode.textContent=parsed.base;
                        description.appendChild(baseNode);
                    }
                    for(m=0;m<parsed.messages.length;m++) {
                        msgNode=document.createElement("div");
                        msgNode.className="dialog-message dialog-message-"+parsed.messages[m].type;
                        msgNode.textContent=parsed.messages[m].text;
                        description.appendChild(msgNode);
                    }
                }
                el(id).appendChild(description);
            }
            return;
        }
        var area=el(id),remaining=String(value||""),part,cut,line,sectionNode,balance,first=true;
        clear(area);
        // Small focusable sections keep every line reachable without touch scrolling.
        while(remaining){
            cut=remaining.length>360?remaining.lastIndexOf(" ",360):remaining.length;
            if(cut<40)cut=Math.min(360,remaining.length);
            else if(cut<remaining.length)cut++;
            // Limit explicit line breaks without turning blank paragraphs into sections.
            line=0;
            for(var breaks=0;breaks<6;breaks++){
                line=remaining.indexOf("\n",line);
                if(line<0 || line>=cut)break;
                if(breaks===5)cut=line+1;
                line++;
            }
            // Avoid a final section containing only a leftover word or short fragment.
            if(cut<remaining.length && remaining.length-cut<80){
                balance=remaining.lastIndexOf(" ",Math.floor(remaining.length/2));
                if(balance>=40 && balance<cut)cut=balance+1;
            }
            part=remaining.substring(0,cut);remaining=remaining.substring(cut);
            if(!trim(part))continue;
            sectionNode=document.createElement("div");sectionNode.tabIndex=0;sectionNode.textContent=part;
            section(sectionNode,first?headings[id]:"CONTINUED");first=false;area.appendChild(sectionNode);
        }
    }
    function show(id, visible) { el(id).className = visible ? el(id).className.replace(/\bhidden\b/g, "") : el(id).className.replace(/\bhidden\b/g, "") + " hidden"; }
    function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }
    function setDialogMode(mode) {
        clearDetailLoad();
        closeChoice(false);
        closeDocModal(false);
        var actions=el("dialog-actions"), previousDisplay=actions.style.display;
        // Presto can retain a native focus outline when its button is hidden.
        // Transfer focus while the middle action is still painted.
        if(mode!=="details" && [el("update-action"),el("uninstall-action"),el("restore-action"),el("doc-action")].indexOf(document.activeElement)>=0)el("back").focus();
        // Invalidate the whole native button row, including the former button's
        // background. Hiding just that control can leave its red border behind.
        actions.style.display="none";
        actions.offsetHeight;
        dialogMode=mode;
        el("dialog").className=mode==="disclaimer"?"welcome-dialog":"";
        actions.className=mode==="details"?"detail-actions":"";
        var welcome=el("dialog-welcome");if(welcome)show("dialog-welcome",mode==="disclaimer");
        if(!hasDialogScrollbar(mode) && el("dialog-position"))el("dialog-position").className="dialog-position hidden";
        if (mode!=="details") {el("dialog-meta").tabIndex=-1;show("doc-action",false);show("restore-action",false);show("uninstall-action",false);show("update-action",false);clear(el("dialog-settings"));clear(el("dialog-contributors"));}
        actions.style.display=previousDisplay||"";
    }
    function trim(value) { return String(value || "").replace(/^\s+|\s+$/g, ""); }
    function supported(item, action) { return item.manifest.actions.indexOf(action) !== -1; }
    function resultError(result) {
        if (!result || !result.started) return result && result.startError ? result.startError : "Process did not start.";
        if (result.signal) return "Process stopped by signal " + result.signal + ". Outcome may be unknown.";
        if (result.exitCode !== 0) return trim(result.stderr) || trim(result.stdout) || "Worker failed (exit " + result.exitCode + ").";
        return "";
    }
    // The existing native adapter represents output bytes as JSON \u00xx.
    // Decode UTF-8 here so non-ASCII manifest text remains readable as well.
    function outputText(value) { try { return decodeURIComponent(escape(value)); } catch (ignore) { return value; } }
    var shell = {
        exec: function (program, args, callback) {
            var id = ++requestId;
            pending[id] = callback;
            frame.contentWindow.postMessage({type:"shell-exec",token:config.token,id:id,program:program,args:args}, config.origin);
        }
    };
    var detailRequests=null,detailReplies=null;
    function infoRows(result) {
        var problem=resultError(result),rows={},lines,i,row;
        if(problem || result.stdoutTruncated || result.stderrTruncated)throw new Error(problem || "Information response was truncated.");
        if(result.stdout && result.stdout.charAt(result.stdout.length-1)!=="\n")throw new Error("Incomplete information response.");
        lines=result.stdout?result.stdout.slice(0,-1).split("\n"):[];
        for(i=0;i<lines.length;i++) {
            row=JSON.parse(lines[i]);
            if(!row || !/^[a-zA-Z0-9_-]+$/.test(row.key) || Object.prototype.hasOwnProperty.call(rows,row.key) ||
               typeof row.exitCode!=="number" || row.exitCode<0 || row.exitCode>255 || row.exitCode%1 ||
               typeof row.stdout!=="string" || typeof row.stderr!=="string")throw new Error("Invalid information response.");
            rows[row.key]={started:true,startError:"",exitCode:row.exitCode,signal:null,stdout:row.stdout,stderr:row.stderr,stdoutTruncated:false,stderrTruncated:false};
        }
        return rows;
    }
    function call(args, callback) {
        var isDetail=["package-info","update-info","settings-info","preflight-info","uninstall-check","restore-check","readme-info"].indexOf(args[0])>=0;
        var state=detailBusy() && isDetail ? detailLoad : null;
        if(state)state.pending++;
        function complete(error,result) {
            try { callback(error,result); }
            finally { if(state){state.pending--;finishDetailLoad(state);} }
        }
        if(detailRequests && isDetail){detailRequests.push({args:args,complete:complete});return;}
        if(detailReplies && isDetail){complete(null,detailReplies[args[0]] || {started:false,startError:"Missing detail response."});return;}
        shell.exec("/bin/sh", ["./installer.sh"].concat(args), complete);
    }
    function detailError(error) {
        text("dialog-description","Could not read tweak information: "+String(error));
        show("doc-action",false);
        el("action").disabled=true;el("update-action").disabled=true;el("uninstall-action").disabled=true;el("restore-action").disabled=true;
    }
    function requestDetails(item,requests) {
        if(!requests.length)return;
        var sections=[],i,deliveryFailure=null;
        for(i=0;i<requests.length;i++)sections.push(requests[i].args[0]);
        if(sections.indexOf("package-info")>=0)sections.push("update-info");
        function deliver(request,error,result) {
            try {request.complete(error,result);}
            catch(e){deliveryFailure=e;detailError(e);}
        }
        function individual(index) {
            if(index===requests.length){if(deliveryFailure)detailError(deliveryFailure);return;}
            var request=requests[index];
            shell.exec("/bin/sh",["./installer.sh"].concat(request.args),function(error,result){
                deliver(request,error,result);individual(index+1);
            });
        }
        call(["details",item.id,sections.join(" ")],function(error,result) {
            var rows=null,problem=error,j;
            try {if(!problem)rows=infoRows(result);}catch(e){problem=String(e);}
            if(!problem)for(j=0;j<sections.length;j++)if(!Object.prototype.hasOwnProperty.call(rows,sections[j])){problem="Missing detail response.";break;}
            // A truncated, timed-out or invalid batch must not hide valid sections.
            if(problem){individual(0);return;}
            detailReplies=rows;
            try {for(j=0;j<requests.length;j++)deliver(requests[j],null,rows[requests[j].args[0]]);}
            finally {detailReplies=null;if(deliveryFailure)detailError(deliveryFailure);}
        });
    }
    var cpuTotal = "0", cpuIdle = "0", metricsPending = false, lastMetrics = null, metricsUnavailable = false;
    function renderSystemInfo() {
        var node = el("system-info"), fwRow, fwCode, row, span, i;
        text("system-info", "");
        clear(node);
        if (systemCheck && systemCheck.firmware) {
            fwRow = document.createElement("div");
            fwRow.className = "system-firmware";
            fwRow.appendChild(document.createTextNode("Firmware: "));
            fwCode = document.createElement("span");
            fwCode.className = "mono";
            fwCode.textContent = systemCheck.firmware;
            fwRow.appendChild(fwCode);
            node.appendChild(fwRow);
        }
        if (metricsUnavailable) {
            row = document.createElement("div");
            row.textContent = "System information unavailable";
            node.appendChild(row);
        } else if (lastMetrics && lastMetrics.length) {
            row = document.createElement("div");
            row.className = "system-metrics";
            for (i = 0; i < lastMetrics.length; i++) {
                span = document.createElement("span");
                span.textContent = lastMetrics[i];
                row.appendChild(span);
            }
            node.appendChild(row);
        }
    }
    function updateMetrics() {
        // Never enqueue telemetry behind status scans or a modifying action.
        if (!connected || closing || scanning || operating || metricsPending) return;
        metricsPending = true;
        call(["metrics", cpuTotal, cpuIdle], function (error, result) {
            metricsPending = false;
            if (error || resultError(result)) { lastMetrics = null; metricsUnavailable = true; renderSystemInfo(); return; }
            var lines = trim(result.stdout).split("\n"), items = [], parts, value, i;
            for (i = 0; i < lines.length; i++) {
                parts = lines[i].split("\t"); value = "";
                if (parts[0] === "cpu" && /^\d+$/.test(parts[1]) && /^\d+$/.test(parts[2])) {
                    cpuTotal = parts[1]; cpuIdle = parts[2];
                    value = "CPU: " + (/^\d+$/.test(parts[3]) ? parts[3] + "%" : "--");
                } else if (parts[0] === "disk" && /^\d+$/.test(parts[2])) {
                    if (parts[1] === "/") value = "System: " + parts[2] + "% free";
                    else if (parts[1] === "/tmp/mnt/data_persist" || parts[1] === "/mnt/data_persist") value = "Data: " + parts[2] + "% free";
                }
                if (value) items.push(value);
            }
            lastMetrics = items;
            metricsUnavailable = !items.length;
            renderSystemInfo();
        });
    }
    // Shows the firmware list of "Requires firmware 74.00.324 74.00.333." with commas.
    function firmwareReason(message) {
        var m = /^Requires firmware ((?:\d+\.\d+\.\d+)(?: \d+\.\d+\.\d+)+)\.$/.exec(trim(message));
        return m ? "Requires firmware: " + m[1].split(" ").join(", ") + "." : message;
    }
    function footer(message) { text("footer-status", message); }
    function label(state) {
        if (state === "installed") return "Installed";
        if (state === "uninstalled") return "Not installed";
        if (state === "unavailable") return "Unavailable";
        if (state === "broken") return "Broken installation";
        if (state === "error") return "Status error";
        if (state === "command") return "Command";
        return "Checking status...";
    }
    function itemLabel(item) {return item.manifest.type==="command" && item.state==="uninstalled" ? "Ready" : label(item.state);}
    function controls() {
        if(operating || closing)el("back").disabled=true;
        el("refresh").disabled = !accepted || scanning || operating || closing || locked;
        el("exit").disabled = operating || closing;
        el("restore-action").disabled = scanning || locked || operating || closing;
        el("uninstall-action").disabled = scanning || locked || operating || closing;
        el("update-action").disabled = scanning || locked || operating || closing || !selected || !selected.updateAvailable;
        if (dialogMode === "restart") el("action").disabled = scanning || locked || operating || closing;
        var nodes = el("tabs").getElementsByTagName("button"), i;
        for (i = 0; i < nodes.length; i++) nodes[i].disabled = scanning || operating || closing;
        nodes = el("cards").getElementsByTagName("button");
        for (i = 0; i < nodes.length; i++) nodes[i].disabled = scanning || operating || closing;
    }
    function updateCard(item) {
        if (!item.button) return;
        item.dot.className = "dot " + item.state;
        item.statusNode.textContent = itemLabel(item);
        item.button.setAttribute("aria-label", item.name + ": " + itemLabel(item));
    }
    function groups() {
        var found = [], i;
        for (i = 0; i < tweaks.length; i++) if (found.indexOf(tweaks[i].group) === -1) found.push(tweaks[i].group);
        return found.sort();
    }
    function groupName(group) { return group.replace(/(^|-)([a-z])/g,function(match,separator,letter){return (separator?" ":"")+letter.toUpperCase();}); }
    function activeTabIndex() {
        var all = groups();
        return all.indexOf(selectedGroup);
    }
    function activeTabButton() {
        var tabs = el("tabs").getElementsByTagName("button");
        var idx = activeTabIndex();
        return idx >= 0 && idx < tabs.length ? tabs[idx] : (tabs[0] || null);
    }
    function activateTab(index) {
        var tabs = el("tabs").getElementsByTagName("button"), all = groups();
        if (index < 0 || index >= all.length) return;
        selectedGroup = all[index];
        for (var k = 0; k < tabs.length; k++) {
            tabs[k].className = k === index ? "tab selected" : "tab";
            tabs[k].setAttribute("aria-selected", k === index ? "true" : "false");
        }
        renderCards();
        if (index < tabs.length) tabs[index].focus();
    }
    function renderTabs() {
        var node = el("tabs"), all = groups(); clear(node);
        if (all.indexOf(selectedGroup) === -1) selectedGroup = all[0] || "";
        for (var i = 0; i < all.length; i++) (function (group, tabIdx) {
            var count = 0;
            for (var j = 0; j < tweaks.length; j++) if (tweaks[j].group === group) count++;
            var button = document.createElement("button");
            button.className = "tab" + (group === selectedGroup ? " selected" : "");
            button.textContent = groupName(group) + " (" + count + ")";
            button.setAttribute("role", "tab"); button.setAttribute("aria-selected", group === selectedGroup ? "true" : "false");
            button.onclick = function () {
                activateTab(tabIdx);
            };
            node.appendChild(button);
        }(all[i], i));
        controls();
    }
    function selectCard(button,index) {
        var markers=el("list-position").children,area=el("content"),i;
        var active=markers.length===1?100:Math.max(25,150/markers.length),grey=markers.length>1?(100-active)/(markers.length-1):0,gap=Math.min(1.2,20/Math.max(1,markers.length));
        for(i=0;i<markers.length;i++){
            markers[i].className="list-segment"+(i===index?" active":"");
            markers[i].style.top=(i<=index?i*grey:active+(i-1)*grey)+"%";
            markers[i].style.height=((i===index?active:grey)-gap)+"%";
        }
        if(button.offsetTop<area.scrollTop)area.scrollTop=button.offsetTop;
        else if(button.offsetTop+button.offsetHeight>area.scrollTop+area.clientHeight)area.scrollTop=button.offsetTop+button.offsetHeight-area.clientHeight;
    }
    function renderCards() {
        var node = el("cards"),indicator=el("list-position"),position=0; clear(node);clear(indicator);
        show("empty", !tweaks.length);
        text("empty", "No tweaks found in the tweaks folder.");
        for (var i = 0; i < tweaks.length; i++) {
            var item = tweaks[i]; item.button = null;
            if (item.group !== selectedGroup) continue;
            var button = document.createElement("button"), dot = document.createElement("i"), name = document.createElement("span"), state = document.createElement("span");
            button.className = "tweak"; button.id = "tweak-" + item.id;
            name.className = "tweak-name"; name.textContent = item.name;
            state.className = "tweak-status";
            button.appendChild(dot); button.appendChild(name); button.appendChild(state);
            (function (tweak,card,index) {
                card.onfocus=function(){selectCard(card,index);};
                card.onclick=function(){selectCard(card,index);openDetails(tweak);};
            }(item,button,position));
            var marker=document.createElement("span");marker.className="list-segment"+(position===0?" active":"");
            indicator.appendChild(marker);position++;
            item.button = button; item.dot = dot; item.statusNode = state;
            node.appendChild(button); updateCard(item);
        }
        if(node.firstChild)selectCard(node.firstChild,0);
        el("content").scrollTop = 0; controls();
    }
    function settingDefinitions(raw) {
        var names=raw.settings ? raw.settings.split(" ") : [], defs=[], known={}, assets={}, key, parts, i, d, n;
        function integer(v) {return /^(0|[1-9][0-9]*)$/.test(v || "") && String(v).length<=10 && Number(v)<=2147483647;}
        if(names.length>16)throw new Error("Too many settings.");
        for(i=0;i<names.length;i++) {
            key=names[i]; if(!/^[a-z][a-z0-9_]{0,31}$/.test(key) || known["$"+key])throw new Error("Invalid settings list.");
            d={key:key};known["$"+key]=d;defs.push(d);
        }
        for(key in raw)if(Object.prototype.hasOwnProperty.call(raw,key) && key.indexOf("setting.")===0) {
            parts=key.split(".");d=known["$"+parts[1]];
            if(parts.length!==3 || !d || "type label default min max step unit help options labels parent parent_options when asset asset_source asset_when".split(" ").indexOf(parts[2])===-1 || unescape(encodeURIComponent(raw[key])).length>(parts[2]==="options" || parts[2]==="labels" || parts[2]==="parent_options"?4096:256))throw new Error("Invalid setting field: "+key);
            d[parts[2]]=raw[key];
        }
        for(i=0;i<defs.length;i++) {
            d=defs[i]; if(["number","boolean","choice"].indexOf(d.type)===-1 || !d.label || d.default===undefined)throw new Error("Incomplete setting: "+d.key);
            if(d.type==="number") {
                if(!integer(d.min) || !integer(d.max) || !integer(d.step) || Number(d.step)===0 || Number(d.min)>Number(d.max))throw new Error("Invalid numeric bounds.");
            } else if(d.min!==undefined || d.max!==undefined || d.step!==undefined || d.unit!==undefined)throw new Error("Unexpected numeric fields.");
            if(d.type==="choice") {
                d.choices=(d.options || "").split(" ");known={};
                if(d.choices.length>64)throw new Error("Too many choices.");
                for(n=0;n<d.choices.length;n++) {
                    key=d.choices[n];if(!/^[a-z0-9][a-z0-9_-]{0,31}$/.test(key) || known["$"+key])throw new Error("Invalid choices.");known["$"+key]=true;
                }
                if(d.labels!==undefined) {
                    d.choiceLabels=d.labels.split("|");
                    if(d.choiceLabels.length!==d.choices.length || d.choiceLabels.indexOf("")!==-1)throw new Error("Invalid choice labels.");
                }
                if(d.parent!==undefined || d.parent_options!==undefined) {
                    for(n=0,key=null;n<i;n++)if(defs[n].key===d.parent)key=defs[n];
                    d.parentOptions=(d.parent_options || "").split(" ");
                    if(!key || key.type!=="choice" || key.parent!==undefined || d.parentOptions.length!==d.choices.length || d.parentOptions.indexOf("*")===-1)throw new Error("Invalid parent options.");
                    for(n=0;n<d.parentOptions.length;n++)if(d.parentOptions[n]!=="*" && !settingValid(key,d.parentOptions[n]))throw new Error("Invalid parent options.");
                }
            } else if(d.options!==undefined || d.labels!==undefined || d.parent!==undefined || d.parent_options!==undefined)throw new Error("Unexpected options.");
            if(d.when!==undefined) {
                parts=d.when.split(":");
                for(n=0,key=null;n<i;n++)if(defs[n].key===parts[0])key=defs[n];
                d.whenOptions=parts[1]?parts[1].split(","):[];
                if(parts.length!==2 || !key || key.type!=="choice")throw new Error("Invalid condition.");
                for(n=0;n<d.whenOptions.length;n++)if(!settingValid(key,d.whenOptions[n]))throw new Error("Invalid condition.");
                d.whenSetting=key;
            }
            if(d.asset!==undefined || d.asset_source!==undefined || d.asset_when!==undefined) {
                if(d.type!=="choice" || !/^[A-Za-z0-9][A-Za-z0-9_.-]*\.(conf|key)$/.test(d.asset || "") ||
                    !/^[A-Za-z0-9][A-Za-z0-9_.-]*\.(conf|key)$/.test(d.asset_source || "") ||
                    d.asset_when===undefined || !settingValid(d,d.asset_when) || assets["$"+d.asset])throw new Error("Invalid conditional asset: "+d.key);
                assets["$"+d.asset]=true;
            }
            if(!settingValid(d,d.default))throw new Error("Invalid default: "+d.key);
        }
        return defs;
    }
    function settingValid(d,value) {
        if(d.type==="boolean")return value==="true" || value==="false";
        if(d.type==="choice")return d.choices.indexOf(value)!==-1;
        var n=Number(value);
        return /^(0|[1-9][0-9]*)$/.test(value) && String(value).length<=10 && n<=2147483647 && n>=Number(d.min) && n<=Number(d.max) && (n-Number(d.min))%Number(d.step)===0;
    }
    function settingApplies(item,d) {
        if(!d.whenSetting)return true;
        var value=settingApplies(item,d.whenSetting)?item.settingValues[d.whenSetting.key]:d.whenSetting["default"];
        return d.whenOptions.indexOf(value)!==-1;
    }
    function settingChoices(item,d) {
        var list=[],n;
        if(d.parent===undefined)return d.choices;
        for(n=0;n<d.choices.length;n++)if(d.parentOptions[n]==="*" || d.parentOptions[n]===item.settingValues[d.parent])list.push(d.choices[n]);
        return list;
    }
    function resetHiddenChoices(item) {
        var defs=item.settingDefs,i,d;
        for(i=0;i<defs.length;i++) {
            d=defs[i];
            if(d.type==="choice" && settingChoices(item,d).indexOf(item.settingValues[d.key])===-1)item.settingValues[d.key]=d.choices[d.parentOptions.indexOf("*")];
        }
    }
    function settingArguments(item) {
        var args=[],defs=item.settingDefs||[],values=item.settingValues||{},i;
        for(i=0;i<defs.length;i++) {
            if(!settingApplies(item,defs[i]))continue;
            if(!settingValid(defs[i],values[defs[i].key]))throw new Error("Invalid setting: "+defs[i].label);
            args.push(defs[i].key+"="+values[defs[i].key]);
        }
        return args;
    }
    function settingDisplay(d,value) {
        if(d.type==="boolean")return value==="true"?"On":"Off";
        if(d.type==="choice")return d.choiceLabels?d.choiceLabels[d.choices.indexOf(value)]:value.charAt(0).toUpperCase()+value.substring(1);
        return value;
    }
    function closeChoice(restore) {
        var old=choicePicker;
        if(!old)return;
        choicePicker=null;
        if(old.root.parentNode)old.root.parentNode.removeChild(old.root);
        if(restore && old.view===detailView && selected===old.item && dialogMode==="details")old.trigger.focus();
    }
    function openChoice(item,d,trigger,save) {
        if(operating || closing || dialogMode!=="details" || selected!==item || item.settingsSaved)return;
        closeChoice(false);
        var root=document.createElement("div"),title=document.createElement("h2"),list=document.createElement("div"),cancel=document.createElement("button"),choices=settingChoices(item,d),n;
        var state={root:root,list:list,buttons:[],index:choices.indexOf(item.settingValues[d.key]),view:detailView,item:item,trigger:trigger};
        root.id="choice-picker";root.className="choice-picker";root.setAttribute("role","dialog");root.setAttribute("aria-modal","true");root.setAttribute("aria-label",d.label);
        title.textContent=d.label;root.appendChild(title);list.className="choice-list";list.setAttribute("role","listbox");root.appendChild(list);
        choicePicker=state;
        function focus(index) {
            state.index=index;
            if(index<choices.length)list.scrollTop=Math.max(0,(index-4)*52);
        }
        for(n=0;n<choices.length;n++)(function(index){
            var b=document.createElement("button"),current=choices[index]===item.settingValues[d.key];
            b.id="choice-option-"+index;b.className="choice-option"+(current?" selected":"");b.textContent=settingDisplay(d,choices[index])+(current?" (selected)":"");
            b.setAttribute("role","option");b.setAttribute("aria-selected",current?"true":"false");
            b.onfocus=function(){focus(index);};
            b.onclick=function(){
                if(choicePicker!==state || state.view!==detailView || selected!==item || dialogMode!=="details" || operating || closing || item.settingsSaved)return;
                save(choices[index]);trigger.textContent=settingDisplay(d,item.settingValues[d.key]);closeChoice(true);
            };
            state.buttons.push(b);list.appendChild(b);
        }(n));
        cancel.id="choice-cancel";cancel.textContent="Cancel";cancel.onfocus=function(){state.index=choices.length;};cancel.onclick=function(){if(choicePicker===state)closeChoice(true);};state.buttons.push(cancel);root.appendChild(cancel);
        el("dialog").appendChild(root);state.index=Math.max(0,state.index);focus(state.index);state.buttons[state.index].focus();
    }
    function choiceKey(event,key) {
        var state=choicePicker,delta;
        if(!state)return false;
        if(key===27){closeChoice(true);}
        else if(key===37 || key===38 || key===39 || key===40 || key===77 || key===78 || key===9){
            delta=(key===37 || key===38 || key===78 || (key===9 && event.shiftKey))?-1:1;
            state.index=(state.index+delta+state.buttons.length)%state.buttons.length;
            if(state.index<state.buttons.length-1)state.list.scrollTop=Math.max(0,(state.index-4)*52);
            state.buttons[state.index].focus();
        } else if(key===13 || key===32){state.buttons[state.index].onclick();}
        else return false;
        if(event.preventDefault)event.preventDefault();event.returnValue=false;return true;
    }
    function docInlineBoundary(ch) {
        return !ch || !/[a-zA-Z0-9_]/.test(ch);
    }
    function appendDocInline(parent, value) {
        var s=String(value||""), i=0, buf="", added=false, ch, end, closeB, closeP, inner, node;
        function flush() {
            if(buf){parent.appendChild(document.createTextNode(buf));buf="";added=true;}
        }
        while(i<s.length) {
            ch=s.charAt(i);
            if(ch==="!" && s.charAt(i+1)==="[") {
                closeB=s.indexOf("]",i+2);
                if(closeB>i+1 && s.charAt(closeB+1)==="(") {
                    closeP=s.indexOf(")",closeB+2);
                    if(closeP>closeB+1) {i=closeP+1;continue;}
                }
            }
            if(ch==="[") {
                closeB=s.indexOf("]",i+1);
                if(closeB>i && s.charAt(closeB+1)==="(") {
                    closeP=s.indexOf(")",closeB+2);
                    if(closeP>closeB+1) {
                        flush();
                        node=document.createElement("span");node.className="doc-link";
                        if(appendDocInline(node,s.substring(i+1,closeB))){parent.appendChild(node);added=true;}
                        i=closeP+1;continue;
                    }
                }
            }
            if(ch==="`") {
                end=s.indexOf("`",i+1);
                if(end>i+1) {
                    flush();
                    node=document.createElement("code");node.className="doc-code";
                    node.appendChild(document.createTextNode(s.substring(i+1,end)));
                    parent.appendChild(node);added=true;
                    i=end+1;continue;
                }
            }
            if(ch==="<" && s.substring(i,i+3).toLowerCase()==="<u>") {
                end=s.toLowerCase().indexOf("</u>",i+3);
                if(end>=i+3) {
                    flush();
                    node=document.createElement("span");node.className="doc-underline";
                    if(appendDocInline(node,s.substring(i+3,end))){parent.appendChild(node);added=true;}
                    i=end+4;continue;
                }
            }
            if(ch==="*" && s.charAt(i+1)==="*") {
                end=s.indexOf("**",i+2);
                if(end>i+2 && s.charAt(i+2)!==" " && s.charAt(end-1)!==" ") {
                    flush();
                    node=document.createElement("strong");
                    if(appendDocInline(node,s.substring(i+2,end))){parent.appendChild(node);added=true;}
                    i=end+2;continue;
                }
            }
            if(ch==="_" && s.charAt(i+1)==="_" && docInlineBoundary(s.charAt(i-1))) {
                end=s.indexOf("__",i+2);
                if(end>i+2 && s.charAt(i+2)!==" " && s.charAt(end-1)!==" " && docInlineBoundary(s.charAt(end+2))) {
                    flush();
                    node=document.createElement("strong");
                    if(appendDocInline(node,s.substring(i+2,end))){parent.appendChild(node);added=true;}
                    i=end+2;continue;
                }
            }
            if(ch==="*" && s.charAt(i+1)!==" " && s.charAt(i+1)!=="*") {
                end=s.indexOf("*",i+1);
                if(end>i+1 && s.charAt(end-1)!==" " && s.charAt(end+1)!=="*") {
                    flush();
                    node=document.createElement("em");
                    if(appendDocInline(node,s.substring(i+1,end))){parent.appendChild(node);added=true;}
                    i=end+1;continue;
                }
            }
            if(ch==="_" && docInlineBoundary(s.charAt(i-1)) && s.charAt(i+1)!==" " && s.charAt(i+1)!="_") {
                end=s.indexOf("_",i+1);
                while(end>i+1 && (!docInlineBoundary(s.charAt(end+1)) || s.charAt(end-1)===" ")) {
                    end=s.indexOf("_",end+1);
                }
                if(end>i+1) {
                    flush();
                    node=document.createElement("em");
                    if(appendDocInline(node,s.substring(i+1,end))){parent.appendChild(node);added=true;}
                    i=end+1;continue;
                }
            }
            buf+=ch;i++;
        }
        flush();
        return added;
    }
    function docSplitTableRow(line) {
        var s=trim(line), parts, i, cells=[];
        if(s.charAt(0)==="|")s=s.substring(1);
        if(s.length && s.charAt(s.length-1)==="|")s=s.substring(0,s.length-1);
        parts=s.split("|");
        for(i=0;i<parts.length;i++)cells.push(trim(parts[i]));
        return cells;
    }
    function docIsTableSep(line) {
        return /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?$/.test(trim(line));
    }
    function renderDocMarkdown(container, raw) {
        var lines=String(raw||"").replace(/\r\n?/g,"\n").split("\n"), i=0, line, trimmed, m, para, node, listEl, listOrdered, subLi, lastLi, qLines, qAlert, codeLines, table, thead, tbody, tr, cells, c, j;
        clear(container);
        while(i<lines.length) {
            line=lines[i];trimmed=trim(line);
            if(!trimmed){i++;continue;}
            if(/^<!--.*-->$/.test(trimmed)){i++;continue;}
            if(/^```/.test(trimmed)) {
                codeLines=[];i++;
                while(i<lines.length && !/^```/.test(trim(lines[i]))){codeLines.push(lines[i]);i++;}
                if(i<lines.length)i++;
                node=document.createElement("pre");node.className="doc-pre";
                node.appendChild(document.createTextNode(codeLines.join("\n")));
                container.appendChild(node);continue;
            }
            if((m=trimmed.match(/^(#{1,6})\s+(.+)$/))) {
                node=document.createElement("div");
                node.className="doc-h"+Math.min(4,m[1].length);
                if(appendDocInline(node,m[2]))container.appendChild(node);
                i++;continue;
            }
            if(/^([-*_])(\s*\1){2,}$/.test(trimmed)) {
                node=document.createElement("div");node.className="doc-hr";
                container.appendChild(node);i++;continue;
            }
            if(/^>/.test(trimmed)) {
                qLines=[];qAlert="";
                while(i<lines.length && /^>/.test(trim(lines[i]))) {
                    var qText=trim(lines[i]).replace(/^>\s?/,"");
                    if(!qLines.length && !qAlert && (m=qText.match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(.*)$/i))) {
                        qAlert=m[1].charAt(0).toUpperCase()+m[1].substring(1).toLowerCase()+": ";
                        if(m[2])qLines.push(m[2]);
                    } else if(qText) qLines.push(qText);
                    i++;
                }
                node=document.createElement("div");node.className="doc-quote";
                if(qAlert){var alertStrong=document.createElement("strong");alertStrong.appendChild(document.createTextNode(qAlert));node.appendChild(alertStrong);}
                if(appendDocInline(node,qLines.join(" ")) || qAlert)container.appendChild(node);
                continue;
            }
            if(trimmed.indexOf("|")>=0 && i+1<lines.length && docIsTableSep(lines[i+1])) {
                table=document.createElement("table");table.className="doc-table";
                thead=document.createElement("thead");tr=document.createElement("tr");
                cells=docSplitTableRow(line);
                for(c=0;c<cells.length;c++){var th=document.createElement("th");appendDocInline(th,cells[c]);tr.appendChild(th);}
                thead.appendChild(tr);table.appendChild(thead);
                tbody=document.createElement("tbody");i+=2;
                while(i<lines.length && trim(lines[i]).indexOf("|")>=0) {
                    tr=document.createElement("tr");cells=docSplitTableRow(lines[i]);
                    for(c=0;c<cells.length;c++){var td=document.createElement("td");appendDocInline(td,cells[c]);tr.appendChild(td);}
                    tbody.appendChild(tr);i++;
                }
                table.appendChild(tbody);container.appendChild(table);continue;
            }
            if(/^\s*([-*+]|\d+\.)\s+/.test(line)) {
                listOrdered=/^\s*\d+\.\s+/.test(line);
                listEl=document.createElement(listOrdered?"ol":"ul");listEl.className="doc-list";lastLi=null;
                while(i<lines.length) {
                    var lLine=lines[i], lTrim=trim(lLine);
                    if(!lTrim)break;
                    if((m=lLine.match(/^(\s*)([-*+]|\d+\.)\s+(.+)$/))) {
                        var itemOrdered=/^\d+\./.test(m[2]);
                        if(!m[1] && itemOrdered!==listOrdered)break;
                        subLi=document.createElement("li");
                        if(m[1].length>=2)subLi.className="doc-li-sub";
                        if(appendDocInline(subLi,m[3])){listEl.appendChild(subLi);lastLi=subLi;}
                        i++;
                    } else if(/^\s{2,}\S/.test(lLine) && lastLi) {
                        lastLi.appendChild(document.createTextNode(" "));
                        appendDocInline(lastLi,lTrim);
                        i++;
                    } else break;
                }
                if(listEl.children.length)container.appendChild(listEl);
                continue;
            }
            para=[];
            while(i<lines.length) {
                var pLine=lines[i], pTrim=trim(pLine);
                if(!pTrim || /^(#{1,6}\s|```|>|[-*+]\s|\d+\.\s)/.test(pTrim) || /^([-*_])(\s*\1){2,}$/.test(pTrim) || /^<!--.*-->$/.test(pTrim))break;
                if(pTrim.indexOf("|")>=0 && i+1<lines.length && docIsTableSep(lines[i+1]))break;
                para.push(pTrim);i++;
            }
            if(para.length) {
                node=document.createElement("p");node.className="doc-p";
                if(appendDocInline(node,para.join(" ")))container.appendChild(node);
            }
        }
        if(!container.children.length) {
            node=document.createElement("p");node.className="doc-p";
            node.appendChild(document.createTextNode("No documentation content available."));
            container.appendChild(node);
        }
    }
    function updateScrollbar(body, track, thumb, baseClass) {
        if(!body || !track || !thumb)return;
        var total=body.scrollHeight||0, visible=body.clientHeight||0;
        if(!total || !visible || total<=visible){track.className=baseClass+" hidden";return;}
        track.className=baseClass;
        var thumbPct=Math.max(12,Math.min(100,(visible/total)*100));
        var maxScroll=total-visible;
        var topPct=maxScroll>0?(body.scrollTop/maxScroll)*(100-thumbPct):0;
        thumb.style.top=topPct.toFixed(2)+"%";
        thumb.style.height=thumbPct.toFixed(2)+"%";
    }
    function updateDocScrollbar(state) {
        if(!state)return;
        updateScrollbar(state.body,state.track,state.thumb,"doc-modal-position");
    }
    function hasDialogScrollbar(mode) {
        return mode==="details" || mode==="confirm" || mode==="restore-confirm" || mode==="system-check";
    }
    function updateDialogScrollbar() {
        var track=el("dialog-position");
        if(!track)return;
        if(!hasDialogScrollbar(dialogMode)){track.className="dialog-position hidden";return;}
        updateScrollbar(el("dialog-body"),track,el("dialog-thumb"),"dialog-position");
    }
    function bindScrollbar(body, onUpdate, guardFn) {
        if(!body)return;
        body.onscroll=function(){onUpdate();};
        body.onmousewheel=function(e){
            if(guardFn && !guardFn())return;
            e=e||window.event;
            var delta=e.wheelDelta?-e.wheelDelta:(e.detail?e.detail*40:0);
            if(delta){
                body.scrollTop=Math.max(0,body.scrollTop+(delta>0?70:-70));
                onUpdate();
                if(e.preventDefault)e.preventDefault();e.returnValue=false;
            }
        };
    }
    function closeDocModal(restore) {
        var old=docModal;
        if(!old)return;
        docModal=null;
        if(old.root.parentNode)old.root.parentNode.removeChild(old.root);
        if(restore && old.view===detailView && selected===old.item && dialogMode==="details" && el("doc-action").className.indexOf("hidden")===-1)el("doc-action").focus();
    }
    function openDocModal(item) {
        if(detailBusy() || operating || closing || dialogMode!=="details" || selected!==item)return;
        closeChoice(false);closeDocModal(false);
        var root=document.createElement("div"), header=document.createElement("div"), title=document.createElement("div"), closeBtn=document.createElement("button"), body=document.createElement("div"), track=document.createElement("div"), thumb=document.createElement("span");
        var state={root:root,body:body,closeBtn:closeBtn,track:track,thumb:thumb,view:detailView,item:item};
        root.id="doc-modal";root.className="doc-modal";root.setAttribute("role","dialog");root.setAttribute("aria-modal","true");root.setAttribute("aria-labelledby","doc-modal-title");
        header.id="doc-modal-header";header.className="doc-modal-header";
        title.id="doc-modal-title";title.className="doc-modal-title";title.textContent=item.name;
        closeBtn.id="doc-modal-close";closeBtn.className="doc-modal-close primary";closeBtn.textContent="Close";
        closeBtn.onclick=function(){if(docModal===state)closeDocModal(true);};
        header.appendChild(title);header.appendChild(closeBtn);
        body.id="doc-modal-body";body.className="doc-modal-body";
        track.id="doc-modal-position";track.className="doc-modal-position hidden";
        thumb.id="doc-modal-thumb";thumb.className="list-segment active";
        track.appendChild(thumb);
        bindScrollbar(body,function(){updateDocScrollbar(state);});
        root.appendChild(header);root.appendChild(body);root.appendChild(track);
        docModal=state;
        el("dialog").appendChild(root);
        closeBtn.focus();
        if(typeof item.readmeText==="string"){renderDocMarkdown(body,item.readmeText);updateDocScrollbar(state);return;}
        body.textContent="Loading documentation...";
        call(["readme",item.id],function(error,result){
            if(docModal!==state || state.view!==detailView || selected!==item || dialogMode!=="details" || closing)return;
            if(error || resultError(result)) {
                body.textContent="Could not load documentation: "+String(error || resultError(result));
                updateDocScrollbar(state);
                return;
            }
            item.readmeText=result && typeof result.stdout==="string" ? result.stdout : "";
            renderDocMarkdown(body,item.readmeText);
            if(result && result.stdoutTruncated) {
                var note=document.createElement("p");note.className="doc-p";
                note.appendChild(document.createTextNode("Note: Documentation output exceeded 64 KB and was truncated."));
                body.appendChild(note);
            }
            updateDocScrollbar(state);
        });
    }
    function docKey(event, key) {
        var state=docModal;
        if(!state)return false;
        if(key===27){closeDocModal(true);}
        else if(key===77 || key===40){state.body.scrollTop+=70;updateDocScrollbar(state);state.closeBtn.focus();}
        else if(key===78 || key===38){state.body.scrollTop=Math.max(0,state.body.scrollTop-70);updateDocScrollbar(state);state.closeBtn.focus();}
        else if(key===37 || key===39 || key===9){state.closeBtn.focus();}
        else if(key===13 || key===32){state.closeBtn.onclick();}
        else return false;
        if(event.preventDefault)event.preventDefault();event.returnValue=false;return true;
    }
    function renderSettings(item) {
        closeChoice(false);
        var area=el("dialog-settings"),defs=item.settingDefs||[],readOnly=item.settingsSaved,choiceUpdates=[],i;
        clear(area);
        if(!defs.length && (!item.settingWarnings || !item.settingWarnings.length))return;
        var heading=document.createElement("div");heading.className="settings-heading";heading.textContent=readOnly?"INSTALLED SETTINGS":"SETTINGS";area.appendChild(heading);
        if(item.settingWarnings && item.settingWarnings.length) {
            for(var w=0;w<item.settingWarnings.length;w++) {
                var warn=document.createElement("div");warn.className="dialog-message dialog-message-warning";
                warn.textContent="Note: "+item.settingWarnings[w];area.appendChild(warn);
            }
        }
        for(i=0;i<defs.length;i++)(function(d) {
            var row=document.createElement("div"),label=document.createElement("div"),controls=document.createElement("div"),value=document.createElement("span");
            function updateRow(){row.className="setting-row"+(settingApplies(item,d)?"":" hidden");}
            updateRow();choiceUpdates.push(updateRow);label.className="setting-label";label.textContent=d.label;row.appendChild(label);
            if(d.help){var help=document.createElement("div");help.className="setting-help";help.textContent=d.help;row.appendChild(help);}
            controls.className="setting-controls";row.appendChild(controls);area.appendChild(row);
            function button(suffix,title,handler) {
                var b=document.createElement("button");b.id="setting-"+d.key+"-"+suffix;b.textContent=title;b.setAttribute("aria-label",d.label+": "+title);b.onclick=handler;controls.appendChild(b);return b;
            }
            function save(v) {
                item.settingValues[d.key]=v;item.settingDraft[d.key]=v;
                resetHiddenChoices(item);
                for(var u=0;u<choiceUpdates.length;u++)choiceUpdates[u]();
            }
            if(readOnly){row.tabIndex=0;row.onfocus=function(){revealSection(row);};value.textContent=settingDisplay(d,item.settingValues[d.key])+(d.unit?" "+d.unit:"");controls.appendChild(value);return;}
            if(d.type==="number") {
                var minus=button("minus","-",function(){save(String(Number(item.settingValues[d.key])-Number(d.step)));update();});
                value.className="setting-value";controls.appendChild(value);
                var plus=button("plus","+",function(){save(String(Number(item.settingValues[d.key])+Number(d.step)));update();});
                var update=function(){value.textContent=item.settingValues[d.key]+(d.unit?" "+d.unit:"");minus.disabled=Number(item.settingValues[d.key])-Number(d.step)<Number(d.min);plus.disabled=Number(item.settingValues[d.key])+Number(d.step)>Number(d.max);};
                update();
            } else if(d.type==="boolean") {
                var toggle=button("toggle","",function(){save(item.settingValues[d.key]==="true"?"false":"true");updateToggle();});
                var updateToggle=function(){var on=item.settingValues[d.key]==="true";toggle.textContent=on?"On":"Off";toggle.className="setting-toggle"+(on?" on":"");toggle.setAttribute("aria-checked",on?"true":"false");};
                toggle.setAttribute("role","switch");updateToggle();
            } else {
                var choice=button("choice",settingDisplay(d,item.settingValues[d.key]),function(){var choices=settingChoices(item,d);if(choices.length>=3){openChoice(item,d,choice,save);return;}save(choices[(choices.indexOf(item.settingValues[d.key])+1)%choices.length]);});
                choiceUpdates.push(function(){choice.textContent=settingDisplay(d,item.settingValues[d.key]);});
            }
        }(defs[i]));
        if(readOnly){var note=document.createElement("div");note.className="setting-help";note.textContent="To change settings, uninstall this version first, then install again.";area.appendChild(note);}
    }
    function loadSettings(item,view) {
        item.settingDefs=item.manifest.settingDefs||[];item.settingValues={};item.settingDraft=item.settingDraft||{};item.settingsSaved=false;
        if(!item.settingDefs.length && item.state!=="installed") {item.settingsReady=true;return;}
        item.settingsReady=!item.settingDefs.length;
        if(!item.settingsReady)el("action").disabled=true;
        call(["settings-info",item.id],function(error,result) {
            if(view!==detailView || dialogMode!=="details" || selected!==item || operating || closing)return;
            try {
                var problem=error||resultError(result);if(problem)throw new Error(String(problem));
                if(result.stdoutTruncated || result.stderrTruncated)throw new Error("Settings response was truncated.");
                var raw={},lines=result.stdout.split("\n"),i,at,k;
                for(i=0;i<lines.length;i++)if(lines[i]) {
                    at=lines[i].indexOf("=");k=lines[i].substring(0,at);
                    if(at<0 || /[\x00-\x1f\x7f]/.test(lines[i]) || Object.prototype.hasOwnProperty.call(raw,k))throw new Error("Invalid settings response.");
                    raw[k]=lines[i].substring(at+1);
                }
                if(raw.settings_saved!=="true" && raw.settings_saved!=="false")throw new Error("Missing settings origin.");
                item.settingsSaved=raw.settings_saved==="true";item.settingDefs=settingDefinitions(raw);
                item.settingWarnings=[];
                for(i=1;Object.prototype.hasOwnProperty.call(raw,"warning."+i);i++)item.settingWarnings.push(raw["warning."+i]);
                for(i=0;i<item.settingDefs.length;i++) {
                    var d=item.settingDefs[i],v=raw["value."+d.key];
                    if(!settingValid(d,v))throw new Error("Invalid saved value: "+d.key);
                    item.settingValues[d.key]=!item.settingsSaved && settingValid(d,item.settingDraft[d.key])?item.settingDraft[d.key]:v;
                }
                resetHiddenChoices(item);
                item.settingsReady=true;renderSettings(item);
                el("action").disabled=scanning||locked||item.invalid||item.settingsSaved&&item.state!=="installed"||item.compatibilityPending||item.compatibilityBlocked||item.installNeedsRestore||item.systemBlocked;
            } catch(e){item.settingsReady=false;el("action").disabled=true;text("dialog-description",item.manifest.description+"\n\nSettings unavailable: "+String(e));}
        });
    }
    function parseManifest(id, raw) {
        var m = {}, lines = raw.split("\n"), fields = "contract_version id name description version type group firmware entrypoint actions target oem_backup_md5 lock_group status_scope reboot_required requires conflicts progress confirmation refresh_all reset_entrypoint settings shim_service shim_asset shim_path shim_extra_targets shim_checks components contributors payload_dir gui_api gui_menu_path gui_label gui_entrypoint gui_resident gui_service gui_translations preflight".split(" ");
        for (var n = 0; n < lines.length; n++) {
            var line = lines[n].replace(/\r$/, "");
            if (/[\x00-\x1f\x7f]/.test(line)) throw new Error("Manifest contains control characters.");
            if (!trim(line) || line.charAt(0) === "#") continue;
            var at = line.indexOf("="), key = line.substring(0, at);
            if (at < 0 || (fields.indexOf(key) === -1 && key.indexOf("setting.")!==0 && key.indexOf("config.")!==0)) throw new Error("Invalid manifest field.");
            if (Object.prototype.hasOwnProperty.call(m,key)) throw new Error("Duplicate manifest field: " + key);
            m[key] = line.substring(at + 1);
        }
        var required = "contract_version id name description version type group firmware entrypoint actions status_scope reboot_required requires conflicts".split(" ");
        for (var r = 0; r < required.length; r++) if (!Object.prototype.hasOwnProperty.call(m,required[r])) throw new Error("Missing manifest field: " + required[r]);
        var configNames=[],configTargets=[],configPaths=[],configKey,ci,cname,ctype,cpath,csource,cp;
        for(configKey in m)if(m.hasOwnProperty(configKey) && configKey.indexOf("config.")===0) {
            if(String(m[configKey]).length>512)throw new Error("Oversized config field.");
            cp=configKey.split(".");if(cp.length!==3 || ["path","source"].indexOf(cp[2])<0)throw new Error("Invalid config field.");
            if(configNames.indexOf(cp[1])<0)configNames.push(cp[1]);
        }
        if(configNames.length>32)throw new Error("Too many config entries.");
        for(ci=0;ci<configNames.length;ci++) {
            cname=configNames[ci];cpath=m["config."+cname+".path"]||"";csource=(m["config."+cname+".source"]===undefined?"-":m["config."+cname+".source"]);
            if(cpath.indexOf("//")>=0)throw new Error("Invalid config path.");
            ctype=cpath.charAt(cpath.length-1)==="/"?"dir":"file";
            if(ctype==="dir"){cpath=cpath.substring(0,cpath.length-1);if(csource.charAt(csource.length-1)==="/")csource=csource.substring(0,csource.length-1);}
            if(!/^[a-z][a-z0-9_]{0,31}$/.test(cname) || configNames.indexOf(cname)!==ci || ["file","dir"].indexOf(ctype)<0 || m.type==="command" || !/^\/[A-Za-z0-9_.\/-]+$/.test(cpath) || /\/\.\.?($|\/)|\/\/|\/$/.test(cpath))throw new Error("Invalid config declaration.");
            if(csource!=="-" && (!/^assets\/[A-Za-z0-9_.\/-]+$/.test(csource) || /\/\.\.?($|\/)|\/\/|\/$/.test(csource)))throw new Error("Invalid config source.");
            for(cp=0;cp<configTargets.length;cp++)if(cpath===configTargets[cp] || cpath.indexOf(configTargets[cp]+"/")===0 || configTargets[cp].indexOf(cpath+"/")===0)throw new Error("Overlapping config paths.");
            var scope=cpath.match(/\/mzd-tweaks\/(data|gui-data|shims)(?:\/([^/]+))?/);
            if(scope && scope[2]!==m.id)throw new Error("Config overlaps another app namespace.");
            if(/\/mzd-tweaks\/(installed|gui-provider|gui|config-owners)($|\/)|\/mzd-tweaks$/.test(cpath))throw new Error("Config overlaps installer metadata.");
            configTargets.push(cpath);
            configPaths.push(ctype==="dir"?cpath+"/":cpath);
        }
        m.configPaths=configPaths;
        if (m.contract_version !== "1") throw new Error("Unsupported manifest contract version.");
        m.contract_version = 1;
        if (m.type==="gui-extension" || m.gui_api) {
            var menuPath=m.gui_menu_path||"", menuSegments=menuPath?menuPath.split("/"):[];
            if (menuPath.length>240 || menuSegments.length>8) throw new Error("Invalid GUI menu path.");
            for(var mi=0;mi<menuSegments.length;mi++) if (!menuSegments[mi] || menuSegments[mi]==="." || menuSegments[mi]===".." || menuSegments[mi].length>80 || trim(menuSegments[mi])!==menuSegments[mi]) throw new Error("Invalid GUI menu path.");
            if (["games","exit"].indexOf(m.id)!==-1) throw new Error("Reserved GUI extension ID.");
            if (!/^[1-9][0-9]*$/.test(m.gui_api||"") || !m.gui_label || m.gui_label.length>80 ||
                !/^assets\/[A-Za-z0-9_./-]+[.]html$/.test(m.gui_entrypoint||"") || /(^|\/)\.\.?($|\/)/.test(m.gui_entrypoint) ||
                m.reset_entrypoint!=="reset.sh" || m.reboot_required!=="true" || m.status_scope!=="payload" ||
                m.actions!=="install uninstall status") throw new Error("Invalid GUI extension metadata.");
            if (m.type === "gui-extension" && (m.target || m.oem_backup_md5 || m.lock_group || m.components || m.shim_asset)) throw new Error("Invalid GUI extension metadata.");
            ["gui_resident","gui_service","gui_translations"].forEach(function (key) {
                var value = m[key], suffix = key === "gui_service" ? "lua" : "js";
                if (m.hasOwnProperty(key) && !value) throw new Error("GUI capability paths cannot be empty.");
                if (value && (!new RegExp("^assets/[A-Za-z0-9_./-]+[.]" + suffix + "$").test(value) || /(^|\/)\.\.?($|\/)/.test(value))) throw new Error("Invalid GUI capability path.");
            });
            if (m.gui_service && !m.gui_resident) throw new Error("A GUI service requires a resident controller.");
        } else if (Object.prototype.hasOwnProperty.call(m,"gui_translations") || Object.prototype.hasOwnProperty.call(m,"gui_resident") || Object.prototype.hasOwnProperty.call(m,"gui_service") || m.gui_resident || m.gui_service || m.gui_api || m.gui_menu_path || m.gui_label || m.gui_entrypoint) throw new Error("GUI metadata requires gui-extension type or gui_api.");
        if (m.reboot_required !== "true" && m.reboot_required !== "false") throw new Error("Invalid reboot_required value.");
        m.reboot_required = m.reboot_required === "true";
        if (m.progress !== undefined && m.progress !== "true" && m.progress !== "false") throw new Error("Invalid progress value.");
        m.progress = m.progress === "true";
        if (m.refresh_all !== undefined && m.refresh_all !== "true" && m.refresh_all !== "false") throw new Error("Invalid refresh_all value.");
        m.refresh_all = m.refresh_all === "true";
        if (m.preflight !== undefined && m.preflight !== "true" && m.preflight !== "false") throw new Error("Invalid preflight value.");
        m.preflight = m.preflight === "true";
        if (m.reset_entrypoint !== undefined && m.reset_entrypoint !== "" && m.reset_entrypoint !== "reset.sh") throw new Error("Invalid reset entrypoint.");
        var lists = ["firmware","actions","requires","conflicts"];
        for (var l = 0; l < lists.length; l++) m[lists[l]] = trim(m[lists[l]]) ? trim(m[lists[l]]).split(/ +/) : [];
        if (!m || m.contract_version !== 1 || m.id !== id || typeof m.name !== "string" || !trim(m.name) || typeof m.description !== "string" || !Array.isArray(m.actions) || m.entrypoint !== "run.sh") throw new Error("Invalid manifest: expected contract version 1, matching id, name, description, actions and entrypoint run.sh.");
        if (m.group !== undefined && (typeof m.group !== "string" || !trim(m.group))) throw new Error("Invalid manifest group.");
        m.settingDefs=settingDefinitions(m);
        return m;
    }
    function discover() {
        if(closing)return;
        scanning = true; controls(); setLoadProgress("Finding tweaks on USB and storage");
        text("empty", "Reading tweaks from USB and storage...");
        function individual() {
            if(closing){scanning=false;clearLoadProgress();return;}
            call(["list"],function(error,result){
                if(closing){scanning=false;clearLoadProgress();return;}
                var problem=error||resultError(result),ids,index=0,rows=[];
                if(problem || result.stdoutTruncated || result.stderrTruncated){received(problem||"USB list was truncated.",result,false);return;}
                ids=trim(result.stdout)?trim(result.stdout).split(/\r?\n/):[];
                function next() {
                    if(closing){scanning=false;clearLoadProgress();return;}
                    if(index===ids.length){received(null,{started:true,exitCode:0,signal:null,stdout:rows.join("\n")+(rows.length?"\n":""),stderr:""},false);return;}
                    var id=ids[index++];
                    if(!/^[a-zA-Z0-9_-]+$/.test(id)){next();return;}
                    call(["manifest",id],function(error,reply){
                        if(closing){scanning=false;clearLoadProgress();return;}
                        rows.push(JSON.stringify({key:id,exitCode:reply && reply.exitCode===2?2:error||resultError(reply)||reply.stdoutTruncated||reply.stderrTruncated?1:0,
                            stdout:reply?reply.stdout:"",stderr:String(error||resultError(reply)||(reply.stdoutTruncated||reply.stderrTruncated?"Manifest was truncated.":""))}));
                        next();
                    });
                }
                next();
            });
        }
        function received(error,result,canRetry) {
            if(closing){scanning=false;clearLoadProgress();return;}
            var problem=error,rows,ids=[],id,i;
            try {if(!problem)rows=infoRows(result);}catch(e){problem=String(e);}
            if(problem && canRetry){individual();return;}
            if(result && (result.exitCode===2 || result.signal)){locked=true;failedStatusName="USB scan";}
            if(problem){scanning=false;clearLoadProgress();footer("Could not read tweaks");showResult("Cannot read tweaks",String(problem),locked,function(){},"","error");controls();return;}
            tweaks=[];
            for(id in rows)if(Object.prototype.hasOwnProperty.call(rows,id))ids.push(id);
            ids.sort();
            for(i=0;i<ids.length;i++) {
                id=ids[i];var reply=rows[id];
                if(reply.exitCode===2){locked=true;failedStatusName=id;scanning=false;clearLoadProgress();showResult("Cannot read tweak",String(resultError(reply)),true,function(){});controls();return;}
                var item={id:id,name:id,group:"errors",manifest:{actions:[]},state:"error",error:"",invalid:false};
                try {
                    problem=resultError(reply);if(problem)throw new Error(String(problem));
                    item.manifest=parseManifest(id,reply.stdout);item.name=item.manifest.name;
                    item.group=item.manifest.group||"other";item.state="checking";
                }catch(e){item.error=String(e);item.invalid=true;}
                tweaks.push(item);
            }
            tweaks.sort(function(a,b){return a.name.toLowerCase()<b.name.toLowerCase()?-1:a.name.toLowerCase()>b.name.toLowerCase()?1:0;});
            if(closing){scanning=false;clearLoadProgress();return;}
            renderTabs();renderCards();refreshAll();
        }
        call(["manifests"],function(error,result){received(error,result,true);});
    }
    function checkStatus(item, callback) {
        if (item.invalid) { callback(); return; }
        if (!supported(item, "status")) {
            item.state = supported(item,"run") ? "command" : "error";
            item.error = item.state === "error" ? "Manifest has no status action." : "";
            updateCard(item); callback(); return;
        }
        item.state = "checking"; item.error = ""; updateCard(item);
        call(["action",item.id,"status"], function (error, result) {
            var problem = error || resultError(result), state = result ? trim(result.stdout) : "";
            if (!problem && !result.stdoutTruncated && !result.stderrTruncated && result.stdout === state + "\n" &&
                (state === "installed" || state === "uninstalled" || state === "unavailable" || state === "broken")) {
                if ((state === "unavailable" || state === "broken") && !trim(result.stderr)) {
                    item.state = "error"; item.error = "Worker returned " + state + " without a reason.";
                } else { item.state = state; item.error = trim(result.stderr); }
            }
            else { item.state = "error"; item.error = String(problem || "Unexpected status response: " + state); }
            if (result && (result.exitCode === 2 || result.signal)) {locked = true;failedStatusName = item.name;}
            updateCard(item); callback();
        });
    }
    function refreshAll() {
        if(closing){scanning=false;clearLoadProgress();return;}
        scanning = true; controls();
        var ids = [], wanted = {}, items = [], i;
        for (i = 0; i < tweaks.length; i++) {
            var item = tweaks[i];
            if (item.invalid) continue;
            if (!supported(item,"status")) {
                item.state = supported(item,"run") ? "command" : "error";
                item.error = item.state === "error" ? "Manifest has no status action." : "";
                updateCard(item); continue;
            }
            ids.push(item.id); wanted["$" + item.id] = true; items.push(item);
            item.state = "checking"; item.error = ""; updateCard(item);
        }
        function done(problem) {
            scanning = false; clearLoadProgress(); controls();
            footer(locked ? "Status failed: " + failedStatusName + ". Do NOT reboot." : problem ? "Could not read installation states" : "");
            if (closing) return;
            if (dialogMode === "details") openDetails(selected);
            else if (!dialogMode && !showSystemCheck() && el("cards").firstChild) el("cards").firstChild.focus();
        }
        // The read-only system check runs after every scan, so a recovery tool
        // lifts the install block on the next refresh.
        function finish(problem) {
            if (closing || locked) {done(problem);return;}
            setLoadProgress("Checking the system");
            call(["system-check"],function (error,result) {systemCheck=error?null:parseSystemCheck(result);renderSystemInfo();done(problem);});
        }
        if (!ids.length) { finish(null); return; }
        setLoadProgress("Reading installed tweaks");
        call(["statuses",ids.join(" ")],function (error,result) {
            if (closing) {scanning=false;clearLoadProgress();return;}
            var problem = error || resultError(result), rows = {}, j;
            if (result && (result.exitCode === 2 || result.signal)) {locked=true;failedStatusName="status scan";}
            try {
                if (problem) throw new Error(String(problem));
                if (result.stdoutTruncated || result.stderrTruncated || result.stdout.charAt(result.stdout.length-1) !== "\n") throw new Error("Incomplete status response.");
                var lines = result.stdout.slice(0,-1).split("\n");
                if (lines.length !== ids.length) throw new Error("Missing status entries.");
                for (j = 0; j < lines.length; j++) {
                    var fields = lines[j].split("\t"), key = "$" + fields[0];
                    if (fields.length !== 3 || !wanted[key] || rows[key] || !/^(installed|uninstalled|unavailable|broken|error)$/.test(fields[1])) throw new Error("Invalid status entry.");
                    if (/^(unavailable|broken|error)$/.test(fields[1]) && !trim(fields[2])) throw new Error("Status entry without a reason.");
                    rows[key] = {state:fields[1],reason:fields[2]};
                }
            } catch (e) {problem=String(e);}
            for (j = 0; j < items.length; j++) {
                var row = rows["$" + items[j].id];
                items[j].state = problem ? "error" : row.state;
                items[j].error = problem ? String(problem) : trim(row.reason);
                updateCard(items[j]);
            }
            finish(problem);
        });
    }
    function parseSystemCheck(result) {
        if (!result || resultError(result) || result.stdoutTruncated || result.stderrTruncated) return null;
        var lines = result.stdout.split("\n"), check = {mode:"",block:false,action:"",guidance:"",firmware:"",findings:[]}, seen = {}, i, f;
        for (i = 0; i < lines.length; i++) {
            if (!lines[i]) continue;
            if (/[\x00-\x08\x0a-\x1f\x7f]/.test(lines[i])) return null;
            f = lines[i].split("\t");
            if (f[0] !== "finding") {if (seen[f[0]]) return null; seen[f[0]] = true;}
            if (f[0] === "mode" && f.length === 2 && /^(clean|update_unfinished|update_failed|update_waiting|legacy_mzd|post_reflash|gui_update|aio_installed|upstream_or_modified)$/.test(f[1])) check.mode = f[1];
            else if (f[0] === "block_installs" && f.length === 2 && /^(true|false)$/.test(f[1])) check.block = f[1] === "true";
            else if (f[0] === "action" && f.length === 3 && /^(restore-system:(gui|tweaks|all)|none)$/.test(f[1])) {check.action = f[1]; check.guidance = f[2];}
            else if (f[0] === "firmware" && f.length === 2 && f[1]) check.firmware = f[1];
            else if (f[0] === "finding" && f.length === 3 && f[2]) check.findings.push(f[2]);
            else return null;
        }
        if (!check.mode || !seen.block_installs || !check.action || (check.mode !== "clean" && !check.guidance)) return null;
        return check;
    }
    function findTweak(id) {
        for (var i = 0; i < tweaks.length; i++) if (tweaks[i].id === id && !tweaks[i].invalid) return tweaks[i];
        return null;
    }
    // Opens the recovery tool on its tab with the suggested scope preselected.
    function openRecoveryTool(item, scope) {
        closeDialog();
        var index = groups().indexOf(item.group);
        if (index >= 0) activateTab(index);
        if (scope) item.settingDraft = {scope: scope};
        returnFocusId = "tweak-" + item.id;
        openDetails(item);
    }
    // Shown once per finding type after the Welcome screen. Returns true when shown.
    function showSystemCheck() {
        var check = systemCheck, tool, scope = "";
        if (!accepted || closing || operating || dialogMode || !check || check.mode === "clean" || systemCheckShown === check.mode) return false;
        systemCheckShown = check.mode;
        if (check.action.indexOf("restore-system:") === 0) {tool = findTweak("restore-system"); scope = check.action.substring(15);}
        setDialogMode("system-check");
        el("dialog-body").className = "custom-scroll"; el("dialog-body").scrollTop = 0;
        text("dialog-title", "MZD Tweaks - System check"); el("dialog-dot").className = "dot " + (check.block ? "error" : "unavailable");
        el("dialog-state").className = check.block ? "startup-warning" : "";
        text("dialog-state", check.block ? "Installing tweaks is blocked until this is fixed." : "Read this before installing tweaks.");
        var desc = el("dialog-description"), fwRow, fwCode, bodyText;
        text("dialog-description", "");
        clear(desc);
        if (check.firmware) {
            fwRow = document.createElement("div");
            fwRow.className = "dialog-firmware";
            fwRow.appendChild(document.createTextNode("Detected firmware version "));
            fwCode = document.createElement("span");
            fwCode.className = "mono";
            fwCode.textContent = check.firmware;
            fwRow.appendChild(fwCode);
            desc.appendChild(fwRow);
        }
        bodyText = document.createElement("div");
        bodyText.className = "dialog-description-text";
        bodyText.textContent = check.guidance + (check.findings.length ? "\n\nFound:\n" + check.findings.join("\n") : "");
        desc.appendChild(bodyText);
        clear(el("dialog-meta")); text("dialog-output", "");
        show("back", true); show("action", !!tool); show("result-ok", false); show("overlay", true);
        updateDialogScrollbar();
        text("back", "Continue"); el("back").disabled = false;
        el("back").onclick = function () {
            returnFocusId = el("cards").firstChild ? el("cards").firstChild.id : "";
            closeDialog();
        };
        if (tool) {
            text("action", "Go to Restore"); el("action").disabled = false;
            el("action").onclick = function () {openRecoveryTool(tool, scope);};
            el("action").focus();
        } else el("back").focus();
        footer(check.block ? "Installing is blocked. See the system check." : "");
        return true;
    }
    function installBlocked(item) {
        return !!(systemCheck && systemCheck.block && item.manifest.type !== "command");
    }
    function addMeta(key, value) {
        var row = document.createElement("div"), title = document.createElement("span"), content = document.createElement("span");
        row.className = "meta-row"; title.className = "meta-key"; title.textContent = key + ":";
        content.textContent = typeof value === "object" ? JSON.stringify(value) : String(value);
        row.appendChild(title); row.appendChild(content); el("dialog-meta").appendChild(row);
        return content;
    }
    function versionNewer(newer, older) {
        if (!/^[0-9]+[.][0-9]+[.][0-9]+$/.test(newer) || !/^[0-9]+[.][0-9]+[.][0-9]+$/.test(older)) return false;
        var n=newer.split("."),o=older.split("."),i;
        for(i=0;i<3;i++) {
            n[i]=n[i].replace(/^0+/,"");o[i]=o[i].replace(/^0+/,"");
            if(n[i].length!==o[i].length)return n[i].length>o[i].length;
            if(n[i]!==o[i])return n[i]>o[i];
        }
        return false;
    }
    function requestUninstall(item) {
        if(detailBusy() || operating || closing || scanning || locked)return;
        operating=true;controls();setDialogMode("working");el("back").disabled=true;el("action").disabled=true;text("dialog-state","Checking configuration");
        call(["config-info",item.id],function(error,result){
            operating=false;
            var problem=error||resultError(result), raw=result?trim(result.stdout):"", lines=raw?raw.split(/\r?\n/):[], answer=lines.length?trim(lines[0]):"", paths=[], i, p, desc, prompt, locBox, locLabel, locItem;
            if(!problem && result && (result.stdoutTruncated || result.stderrTruncated))problem="Configuration response was truncated.";
            if(problem || (answer!=="present" && answer!=="none") || (answer==="none" && lines.length>1)) {
                controls();showResult("Cannot uninstall",String(problem||"Invalid configuration response"),false,function(){openDetails(item);},"","error");return;
            }
            if(answer==="none"){item.preserveConfig=false;perform(item,"uninstall");return;}
            for(i=1;i<lines.length;i++){
                p=trim(lines[i]);
                if(!p)continue;
                if(!/^\/[A-Za-z0-9_.\/-]+$/.test(p) || /\/\.\.?($|\/)|\/\//.test(p)) {
                    controls();showResult("Cannot uninstall","Invalid configuration response",false,function(){openDetails(item);},"","error");return;
                }
                paths.push(p);
            }
            if(!paths.length && item.manifest && item.manifest.configPaths)paths=item.manifest.configPaths.slice(0);
            setDialogMode("confirm");
            el("dialog-body").className="keep-config";
            el("dialog-body").scrollTop=0;
            text("dialog-title",item.name+" - Keep configuration?");
            el("dialog-state").className="";text("dialog-state","");
            desc=el("dialog-description");clear(desc);
            prompt=document.createElement("div");prompt.className="dialog-description-text";
            prompt.textContent="Keep this tweak's configuration and user data for a later installation?";
            desc.appendChild(prompt);
            if(paths.length) {
                locBox=document.createElement("div");locBox.className="keep-config-paths";
                locLabel=document.createElement("div");locLabel.className="keep-config-label";
                locLabel.textContent=paths.length>1?"Configuration locations:":"Configuration location:";
                locBox.appendChild(locLabel);
                for(i=0;i<paths.length;i++) {
                    locItem=document.createElement("div");locItem.className="keep-config-path";
                    locItem.textContent=paths[i];
                    locBox.appendChild(locItem);
                }
                desc.appendChild(locBox);
            }
            el("dialog-meta").className="";clear(el("dialog-meta"));
            text("dialog-output","");text("back","No, remove");text("action","Yes, keep");
            el("back").disabled=false;el("action").disabled=false;
            el("back").onclick=function(){item.preserveConfig=false;perform(item,"uninstall");};
            el("action").onclick=function(){item.preserveConfig=true;perform(item,"uninstall");};
            updateDialogScrollbar();el("action").focus();
        });
    }
    function confirmUpdate(item) {
        if (detailBusy() || !item.updateAvailable || operating || scanning || closing || locked) return;
        setDialogMode("confirm");el("dialog-body").className="custom-scroll";
        text("dialog-title","Update: "+item.name);text("dialog-state",item.installedVersion+" to "+item.manifest.version);
        text("dialog-description","The saved version will be uninstalled, then the USB version installed.\nConfiguration files and app data are kept. Compatible manifest settings are retained; new or incompatible options use the new defaults.\n\nIf replacement fails, the previous package is retained for recovery. It is not automatically reinstalled.");
        clear(el("dialog-meta"));text("dialog-output","");text("back","Cancel");text("action","Update");
        el("dialog-body").scrollTop=0;updateDialogScrollbar();
        el("back").disabled=false;el("action").disabled=false;el("back").onclick=function(){openDetails(item);};
        el("action").onclick=function(){perform(item,"update");};el("back").focus();
    }
    function openDetails(item) {
        if(operating || closing || !item)return;
        var requests=[],previous=detailRequests,built=false;
        detailRequests=requests;
        try {buildDetails(item);built=true;}
        catch(e){
            if(detailLoad){detailLoad.pending=0;detailLoad.building=false;}
            clearDetailLoad();show("overlay",true);show("back",true);el("back").disabled=false;el("back").onclick=closeDialog;
            detailError(e);el("back").focus();
        }
        finally {detailRequests=previous;}
        if(built){
            requestDetails(item,requests);
            if(detailLoad){detailLoad.building=false;finishDetailLoad(detailLoad);}
            if(detailBusy())el("detail-loading").focus();
        }
    }
    function buildDetails(item) {
        var view=++detailView;
        show("doc-action",false); show("restore-action",false); show("uninstall-action",false); item.savedRemovable=false; item.installNeedsRestore=false; item.updateAvailable=false; show("update-action",false);
        text("back","Back"); el("back").onclick=closeDialog;
        el("dialog-body").className = "section-list";
        selected = item; returnFocusId = "tweak-" + item.id; setDialogMode("details");
        beginDetailLoad(view);
        text("dialog-title", item.name+" - "+itemLabel(item)); el("dialog-dot").className = "dot " + item.state;
        text("dialog-state",firmwareReason(item.error || ""));
        var description = item.manifest.description || "Manifest could not be loaded.";
        if (item.manifest.type === "patch" || item.manifest.type === "service" || item.manifest.type === "files" || item.manifest.type === "gui-extension") {
            if (item.state === "broken" || (item.state === "unavailable" && /target|patch|file|content|incompatible/i.test(item.error || ""))) description += "\n\nUse Tools > Restore System, then retry.\nThis resets ALL patches on affected files.";
        }
        var action = item.state === "installed" ? "uninstall" : item.state === "uninstalled" ? (supported(item,"run") ? "run" : "install") : item.state === "command" ? "run" : "status";
        item.systemBlocked = action === "install" && installBlocked(item);
        if (item.systemBlocked) description += "\n\nCannot install: " + systemCheck.guidance;
        text("dialog-description", description);
        clear(el("dialog-settings")); clear(el("dialog-meta")); text("dialog-output", "");
        el("dialog-meta").className="";el("dialog-meta").tabIndex=0;section(el("dialog-meta"),"TWEAK INFORMATION");
        // Present the manifest information needed to choose an action. Patch
        // hashes, lock names and internal file paths remain worker concerns.
        var versionMeta = item.manifest.version !== undefined ? addMeta("Version",item.manifest.version) : null;
        if (versionMeta && item.state === "installed" && item.manifest.type !== "command") {
            call(["package-info",item.id],function (error,result) {
                if (error || resultError(result) || view!==detailView || dialogMode !== "details" || selected !== item) return;
                var info = trim(result.stdout).split("\t");
                if (info.length !== 2 || !/^[0-9]+\.[0-9]+\.[0-9]+$/.test(info[0])) return;
                if (info[0] !== item.manifest.version) versionMeta.textContent = info[0] + " installed / " + item.manifest.version + " on USB";
                if (info[1]!=="installed" || !versionNewer(item.manifest.version,info[0]) || !supported(item,"install") || installBlocked(item)) return;
                item.installedVersion=info[0];show("update-action",true);el("update-action").disabled=true;
                call(["update-info",item.id],function(error,result){
                    if(view!==detailView || dialogMode!=="details" || selected!==item || operating || closing || scanning || locked)return;
                    var offer=result && !result.stdoutTruncated && !result.stderrTruncated && result.stdout.match(/^available\t([0-9]+\.[0-9]+\.[0-9]+)\t([0-9]+\.[0-9]+\.[0-9]+)\n$/);
                    if(error || resultError(result) || !offer || offer[1]!==item.installedVersion || offer[2]!==item.manifest.version) {
                        text("dialog-description",description+"\n\nUpdate unavailable: "+String(error||resultError(result)||"Package versions changed. Refresh and retry."));return;
                    }
                    item.updateAvailable=true;el("update-action").disabled=false;
                    el("update-action").onclick=function(){if(view===detailView && selected===item && dialogMode==="details")confirmUpdate(item);};
                });
            });
        }
        if (item.manifest.firmware !== undefined) addMeta("Firmware",Array.isArray(item.manifest.firmware) ? item.manifest.firmware.join(", ") : item.manifest.firmware);
        if (item.manifest.type !== undefined) addMeta("Type",item.manifest.type);
        if (!item.invalid) addMeta("Category",groupName(item.group));
        if(item.manifest.contributors)addMeta("Contributors",item.manifest.contributors);
        if (item.manifest.reboot_required !== undefined) addMeta("Restart required",item.manifest.reboot_required ? "Yes (after exit)" : "No");
        show("back",true); show("action",true); show("result-ok",false); show("overlay",true);
        el("dialog-body").scrollTop = 0; updateDialogScrollbar();
        text("action", action === "status" ? "Retry status" : action.charAt(0).toUpperCase() + action.substring(1));
        el("action").disabled = scanning || locked || item.invalid || item.systemBlocked || !supported(item,action);
        el("back").disabled = false; el("back").focus();
        el("action").onclick = function () {
            if (detailBusy() || el("action").disabled || !item.settingsReady || item.compatibilityPending || item.compatibilityBlocked || item.systemBlocked || (action === "install" && item.installNeedsRestore)) return;
            if (action === "status") {
                scanning = true; controls(); el("action").disabled = true;
                checkStatus(item,function () {scanning=false;controls();openDetails(item);});
            } else if (action === "run" && item.manifest.confirmation) confirmRun(item);
            else if(action==="uninstall")requestUninstall(item);
            else perform(item,action);
        };
        item.compatibilityPending=false; item.compatibilityBlocked=false;
        if(!item.invalid) {
            call(["readme-info",item.id],function(error,result) {
                if(error || resultError(result) || view!==detailView || dialogMode!=="details" || selected!==item || operating || closing)return;
                if(result && !result.stdoutTruncated && !result.stderrTruncated && result.stdout==="present\n") {
                    show("doc-action",true);el("doc-action").disabled=false;
                    el("doc-action").onclick=function(){if(view===detailView && selected===item && dialogMode==="details")openDocModal(item);};
                }
            });
        }
        loadSettings(item,view);
        if((item.manifest.components || item.manifest.preflight) && item.state!=="installed" && !item.invalid) {
            item.compatibilityPending=true;el("action").disabled=true;
            call(["preflight-info",item.id],function(error,result) {
                if(view!==detailView || dialogMode!=="details" || selected!==item || operating || closing)return;
                item.compatibilityPending=false;
                var lines=result && result.stdout?trim(result.stdout).split("\n"):[],messages=[],blocked=false;
                for(var i=0;i<lines.length;i++) {
                    if(!lines[i])continue;
                    var parts=lines[i].split("\t");
                    if(parts.length!==2 || (parts[0]!=="block" && parts[0]!=="warning" && parts[0]!=="info") || !parts[1] || /[\x00-\x1f\x7f]/.test(parts[1])) {blocked=true;messages.push("Invalid compatibility response.");break;}
                    if(parts[0]==="block")blocked=true;
                    messages.push((parts[0]==="block"?"Cannot install: ":parts[0]==="warning"?"Note: ":"Info: ")+parts[1]);
                }
                if(error || resultError(result)) {blocked=true;if(!messages.length)messages.push(String(error||resultError(result)));}
                item.compatibilityBlocked=blocked;
                text("dialog-description",description+(messages.length?"\n\n"+messages.join("\n"):""));
                el("action").disabled=scanning||locked||item.invalid||!item.settingsReady||blocked||item.installNeedsRestore||item.systemBlocked||!supported(item,action);
            });
        }
        // Offer the recorded uninstaller for a broken package, never a new USB
        // worker or an inferred ownership claim. The action rechecks all guards.
        if (!scanning && !locked && !item.invalid && item.state==="broken" && item.manifest.type!=="command" && supported(item,"uninstall")) {
            call(["uninstall-check",item.id],function (error,result) {
                if (view!==detailView || dialogMode!=="details" || selected!==item || operating || closing || scanning || locked) return;
                var info=result && typeof result.stdout==="string" && !result.stdoutTruncated && !result.stderrTruncated && result.stdout.match(/^available\t([0-9]+\.[0-9]+\.[0-9]+)\t(installed|prepared|installing|uninstalling|restoring|failed)\n$/);
                if (error || resultError(result) || !info) {
                    text("dialog-description",description+"\n\nSaved uninstall unavailable:\n"+String(error || resultError(result) || "Invalid saved-uninstall response."));
                    return;
                }
                item.savedRemovable=true;
                if (versionMeta && info[1]!==item.manifest.version) versionMeta.textContent=info[1]+" saved / "+item.manifest.version+" on USB";
                show("restore-action",false);show("uninstall-action",true);el("uninstall-action").disabled=false;
                text("dialog-description",item.manifest.description+"\n\nRemove the saved installation (version "+info[1]+") before trying again. Its recorded uninstaller will be used. You can install the USB version after successful removal.");
                el("uninstall-action").onclick=function () {
                    if (el("uninstall-action").disabled || view!==detailView || dialogMode!=="details" || selected!==item || operating || closing || scanning || locked) return;
                    requestUninstall(item);
                };
            });
        }
        // Inspect only the opened detail view, never the whole menu. Leave it
        // visible and preserve focus; require offered recovery before Install.
        if (!scanning && !locked && !item.invalid && item.manifest.type==="patch" && item.state!=="installed" && supported(item,"install")) {
            call(["restore-check",item.id],function (error,result) {
                if (error || view!==detailView || dialogMode!=="details" || selected!==item || operating || closing || scanning || locked || item.savedRemovable) return;
                if (result && !resultError(result) && !result.stdoutTruncated && !result.stderrTruncated && result.stdout === "original\n") return;
                var offer=originalRestoreOffer(result);
                if (!offer) {
                    var reason=error || resultError(result) || "The restore check returned an invalid response.";
                    text("dialog-description",description+"\n\nRestore backup unavailable:\n"+String(reason));
                    return;
                }
                show("restore-action",true); el("restore-action").disabled=false;
                if (action === "install") {item.installNeedsRestore=true;el("action").disabled=true;}
                text("dialog-description",item.manifest.description+"\n\nRestore backup resets ALL changes to this file."+(action === "install" ? " Restore it before installing." : ""));
                el("restore-action").onclick=function () {
                    if (el("restore-action").disabled) return;
                    confirmOriginalRestore(item,offer.hash,offer.path,function () {openDetails(item);});
                };
            });
        }

    }
    function confirmRun(item) {
        setDialogMode("confirm");
        el("dialog-body").className = "custom-scroll";
        text("dialog-title", "Confirm: " + item.name);
        text("dialog-state", "This action changes the system.");
        // Show the values the command will run with, e.g. the Restore System scope.
        var chosen=[],defs=item.settingDefs||[],values=item.settingValues||{};
        for(var i=0;i<defs.length;i++)if(values[defs[i].key]!==undefined && settingApplies(item,defs[i]))chosen.push("**"+defs[i].label+":** "+settingDisplay(defs[i],values[defs[i].key])+(defs[i].unit?" "+defs[i].unit:""));
        var rawConfirmation = String(item.manifest.confirmation || "").replace(/\\n/g, "\n") + (chosen.length ? "\n\n" + chosen.join("\n") : "");
        renderDocMarkdown(el("dialog-description"), rawConfirmation);
        clear(el("dialog-meta"));
        el("dialog-body").scrollTop = 0;
        updateDialogScrollbar();
        text("action", "Continue"); text("back", "Cancel"); el("back").focus();
        el("back").onclick = function () {text("back","Back");openDetails(item);};
        el("action").onclick = function () {text("back","Back");el("back").onclick=closeDialog;perform(item,"run");};
    }
    function closeDialog() {
        if(detailBusy())return;
        if(selected)selected.settingDraft=null;
        show("overlay",false); setDialogMode(""); el("dialog-state").className=""; el("dialog-body").className="";
        var button = document.getElementById(returnFocusId); if (button) button.focus();
    }
    function showDisclaimer() {
        setDialogMode("disclaimer");
        el("dialog-body").className="";
        text("dialog-title","MZD Tweaks - Before you begin"); el("dialog-dot").className="dot";
        el("dialog-state").className="startup-warning";
        text("dialog-state","Use only while parked.");
        text("dialog-description","Choose how you want to customize your Mazda.\nRead each description before installing.\n\nKeep the system on and leave the USB stick plugged in until everything is finished.");
        clear(el("dialog-meta")); text("dialog-output","");
        text("back","Exit"); text("action","OK");
        show("back",true); show("action",true); show("result-ok",false); show("overlay",true);
        el("dialog-body").scrollTop=0;
        el("back").disabled=false; el("action").disabled=false;
        el("back").onclick=exit;
        el("action").onclick=function () {
            if(accepted || closing)return;
            accepted=true; text("back","Back"); el("back").onclick=closeDialog;
            closeDialog(); controls();
            if(!scanning && !tweaks.length)discover();
            else if(!scanning)showSystemCheck();
        };
        controls(); footer("Read the notice, then select OK or Exit."); el("action").focus();
    }
    function showResult(title, message, critical, callback, status, dotState) {
        el("dialog-body").className = status ? "bottom-info" : "";
        setDialogMode("result"); show("overlay",true); text("dialog-title",title);
        el("dialog-dot").className = "dot " + (dotState || (critical ? "error" : "uninstalled"));
        el("dialog-state").className = status ? "operation-status" : "";
        text("dialog-state",status || "");
        text("dialog-description", critical ? "Further actions are blocked. Do NOT reboot. Check the USB reports." : ""); clear(el("dialog-meta")); text("dialog-output",message);
        show("back",false); show("action",false); show("result-ok",true); el("result-ok").disabled=false;
        el("dialog-body").scrollTop = 0;
        el("result-ok").onclick = function () {closeDialog();callback();}; el("result-ok").focus();
    }
    function executeAction(item, action, callback, restoreHash, undo) {
        if(action==="restore-original") {call(["restore-original",item.id,restoreHash],callback);return;}
        if(undo){call(["action",item.id,action,undo],callback);return;}
        var options;
        if(action==="uninstall" && item.preserveConfig){call(["action",item.id,"uninstall","--preserve-config"],callback);return;}
        if(action==="update"){call(["action",item.id,"update",item.manifest.version],callback);return;}
        try {options=(action==="install" || action==="run")?settingArguments(item):[];}
        catch(e){callback(null,{started:false,startError:String(e),exitCode:null,signal:null,stdout:"",stderr:""});return;}
        if(action!=="run" || !item.manifest.progress) {call(["action",item.id,action].concat(options),callback);return;}
        call(["start-run",item.id].concat(options),function(error,result) {
            if(error || resultError(result)) {callback(error,result);return;}
            var job=trim(result.stdout), started=new Date().getTime();
            if(!/^job\.[A-Za-z0-9]+$/.test(job)) {callback("Invalid background job response.",result);return;}
            function poll() {
                call(["job-status",job],function(error,result) {
                    if(error || resultError(result)) {callback("Background job state is uncertain: "+(error||resultError(result)),result);return;}
                    var lines=result.stdout.split("\n");
                    if(lines[0]==="running") {
                        var done=Number(lines[1]),total=Number(lines[2]),message=lines[3]||"Working";
                        text("dialog-state",message+(total>0?" ("+done+"/"+total+")":"")+" - "+Math.floor((new Date().getTime()-started)/1000)+" s");
                        window.setTimeout(poll,1000);return;
                    }
                    if(lines[0]!=="done" || !/^[0-9]+$/.test(lines[1])) {callback("Invalid background job state.",result);return;}
                    var code=Number(lines[1]);
                    call(["job-output",job,"stdout"],function(error,out) {
                        if(error || resultError(out)) {callback("Could not read background result.",out);return;}
                        call(["job-output",job,"stderr"],function(error,err) {
                            if(error || resultError(err)) {callback("Could not read background error output.",err);return;}
                            callback(null,{started:true,startError:"",exitCode:code,signal:null,stdout:out.stdout,stderr:err.stdout,
                                stdoutTruncated:out.stdoutTruncated,stderrTruncated:err.stdoutTruncated});
                        });
                    });
                });
            }
            poll();
        });
    }
    function originalRestoreOffer(result) {
        if (!result || resultError(result) || result.stdoutTruncated || result.stderrTruncated) return null;
        var fields=result.stdout.split("\t");
        if (fields.length!==3 || fields[0]!=="available" || !/^[0-9a-f]{32}$/.test(fields[1]) || !/^\/[^\x00-\x1f\x7f]+\n$/.test(fields[2])) return null;
        return {hash:fields[1],path:fields[2].slice(0,-1)};
    }
    function affectedTweaksForPath(path, currentItem) {
        var list = [], seen = {}, i, t;
        for (i = 0; i < tweaks.length; i++) {
            t = tweaks[i];
            if (!t || t.invalid || !t.manifest || t.manifest.type === "command") continue;
            if (t.manifest.target === path && !seen[t.id]) {
                seen[t.id] = true;
                list.push(t.name);
            }
        }
        if (currentItem && !seen[currentItem.id]) list.push(currentItem.name);
        return list;
    }
    function confirmOriginalRestore(item, hash, path, cancel) {
        if(detailBusy())return;
        setDialogMode("restore-confirm"); el("dialog-body").className="custom-scroll";
        el("dialog-state").className="";
        text("dialog-title","Restore backup file?"); el("dialog-dot").className="dot unavailable";
        text("dialog-state","A verified original backup is available");
        var affected = affectedTweaksForPath(path, item);
        var affectedBlock = affected.length ? "\n\nAffected tweaks:\n- " + affected.join("\n- ") : "";
        text("dialog-description","Restoring this file removes ALL tweaks affecting it.\nYour current file and original backup will be saved to USB first.\n\n"+path+affectedBlock+"\n\nThis does not install the tweak. You can retry Install afterwards.");
        clear(el("dialog-meta")); text("dialog-output","");
        show("overlay",true); show("back",true); show("action",true); show("result-ok",false);
        text("back","Back"); text("action","Restore backup");
        el("back").disabled=false; el("action").disabled=false;
        el("back").onclick=cancel;
        el("action").onclick=function () {perform(item,"restore-original",hash);};
        el("dialog-body").scrollTop=0; updateDialogScrollbar(); el("back").focus();
    }
    function perform(item, action, restoreHash, undo) {
        if(detailBusy() || choicePicker)return;
        var actionName = action==="restore-original" ? "Restore" : action.charAt(0).toUpperCase() + action.slice(1);
        var workingTimer = null, workingDots = 0;
        var workingLabel = {install:"Installing",update:"Updating",uninstall:"Uninstalling","restore-original":"Restoring"}[action];
        operating = true; controls(); setDialogMode("working");
        text("dialog-title",item.name);
        el("dialog-body").className = "bottom-info";
        el("dialog-state").className = "operation-status";
        text("dialog-state",workingLabel ? workingLabel : actionName + " in progress...");
        if (workingLabel) {
            workingTimer = window.setInterval(function () {
                if (!operating || dialogMode!=="working") return;
                workingDots = (workingDots + 1) % 4;
                text("dialog-state",workingLabel + new Array(workingDots + 1).join("."));
            },500);
        }
        text("dialog-description","Keep the system on and do not remove the USB drive");
        clear(el("dialog-meta"));
        el("back").disabled = true; el("action").disabled = true;
        footer("Working: " + item.name);
        function complete(error,result) {
            operating=false;
            if (workingTimer!==null) {window.clearInterval(workingTimer);workingTimer=null;}
            var recoveryCandidate=result && /(^|\n)MZD_RECOVERY_CANDIDATE\n/.test(result.stdout);
            if (result && result.stdout) result.stdout=result.stdout.replace(/^MZD_RECOVERY_CANDIDATE\n/gm,"");
            var dynamicRestart=result && /(^|\n)MZD_REBOOT_REQUIRED\n/.test(result.stdout);
            if (result && result.stdout) result.stdout=result.stdout.replace(/^MZD_REBOOT_REQUIRED\n/gm,"");
            var exitMarker=result && result.stdout && result.stdout.match(/(?:^|\n)MZD_EXIT_REQUIRED ([a-z][a-z0-9_]*=[a-z0-9][a-z0-9_-]*)(?:\n|$)/);
            if (exitMarker) result.stdout=result.stdout.replace(/^MZD_EXIT_REQUIRED .*(?:\n|$)/gm,"");
            var problem = error || resultError(result);
            var critical = !!error || !result || (result.started && (result.exitCode === 2 || !!result.signal || result.exitCode === null));
            if (critical) locked=true;
            if (!problem && (dynamicRestart || action==="restore-original" || (item.manifest.reboot_required && (action === "install" || action === "update" || action === "uninstall" || action === "run")))) restartRequired=true;
            var message = result ? trim(result.stdout + (result.stderr ? "\n" + result.stderr : "")) : "";
            // Old saved workers may still return their original progress preamble.
            // Keep the single live status row authoritative; retain useful details.
            message = trim(message.replace(/^(?:install|uninstall|run) in progress\. Do not remove the USB drive\.[ \t]*$/gim, "")
                .replace(/^(?:install|uninstall|run) completed\.[ \t]*(?:Other changes were preserved\.)?[ \t]*$/gim, "Other changes were preserved."));
            if (!message) message = problem ? String(problem) : "No additional details.";
            if (result && (result.stdoutTruncated || result.stderrTruncated)) message += "\n\nOutput was truncated. See the tweak reports on USB.";
            item.state = "error"; item.error = problem ? String(problem) : "Status will be checked after OK."; updateCard(item);
            var status = actionName + (problem ? " failed" : " completed");
            controls(); footer(locked ? "Critical worker failure. Do NOT reboot." : status);
            var title = critical ? "Manual check required" : problem ? "Operation failed" : "Operation completed";
            var dotState = problem ? "error" : (action === "install" || action === "update") ? "installed" : "uninstalled";
            var exitUndo=exitMarker && !problem && !locked ? exitMarker[1] : "";
            showResult(item.name+" - "+title,message,critical,function () {
                if (locked) return;
                if (exitUndo) {exit();return;}
                if (item.manifest.refresh_all) {refreshAll();return;}
                scanning=true; controls(); footer("Checking " + item.name + "...");
                checkStatus(item,function () {
                    scanning=false;controls();footer(locked ? "Critical worker failure. Do NOT reboot." : "Status updated - " + item.name);
                    if (recoveryCandidate && action==="install" && !locked) openDetails(item);
                });
            },status,dotState);
            if (exitUndo) {
                text("back","Cancel");show("back",true);el("back").disabled=false;
                el("back").onclick=function () {text("back","Back");text("dialog-output","");show("result-ok",false);perform(item,action,null,exitUndo);};
            }
        }
        executeAction(item,action,complete,restoreHash,undo);
    }
    var focusPending=false;
    function checkFocusRequest() {
        if(focusPending || operating || closing || !connected)return;
        focusPending=true;
        call(["event","focus-poll"],function(error,result){
            if(error || resultError(result) || closing || !result || trim(result.stdout)!=="requested") {focusPending=false;return;}
            try {
                manager.SetRequiredSurfaces("JCI_OPERA_SECONDARY",0);
                manager.SetKeyboardFocus("JCI_OPERA_SECONDARY");
            } catch(e) {
                focusPending=false;call(["event","note","Replug focus failed: "+String(e)],function(){});return;
            }
            call(["event","refocus-ready","Replug: Secondary visibility and keyboard focus requested"],function(){focusPending=false;});
        });
    }
    function restorePrimary() {
        if (!manager) return "Native focus controller unavailable.";
        try {manager.SetRequiredSurfaces("JCI_OPERA_PRIMARY",0);manager.SetKeyboardFocus("JCI_OPERA_PRIMARY");return "";}
        catch (e) {return String(e);}
    }
    function leaveInstaller(restart) {
        if (operating || closing || (restart && (locked || scanning))) return;
        closing=true;scanning=false;clearLoadProgress();controls();
        el("back").disabled=true;el("action").disabled=true;
        footer(restart ? "Preparing restart..." : "Returning to Mazda...");
        var problem = restart ? "User confirmed restart" : restorePrimary();
        call(["event",restart ? "restart" : "close",problem || "Primary visibility and focus requested"],function (error,result) {
            if(error || resultError(result)) {
                closing=false;controls();
                el("back").disabled=false;el("action").disabled=false;
                text("dialog-state","Could not close: "+(error || resultError(result)));
                footer("Exit failed; retry Exit.");
            }
        });
    }
    function exit() {
        if (operating || closing) return;
        if (!restartRequired || locked) {leaveInstaller(false);return;}
        setDialogMode("restart");returnFocusId="exit";
        el("dialog-body").className="";
        text("dialog-title","Restart recommended");el("dialog-dot").className="dot installed";
        text("dialog-state","Changes were made during this session.");
        text("dialog-description","Restart the CMU to apply all changes.\nChoose Restart to reboot now, or Exit to restart later by holding NAV + MUTE.");
        clear(el("dialog-meta"));text("dialog-output","");
        text("back","Exit");text("action","Restart");
        show("back",true);show("action",true);show("result-ok",false);show("overlay",true);
        el("back").disabled=false;el("action").disabled=scanning || locked;el("dialog-body").scrollTop=0;
        el("back").onclick=function(){leaveInstaller(false);};
        el("action").onclick=function(){leaveInstaller(true);};
        (el("action").disabled ? el("back") : el("action")).focus();
    }
    el("back").onclick=closeDialog;
    el("refresh").onclick=function () {
        if (!accepted || scanning || operating || closing || locked) return;
        if (dialogMode) closeDialog();
        selected = null; detailView += 1;
        discover();
    };
    el("exit").onclick=exit;
    function cardButtons() {
        var nodes = el("cards").getElementsByTagName("button"), list = [], i;
        for (i = 0; i < nodes.length; i++) {
            if (!nodes[i].disabled && nodes[i].className.indexOf("hidden") === -1) list.push(nodes[i]);
        }
        return list;
    }
    function navigateMain(key) {
        var active = document.activeElement;
        var tabs = el("tabs").getElementsByTagName("button");
        var cards = cardButtons();
        var refreshBtn = el("refresh");
        var exitBtn = el("exit");
        var tabIndex = -1, cardIndex = -1, i;

        for (i = 0; i < tabs.length; i++) {
            if (tabs[i] === active) { tabIndex = i; break; }
        }
        for (i = 0; i < cards.length; i++) {
            if (cards[i] === active) { cardIndex = i; break; }
        }

        var inTabs = tabIndex !== -1;
        var inList = cardIndex !== -1;
        var inRefresh = active === refreshBtn;
        var inExit = active === exitBtn;

        if (!inTabs && !inList && !inRefresh && !inExit) {
            var defaultTab = activeTabButton();
            if (defaultTab) defaultTab.focus();
            return;
        }

        if (inTabs) {
            if (key === 37) {
                if (tabIndex > 0) {
                    activateTab(tabIndex - 1);
                } else {
                    exitBtn.focus();
                }
            } else if (key === 39) {
                if (tabIndex < tabs.length - 1) {
                    activateTab(tabIndex + 1);
                } else {
                    if (!refreshBtn.disabled) refreshBtn.focus();
                    else exitBtn.focus();
                }
            } else if (key === 38) {
                exitBtn.focus();
            } else if (key === 40 || key === 77) {
                if (cards.length > 0) {
                    cards[0].focus();
                    if (typeof cards[0].onfocus === "function") cards[0].onfocus();
                }
            } else if (key === 78) {
                if (cards.length > 0) {
                    var last = cards[cards.length - 1];
                    last.focus();
                    if (typeof last.onfocus === "function") last.onfocus();
                }
            }
        } else if (inList) {
            var t = activeTabIndex();
            if (key === 37) {
                if (t > 0) {
                    activateTab(t - 1);
                    var prevCards = cardButtons();
                    if (prevCards.length > 0) {
                        prevCards[0].focus();
                        if (typeof prevCards[0].onfocus === "function") prevCards[0].onfocus();
                    }
                } else {
                    exitBtn.focus();
                }
            } else if (key === 39) {
                if (t < tabs.length - 1) {
                    activateTab(t + 1);
                    var nextCards = cardButtons();
                    if (nextCards.length > 0) {
                        nextCards[0].focus();
                        if (typeof nextCards[0].onfocus === "function") nextCards[0].onfocus();
                    }
                } else {
                    if (!refreshBtn.disabled) refreshBtn.focus();
                    else exitBtn.focus();
                }
            } else if (key === 38) {
                if (cardIndex > 0) {
                    cards[cardIndex - 1].focus();
                    if (typeof cards[cardIndex - 1].onfocus === "function") cards[cardIndex - 1].onfocus();
                } else {
                    var tabBtn = activeTabButton();
                    if (tabBtn) tabBtn.focus();
                }
            } else if (key === 40 || key === 77) {
                if (cardIndex < cards.length - 1) {
                    cards[cardIndex + 1].focus();
                    if (typeof cards[cardIndex + 1].onfocus === "function") cards[cardIndex + 1].onfocus();
                } else {
                    cards[0].focus();
                    if (typeof cards[0].onfocus === "function") cards[0].onfocus();
                }
            } else if (key === 78) {
                if (cardIndex > 0) {
                    cards[cardIndex - 1].focus();
                    if (typeof cards[cardIndex - 1].onfocus === "function") cards[cardIndex - 1].onfocus();
                } else {
                    var lastC = cards[cards.length - 1];
                    lastC.focus();
                    if (typeof lastC.onfocus === "function") lastC.onfocus();
                }
            }
        } else if (inRefresh || inExit) {
            if (key === 37) {
                if (inExit) {
                    if (!refreshBtn.disabled) refreshBtn.focus();
                    else activateTab(tabs.length - 1);
                } else {
                    activateTab(tabs.length - 1);
                }
            } else if (key === 39) {
                if (inRefresh) {
                    exitBtn.focus();
                } else {
                    activateTab(0);
                }
            } else if (key === 40) {
                var currentTab = activeTabButton();
                if (currentTab) currentTab.focus();
            }
        }
    }
    function controllerBack(event) {
        // Backspace is the CMU Back button. Always suppress browser history.
        if(event.preventDefault)event.preventDefault();event.returnValue=false;
        if(detailBusy() || operating || closing)return;
        if(choicePicker){closeChoice(true);return;}
        if(docModal){closeDocModal(true);return;}
        if(dialogMode==="restore-confirm")el("back").onclick();else if(dialogMode==="restart")leaveInstaller(false);else if(dialogMode==="confirm")openDetails(selected);else if(dialogMode==="details")closeDialog();else if(dialogMode==="disclaimer")exit();else if(dialogMode==="system-check")el("back").onclick();else if(!dialogMode)el("exit").focus();
    }
    document.onkeydown=function (event) {
        event=event||window.event; var key=event.keyCode||event.which, nodes, buttons=[],i,index=-1;
        if(detailBusy()){if(event.preventDefault)event.preventDefault();event.returnValue=false;return;}
        if(key===8) {
            // Mazda emits goBack on keyup, not keydown or auto-repeat.
            if(event.preventDefault)event.preventDefault();event.returnValue=false;return;
        }
        if(choiceKey(event,key))return;
        if(docKey(event,key))return;
        if(dialogMode) {
            if(dialogMode==="details" && (key===38 || key===40)) {
                var field=document.activeElement,previous;
                if(field && field.parentNode===el("dialog-description") && field.scrollHeight>field.clientHeight) {
                    previous=field.scrollTop;
                    field.scrollTop=Math.max(0,Math.min(field.scrollHeight-field.clientHeight,previous+(key===38?-46:46)));
                    if(field.scrollTop!==previous){if(event.preventDefault)event.preventDefault();event.returnValue=false;return;}
                }
            }
            // Original CMU Multicontroller.js: M = clockwise, N = counterclockwise.
            // The system check, the command confirmation and the restore backup
            // confirmation scroll their text with rotation first; at the end of the
            // text, rotation moves between their buttons.
            if((dialogMode==="system-check" || dialogMode==="confirm" || dialogMode==="restore-confirm") && (key===77 || key===78)) {
                var checkBody=el("dialog-body"),before=checkBody.scrollTop;
                checkBody.scrollTop=Math.max(0,Math.min(checkBody.scrollHeight-checkBody.clientHeight,before+(key===78?-70:70)));
                if(checkBody.scrollTop!==before){updateDialogScrollbar();if(event.preventDefault)event.preventDefault();event.returnValue=false;return;}
            }
            // Rotation and tilt navigate detail sections as well as action buttons.
            if(key===77)key=39;else if(key===78)key=37;
            if (key===27) {
                if (dialogMode==="restore-confirm") el("back").onclick(); else if (dialogMode==="restart") leaveInstaller(false); else if (dialogMode==="confirm") openDetails(selected); else if (dialogMode==="details") closeDialog(); else if (dialogMode==="disclaimer") exit(); else if (dialogMode==="system-check") el("back").onclick(); else return;
            } else if (key===38 || key===40 || key===37 || key===39) {
                // Up/down scroll detail text; left/right selects its action buttons.
                if (dialogMode!=="details" && (key===38 || key===40)) {
                    var body = el("dialog-body");
                    body.scrollTop = Math.max(0, body.scrollTop + (key===38 ? -70 : 70));
                    updateDialogScrollbar();
                }
                else {
                    nodes=[];
                    if(dialogMode==="details") {
                        (function collect(parent){
                            for(var n=0;n<parent.children.length;n++){
                                var child=parent.children[n];
                                if(child.tagName.toLowerCase()==="button" || child.tabIndex===0)nodes.push(child);
                                else if((child.className || "").indexOf("hidden")===-1)collect(child);
                            }
                        }(el("dialog")));
                    } else {
                        nodes=el("dialog").getElementsByTagName("button");
                    }
                    for(i=0;i<nodes.length;i++) if(!nodes[i].disabled && nodes[i].className.indexOf("hidden")===-1) buttons.push(nodes[i]);
                    for(i=0;i<buttons.length;i++) if(buttons[i]===document.activeElement) index=i;
                    if(buttons.length) {
                        index=(index+(key===37||key===38?-1:1)+buttons.length)%buttons.length;
                        buttons[index].focus();
                        if(dialogMode==="details")revealSection(buttons[index]);
                    }
                }
            } else if (key===13 || key===32) {
                var currentDialog=document.activeElement;
                if(currentDialog && !currentDialog.disabled && typeof currentDialog.onclick==="function") currentDialog.onclick(); else return;
            } else return;
            if(event.preventDefault)event.preventDefault();event.returnValue=false;
            return;
        }
        if (key===27) {
            exit();
        } else if (key===13 || key===32) {
            var currentMain=document.activeElement;
            if(currentMain && !currentMain.disabled && typeof currentMain.onclick==="function") currentMain.onclick(); else return;
        } else if (key===37 || key===38 || key===39 || key===40 || key===77 || key===78) {
            navigateMain(key);
        } else return;
        if(event.preventDefault)event.preventDefault();event.returnValue=false;
    };
    document.onkeyup=function (event) {
        event=event||window.event;
        if((event.keyCode||event.which)===8)controllerBack(event);
    };
    window.addEventListener("message",function (event) {
        if(event.origin!==config.origin)return;
        var data=event.data;if(!data || data.token!==config.token)return;
        if(data.type==="shell-result") {
            var callback=pending[data.id];if(!callback)return;delete pending[data.id];
            if(data.result) {data.result.stdout=outputText(data.result.stdout||"");data.result.stderr=outputText(data.result.stderr||"");}
            callback(data.error,data.result);return;
        }
        if(data.type!=="shell-ready" || connected)return;
        connected=true;
        var nativeMessage="";
        try {
            manager=new WaylandManager();manager.SetRequiredSurfaces("JCI_OPERA_SECONDARY",0);manager.SetKeyboardFocus("JCI_OPERA_SECONDARY");
        } catch(e) {nativeMessage=String(e);}
        // The parent shell performs the vehicle-confirmed direct D-Bus switch
        // after this event; successful JS calls alone did not make it visible.
        call(["event","ready","viewport="+window.innerWidth+"x"+window.innerHeight+"; native="+(nativeMessage||"requested")],function(error,result) {
            if(error || resultError(result)) {footer("Cannot initialize USB session");return;}
            showDisclaimer();
            updateMetrics();
            window.setInterval(updateMetrics, 5000);
            window.setInterval(checkFocusRequest, 1000);
            discover();
        });
    },false);
    bindScrollbar(el("dialog-body"),updateDialogScrollbar,function(){return hasDialogScrollbar(dialogMode);});
    controls(); frame.src=config.origin+"/#"+config.token;
}());
