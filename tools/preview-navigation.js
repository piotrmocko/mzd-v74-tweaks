/* Desktop preview shortcuts only. Controls are rendered by the real app.js. */
(function () {
    "use strict";
    var opened=false, docsOpened=false, timer=null;
    function el(id){return document.getElementById(id);}
    function navigate(){
        if(!(window.previewDocsDemo || window.previewSettingsDemo || window.previewRecoveryDemo || window.previewBrokenUninstallDemo || window.previewMessagesDemo))return;
        var visible=el("overlay").className.indexOf("hidden")===-1;
        if(visible && el("dialog-title").textContent==="MZD Tweaks - Before you begin" && el("action").textContent==="OK") {el("action").click();return;}
        if(!opened && !visible && !el("refresh").disabled && el("cards").children.length) {
            var group=(window.previewRecoveryDemo || window.previewMessagesDemo)?"Interface":"System",tabs=el("tabs").getElementsByTagName("button");
            for(var i=0;i<tabs.length;i++)if(tabs[i].textContent.indexOf(group)===0)tabs[i].click();
            var id=window.previewDocsDemo?"android-auto":(window.previewRecoveryDemo?(window.previewRecoveryDeniedDemo?"patch-example":"patch-example-two"):(window.previewBrokenUninstallDemo?"ssh":window.previewMessagesDemo?"hud-street-name":"settings-example"));
            var card=el("tweak-"+id);if(card){opened=true;card.click();}
        }
        if(opened && window.previewDocsDemo && !docsOpened && visible) {
            var docBtn=el("doc-action"), loading=el("detail-loading");
            if(docBtn && docBtn.className.indexOf("hidden")===-1 && !docBtn.disabled && (!loading || loading.className.indexOf("hidden")!==-1)) {
                docsOpened=true;
                docBtn.click();
            }
        }
    }
    if(typeof MutationObserver==="function") {
        new MutationObserver(navigate).observe(document.body,{subtree:true,childList:true,characterData:true});
    } else {
        timer=window.setInterval(function(){
            navigate();
            if(opened && (!window.previewDocsDemo || docsOpened) && timer){window.clearInterval(timer);timer=null;}
        },150);
    }
    navigate();
}());
