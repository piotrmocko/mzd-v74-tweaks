/**
 * Resident code of GUI modules: usb/lib/gui-runtime/residents.js.
 *
 * Residents keep state for the life of the page (booted scripts, registrations, views, timers), so that life
 * is one chain of named steps on one page. The report shows which step failed.
 *
 * Uses the built-in Node test runner (node:test). Plain `node` runs it too, as CI does.
 * Run:      node --test tests/installer/test-gui-residents.cjs
 * Coverage: node --test --experimental-test-coverage tests/installer/test-gui-residents.cjs
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const file = path.join(__dirname, "../../usb/lib/gui-runtime/residents.js");

function createNode(tag) {
  const children = [];
  return {
    tag,
    id: "",
    style: {},
    children,
    className: "",
    textContent: "",
    parentNode: null,
    appendChild(x) {
      children.push(x);
      x.parentNode = this;
    },
    removeChild(x) {
      const idx = children.indexOf(x);
      if (idx >= 0) children.splice(idx, 1);
      x.parentNode = null;
    },
    set innerHTML(v) {
      for (const c of children) c.parentNode = null;
      children.length = 0;
    }
  };
}

// A fresh page with fake timers, document head and GUI services, and the residents code loaded into it.
function page(customFw) {
  const timers = new Map();
  const events = {};
  const scripts = [];
  const calls = [];
  let next = 0;

  const head = createNode("head");
  head.appendChild = function (x) {
    scripts.push(x);
    this.children.push(x);
    x.parentNode = this;
  };
  head.removeChild = function (x) {
    const idx = scripts.indexOf(x);
    if (idx >= 0) scripts.splice(idx, 1);
    const cIdx = this.children.indexOf(x);
    if (cIdx >= 0) this.children.splice(cIdx, 1);
    x.parentNode = null;
  };

  const body = createNode("body");
  const elementsById = {};

  const window = {
    setTimeout(fn) {
      timers.set(++next, fn);
      return next;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
    addEventListener(name, fn) {
      events[name] = fn;
    },
    MzdGuiServices: {
      request(id, op, args, cb) {
        calls.push({ id, op, args });
        cb(null, { ok: true });
      }
    },
    framework: customFw || null
  };

  const document = {
    head,
    body,
    documentElement: {
      contains(node) {
        let cur = node;
        while (cur) {
          if (cur === document.documentElement || cur === head || cur === body) return true;
          cur = cur.parentNode;
        }
        return true;
      }
    },
    createElement(tag) {
      const el = createNode(tag);
      return el;
    },
    getElementById(id) {
      if (elementsById[id]) return elementsById[id];
      function findIn(node) {
        if (!node) return null;
        if (node.id === id) return node;
        if (node.children) {
          for (const c of node.children) {
            const found = findIn(c);
            if (found) return found;
          }
        }
        return null;
      }
      return findIn(head) || findIn(body);
    },
    getElementsByTagName(name) {
      if (name === "head") return [head];
      if (name === "body") return [body];
      return [];
    }
  };

  vm.runInNewContext(
    fs.readFileSync(file, "utf8"),
    { window, document },
    { filename: file }
  );

  return { api: window.MzdGuiResidents, window, document, timers, scripts, calls, elementsById };
}

// A GUI module entry with a resident script and a service.
const entry = (id) => ({
  id,
  resident: "/data_persist/mzd-tweaks/gui/modules/" + id + "/assets/resident.js",
  service: "assets/service.lua"
});

test("residents lifecycle", async (t) => {
  const { api, timers, scripts, calls } = page();
  let context;
  let stops = 0;
  let messages = 0;
  let closed = 0;
  const source = {};
  const view = { source, token: "token" };

  await t.test("boots only the modules that have a resident script", () => {
    api.start([entry("one"), entry("two"), { id: "lazy" }]);
    assert.equal(scripts.length, 2);
  });

  await t.test(
    "registers a booted resident once, refuses a second and an unknown one",
    () => {
      assert(
        api.register("one", (ctx) => {
          context = ctx;
          ctx.onDispose(() => stops++);
          ctx.onMessage(() => messages++);
          ctx.onViewClose(() => closed++);
        })
      );
      assert(!api.register("one", () => {}));
      assert(!api.register("unknown", () => {}));
    }
  );

  await t.test("does not boot a resident twice", () => {
    api.start([entry("one")]);
    assert.equal(scripts.length, 2, "no duplicate boot");
  });

  await t.test(
    "accepts view messages only from the view's window with its token",
    () => {
      api.view("one", view);
      api.message("one", { source: {}, data: { token: "token" } });
      api.message("one", { source, data: { token: "wrong" } });
      assert.equal(messages, 0);
      api.message("one", { source, data: { token: "token" } });
      assert.equal(messages, 1);
    }
  );

  await t.test("scopes service requests to the resident", () => {
    context.service.request("get", {}, (err, result) => assert(result.ok));
    assert.equal(calls[0].id, "one");
  });

  await t.test(
    "closing the view notifies the resident but does not stop it",
    () => {
      api.view("one", null);
      assert.equal(closed, 1);
      assert.equal(stops, 0, "closing a view does not stop its resident");
      assert.equal(context.view(), null);
      api.message("one", { source, data: { token: "token" } });
      assert.equal(messages, 1);
    }
  );

  await t.test("refuses a late registration after the boot timeout", () => {
    assert.equal(timers.size, 1);
    [...timers.values()][0]();
    assert(
      !api.register("two", () => {}),
      "late registration after timeout refused"
    );
  });

  await t.test("stopping is idempotent and removes the script", () => {
    api.stop("one");
    api.stop("one");
    assert.equal(stops, 1);
    assert.equal(scripts.length, 0);
  });

  await t.test("a failing registration is refused and disposed", () => {
    api.start([entry("bad")]);
    assert(
      !api.register("bad", (ctx) => {
        ctx.onDispose(() => stops++);
        throw Error("fixture");
      })
    );
    assert.equal(stops, 2);
  });

  await t.test("disposing is idempotent and clears the timers", () => {
    api.dispose();
    api.dispose();
    assert.equal(stops, 2);
    assert.equal(timers.size, 0);
  });
});

test("residents service request bridge", async (t) => {
  const { api, window } = page();
  const source = {
    sent: [],
    postMessage(data) {
      this.sent.push(data);
    }
  };
  const token = "srv-token-456";
  let residentContext;

  api.start([
    { id: "srv-mod", resident: "/data_persist/mzd-tweaks/gui/modules/srv-mod/assets/resident.js", service: "service.lua" },
    { id: "fallback-mod", resident: "/data_persist/mzd-tweaks/gui/modules/fallback-mod/assets/resident.js", service: "service.lua" },
    { id: "no-srv-mod", resident: "/data_persist/mzd-tweaks/gui/modules/no-srv-mod/assets/resident.js" }
  ]);

  api.register("srv-mod", (ctx) => {
    residentContext = ctx;
    ctx.onServiceRequest((op, args, cb) => {
      if (op === "success") {
        cb(null, { answer: args.input * 2 });
      } else if (op === "fail") {
        cb("Operation refused");
      } else if (op === "crash") {
        throw new Error("Handler exploded");
      } else if (op === "falsy-bool") {
        cb(null, false);
      } else if (op === "falsy-zero") {
        cb(null, 0);
      } else if (op === "falsy-str") {
        cb(null, "");
      }
    });
  });

  api.register("fallback-mod", () => {});
  api.register("no-srv-mod", () => {});

  api.view("srv-mod", { source, token });

  await t.test("dispatches request to resident handler and returns result", () => {
    source.sent.length = 0;
    api.message("srv-mod", {
      source,
      data: {
        type: "mzd-gui-service-request",
        token,
        id: 101,
        operation: "success",
        args: { input: 21 }
      }
    });

    assert.equal(source.sent.length, 1);
    assert.deepEqual(JSON.parse(JSON.stringify(source.sent[0])), {
      type: "mzd-gui-service-result",
      token,
      id: 101,
      error: null,
      result: { answer: 42 }
    });
  });

  await t.test("returns error when resident callback returns error", () => {
    source.sent.length = 0;
    api.message("srv-mod", {
      source,
      data: {
        type: "mzd-gui-service-request",
        token,
        id: 102,
        operation: "fail",
        args: {}
      }
    });

    assert.equal(source.sent.length, 1);
    assert.deepEqual(JSON.parse(JSON.stringify(source.sent[0])), {
      type: "mzd-gui-service-result",
      token,
      id: 102,
      error: "Operation refused",
      result: null
    });
  });

  await t.test("catches thrown handler exception and returns error message", () => {
    source.sent.length = 0;
    api.message("srv-mod", {
      source,
      data: {
        type: "mzd-gui-service-request",
        token,
        id: 103,
        operation: "crash",
        args: {}
      }
    });

    assert.equal(source.sent.length, 1);
    assert.equal(source.sent[0].type, "mzd-gui-service-result");
    assert.equal(source.sent[0].id, 103);
    assert.equal(source.sent[0].error, "Handler exploded");
  });

  await t.test("mzd-gui-notify does not leak into resident onMessage handler", () => {
    let receivedMessage = null;
    residentContext.onMessage((ev) => {
      receivedMessage = ev.data;
    });
    api.message("srv-mod", {
      source,
      data: {
        type: "mzd-gui-notify",
        token,
        text: "Test notification",
        isError: false
      }
    });
    assert.equal(receivedMessage, null, "mzd-gui-notify must not leak into resident onMessage");
  });

  await t.test("resident handler returns valid falsy results (false, 0, '') without coercion to null", () => {
    const cases = [
      { op: "falsy-bool", expected: false },
      { op: "falsy-zero", expected: 0 },
      { op: "falsy-str", expected: "" }
    ];
    let reqId = 200;
    for (const c of cases) {
      source.sent.length = 0;
      api.message("srv-mod", {
        source,
        data: {
          type: "mzd-gui-service-request",
          token,
          id: ++reqId,
          operation: c.op,
          args: {}
        }
      });

      assert.equal(source.sent.length, 1);
      assert.equal(source.sent[0].type, "mzd-gui-service-result");
      assert.equal(source.sent[0].id, reqId);
      assert.equal(source.sent[0].error, null);
      assert.strictEqual(source.sent[0].result, c.expected);
    }
  });

  await t.test("falls back to MzdGuiServices when no serviceRequest handler registered", () => {
    const fbSource = {
      sent: [],
      postMessage(data) { this.sent.push(data); }
    };
    api.view("fallback-mod", { source: fbSource, token: "fb-token" });

    api.message("fallback-mod", {
      source: fbSource,
      data: {
        type: "mzd-gui-service-request",
        token: "fb-token",
        id: 104,
        operation: "stock-op",
        args: { a: 1 }
      }
    });

    assert.equal(fbSource.sent.length, 1);
    assert.deepEqual(JSON.parse(JSON.stringify(fbSource.sent[0])), {
      type: "mzd-gui-service-result",
      token: "fb-token",
      id: 104,
      error: null,
      result: { ok: true }
    });
  });

  await t.test("MzdGuiServices fallback preserves valid falsy results (false, 0, '') without coercion to null", () => {
    const fbSource = {
      sent: [],
      postMessage(data) { this.sent.push(data); }
    };
    api.view("fallback-mod", { source: fbSource, token: "fb-token" });

    const falsyCases = [false, 0, ""];
    let reqId = 300;
    for (const val of falsyCases) {
      fbSource.sent.length = 0;
      const origReq = window.MzdGuiServices.request;
      window.MzdGuiServices.request = (id, op, args, cb) => { cb(null, val); };

      api.message("fallback-mod", {
        source: fbSource,
        data: {
          type: "mzd-gui-service-request",
          token: "fb-token",
          id: ++reqId,
          operation: "falsy-op",
          args: {}
        }
      });

      assert.equal(fbSource.sent.length, 1);
      assert.equal(fbSource.sent[0].error, null);
      assert.strictEqual(fbSource.sent[0].result, val);
      window.MzdGuiServices.request = origReq;
    }
  });

  await t.test("returns unavailable error when module has no service", () => {
    const noSrvSource = {
      sent: [],
      postMessage(data) { this.sent.push(data); }
    };
    api.view("no-srv-mod", { source: noSrvSource, token: "no-token" });

    api.message("no-srv-mod", {
      source: noSrvSource,
      data: {
        type: "mzd-gui-service-request",
        token: "no-token",
        id: 105,
        operation: "any-op",
        args: {}
      }
    });

    assert.equal(noSrvSource.sent.length, 1);
    assert.equal(noSrvSource.sent[0].error, "Module service is unavailable.");
  });
});

test("residents notifications, units and applications context", async (t) => {
  const sbns = [];
  const systemApp = {
    _currentContextTemplate: {
      lastEvent: null,
      handleControllerEvent(e) { this.lastEvent = e; },
      list2Ctrl: {
        restoredLines: false,
        setLineNumbers() { this.restoredLines = true; }
      }
    }
  };

  const fw = {
    currApp: "system",
    currCtxt: "Applications",
    getCurrentApp() { return this.currApp; },
    getCurrCtxtId() { return this.currCtxt; },
    getAppInstance(app) {
      if (app === "system") return systemApp;
      return null;
    },
    common: {
      sbName: "",
      setSbName(v) { this.sbName = v; },
      setSbNameId(app, id) { this.sbName = id; },
      startTimedSbn(uiaId, sbnId, type, props) {
        sbns.push({ uiaId, sbnId, type, props });
      }
    },
    localize: {
      getDistanceUnit() { return "Miles"; },
      getTemperatureUnit() { return "Fahrenheit"; },
      getCurrentLanguage() { return "en_US"; }
    }
  };

  const { api, document } = page(fw);

  await t.test("inApplications returns true only when app=system and ctxt=Applications", () => {
    assert.equal(api.inApplications(), true);
    fw.currApp = "settings";
    assert.equal(api.inApplications(), false);
    fw.currApp = "system";
    fw.currCtxt = "Diagnostics";
    assert.equal(api.inApplications(), false);
    fw.currCtxt = "Applications";
    assert.equal(api.inApplications(), true);
  });

  await t.test("inApplications safely returns false when fw.getCurrCtxtId is not a function", () => {
    const origGetCtxt = fw.getCurrCtxtId;
    delete fw.getCurrCtxtId;
    assert.doesNotThrow(() => {
      assert.equal(api.inApplications(), false);
    });
    fw.getCurrCtxtId = "not-a-function";
    assert.doesNotThrow(() => {
      assert.equal(api.inApplications(), false);
    });
    fw.getCurrCtxtId = origGetCtxt;
    assert.equal(api.inApplications(), true);
  });

  await t.test("notify creates Style02 SBN for short text without font override", () => {
    sbns.length = 0;
    const ok = api.notify("test-app", "Short notice", false);
    assert.equal(ok, true);
    assert.equal(sbns.length, 1);
    assert.equal(sbns[0].uiaId, "test-app");
    assert.equal(sbns[0].type, "typeD");
    assert.equal(sbns[0].props.sbnStyle, "Style02");
    assert.equal(sbns[0].props.text1, "Short notice");

    const style = document.getElementById("mzd-gui-sbn-style");
    assert(style);
    assert.equal(style.textContent, "");
  });

  await t.test("notify successfully starts SBN toast for non-resident module ID", () => {
    sbns.length = 0;
    // Calling notify for a non-resident module ID (e.g. game or simple extension without resident.js)
    const ok = api.notify("minesweeper", "New high score!", false);
    assert.equal(ok, true);
    assert.equal(sbns.length, 1);
    assert.equal(sbns[0].uiaId, "minesweeper");
    assert.equal(sbns[0].type, "typeD");
    assert.equal(sbns[0].props.text1, "New high score!");

    const okErr = api.notify("tetris", "Score save error", true);
    assert.equal(okErr, true);
    assert.equal(sbns.length, 2);
    assert.equal(sbns[1].uiaId, "tetris");
    assert.equal(sbns[1].type, "errorNotification");
    assert.equal(sbns[1].props.text1, "Score save error");
    assert.equal(sbns[1].props.imagePath1, "common/images/icons/IcnSbnSystemError.png");
  });

  await t.test("notify applies 26px font override for text exceeding 34 chars", () => {
    sbns.length = 0;
    const exact34 = "1234567890123456789012345678901234";
    api.notify("test-app", exact34, false);
    let style = document.getElementById("mzd-gui-sbn-style");
    assert.equal(style.textContent, "");

    const exact35 = "Select at least one slideshow image";
    api.notify("test-app", exact35, true);
    assert.equal(sbns.length, 2);
    assert.equal(sbns[1].type, "errorNotification");
    assert.equal(sbns[1].props.text1, exact35);

    style = document.getElementById("mzd-gui-sbn-style");
    assert(style);
    assert(style.textContent.includes("font-size: 26px !important"));
  });

  await t.test("units converts framework localization values", () => {
    const u1 = api.units("mod");
    assert.equal(u1.speedUnit, "mph");
    assert.equal(u1.distanceUnit, "mi");
    assert.equal(u1.tempUnit, "F");
    assert.equal(u1.language, "en_US");

    fw.localize.getDistanceUnit = () => "Kilometers";
    fw.localize.getTemperatureUnit = () => "Celsius";
    fw.localize.getCurrentLanguage = () => "de_DE";

    const u2 = api.units("mod");
    assert.equal(u2.speedUnit, "kmh");
    assert.equal(u2.distanceUnit, "km");
    assert.equal(u2.tempUnit, "C");
    assert.equal(u2.language, "de_DE");
  });

  await t.test("returnToApplications hands focus back to template and sets Applications title", () => {
    fw.currApp = "system";
    fw.currCtxt = "Applications";
    api.returnToApplications();
    const appInst = fw.getAppInstance("system");
    assert.equal(appInst._currentContextTemplate.lastEvent, "acceptFocusFromLeft");
    assert.equal(appInst._currentContextTemplate.list2Ctrl.restoredLines, true);
    assert.equal(fw.common.sbName, "Applications");
  });
});

test("createNativeMenu full features", async (t) => {
  let instantiatedControl = null;
  const controlEvents = [];
  const loadingStates = [];
  const appTemplateEvents = [];
  let appLinesRestored = 0;
  let instantiatedTemplate = null;
  let capturedContext = { focussedItem: 0, topItem: 0 };
  let statusTitle = "";

  const customFw = {
    currApp: "system",
    currCtxt: "Applications",
    getCurrentApp() { return this.currApp; },
    getCurrCtxtId() { return this.currCtxt; },
    getAppInstance() {
      return {
        _currentContextTemplate: {
          handleControllerEvent(e) { appTemplateEvents.push(e); },
          list2Ctrl: { setLineNumbers() { appLinesRestored++; } }
        }
      };
    },
    common: {
      setSbName(name) { statusTitle = name; },
      setSbNameId(app, id) { statusTitle = id; }
    },
    _templatesLoaded: { Dialog3Tmplt: { isLoaded: true } },
    _controlsLoaded: { Dialog3Ctrl: { isLoaded: true }, ButtonCtrl: { isLoaded: true } },
    instantiateControl(app, container, type, config) {
      instantiatedControl = {
        container,
        type,
        config,
        dataList: config.dataList,
        handleControllerEvent(event) {
          controlEvents.push(event);
          return "consumed";
        },
        getContextCapture() {
          return capturedContext;
        },
        restoreContext(ctx) {
          capturedContext = ctx;
        },
        setDataListAndUpdateItems(dl) {
          this.dataList = dl;
        },
        setLoading(state) {
          loadingStates.push(state);
        }
      };
      return instantiatedControl;
    },
    destroyControl(ctrl) {
      if (ctrl === instantiatedControl) instantiatedControl = null;
    },
    instantiateTemplate(app, container, type, config) {
      instantiatedTemplate = {
        container,
        type,
        config,
        dialog3Ctrl: config.Dialog3Ctrl,
        handleControllerEvent(event) {
          controlEvents.push("dialog:" + event);
          return "consumed";
        },
        cleanUp() {
          this.cleanedUp = true;
        }
      };
      return instantiatedTemplate;
    }
  };

  const { api, window, timers } = page(customFw);
  window.Dialog3Tmplt = function () {};

  function makeFrame() {
    const parent = createNode("div");
    const frame = createNode("iframe");
    frame.contentWindow = {
      messages: [],
      postMessage(msg) { this.messages.push(msg); }
    };
    parent.appendChild(frame);
    return { parent, frame };
  }

  await t.test("renders menu items, formats labels and handles selection", () => {
    const { frame } = makeFrame();
    const menu = api.createNativeMenu({ prefix: "custom" });
    const token = "tok-menu-1";

    menu.render(frame, token, {
      title: "WallpaperConfig.png",
      page: "main",
      index: 1,
      rows: [
        { id: "opt-1", label: "Option 1" },
        { id: "opt-2", label: "Option 2", checkable: true, checked: true, radio: true },
        { label: "Option 3", detail: "Subtitle detail", caret: true },
        { label: "Option 4", disabled: true, disabledStyleMod: "white", styleMod: "bold", background: "grey" },
        { label: "Resolution DPI", itemStyle: "styleStep", value: 141, min: 100, max: 160, increment: 1, spinner: true }
      ]
    });

    assert.equal(statusTitle, "WallpaperConfig");
    assert(instantiatedControl);
    assert.equal(instantiatedControl.config.loadingOverlayEnabled, false);
    assert(loadingStates.includes(false));
    assert.equal(instantiatedControl.config.focussedItem, 1);

    const items = instantiatedControl.config.dataList.items;
    assert.equal(items.length, 5);
    assert.equal(items[0].appData.id, "opt-1");
    assert.equal(items[0].appData.page, "main");
    assert.equal(items[2].appData.id, "");
    assert.equal(items[2].appData.page, "main");
    assert.equal(items[0].text1, "Option 1");
    assert.equal(items[0].itemStyle, "style01");

    assert.equal(items[1].text1, "Option 2");
    assert.equal(items[1].itemStyle, "style03");
    assert.equal(items[1].image1, "radio");
    assert.equal(items[1].checked, true);

    assert.equal(items[2].text1, "Option 3");
    assert.equal(items[2].label1, "Subtitle detail");
    assert.equal(items[2].itemStyle, "style06");
    assert.equal(items[2].hasCaret, true);

    assert.equal(items[3].disabled, true);
    assert.equal(items[3].disabledStyleMod, "white");
    assert.equal(items[3].styleMod, "bold");
    assert.equal(items[3].background, "grey");
    assert.equal(items[0].styleMod, undefined);

    assert.equal(items[4].itemStyle, "styleStep");
    assert.equal(items[4].label1, "Resolution DPI");
    assert.equal(items[4].label2, "141");
    assert.equal(items[4].text1, "Resolution DPI", "OEM List2 locks focus while a row has an empty text1");
    assert.equal(items[4].min, 100);
    assert.equal(items[4].max, 160);
    assert.equal(items[4].increment, 1);
    assert.equal(items[4].image1, "common/controls/List2/images/IcnStatBgFunctions_Refreshing_01.png");

    // Test selection callback triggering postMessage
    instantiatedControl.config.selectCallback(instantiatedControl, { itemIndex: 2 });
    assert.equal(timers.size, 1);
    let cb = [...timers.values()][0];
    timers.clear();
    cb();

    assert.equal(frame.contentWindow.messages.length, 1);
    assert.equal(frame.contentWindow.messages[0].type, "custom-native-select");
    assert.equal(frame.contentWindow.messages[0].token, token);
    assert.equal(frame.contentWindow.messages[0].index, 2);

    // Test styleStep selection with params
    instantiatedControl.config.selectCallback(instantiatedControl, { itemIndex: 4 }, { value: 142, finalAdjustment: true });
    assert.equal(instantiatedControl.dataList.items[4].value, 142);
    assert.equal(instantiatedControl.dataList.items[4].label2, "142");
    assert.equal(timers.size, 1);
    cb = [...timers.values()][0];
    timers.clear();
    cb();

    assert.equal(frame.contentWindow.messages.length, 2);
    assert.equal(frame.contentWindow.messages[1].index, 4);
    assert.deepEqual(frame.contentWindow.messages[1].params, { value: 142, finalAdjustment: true });

    // Verify style element in container
    const container = instantiatedControl.container;
    const styles = container.children.filter(c => c.tag === "style");
    assert(styles.some(s => s.textContent.includes(".ListItem.styleStep .label1{width:320px!important;}")));

    menu.close();
    assert.equal(container.parentNode, null, "Container removed on close");
  });

  await t.test("the saving spinner replaces the leading image of every row style", () => {
    const { frame } = makeFrame();
    const menu = api.createNativeMenu({ prefix: "custom" });
    const spinner = "common/controls/List2/images/IcnStatBgFunctions_Refreshing_01.png";

    menu.render(frame, "tok-spinner", {
      title: "Spinner",
      page: "main",
      rows: [
        { label: "Plain", spinner: true },
        { label: "Detail", detail: "Value", caret: true, spinner: true },
        { label: "Toggle", itemStyle: "styleOnOff", checked: true, spinner: true },
        { label: "Choice", checkable: true, checked: true, spinner: true },
        { label: "Saving flag", saving: true },
        { label: "Step", itemStyle: "styleStep", value: 3, min: 1, max: 5, spinner: true },
        { label: "Idle choice", checkable: true, checked: true },
        { label: "Idle radio", checkable: true, radio: true, checked: true },
        { label: "Icon", image1: "common/images/icons/own.png" },
        { label: "Icon while saving", image1: "common/images/icons/own.png", spinner: true },
        { label: "Idle toggle", itemStyle: "styleOnOff", checked: false },
        { label: "Idle step", itemStyle: "styleStep", value: 3, min: 1, max: 5, image1: "common/images/icons/own.png" }
      ]
    });

    const items = instantiatedControl.config.dataList.items;
    assert.deepEqual(Array.from(items.slice(0, 6), item => item.image1), new Array(6).fill(spinner),
      "every row style shows the spinner while saving, even a checkable one");
    assert.deepEqual(Array.from(items.slice(6), item => item.image1),
      ["tick", "radio", "common/images/icons/own.png", spinner, "", "common/images/icons/own.png"],
      "an idle row keeps its own image");
    assert.equal(items[2].itemStyle, "styleOnOff");
    assert.equal(items[2].value, 1);
    assert.equal(items[3].checked, true, "a saving choice keeps its checked state");

    const css = instantiatedControl.container.children.filter(c => c.tag === "style").map(c => c.textContent).join("");
    assert(css.includes('.ListItem .image1[style*="Refreshing"]{'), "the spinner turns on every row style");
    assert(!css.includes("styleStep.saving"), "the animation is not limited to stepper rows");

    menu.close();
  });

  await t.test("forwards text2 onto two-line List2Ctrl items and omits it when absent", () => {
    const { frame } = makeFrame();
    const menu = api.createNativeMenu({ prefix: "custom" });

    menu.render(frame, "tok-text2", {
      title: "TwoLine",
      page: "main",
      rows: [
        { label: "Single line" },
        {
          label: "Two-line toggle",
          itemStyle: "style05",
          text2: "Secondary hint text",
          image2: "common/controls/List2/images/IcnListCheck_Checked_En.png"
        },
        {
          label: "Two-line plain",
          itemStyle: "style04",
          text2: "Another hint"
        }
      ]
    });

    const items = instantiatedControl.config.dataList.items;
    assert.equal(items[0].text2Id, undefined);
    assert.equal(items[0].text2, undefined);
    assert.equal(items[1].itemStyle, "style05");
    assert.equal(items[1].text1, "Two-line toggle");
    assert.equal(items[1].text2Id, null);
    assert.equal(items[1].text2, "Secondary hint text");
    assert.equal(items[1].image2, "common/controls/List2/images/IcnListCheck_Checked_En.png");
    assert.equal(items[2].itemStyle, "style04");
    assert.equal(items[2].text2Id, null);
    assert.equal(items[2].text2, "Another hint");

    menu.close();
  });

  await t.test("dispatches rotary and directional input to control", () => {
    const { frame } = makeFrame();
    const menu = api.createNativeMenu({ prefix: "custom" });
    const token = "tok-input";

    menu.render(frame, token, {
      title: "InputTest",
      page: "main",
      rows: [{ label: "Row 1" }, { label: "Row 2" }]
    });

    controlEvents.length = 0;
    frame.contentWindow.messages.length = 0;

    menu.input(frame, token, "rotateRight", "step");
    assert(controlEvents.includes("cw"));

    menu.input(frame, token, "rotateLeft", "step");
    assert(controlEvents.includes("ccw"));

    menu.input(frame, token, "down", "step");
    assert(controlEvents.includes("downStart"));
    assert(controlEvents.includes("down"));

    assert.equal(frame.contentWindow.messages.length, 3);
    assert.equal(frame.contentWindow.messages[2].type, "custom-native-focus");
    assert.equal(frame.contentWindow.messages[2].index, 0);

    menu.close();
  });

  await t.test("split preview pane renders safe image and ignores untrusted URL", () => {
    const { frame } = makeFrame();
    const menu = api.createNativeMenu({ prefix: "custom", split: true });
    const token = "tok-split";

    menu.render(frame, token, {
      title: "SplitTest",
      page: "split",
      split: true,
      rows: [{ label: "Item" }],
      rightPreview: {
        url: "http://localhost:8091/usb-image/sample.jpg",
        label: "Sample Wallpaper"
      }
    });

    const session = menu.getSession();
    assert(session.previewPane);
    const img = session.previewPane.children.find((c) => c.tag === "img");
    assert(img);
    assert.equal(img.src, "http://localhost:8091/usb-image/sample.jpg");

    const caption = session.previewPane.children.find((c) => c.tag === "div");
    assert(caption);
    assert.equal(caption.textContent, "Sample Wallpaper");

    // Untrusted URL should not render an img tag
    menu.render(frame, token, {
      title: "SplitTest",
      page: "split-untrusted",
      split: true,
      rows: [{ label: "Item" }],
      rightPreview: {
        url: "https://evil.example.com/exploit.jpg",
        error: "Untrusted source"
      }
    });

    const untrustedImg = session.previewPane.children.find((c) => c.tag === "img");
    assert.equal(untrustedImg, undefined);
    const errorCaption = session.previewPane.children.find((c) => c.tag === "div");
    assert.equal(errorCaption.textContent, "Untrusted source");

    // Base64 PNG data URL generated by preview services should be accepted
    const base64Url = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    menu.render(frame, token, {
      title: "SplitTest",
      page: "split-base64",
      split: true,
      rows: [{ label: "Item" }],
      rightPreview: {
        url: base64Url,
        label: "Preview Artwork.png"
      }
    });

    const b64Img = session.previewPane.children.find((c) => c.tag === "img");
    assert(b64Img);
    assert.equal(b64Img.src, base64Url);
    const b64Caption = session.previewPane.children.find((c) => c.tag === "div");
    assert(b64Caption);
    assert.equal(b64Caption.textContent, "Preview Artwork", "caption strips file extension");

    // Untrusted data scheme (non-PNG) should not render an img tag
    menu.render(frame, token, {
      title: "SplitTest",
      page: "split-bad-data",
      split: true,
      rows: [{ label: "Item" }],
      rightPreview: {
        url: "data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==",
        error: "Bad data URL"
      }
    });

    const badDataImg = session.previewPane.children.find((c) => c.tag === "img");
    assert.equal(badDataImg, undefined);

    // Leaving split view must reset container class name and hide preview pane
    menu.render(frame, token, {
      title: "NormalView",
      page: "home",
      split: false,
      rows: [{ label: "Home Item" }]
    });
    assert.equal(session.container.className, "TemplateWithStatusLeft List2Tmplt mzd-custom-menu");
    assert.equal(session.previewPane.style.display, "none");

    menu.close();
  });

  await t.test("splitClass customizes split container class name and style rules", () => {
    const { frame } = makeFrame();
    const menu = api.createNativeMenu({ prefix: "custom", splitClass: "customSplitClass" });
    const token = "tok-custom-split";

    menu.render(frame, token, {
      title: "CustomSplitTest",
      page: "split",
      split: true,
      rows: [{ label: "Item" }]
    });

    const session = menu.getSession();
    assert.equal(session.container.className, "TemplateWithStatusLeft List2Tmplt mzd-custom-menu customSplitClass");
    assert(session.splitStyle);
    assert(session.splitStyle.textContent.indexOf(".customSplitClass .List2Ctrl") >= 0);

    menu.close();
  });

  await t.test("splitClass sanitizes leading dots, whitespace, and falls back to default", () => {
    const { frame: frame1 } = makeFrame();
    const menuDot = api.createNativeMenu({ prefix: "custom", splitClass: "  .dottedSplit  " });
    const token1 = "tok-dot-split";

    menuDot.render(frame1, token1, {
      title: "DotSplitTest",
      page: "split",
      split: true,
      rows: [{ label: "Item" }]
    });

    const session1 = menuDot.getSession();
    assert.equal(session1.container.className, "TemplateWithStatusLeft List2Tmplt mzd-custom-menu dottedSplit");
    assert(session1.splitStyle.textContent.indexOf(".dottedSplit .List2Ctrl") >= 0);
    menuDot.close();

    const { frame: frame2 } = makeFrame();
    const menuBlank = api.createNativeMenu({ prefix: "custom", split: true, splitClass: "   " });
    const token2 = "tok-blank-split";

    menuBlank.render(frame2, token2, {
      title: "BlankSplitTest",
      page: "split",
      split: true,
      rows: [{ label: "Item" }]
    });

    const session2 = menuBlank.getSession();
    assert.equal(session2.container.className, "TemplateWithStatusLeft List2Tmplt mzd-custom-menu wallpaperImportSplit");
    assert(session2.splitStyle.textContent.indexOf(".wallpaperImportSplit .List2Ctrl") >= 0);
    menuBlank.close();
  });

  await t.test("confirmation dialog lifecycle and select callback", () => {
    const { frame } = makeFrame();
    const menu = api.createNativeMenu({ prefix: "custom", dialog: true });
    const token = "tok-dialog";

    menu.render(frame, token, {
      title: "DialogTest",
      page: "p1",
      rows: [{ label: "Show Dialog" }]
    });

    frame.contentWindow.messages.length = 0;

    menu.dialog(frame, token, {
      text: "Confirm delete?",
      initialFocus: 1,
      buttons: [
        { value: "cancel", label: "Cancel" },
        { value: "confirm", label: "Delete" }
      ]
    });

    assert(instantiatedTemplate);
    assert.equal(instantiatedTemplate.dialog3Ctrl.buttonCount, 2);
    assert.equal(instantiatedTemplate.dialog3Ctrl.initialFocus, 1);
    assert.equal(instantiatedTemplate.dialog3Ctrl.text1, "Confirm delete?");

    // Simulate clicking Confirm
    instantiatedTemplate.dialog3Ctrl.defaultSelectCallback(null, "confirm");

    assert.equal(frame.contentWindow.messages.length, 1);
    assert.equal(frame.contentWindow.messages[0].type, "custom-native-dialog-select");
    assert.equal(frame.contentWindow.messages[0].value, "confirm");

    // Close dialog
    menu.dialog(frame, token, null);
    assert.equal(menu.getSession().dialog, null);
    assert.equal(menu.getSession().signature, null, "dialog destruction clears signature to allow DOM check state resync");

    // Compact titled informational dialog applies mzd-dialog-compact and titleStyle01
    menu.dialog(frame, token, {
      title: "Info title",
      text: "Info body",
      smallText: true,
      buttons: [{ value: "ok", labelId: "common.Ok", label: "OK" }]
    });
    assert.equal(menu.getSession().dialog.container.className, "mzd-dialog-compact");
    assert.equal(instantiatedTemplate.dialog3Ctrl.titleStyle, "titleStyle01");
    assert.equal(instantiatedTemplate.dialog3Ctrl.title, "Info title");
    assert.equal(instantiatedTemplate.dialog3Ctrl.buttonCount, 1);
    menu.dialog(frame, token, null);

    // Re-rendering after dialog destruction must call setDataListAndUpdateItems even with identical menu
    let itemsUpdated = false;
    instantiatedControl.setDataListAndUpdateItems = () => { itemsUpdated = true; };
    menu.render(frame, token, {
      title: "DialogTest",
      page: "p1",
      rows: [{ label: "Show Dialog" }]
    });
    assert.equal(itemsUpdated, true, "render resynchronizes items when signature was cleared by dialog destroy");

    // selectCallback on control must also clear session.signature
    assert.notEqual(menu.getSession().signature, null);
    instantiatedControl.config.selectCallback(instantiatedControl, { appData: { index: 0 } });
    assert.equal(menu.getSession().signature, null, "selectCallback clears signature");

    menu.close();
  });

  await t.test("close() defaults leaving to true and returns to Applications", () => {
    const { frame } = makeFrame();
    const menu = api.createNativeMenu({ prefix: "custom" });
    const token = "tok-close";

    menu.render(frame, token, {
      title: "CloseTest",
      page: "p1",
      rows: [{ label: "Row" }]
    });

    appTemplateEvents.length = 0;
    appLinesRestored = 0;
    statusTitle = "CloseTest";

    // close() without arguments defaults leaving to true
    menu.close();

    assert.equal(statusTitle, "Applications");
    assert(appTemplateEvents.includes("acceptFocusFromLeft"));
    assert.equal(appLinesRestored, 1);
  });

  await t.test("close(false) does not return to Applications", () => {
    const { frame } = makeFrame();
    const menu = api.createNativeMenu({ prefix: "custom" });
    const token = "tok-close-false";

    menu.render(frame, token, {
      title: "StayOpen",
      page: "p1",
      rows: [{ label: "Row" }]
    });

    appTemplateEvents.length = 0;
    appLinesRestored = 0;
    statusTitle = "StayOpen";

    // close(false) should NOT restore Applications
    menu.close(false);

    assert.equal(statusTitle, "StayOpen");
    assert.equal(appTemplateEvents.length, 0);
    assert.equal(appLinesRestored, 0);

    // close(false) followed by close() restores Applications
    const menuSecond = api.createNativeMenu({ prefix: "custom" });
    menuSecond.render(frame, token, {
      title: "SecondMenu",
      page: "p1",
      rows: [{ label: "Row" }]
    });

    statusTitle = "SecondMenu";
    appTemplateEvents.length = 0;
    appLinesRestored = 0;

    menuSecond.close(false);

    assert.equal(statusTitle, "SecondMenu");
    assert.equal(appTemplateEvents.length, 0);
    assert.equal(appLinesRestored, 0);

    // close() without arguments restores Applications
    menuSecond.close();
    assert.equal(statusTitle, "Applications");
    assert(appTemplateEvents.includes("acceptFocusFromLeft"));
    assert.equal(appLinesRestored, 1);
  });

  await t.test("createNativeMenu without home: true passes Global.IntentHome through to original sendEventToMmui", () => {
    const mmuiEvents = [];
    customFw.sendEventToMmui = function (app, event) {
      mmuiEvents.push({ app, event });
    };

    const { frame } = makeFrame();
    const menu = api.createNativeMenu({ prefix: "custom" });
    const token = "tok-home-passthrough";

    menu.render(frame, token, {
      title: "HomePassthrough",
      page: "p1",
      rows: [{ label: "Row" }]
    });

    frame.contentWindow.messages.length = 0;
    mmuiEvents.length = 0;

    // Simulate top-left home touch in MZD UI
    customFw.sendEventToMmui("common", "Global.IntentHome");

    // Must NOT post to iframe
    assert.equal(frame.contentWindow.messages.filter(m => m.action === "home").length, 0);
    // Must pass through to original sendEventToMmui
    assert.deepEqual(mmuiEvents, [{ app: "common", event: "Global.IntentHome" }]);

    menu.close();
  });

  await t.test("createNativeMenu with home: true intercepts Global.IntentHome and sends mzd-gui-input home", () => {
    const mmuiEvents = [];
    customFw.sendEventToMmui = function (app, event) {
      mmuiEvents.push({ app, event });
    };

    const { frame } = makeFrame();
    const menu = api.createNativeMenu({ prefix: "custom", home: true });
    const token = "tok-home-intercept";

    menu.render(frame, token, {
      title: "HomeIntercept",
      page: "p1",
      rows: [{ label: "Row" }]
    });

    frame.contentWindow.messages.length = 0;
    mmuiEvents.length = 0;

    // Simulate top-left home touch in MZD UI
    customFw.sendEventToMmui("common", "Global.IntentHome");

    // Must post action: "home" to iframe
    const homeMsgs = frame.contentWindow.messages.filter(m => m.action === "home");
    assert.equal(homeMsgs.length, 1);
    assert.deepEqual(JSON.parse(JSON.stringify(homeMsgs[0])), {
      type: "mzd-gui-input",
      token: token,
      action: "home",
      phase: "step"
    });
    // Must NOT call original sendEventToMmui
    assert.equal(mmuiEvents.length, 0);

    menu.close();
  });

  await t.test("menu.input fallback for action 'home' closes menu and delegates to original sendEventToMmui", () => {
    const mmuiEvents = [];
    customFw.sendEventToMmui = function (app, event) {
      mmuiEvents.push({ app, event });
    };

    const { frame } = makeFrame();
    const menu = api.createNativeMenu({ prefix: "custom" });
    const token = "tok-home-fallback";

    menu.render(frame, token, {
      title: "HomeFallback",
      page: "p1",
      rows: [{ label: "Row" }]
    });

    mmuiEvents.length = 0;

    // 'press' phase should be ignored
    menu.input(frame, token, "home", "press");
    assert.equal(mmuiEvents.length, 0);
    assert.notEqual(menu.getSession(), null);

    // 'step' / 'release' phase closes menu and calls originalSend with Global.IntentHome
    menu.input(frame, token, "home", "step");
    assert.equal(menu.getSession(), null);
    assert.deepEqual(mmuiEvents, [{ app: "common", event: "Global.IntentHome" }]);
  });
});

test("createNativeMenu attach uses widescreen body class for root and container dimensions", () => {
  // The attach() function reads document.body.className at the moment render() is called and
  // adjusts both the root wrapper and the inner List2 container: widescreen shifts left by 25 px
  // and gains 25 px of width to fill the gap left by the narrower side chrome.
  for (const [className, expectedLeft, expectedWidth] of [
    ["", "60px", "740px"],
    ["not-widescreen", "60px", "740px"],
    ["widescreen", "35px", "765px"],
    ["other widescreen layout", "35px", "765px"]
  ]) {
    let control = null;
    const customFw = {
      instantiateControl(app, container, type, config) {
        control = {
          container,
          dataList: config.dataList,
          handleControllerEvent() {},
          getContextCapture() { return {}; },
          setDataListAndUpdateItems(dl) { this.dataList = dl; },
          setLoading() {}
        };
        return control;
      },
      destroyControl() {}
    };

    const { api, document } = page(customFw);
    document.body.className = className;

    const parent = createNode("div");
    const frame = createNode("iframe");
    frame.contentWindow = { messages: [], postMessage(msg) { this.messages.push(msg); } };
    parent.appendChild(frame);

    const menu = api.createNativeMenu({ prefix: "ws-test" });
    menu.render(frame, "tok-ws", { title: "WS", page: "p1", rows: [{ label: "Row" }] });

    // root = frame.parentNode = parent; its cssText carries the left and width
    assert(
      parent.style.cssText.includes("left:" + expectedLeft),
      `root left should be ${expectedLeft} for className "${className}", got cssText: ${parent.style.cssText}`
    );
    assert(
      parent.style.cssText.includes("width:" + expectedWidth),
      `root width should be ${expectedWidth} for className "${className}", got cssText: ${parent.style.cssText}`
    );

    // container is the inner List2 div; its cssText also carries the matching width
    assert(control, `control instantiated for className "${className}"`);
    const container = control.container;
    assert(
      container.style.cssText.includes("width:" + expectedWidth),
      `container width should be ${expectedWidth} for className "${className}", got cssText: ${container.style.cssText}`
    );

    menu.close();
  }
});

test("createNativeMenu attach re-reads widescreen class on each open", () => {
  // The widescreen flag is sampled at attach time, not cached on the page, so toggling
  // the body class between two render() calls must produce different layouts.
  let control = null;
  const customFw = {
    instantiateControl(app, container, type, config) {
      control = {
        container,
        dataList: config.dataList,
        handleControllerEvent() {},
        getContextCapture() { return {}; },
        setDataListAndUpdateItems(dl) { this.dataList = dl; },
        setLoading() {}
      };
      return control;
    },
    destroyControl() {}
  };

  const { api, document } = page(customFw);

  function makeFrame() {
    const parent = createNode("div");
    const frame = createNode("iframe");
    frame.contentWindow = { messages: [], postMessage() {} };
    parent.appendChild(frame);
    return { parent, frame };
  }

  // First open: standard layout
  document.body.className = "";
  const { parent: root1, frame: frame1 } = makeFrame();
  const menu = api.createNativeMenu({ prefix: "ws-toggle" });
  menu.render(frame1, "tok-a", { title: "A", page: "p", rows: [{ label: "R" }] });
  assert(root1.style.cssText.includes("left:60px"), "first open: standard left");
  assert(root1.style.cssText.includes("width:740px"), "first open: standard width");
  menu.close();

  // Second open: widescreen layout (class changed between renders)
  document.body.className = "widescreen";
  const { parent: root2, frame: frame2 } = makeFrame();
  menu.render(frame2, "tok-b", { title: "B", page: "p", rows: [{ label: "R" }] });
  assert(root2.style.cssText.includes("left:35px"), "second open: widescreen left");
  assert(root2.style.cssText.includes("width:765px"), "second open: widescreen width");
  menu.close();
});
