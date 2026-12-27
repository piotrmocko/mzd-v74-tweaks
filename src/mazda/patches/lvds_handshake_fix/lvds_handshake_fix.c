/*
 * lvds_handshake_fix.c -- LD_PRELOAD shim for the system_mazda_my14 service (74.00.324 / 74.00.331 / 74.00.333).
 *
 * Purpose: prevent 2-minute boot animation freezes (TranLogoEnd stuck on screen),
 * 15 s ACC-OFF Delay/Ending Screen timeouts, ~10.5 s Delay -> Standby timeouts,
 * background UART retry/log spam, and post-360-camera picture flicker/jitter on
 * aftermarket LVDS displays when UART mode handshakes fail.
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
 *       * Normally on aftermarket displays, LVDS_SendNormalMode() fails before
 *         LVDS_SetCurrentMode() enables HDCP, so HDCP stays off.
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
 *
 * What we do:
 *   - Interpose LVDS_NormalModeResp_enable(), LVDS_ExtendModeResp_enable(), and
 *     LVDS_SleepModeResp_enable() when running inside
 *     /jci/system/svcjciblmsystem.so.
 *   - When enabling with a non-NULL callback, store the real callback and pass a
 *     per-mode wrapper callback (when disabling, if cb matches the stored real
 *     callback, forward the wrapper pointer so client unregistration sees the
 *     same address).
 *   - Preserve stock retries for isolated/transient failures (e.g. 1-3x NormalMode
 *     failures seen on factory displays) using a per-mode consecutive-zero
 *     threshold with a 10 s inter-failure gap timeout (ZERO_STREAK_WINDOW_SEC,
 *     comparing each status == 0 timestamp against the previous status == 0):
 *       * NormalModeResp: remap 0 -> 1 on the 4th consecutive 0 (~0.4 s at ~10 Hz)
 *         to confirm an aftermarket display, then remap on the 1st 0 (~0.1 s) for
 *         subsequent failures on the same boot (reset back to 4 if a real
 *         status != 0 arrives or the callback is re-registered).
 *       * ExtendModeResp: remap 0 -> 1 on the 1st 0 (after lvds_service's 3 UART
 *         retries, so Ending Screen starts promptly before ACC-cut displays blank).
 *       * SleepModeResp:  remap 0 -> 1 on the 3rd consecutive 0 (~2.2 s at 1 Hz).
 *   - Post-360 LVDS stability (only after an aftermarket NormalMode remap):
 *       * Disable LVDS HDCP in RAM by writing "disable\n" to
 *         /sys/class/nvram/nv-config/keys/lvds_hdcp_mode (without committing to
 *         NVRAM flash, so uninstall/reboot restores stock behavior cleanly) and
 *         invoking LVDS_SetHdcpMode(conn, 0, NULL, NULL). Factory displays that
 *         succeed with status == 1 never trigger this path.
 *       * Clear GPIO 130 ("LVDS Line Diagnostics") back to 0 if lvds_service
 *         left it high, probing both "LVDS Line Diagnostics" and "gpio130"
 *         before falling back to export/unexport (handling concurrent EBUSY).
 *   - Any status != 0 delivery, a gap > 10 s between consecutive status == 0
 *     events, a backwards clock jump (now < last_zero_time), or callback
 *     re-registration (enable != 0) resets that hook's streak to 0.
 *     ExtendModeResp and SleepModeResp also reset NormalModeResp's streak state.
 *     Once a streak reaches the threshold, the shim logs it, resets the streak,
 *     and forwards status == 1.
 *   - All other processes, enable == 0 with another callback, and status != 0
 *     callbacks pass through untouched.
 *
 *   - The previous video tuning path (NVRAM read + LVDS_SetVideoTuning) was removed
 *     because vehicle testing showed it had no effect on aftermarket displays and
 *     the 15-zero runtime settle window slowed recovery without preventing flicker.
 * Safety: system_mazda_my14 has reset_board="yes" in
 * /jci/sm/sm.conf and /jci/sm/sm_WCP.conf. No
 * constructor runs at load time and no threads are started. Only
 * libc/libdl/libpthread are linked (no clock_gettime / librt for the head
 * unit's old glibc). Missing originals are logged once per symbol, retried on
 * later calls, and return -1 cleanly. real and real_cb use atomic loads/stores;
 * streak/state fields are accessed on the D-Bus callback loop after
 * registration.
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
#include <time.h>
#include <unistd.h>

#define EXPORT __attribute__((visibility("default")))
#define ZERO_STREAK_WINDOW_SEC 10
#define NORMAL_REMAP_AFTER 4U
#define NORMAL_CONFIRMED_REMAP_AFTER 1U
#define EXTEND_REMAP_AFTER 1U
#define SLEEP_REMAP_AFTER 3U

typedef void (*mode_resp_cb)(void *conn, short status, void *user);
typedef int (*mode_resp_enable_fn)(void *conn, int enable,
                                   mode_resp_cb cb, void *user);

typedef void (*hdcp_mode_async_cb)(void *conn, unsigned int status, void *user);
typedef int (*set_hdcp_mode_fn)(void *conn, unsigned int mode,
                                hdcp_mode_async_cb cb, void *user);

struct mode_resp_hook {
    const char *symbol;
    const char *label;
    mode_resp_cb wrapper;
    unsigned int remap_after;
    void *real;
    void *real_cb;
    unsigned int zero_streak;
    long last_zero_time;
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
static int g_normal_confirmed;
static int g_hdcp_dbus_disabled;
static void *g_set_hdcp_mode;
static int g_set_hdcp_mode_missing_logged;
static struct mode_resp_hook g_normal_hook;

static void normal_mode_resp_wrapper(void *conn, short status, void *user);
static void extend_mode_resp_wrapper(void *conn, short status, void *user);
static void sleep_mode_resp_wrapper(void *conn, short status, void *user);

EXPORT int LVDS_NormalModeResp_enable(void *conn, int enable,
                                      mode_resp_cb cb, void *user);
EXPORT int LVDS_ExtendModeResp_enable(void *conn, int enable,
                                      mode_resp_cb cb, void *user);
EXPORT int LVDS_SleepModeResp_enable(void *conn, int enable,
                                     mode_resp_cb cb, void *user);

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
 * Disable LVDS HDCP in RAM (nv-config key without flash commit) and tell
 * lvds_service to turn HDCP off. Prevents LVDS_Send_FaultStatus() from
 * re-enabling HDCP when an aftermarket 360 camera module clears a line fault,
 * which otherwise causes LVDS_HdcpStateMachine() to hard-reset the serializer
 * (GPIO 148) every 11 failures (~0.45-1.25 s) and flicker the display.
 */
static void disable_hdcp(void *conn)
{
    char buf[16];
    int need_dbus_disable = 0;

    if (read_sysfs_str(kHdcpNvramPath, buf, sizeof(buf)) == 0) {
        if (strncmp(buf, "disable", 7) != 0) {
            need_dbus_disable = 1;
            if (write_sysfs_str(kHdcpNvramPath, "disable\n") == 0) {
                log_line(LOG_INFO, "disabled LVDS HDCP (lvds_hdcp_mode -> disable)");
            } else {
                log_line(LOG_WARNING, "failed to disable lvds_hdcp_mode (errno=%d)", errno);
            }
        }
    } else {
        log_line(LOG_WARNING, "failed to read lvds_hdcp_mode (errno=%d)", errno);
    }

    if (conn == NULL || (!need_dbus_disable && g_hdcp_dbus_disabled))
        return;

    set_hdcp_mode_fn fn = find_set_hdcp_mode();
    if (fn == NULL) {
        if (!__atomic_exchange_n(&g_set_hdcp_mode_missing_logged, 1,
                                 __ATOMIC_ACQ_REL)) {
            log_line(LOG_WARNING, "LVDS_SetHdcpMode not found");
        }
        return;
    }

    int rc = fn(conn, 0U, NULL, NULL);
    if (rc == 0) {
        g_hdcp_dbus_disabled = 1;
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

static int is_streak_expired(const struct mode_resp_hook *hook, long now)
{
    return hook->last_zero_time != 0 &&
           (now < hook->last_zero_time ||
            (now - hook->last_zero_time) > ZERO_STREAK_WINDOW_SEC);
}

static void reset_normal_state(void)
{
    g_normal_hook.zero_streak = 0;
    g_normal_hook.last_zero_time = 0;
}

static int dispatch_mode_resp(struct mode_resp_hook *hook,
                              unsigned int remap_after,
                              void *conn, short status, void *user)
{
    mode_resp_cb cb = (mode_resp_cb)__atomic_load_n(&hook->real_cb, __ATOMIC_ACQUIRE);
    int remapped = 0;

    if (cb == NULL) {
        if (!__atomic_exchange_n(&hook->missing_cb_logged, 1, __ATOMIC_ACQ_REL))
            log_line(LOG_WARNING, "%s callback missing (status %d)",
                     hook->label, (int)status);
        return 0;
    }
    if (status != 0) {
        hook->zero_streak = 0;
        hook->last_zero_time = 0;
        cb(conn, status, user);
        return 0;
    }

    long now = (long)time(NULL);

    if (is_streak_expired(hook, now)) {
        hook->zero_streak = 0;
    }
    hook->zero_streak++;
    hook->last_zero_time = now;

    if (hook->zero_streak >= remap_after) {
        log_line(LOG_INFO, "%s status 0 -> 1 (streak %u)",
                 hook->label, hook->zero_streak);
        hook->zero_streak = 0;
        hook->last_zero_time = 0;
        status = 1;
        remapped = 1;
    }
    cb(conn, status, user);
    return remapped;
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
            if (hook == &g_normal_hook) {
                reset_normal_state();
                g_normal_confirmed = 0;
                g_hdcp_dbus_disabled = 0;
            } else {
                hook->zero_streak = 0;
                hook->last_zero_time = 0;
            }
            __atomic_store_n(&hook->real_cb, (void *)cb, __ATOMIC_RELEASE);
            log_line(LOG_INFO, "hooked %s", hook->label);
            return real(conn, enable, hook->wrapper, user);
        }
        if ((void *)cb == __atomic_load_n(&hook->real_cb, __ATOMIC_ACQUIRE))
            return real(conn, enable, hook->wrapper, user);
    }
    return real(conn, enable, cb, user);
}

static struct mode_resp_hook g_normal_hook = {
    "LVDS_NormalModeResp_enable", "NormalModeResp",
    normal_mode_resp_wrapper, NORMAL_REMAP_AFTER, NULL, NULL, 0, 0, 0, 0
};
static struct mode_resp_hook g_extend_hook = {
    "LVDS_ExtendModeResp_enable", "ExtendModeResp",
    extend_mode_resp_wrapper, EXTEND_REMAP_AFTER, NULL, NULL, 0, 0, 0, 0
};
static struct mode_resp_hook g_sleep_hook = {
    "LVDS_SleepModeResp_enable", "SleepModeResp",
    sleep_mode_resp_wrapper, SLEEP_REMAP_AFTER, NULL, NULL, 0, 0, 0, 0
};

static void normal_mode_resp_wrapper(void *conn, short status, void *user)
{
    unsigned int remap_after = g_normal_confirmed
                               ? NORMAL_CONFIRMED_REMAP_AFTER
                               : g_normal_hook.remap_after;
    int remapped;

    if (status != 0)
        g_normal_confirmed = 0;

    remapped = dispatch_mode_resp(&g_normal_hook, remap_after,
                                  conn, status, user);
    if (remapped) {
        g_normal_confirmed = 1;
        (void)clear_line_diag_pin();
        disable_hdcp(conn);
    }
}

static void extend_mode_resp_wrapper(void *conn, short status, void *user)
{
    reset_normal_state();
    (void)dispatch_mode_resp(&g_extend_hook, g_extend_hook.remap_after,
                             conn, status, user);
}

static void sleep_mode_resp_wrapper(void *conn, short status, void *user)
{
    reset_normal_state();
    (void)dispatch_mode_resp(&g_sleep_hook, g_sleep_hook.remap_after,
                             conn, status, user);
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
