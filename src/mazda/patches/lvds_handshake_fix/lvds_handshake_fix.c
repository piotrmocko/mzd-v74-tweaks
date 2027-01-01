/*
 * lvds_handshake_fix.c -- LD_PRELOAD shim for the system_mazda_my14 service (74.00.324 / 74.00.331 - 333).
 *
 * For cars with an aftermarket LVDS display only. Prevents 2-minute boot animation
 * freezes (TranLogoEnd stuck on screen), 15 s ACC-OFF Delay/Ending Screen
 * timeouts, ~10.5 s Delay -> Standby timeouts, background UART retry/log spam, and
 * picture flicker after a 360 camera view when UART mode handshakes fail.
 *
 * How the stock code behaves:
 *   - During startup, wakeup, ACC-OFF Delay entry, and Standby entry,
 *     /jci/lvds/lvds_service (spawned from early-boot initramfs before / is
 *     mounted) sends the UART NormalMode, ExtendMode, or SleepMode command up to
 *     3 times. When an aftermarket display returns an invalid/corrupted response,
 *     lvds_service emits the matching *ModeResp(0).
 *   - /jci/system/svcjciblmsystem.so (loaded by sm_svclauncher without
 *     RTLD_GLOBAL) registers display_*_confirmed_cb via PLT calls to
 *     LVDS_NormalModeResp_enable(), LVDS_ExtendModeResp_enable(), and
 *     LVDS_SleepModeResp_enable() in /jci/lib/libjcilvds_client.so.
 *   - When status == 0 reaches DisplayStateManager::onDisplayEvent(), it retries:
 *       * NormalMode (boot/wakeup): ~10 Hz until the ~120 s failsafe trips.
 *       * ExtendMode (ACC OFF): ~1 Hz for ~15 s until SYSTEM_NormalState ->
 *         SYSTEM_DelayState times out, delaying the Ending Screen & outro.
 *       * SleepMode (Standby): ~1 Hz for ~10.5 s until SYSTEM_DelayState ->
 *         SYSTEM_StandbyState times out and keeps retrying during standby.
 *   - Post-360-camera LVDS flicker:
 *       * On every boot, /jci/scripts/start_normal_mode.sh runs
 *         /jci/scripts/set_hdcp_config.sh enable, setting
 *         /sys/class/nvram/nv-config/keys/lvds_hdcp_mode = "enable".
 *       * On aftermarket displays LVDS_SendNormalMode() fails before
 *         LVDS_SetCurrentMode() enables HDCP, so HDCP stays off at first.
 *       * When an aftermarket 360 camera module takes over the LVDS cable and
 *         later releases it, lvds_service logs "LVDS line fault cleared." and
 *         LVDS_Send_FaultStatus() unconditionally calls
 *         LVDS_SetHdcpMode(LVDS_getHDCPModeNVRAM()). With lvds_hdcp_mode set to
 *         "enable", LVDS_HdcpStateMachine() enters a failure loop against the
 *         non-HDCP aftermarket display and calls lvds_RestartSerializer()
 *         (toggling GPIO 148) every 11 failures (~0.45-1.25 s), causing
 *         periodic video sync loss and picture flicker/tearing.
 *       * During >=5 s LVDS outages, lvds_service can also pull GPIO 130
 *         ("LVDS Line Diagnostics") high and leave it high after signal return.
 *       * While the display is silent or the camera holds the line, lvds_service can
 *         retry for a long time without emitting any *ModeResp (seen in a car: 40 s
 *         and 20 requests). HDCP must therefore be off before the first response.
 *
 * What we do (only in the process that loaded /jci/system/svcjciblmsystem.so):
 *   - LVDS_NormalModeResp_enable(), LVDS_ExtendModeResp_enable() and
 *     LVDS_SleepModeResp_enable(): when enabling with a non-NULL callback, store it
 *     and register a per-mode wrapper (when disabling with the stored callback,
 *     forward the wrapper pointer so client unregistration sees the same address).
 *     The wrapper reports every status 0 as 1. lvds_service has already made its
 *     own 3 UART attempts by then. Any other status passes through.
 *   - Keep LVDS HDCP off from the start, without waiting for a response:
 *       * When NormalModeResp is registered, write "disable\n" to
 *         /sys/class/nvram/nv-config/keys/lvds_hdcp_mode. This is RAM only: it is
 *         not committed to flash, so uninstall + reboot restores stock behavior.
 *       * Before every LVDS_SetNormalMode() request and after every remapped
 *         NormalModeResp, check the key again (the boot script can write "enable"
 *         later) and call
 *         LVDS_SetHdcpMode(conn, 0, NULL, NULL) until it was sent once, and again
 *         whenever the key had been re-enabled.
 *   - After a remapped NormalModeResp, clear GPIO 130 ("LVDS Line Diagnostics") back
 *     to 0 if lvds_service left it high, probing both "LVDS Line Diagnostics" and
 *     "gpio130" before falling back to export/unexport (handling concurrent EBUSY).
 *
 * Safety: system_mazda_my14 has reset_board="yes" in
 * /jci/sm/sm.conf and /jci/sm/sm_WCP.conf. No
 * constructor runs at load time and no threads are started. Only
 * libc/libdl/libpthread are linked. Missing originals are logged once per symbol,
 * retried on later calls, and return -1 cleanly. HDCP errors are logged and never
 * stop the request. Callbacks run on the D-Bus loop and LVDS_SetNormalMode() on the
 * display request thread, so shared state uses atomic loads/stores.
 *
 * Logging: writes via syslog() (LOG_INFO / LOG_WARNING, without calling
 * openlog()/closelog()) so entries appear in CMU running logs under
 * /var/log/running_log/ (/data/log/syslog-ng.conf) without
 * writing to persistent error_logs (LOG_ERR+).
 */
#define _GNU_SOURCE
#include <dlfcn.h>
#include <errno.h>
#include <fcntl.h>
#include <stdarg.h>
#include <stdio.h>
#include <string.h>
#include <syslog.h>
#include <unistd.h>

#define EXPORT __attribute__((visibility("default")))

typedef void (*mode_resp_cb)(void *conn, short status, void *user);
typedef int (*mode_resp_enable_fn)(void *conn, int enable,
                                   mode_resp_cb cb, void *user);

typedef int (*set_normal_mode_fn)(void *conn, int arg1, int arg2,
                                  void *cb, void *user);

typedef void (*hdcp_mode_async_cb)(void *conn, unsigned int status, void *user);
typedef int (*set_hdcp_mode_fn)(void *conn, unsigned int mode,
                                hdcp_mode_async_cb cb, void *user);

struct mode_resp_hook {
    const char *symbol;
    const char *label;
    mode_resp_cb wrapper;
    void *real;
    void *real_cb;
    int missing_logged;
    int missing_cb_logged;
};

static const char *const kClientSo = "/jci/lib/libjcilvds_client.so";
static const char *const kSystemSo = "/jci/system/svcjciblmsystem.so";
static const char *const kSetHdcpModeSym = "LVDS_SetHdcpMode";
static const char *const kHdcpNvramPath =
    "/sys/class/nvram/nv-config/keys/lvds_hdcp_mode";
static const char *const kGpioExportPath = "/sys/class/gpio/export";
static const char *const kGpioUnexportPath = "/sys/class/gpio/unexport";
static const char *const kDiagPinNum = "130";
static const char *const kDiagPinDirPath =
    "/sys/class/gpio/LVDS Line Diagnostics/direction";
static const char *const kDiagPinValPath =
    "/sys/class/gpio/LVDS Line Diagnostics/value";
static const char *const kDiagPinAltDirPath =
    "/sys/class/gpio/gpio130/direction";
static const char *const kDiagPinAltValPath =
    "/sys/class/gpio/gpio130/value";

static int g_in_system;
static int g_hdcp_dbus_disabled;
static void *g_set_normal_mode;
static int g_set_normal_mode_missing_logged;
static void *g_set_hdcp_mode;
static int g_set_hdcp_mode_missing_logged;

static void normal_mode_resp_wrapper(void *conn, short status, void *user);
static void extend_mode_resp_wrapper(void *conn, short status, void *user);
static void sleep_mode_resp_wrapper(void *conn, short status, void *user);

EXPORT int LVDS_NormalModeResp_enable(void *conn, int enable,
                                      mode_resp_cb cb, void *user);
EXPORT int LVDS_ExtendModeResp_enable(void *conn, int enable,
                                      mode_resp_cb cb, void *user);
EXPORT int LVDS_SleepModeResp_enable(void *conn, int enable,
                                     mode_resp_cb cb, void *user);
EXPORT int LVDS_SetNormalMode(void *conn, int arg1, int arg2,
                              void *cb, void *user);

static void log_line(int priority, const char *format, ...)
{
    char msg[256];
    va_list args;

    va_start(args, format);
    vsnprintf(msg, sizeof(msg), format, args);
    va_end(args);
    /* Never call openlog()/closelog(): system_mazda_my14 owns process syslog state. */
    syslog(priority, "lvds-handshake-fix: %s", msg);
}

static void *find_client_symbol(const char *symbol, void *self)
{
    void *found;
    void *handle;

    found = dlsym(RTLD_NEXT, symbol);
    if (found == NULL || found == self) {
        found = NULL;
        handle = dlopen(kClientSo, RTLD_NOW | RTLD_NOLOAD);
        if (handle != NULL) {
            found = dlsym(handle, symbol);
            if (found == self)
                found = NULL;
            dlclose(handle);
        }
    }
    return found;
}

static mode_resp_enable_fn find_original(struct mode_resp_hook *hook, void *self)
{
    void *found = __atomic_load_n(&hook->real, __ATOMIC_ACQUIRE);

    if (found != NULL)
        return (mode_resp_enable_fn)found;
    found = find_client_symbol(hook->symbol, self);
    if (found != NULL)
        __atomic_store_n(&hook->real, found, __ATOMIC_RELEASE);
    return (mode_resp_enable_fn)found;
}

static set_hdcp_mode_fn find_set_hdcp_mode(void)
{
    void *found = __atomic_load_n(&g_set_hdcp_mode, __ATOMIC_ACQUIRE);

    if (found != NULL)
        return (set_hdcp_mode_fn)found;
    found = find_client_symbol(kSetHdcpModeSym, NULL);
    if (found != NULL)
        __atomic_store_n(&g_set_hdcp_mode, found, __ATOMIC_RELEASE);
    return (set_hdcp_mode_fn)found;
}

static int write_sysfs_str(const char *path, const char *val)
{
    int fd;
    size_t len;
    ssize_t wrote;
    int saved_errno;

    fd = open(path, O_WRONLY);
    if (fd < 0)
        return -1;
    len = strlen(val);
    wrote = write(fd, val, len);
    saved_errno = (wrote < 0) ? errno : EIO;
    close(fd);
    if (wrote != (ssize_t)len) {
        errno = saved_errno;
        return -1;
    }
    return 0;
}

static int read_sysfs_char(const char *path, char *out)
{
    int fd;
    char ch;
    ssize_t n;
    int saved_errno;

    fd = open(path, O_RDONLY);
    if (fd < 0)
        return -1;
    n = read(fd, &ch, 1);
    saved_errno = (n < 0) ? errno : EIO;
    close(fd);
    if (n != 1) {
        errno = saved_errno;
        return -1;
    }
    *out = ch;
    return 0;
}

static int read_sysfs_str(const char *path, char *buf, size_t size)
{
    int fd;
    ssize_t n;
    int saved_errno;

    if (size < 2) {
        errno = EINVAL;
        return -1;
    }
    fd = open(path, O_RDONLY);
    if (fd < 0)
        return -1;
    n = read(fd, buf, size - 1);
    saved_errno = (n < 0) ? errno : EIO;
    close(fd);
    if (n <= 0) {
        errno = saved_errno;
        return -1;
    }
    buf[n] = '\0';
    return 0;
}

static int probe_diag_pin(const char **dir_out, const char **val_out,
                          char *ch_out, int *missing_out)
{
    int primary_enoent;

    if (read_sysfs_char(kDiagPinValPath, ch_out) == 0) {
        *dir_out = kDiagPinDirPath;
        *val_out = kDiagPinValPath;
        return 0;
    }
    primary_enoent = (errno == ENOENT);
    if (read_sysfs_char(kDiagPinAltValPath, ch_out) == 0) {
        *dir_out = kDiagPinAltDirPath;
        *val_out = kDiagPinAltValPath;
        return 0;
    }
    if (missing_out != NULL)
        *missing_out = (primary_enoent && errno == ENOENT);
    return -1;
}

/*
 * Pull GPIO 130 ("LVDS Line Diagnostics") back low if lvds_service left it
 * high after a >=5 s No-INT outage (e.g., aftermarket 360 camera takeover).
 * Returns 1 if the pin was high and cleared, 0 otherwise.
 */
static int clear_line_diag_pin(void)
{
    const char *dir_path = NULL;
    const char *val_path = NULL;
    int exported = 0;
    int missing = 0;
    char ch = '\0';

    if (probe_diag_pin(&dir_path, &val_path, &ch, &missing) != 0) {
        if (!missing)
            return 0;
        if (write_sysfs_str(kGpioExportPath, kDiagPinNum) == 0) {
            exported = 1;
        } else if (errno != EBUSY) {
            return 0;
        }
        if (probe_diag_pin(&dir_path, &val_path, &ch, NULL) != 0) {
            if (exported)
                (void)write_sysfs_str(kGpioUnexportPath, kDiagPinNum);
            return 0;
        }
    }

    if (ch != '1') {
        if (exported)
            (void)write_sysfs_str(kGpioUnexportPath, kDiagPinNum);
        return 0;
    }

    /* Direction may already be fixed/out; ignore direction write errors. */
    (void)write_sysfs_str(dir_path, "out");
    if (write_sysfs_str(val_path, "0") == 0) {
        log_line(LOG_INFO, "cleared LVDS Line Diagnostics pin (1 -> 0)");
        if (exported)
            (void)write_sysfs_str(kGpioUnexportPath, kDiagPinNum);
        return 1;
    }

    {
        int err = errno;
        log_line(LOG_WARNING, "failed to clear LVDS Line Diagnostics pin (errno=%d)", err);
    }
    if (exported)
        (void)write_sysfs_str(kGpioUnexportPath, kDiagPinNum);
    return 0;
}

/*
 * Set the nv-config key to "disable" in RAM (no flash commit), so that
 * LVDS_Send_FaultStatus() does not turn HDCP on when a 360 camera module returns
 * the line. Otherwise LVDS_HdcpStateMachine() hard-resets the serializer
 * (GPIO 148) every 11 failures (~0.45-1.25 s) and the picture flickers.
 * Returns 1 if the key was not "disable" yet, 0 otherwise.
 */
static int disable_hdcp_key(void)
{
    char buf[16];

    if (read_sysfs_str(kHdcpNvramPath, buf, sizeof(buf)) != 0) {
        log_line(LOG_WARNING, "failed to read lvds_hdcp_mode (errno=%d)", errno);
        return 0;
    }
    if (strncmp(buf, "disable", 7) == 0)
        return 0;
    if (write_sysfs_str(kHdcpNvramPath, "disable\n") == 0)
        log_line(LOG_INFO, "disabled LVDS HDCP (lvds_hdcp_mode -> disable)");
    else
        log_line(LOG_WARNING, "failed to disable lvds_hdcp_mode (errno=%d)", errno);
    return 1;
}

/* Also tell the running lvds_service to turn HDCP off, once unless re-enabled. */
static void disable_hdcp(void *conn)
{
    set_hdcp_mode_fn fn;
    int rc;

    if (disable_hdcp_key())
        __atomic_store_n(&g_hdcp_dbus_disabled, 0, __ATOMIC_RELEASE);
    if (conn == NULL || __atomic_load_n(&g_hdcp_dbus_disabled, __ATOMIC_ACQUIRE))
        return;

    fn = find_set_hdcp_mode();
    if (fn == NULL) {
        if (!__atomic_exchange_n(&g_set_hdcp_mode_missing_logged, 1,
                                 __ATOMIC_ACQ_REL))
            log_line(LOG_WARNING, "LVDS_SetHdcpMode not found");
        return;
    }
    rc = fn(conn, 0U, NULL, NULL);
    if (rc == 0) {
        __atomic_store_n(&g_hdcp_dbus_disabled, 1, __ATOMIC_RELEASE);
        log_line(LOG_INFO, "requested LVDS_SetHdcpMode(0)");
    } else {
        log_line(LOG_WARNING, "LVDS_SetHdcpMode(0) failed (rc=%d)", rc);
    }
}

static int in_system_service(void)
{
    void *handle;

    if (__atomic_load_n(&g_in_system, __ATOMIC_ACQUIRE))
        return 1;
    handle = dlopen(kSystemSo, RTLD_NOW | RTLD_NOLOAD);
    if (handle == NULL)
        return 0;
    dlclose(handle);
    __atomic_store_n(&g_in_system, 1, __ATOMIC_RELEASE);
    return 1;
}

/* Returns 1 if a failed handshake was reported to the system service as successful. */
static int dispatch_mode_resp(struct mode_resp_hook *hook,
                              void *conn, short status, void *user)
{
    mode_resp_cb cb = (mode_resp_cb)__atomic_load_n(&hook->real_cb, __ATOMIC_ACQUIRE);

    if (cb == NULL) {
        if (!__atomic_exchange_n(&hook->missing_cb_logged, 1, __ATOMIC_ACQ_REL))
            log_line(LOG_WARNING, "%s callback missing (status %d)",
                     hook->label, (int)status);
        return 0;
    }
    if (status != 0) {
        cb(conn, status, user);
        return 0;
    }
    log_line(LOG_INFO, "%s status 0 -> 1", hook->label);
    cb(conn, 1, user);
    return 1;
}

static int enable_mode_resp(struct mode_resp_hook *hook, void *self,
                            void *conn, int enable,
                            mode_resp_cb cb, void *user)
{
    mode_resp_enable_fn real;

    real = find_original(hook, self);
    if (real == NULL) {
        if (!__atomic_exchange_n(&hook->missing_logged, 1, __ATOMIC_ACQ_REL))
            log_line(LOG_WARNING, "original %s not found", hook->symbol);
        return -1;
    }
    if (in_system_service() && cb != NULL && cb != hook->wrapper) {
        if (enable != 0) {
            __atomic_store_n(&hook->real_cb, (void *)cb, __ATOMIC_RELEASE);
            log_line(LOG_INFO, "hooked %s", hook->label);
            if (hook->wrapper == normal_mode_resp_wrapper) {
                __atomic_store_n(&g_hdcp_dbus_disabled, 0, __ATOMIC_RELEASE);
                (void)disable_hdcp_key();
            }
            return real(conn, enable, hook->wrapper, user);
        }
        if ((void *)cb == __atomic_load_n(&hook->real_cb, __ATOMIC_ACQUIRE))
            return real(conn, enable, hook->wrapper, user);
    }
    return real(conn, enable, cb, user);
}

static struct mode_resp_hook g_normal_hook = {
    "LVDS_NormalModeResp_enable", "NormalModeResp",
    normal_mode_resp_wrapper, NULL, NULL, 0, 0
};
static struct mode_resp_hook g_extend_hook = {
    "LVDS_ExtendModeResp_enable", "ExtendModeResp",
    extend_mode_resp_wrapper, NULL, NULL, 0, 0
};
static struct mode_resp_hook g_sleep_hook = {
    "LVDS_SleepModeResp_enable", "SleepModeResp",
    sleep_mode_resp_wrapper, NULL, NULL, 0, 0
};

static void normal_mode_resp_wrapper(void *conn, short status, void *user)
{
    if (dispatch_mode_resp(&g_normal_hook, conn, status, user)) {
        (void)clear_line_diag_pin();
        /* No new request may follow, so catch a key re-enabled since the last one. */
        disable_hdcp(conn);
    }
}

static void extend_mode_resp_wrapper(void *conn, short status, void *user)
{
    (void)dispatch_mode_resp(&g_extend_hook, conn, status, user);
}

static void sleep_mode_resp_wrapper(void *conn, short status, void *user)
{
    (void)dispatch_mode_resp(&g_sleep_hook, conn, status, user);
}

EXPORT int LVDS_NormalModeResp_enable(void *conn, int enable,
                                      mode_resp_cb cb, void *user)
{
    return enable_mode_resp(&g_normal_hook, (void *)&LVDS_NormalModeResp_enable,
                            conn, enable, cb, user);
}

EXPORT int LVDS_ExtendModeResp_enable(void *conn, int enable,
                                      mode_resp_cb cb, void *user)
{
    return enable_mode_resp(&g_extend_hook, (void *)&LVDS_ExtendModeResp_enable,
                            conn, enable, cb, user);
}

EXPORT int LVDS_SleepModeResp_enable(void *conn, int enable,
                                     mode_resp_cb cb, void *user)
{
    return enable_mode_resp(&g_sleep_hook, (void *)&LVDS_SleepModeResp_enable,
                            conn, enable, cb, user);
}

EXPORT int LVDS_SetNormalMode(void *conn, int arg1, int arg2,
                              void *cb, void *user)
{
    void *real = __atomic_load_n(&g_set_normal_mode, __ATOMIC_ACQUIRE);

    if (real == NULL) {
        real = find_client_symbol("LVDS_SetNormalMode", (void *)&LVDS_SetNormalMode);
        if (real == NULL) {
            if (!__atomic_exchange_n(&g_set_normal_mode_missing_logged, 1,
                                     __ATOMIC_ACQ_REL))
                log_line(LOG_WARNING, "original LVDS_SetNormalMode not found");
            return -1;
        }
        __atomic_store_n(&g_set_normal_mode, real, __ATOMIC_RELEASE);
    }
    if (in_system_service())
        disable_hdcp(conn);
    return ((set_normal_mode_fn)real)(conn, arg1, arg2, cb, user);
}
