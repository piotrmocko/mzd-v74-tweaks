/* Developer-only offline bridge. Never loaded by the USB installer. */
(function () {
    "use strict";
    var frame = document.getElementById("transport"), manifests = window.previewManifests || {}, readmes = window.previewReadmes || {};
    var states = {"patch-example":"installed", "hud-street-name":"uninstalled", "fuel-consumption-values":"broken", "android-auto":"uninstalled", "carplay-hud":"uninstalled", "bundle-example":"uninstalled"};
    if (window.previewBrokenUninstallDemo) states.ssh = "broken";
    if (window.previewRecoveryDemo) states["patch-example-two"] = "broken";
    if (window.previewRecoveryDeniedDemo) states["patch-example"] = "unavailable";
    if (window.previewKeepConfigDemo) states["android-auto"] = "installed";
    var jobs = {}, nextJob = 0, sample = 0;
    // Preview only: a CMU on firmware older than 74.00.324. Tweaks report the same reason as usb/lib/status.sh.
    var firmwareVersion = window.previewUnsupportedFirmware ? "74.00.300A EU N" : "74.00.324A EU N";
    function requiredFirmware(id) {
        var match = /^firmware=(.*)$/m.exec(manifests[id] || "");
        return match ? match[1].trim() : "";
    }
    function unsupportedFirmware(id) {
        return window.previewUnsupportedFirmware && requiredFirmware(id) !== "any";
    }
    function unsupportedReason(id) {
        return "Requires firmware " + requiredFirmware(id) + ".";
    }
    var oldModification = true, recoveryHash = "0123456789abcdef0123456789abcdef";

    var mockWindow = {
        postMessage: function (message) {
            if (!message || message.type !== "shell-exec") return;
            var args = message.args.slice(1);
            var totalLoadDelay = typeof window.previewLoadDelay === "number" ? Math.max(0, window.previewLoadDelay * 1000) : 5000;
            var delay = (args[0] === "action" && args[2] !== "status") || args[0] === "restore-original" ? 1000 : 60;
            if (args[0] === "manifests") {
                delay = Math.round(totalLoadDelay * 0.55);
            } else if (args[0] === "statuses") {
                delay = Math.round(totalLoadDelay * 0.45);
            }
            if (window.previewRecoveryDemo && args[0] === "action" && args[1] === "patch-example-two" && args[2] === "install" && oldModification) delay = 60;
            window.setTimeout(function () {
                reply({type:"shell-result", token:"preview", id:message.id, result:process(args)});
            }, delay);
        }
    };

    var fakeTransport = {
        id: "transport",
        src: "",
        contentWindow: mockWindow
    };

    var messageListeners = [];
    var origAddEventListener = window.addEventListener;
    window.addEventListener = function (type, fn, capture) {
        if (type === "message" && typeof fn === "function") {
            messageListeners.push(fn);
        }
        if (origAddEventListener) {
            return origAddEventListener.call(window, type, fn, capture);
        }
    };

    // Override getElementById for transport so browsers don't navigate the iframe or block cross-origin
    var origGetElementById = document.getElementById;
    document.getElementById = function (id) {
        if (id === "transport") return fakeTransport;
        return origGetElementById.call(document, id);
    };

    function reply(data) {
        var ev = {origin: "preview", source: mockWindow, data: data};
        for (var i = 0; i < messageListeners.length; i++) {
            messageListeners[i].call(window, ev);
        }
    }
    function ok(stdout, code, stderr) {
        return {started:true, exitCode:code || 0, signal:null, stdout:stdout || "", stderr:stderr || "",
            stdoutTruncated:false, stderrTruncated:false};
    }
    // Mirrors the output of usb/lib/system-check.sh; keep the texts in sync with it.
    var systemChecks = {
        update_unfinished: {block:true, action:"none",
            guide:"The MZD Installer update to 2.2.0 is not finished, so this USB drive has files from two versions. Select Exit, then unplug the USB drive and plug it in again. If this message comes back, copy MZD Installer to the USB drive on a computer. The log is update/apply.log.",
            findings:[]},
        update_failed: {block:false, action:"none",
            guide:"The MZD Installer update to 2.2.0 could not be applied. The previous version was restored and works as before. Run Tools > Update MZD Installer to try again.",
            findings:["update_failed\tThe MZD Installer update to 2.2.0 failed. The log is update/apply.log on the USB drive."]},
        update_waiting: {block:false, action:"none",
            guide:"The MZD Installer update to 2.2.0 is waiting, because Update All was interrupted and may still need tweaks from this USB drive. Run Update All in the car where that happened, then select Exit to apply the update. If no car needs it any more, delete the folders in exports/update-all/pending/ on the USB drive.",
            findings:["update_waiting\tThe MZD Installer update to 2.2.0 was downloaded but not applied, because Update All is not finished."]},
        legacy_mzd: {block:true, action:"restore-system:tweaks",
            guide:"Files of an older MZD Tweaks version were found. Run Tools > Restore System with \"All MZD Tweaks\", restart the CMU, then install your tweaks again from this USB.",
            findings:["legacy\tFiles of an older MZD Tweaks version: /tmp/mnt/resources/mzd-tweaks"]},
        post_reflash: {block:true, action:"restore-system:tweaks",
            guide:"The Mazda firmware was flashed over installed MZD Tweaks. Run Tools > Restore System with \"All MZD Tweaks\" to remove what is left, restart the CMU, then install your tweaks again.",
            findings:["post_reflash\tpatch-example: /jci/scripts/example.sh is back to its state before installation."]},
        gui_update: {block:false, action:"restore-system:gui",
            guide:"Installed MZD tweaks with an in-car app or menu are from an older version. Run Tools > Restore System with \"Apps and menus only\", then install them again from this USB.",
            findings:[
                "gui_update\tInstalled MZD Tweaks use GUI API level 5; tweaks on this USB need level 6.",
                "gui_update\t- Android Auto Mod",
                "gui_update\t- DriveDash",
                "gui_update\t- Minesweeper",
                "gui_update\t- MZD Tweaks",
                "gui_update\t- Snake",
                "gui_update\t- Tetris",
                "gui_update\t- Wallpaper Manager"
            ]},
        aio_installed: {block:false, action:"none",
            guide:"MZD-AIO was found on this CMU. Remove it with the Full Restore of the MZD-AIO desktop app, then run MZD Tweaks - Tools > Restore System with \"Everything, including other mods\", and then flash the stock firmware (recommended), before installing MZD Tweaks.",
            findings:["aio\tMZD-AIO file: /tmp/mnt/resources/aio"]},
        upstream_or_modified: {block:false, action:"restore-system:all",
            guide:"Other mods changed system files. Uninstall them with their own installers, or run Tools > Restore System with \"Everything, including other mods\", before installing MZD Tweaks. Tweaks that conflict with them stay blocked.",
            findings:["shim\tsm.conf loads a library of another mod: /jci/lib/example-mod.so"]}
    };
    function systemCheckReport() {
        var check = systemChecks[window.previewSystemCheck];
        if (!check) return "mode\tclean\nblock_installs\tfalse\naction\tnone\t\nfirmware\t"+firmwareVersion+"\n";
        return "mode\t" + window.previewSystemCheck + "\nblock_installs\t" + check.block + "\naction\t" + check.action + "\t" + check.guide + "\nfirmware\t"+firmwareVersion+"\n" +
            check.findings.map(function (line) {return "finding\t" + line + "\n";}).join("");
    }
    function process(args) {
        var id = args[1], action = args[2], state, job, raw;
        if (args[0] === "event") {
            if (id === "restart") {
                document.body.innerHTML = '<p style="padding:35px">restart requested. No device is restarted. Reload to restart the preview.</p>';
            }
            if (id === "close") {
                document.body.innerHTML = '<p style="padding:35px">Preview closed. Reload to restart.</p>';
            }
            return ok();
        }
        if (args[0] === "system-check") return ok(systemCheckReport());
        if (args[0] === "metrics") {
            sample++;
            return ok("cpu\t" + (1000+sample*100) + "\t" + (700+sample*70) + "\t" +
                (args[1] === "0" ? "-" : "30") + "\ndisk\t/\t42\ndisk\t/tmp/mnt/data_persist\t65\n");
        }
        if(args[0]==="manifests" || args[0]==="details") {
            var keys=args[0]==="manifests"?Object.keys(manifests):args[2].split(" ");
            return ok(keys.map(function(key){
                var value=process(args[0]==="manifests"?["manifest",key]:[key,id]);
                return JSON.stringify({key:key,exitCode:value.exitCode,stdout:value.stdout,stderr:value.stderr});
            }).join("\n")+(keys.length?"\n":""));
        }
        if(args[0]==="update-info")return ok("",1,"No update in the offline preview.");
        // Offline mock: lists raw manifest paths; the device resolves them against persistent storage.
        if(args[0]==="config-info") {
            var cLines=(manifests[id]||"").split("\n"), cPaths=[];
            for(var ci=0;ci<cLines.length;ci++) {
                var cMatch=/^config\.[^.\r\n]+\.path=(.+)$/.exec(cLines[ci].replace(/\r$/,""));
                if(cMatch)cPaths.push(cMatch[1]);
            }
            return ok(cPaths.length ? "present\n"+cPaths.join("\n")+"\n" : "none\n");
        }
        if(args[0]==="readme-info")return ok(Object.prototype.hasOwnProperty.call(readmes, id) ? "present\n" : "none\n");
        if(args[0]==="readme")return Object.prototype.hasOwnProperty.call(readmes, id) ? ok(readmes[id]) : ok("", 1, "Documentation file is missing.");
        if (args[0] === "list") return ok(Object.keys(manifests).join("\n")+"\n");
        // Demonstrate an old unmanaged JS patch without touching vehicle files.
        if (args[0] === "restore-check" && window.previewRecoveryDeniedDemo && id === "patch-example")
            return ok("",1,"Restore: The .org backup has an unexpected MD5.\nExpected MD5: e111883b9dcbeb6bb154521826fcacac\nActual MD5: bb290d22840f82b1be14400ddb41f1b0");
        if (args[0] === "restore-check") {
            if (id === "patch-example-two" && oldModification)
                return ok("available\t"+recoveryHash+"\t/jci/gui/common/controls/List2/js/List2Ctrl.js\n");
            return ok("original\n");
        }
        if (args[0] === "restore-original") {
            if (id !== "patch-example-two" || !oldModification || args[2] !== recoveryHash) return ok("",1,"The file changed; inspect it again.");
            oldModification = false; states[id] = "uninstalled";
            return ok("PREVIEW ONLY: Original file restored. You can now retry Install. No files were changed.");
        }
        if (args[0] === "package-info") return ok(states[id] === "installed" ? "0.7.0\tinstalled\n" : "");
        if (args[0] === "uninstall-check") return (id === "fuel-consumption-values" || (id === "ssh" && window.previewBrokenUninstallDemo)) && states[id] === "broken" ?
            ok("available\t"+(id === "ssh" ? "0.8.3" : "0.8.1")+"\tfailed\n") : ok("",1,"No verified saved uninstaller is available.");
        if (args[0] === "preflight-info") {
            // Demonstrate mixed info and error (blocking) messages together on one screen:
            if (id === "hud-street-name" || id === "bundle-example") {
                return ok("info\tDetected compatible color Windshield HUD.\nblock\tHardware calibration error (re-aiming required).\n", 1);
            }
            if (id === "android-auto") {
                return ok("warning\tDetected Combiner HUD (monochrome). Displaying street names will not work.\n");
            }
            if (id === "carplay-hud") {
                return ok("block\tDetected unsupported Combiner HUD (monochrome).\n", 1);
            }
            return ok("");
        }
        if (args[0] === "settings-info") {
            var rows=(manifests[id]||"").split("\n"),schema=[],values=[],warnings=[];
            for(var n=0;n<rows.length;n++) {
                var line=rows[n].replace(/\r$/,"");
                if(line.indexOf("settings=")===0 || line.indexOf("setting.")===0)schema.push(line);
                var def=/^setting\.([a-z][a-z0-9_]*)\.default=(.*)$/.exec(line);
                if(def)values.push("value."+def[1]+"="+def[2]);
            }
            if(!schema.length)schema.push("settings=");
            if(id === "settings-example" || window.previewSettingsWarningDemo) {
                warnings.push("warning.1=Invalid default for log_limit_mb: 21");
            }
            return ok("settings_saved="+(states[id]==="installed"?"true":"false")+"\n"+schema.join("\n")+"\n"+values.join("\n")+"\n"+(warnings.length?warnings.join("\n")+"\n":""));
        }
        if (args[0] === "manifest") return manifests[id] ? ok(manifests[id]) : ok("",1,"Missing preview manifest.");
        if (args[0] === "statuses") return ok(args[1].split(" ").map(function (entry) {
            var value = states[entry] || "uninstalled";
            if (unsupportedFirmware(entry)) return entry + "\tunavailable\t" + unsupportedReason(entry) + "\n";
            var reason = value === "broken" ? (entry === "patch-example-two" ? "an old unmanaged modification was detected." : "incomplete installation detected.") : value === "unavailable" ? "target file does not match this patch." : "";
            if (window.previewRecoveryDeniedDemo && entry === "patch-example") reason = "installation blocked because the .org backup has an unexpected MD5.";
            return entry + "\t" + value + "\t" + reason + "\n";
        }).join(""));
        if (args[0] === "action") {
            if (action === "status") {
                if (unsupportedFirmware(id)) return ok("unavailable\n",0,unsupportedReason(id));
                state = states[id] || "uninstalled";
                if (window.previewRecoveryDeniedDemo && id === "patch-example")
                    return ok("unavailable\n",0,"installation blocked because the .org backup has an unexpected MD5.");
                return ok(state+"\n",0,state === "unavailable" ? "target file does not match this patch." :
                    state === "broken" ? "incomplete installation detected." : "");
            }
            if (id === "patch-example-two" && action === "install" && oldModification)
                return ok("MZD_RECOVERY_CANDIDATE\n",1,"the target contains an old unmanaged patch.");
            states[id] = action === "install" ? "installed" : "uninstalled";
            return ok("PREVIEW ONLY: " + action + " completed. No files were changed.");
        }
        if (args[0] === "start-run") {
            raw = "job.preview" + (++nextJob); jobs[raw] = {polls:0,tweak:id,values:args.slice(2)}; return ok(raw+"\n");
        }
        if (args[0] === "job-status") {
            job = ++jobs[id].polls;
            return ok(job < 4 ? "running\n"+job+"\n4\nSimulating export (preview only)\n" : "done\n0\n");
        }
        if (args[0] === "job-output") return ok(action === "stdout" ? (jobs[id].tweak==="settings-example"?"PREVIEW ONLY: Selected values\n"+jobs[id].values.join("\n"):"PREVIEW ONLY: Export completed. Nothing was written to USB.") : "");
        return ok("",1,"Unsupported preview request.");
    }

    function sendReady() {
        reply({type:"shell-ready", token:"preview"});
    }
    window.setTimeout(sendReady, 10);
    window.setTimeout(sendReady, 100);
    window.setTimeout(sendReady, 500);
}());
